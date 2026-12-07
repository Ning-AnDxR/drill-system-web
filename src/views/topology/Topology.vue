<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { useRouter } from 'vue-router'
import {
  Aim,
  ArrowRight,
  Close,
  Location,
  Minus,
  OfficeBuilding,
  Plus,
  Refresh,
  RefreshLeft,
  Search,
  Share,
  TopRight
} from '@element-plus/icons-vue'
import { getTopologyGraph } from '../../api/topology'
import {
  getLabelCandidateBudget,
  getNodeSize,
  getNodeWeight,
  getNominalVoltage,
  getStationLabel,
  getStationLabelFontSize,
  getTopWeightNames,
  getVoltageStyle,
  getZoomScreenScale,
  getZoomSizeFactor,
  ZOOM_LOCK_THRESHOLD
} from '../../config/topologyVisuals'
import { destroyGraphInstance, renderGraphInstance } from '../../utils/graphLifecycle'
import { buildTopologyViewModel } from '../../utils/topologyGraphModel'
import { planLabelCollisions } from '../../utils/topologyLabelLayout'
import { buildCollapsedLeafGraph } from '../../utils/topologyLeaves'
import {
  clearTopologyLayoutCache,
  getCachedTopologyLayout,
  setCachedTopologyLayout
} from '../../utils/topologyLayoutCache'

const router = useRouter()

// 电压等级筛选下拉选项：'all'=全部；'unknown'=电压未知的站（数据库里没挂电压等级）
const voltageFilterOptions = [
  { value: 'all', label: '全部' },
  { value: 110, label: '110kV及以上' },
  { value: 220, label: '220kV及以上' },
  { value: 330, label: '330kV及以上' },
  { value: 750, label: '750kV及以上' },
  { value: 'unknown', label: '未知' }
]

const containerRef = ref(null)
const loading = ref(false)
const error = ref('')
const graphData = shallowRef(null)
const selectedName = ref('')
const searchTerm = ref('')
// 搜索无结果的提示：只贴在搜索框下方，不占用画布错误层（重试按钮会重新查询）
const searchError = ref('')
const voltageFilter = ref('all')
const hiddenVoltages = ref(new Set())
// 多选模式：开启后可点选多个站，同时高亮它们的所有连接关系
const multiSelectMode = ref(false)
const multiSelectNames = ref(new Set())
const pinnedRevealedLeaves = ref(new Set())
// 标记为组：把当前选中状态（含相连站）保存成一个可开关的组（组1、组2……）
const markedGroups = ref([])
// 「隐藏」：只保留已打开组涉及的对象，其余对象置灰半透明
const hideUninvolved = ref(false)
const editingGroupId = ref('')
const groupNameDraft = ref('')
let nextGroupNumber = 1
let groupSerial = 0
// 组的叠放顺序：后打开的组覆盖先打开的组（重叠站以最后打开的组为准）
let groupActivationOrder = 0
// 组颜色：7 种，避开电压等级/选中态/高亮色；第 8 组起循环重复
const GROUP_COLORS = [
  '#ff6b9d', // 玫红
  '#b47aff', // 紫
  '#4f8cff', // 靛蓝
  '#00c2a8', // 墨青
  '#ffd34a', // 琥珀
  '#ff9a62', // 橙
  '#7dffc4' // 青绿
]
// 组开关打开时，组内全部站名用该组颜色（G6 状态层只改文字颜色，不动字号/字重）
const GROUP_COLOR_STATES = Object.fromEntries(
  GROUP_COLORS.map((color, index) => [`groupColor${index}`, { labelFill: color }])
)
const showDetachedGroups = ref(false)
let topologyDataRevision = 0
// ---- 固定布局参数：观感稳定后不再暴露给业务页面调整 ----
const BEST_LAYOUT_OPTIONS = Object.freeze({
  // 基础层级间距
  weightMode: 'voltage',
  rootRadius: 0.1,
  baseRadius: 0.2,
  radiusGrowth: 2.5,
  // 空间分布微调
  aspectRatio: 2,
  spacingFactor: 1.4,
  repulsionForce: 5
})
const layoutOptions = ref({ ...BEST_LAYOUT_OPTIONS })
let graph = null
let GraphClass = null
let requestController = null
let focusedStationName = ''
let stateRevision = 0
let stateUpdateChain = Promise.resolve()
let viewportClampGraph = null
let loadRevision = 0
// 请求序号：只有最新一次 loadGraph 的结果可以写数据/结束 loading，
// 与 loadRevision（渲染代次）分开，避免请求期间切换筛选把 loading 卡死
let loadRequestId = 0

// 焦点强制显示名单：选中站 + 相连站的名字始终显示
let forcedLabelNames = new Set()
// 当前图数据的基础样式（由 buildGraphData 写入，完整 style 字段）。
// updateNodeData 是顶层合并，style 会被整体替换，所以样式更新必须基于这里
// 的完整样式展开覆盖，否则 fill/stroke/labelPlacement 等字段会丢
let baseNodeData = []
// 边的完整基础样式：缩放锁定后线宽要基于原始宽度反复换算
let baseEdgeData = []
// 上一次应用的名称样式签名，缩放/选中未改变时跳过整图刷新
let lastLabelSignature = ''
let lastEdgeStyleSignature = ''
let zoomSyncFrame = 0
let canvasResizeObserver = null
let canvasRelayoutTimer = 0
let canvasLayoutKey = ''

// 拓扑布局计算可能达到秒级，放到 Worker 中执行，避免阻塞页面交互。
let topologyLayoutWorker = null
let topologyLayoutWorkerBusy = false
let topologyLayoutRequestSeq = 0
const topologyLayoutRequests = new Map()

function createTopologyLayoutWorker() {
  const worker = new Worker(
    new URL('../../workers/topologyLayout.worker.js', import.meta.url),
    { type: 'module' }
  )
  worker.addEventListener('message', (event) => {
    topologyLayoutWorkerBusy = false
    const { requestId, positions, error } = event.data || {}
    const settle = topologyLayoutRequests.get(requestId)
    if (!settle) {
      return
    }
    topologyLayoutRequests.delete(requestId)
    if (error) {
      settle.reject(new Error(error))
    } else {
      settle.resolve(new Map(positions))
    }
  })
  return worker
}

function terminateTopologyLayoutWorker() {
  if (!topologyLayoutWorker) {
    return
  }
  topologyLayoutWorker.terminate()
  topologyLayoutWorker = null
  topologyLayoutWorkerBusy = false
  topologyLayoutRequests.forEach(({ reject }) => {
    reject(new Error('拓扑布局计算已取消'))
  })
  topologyLayoutRequests.clear()
}

function requestTopologyLayout(nodes, edges, options) {
  // 一次只保留最新布局任务。旧任务尚未完成时直接终止 Worker，
  // 避免连续切换筛选时旧计算继续占用 CPU 并排队拖慢新结果。
  if (topologyLayoutWorker && topologyLayoutWorkerBusy) {
    terminateTopologyLayoutWorker()
  }
  if (!topologyLayoutWorker) {
    topologyLayoutWorker = createTopologyLayoutWorker()
  }

  const requestId = ++topologyLayoutRequestSeq
  return new Promise((resolve, reject) => {
    topologyLayoutRequests.set(requestId, { resolve, reject })
    topologyLayoutWorkerBusy = true
    topologyLayoutWorker.postMessage({
      requestId,
      nodes: nodes.map((node) => ({
        name: node.name,
        voltageKv: node.voltageKv,
        degree: node.degree,
        lineCount: node.lineCount
      })),
      edges: edges.map((edge) => ({ source: edge.source, target: edge.target })),
      options
    })
  })
}

const allNodes = computed(() => graphData.value?.nodes || [])
const allEdges = computed(() => graphData.value?.edges || [])
const nodeByName = computed(() => new Map(allNodes.value.map((node) => [node.name, node])))

// 电压筛选判定：阈值档要求电压已知且换算后 ≥ 阈值；'unknown' 只保留电压未知的站
function matchesVoltageFilter(node) {
  if (voltageFilter.value === 'all') {
    return true
  }
  if (voltageFilter.value === 'unknown') {
    return !node.voltageKv
  }
  return node.voltageKv > 0
    && getNominalVoltage(node.voltageKv) >= voltageFilter.value
}

// 参与生成/布局的数据集：满足电压筛选与图例开关的站
const rawGraphNodes = computed(() => {
  return allNodes.value.filter((node) => (
    matchesVoltageFilter(node)
    && !hiddenVoltages.value.has(getNominalVoltage(node.voltageKv))
  ))
})

const rawGraphNames = computed(
  () => new Set(rawGraphNodes.value.map((node) => node.name))
)
const rawGraphEdges = computed(() => allEdges.value.filter((edge) => (
  rawGraphNames.value.has(edge.source) && rawGraphNames.value.has(edge.target)
)))
const activeGraphModel = computed(
  () => buildTopologyViewModel(rawGraphNodes.value, rawGraphEdges.value)
)
const graphNodes = computed(() => activeGraphModel.value.nodes)
const graphEdges = computed(() => activeGraphModel.value.edges)
const displayGraph = computed(() => buildCollapsedLeafGraph(
  graphNodes.value,
  graphEdges.value,
  {
    revealedNames: pinnedRevealedLeaves.value,
    collapse: !(Number(voltageFilter.value) >= 220)
  }
))
const displayGraphNodes = computed(() => displayGraph.value.nodes)
const displayGraphEdges = computed(() => displayGraph.value.edges)
const displayNodeByName = computed(
  () => new Map(displayGraphNodes.value.map((node) => [node.name, node]))
)
const stats = computed(() => graphData.value?.stats || {})
const componentAnalysis = computed(
  () => analyzeComponents(graphNodes.value, activeGraphModel.value.neighborsByName)
)
const nodes = computed(() => (
  showDetachedGroups.value
    ? displayGraphNodes.value
    : displayGraphNodes.value.filter((node) => (
      componentAnalysis.value.mainNames.has(node.name)
    ))
))
const visibleNodeNames = computed(() => new Set(nodes.value.map((node) => node.name)))
const edges = computed(() => displayGraphEdges.value.filter(
  (edge) => visibleNodeNames.value.has(edge.source) && visibleNodeNames.value.has(edge.target)
))
const visibleStationCount = computed(() => nodes.value.length)
const overviewMode = computed(() => nodes.value.length > 90)
const filteredStationCount = computed(() => graphNodes.value.length)

// 边的稳定 id（hide 模式下数据集是全量边，序号会变，不能再用下标当 id）
function edgeId(edge) {
  return `edge-${edge.source}->${edge.target}`
}

function buildBackboneEdgeIds(nodes, layoutEdges) {
  const nodeByName = new Map(nodes.map((node) => [node.name, node]))
  const adjacency = new Map(nodes.map((node) => [node.name, []]))
  layoutEdges.forEach((edge) => {
    adjacency.get(edge.source)?.push(edge)
    adjacency.get(edge.target)?.push(edge)
  })
  const visited = new Set()
  const backbone = new Set()
  const roots = [...nodes].sort((first, second) => (
    getNodeWeight(second) - getNodeWeight(first)
    || second.degree - first.degree
    || first.name.localeCompare(second.name, 'zh-CN')
  ))

  roots.forEach((root) => {
    if (visited.has(root.name)) {
      return
    }
    visited.add(root.name)
    const queue = [root.name]
    for (let cursor = 0; cursor < queue.length; cursor += 1) {
      const current = queue[cursor]
      const candidates = [...(adjacency.get(current) || [])].sort(
        (first, second) => {
          const firstNeighbor = nodeByName.get(
            first.source === current ? first.target : first.source
          )
          const secondNeighbor = nodeByName.get(
            second.source === current ? second.target : second.source
          )
          return getNodeWeight(secondNeighbor) - getNodeWeight(firstNeighbor)
            || (secondNeighbor?.degree || 0) - (firstNeighbor?.degree || 0)
        }
      )
      candidates.forEach((edge) => {
        const neighbor = edge.source === current ? edge.target : edge.source
        if (visited.has(neighbor)) {
          return
        }
        visited.add(neighbor)
        backbone.add(edgeId(edge))
        queue.push(neighbor)
      })
    }
  })
  return backbone
}

function analyzeComponents(nodeList, adjacency) {
  const visited = new Set()
  const componentNames = []
  nodeList.forEach((node) => {
    if (visited.has(node.name)) {
      return
    }
    const names = []
    const queue = [node.name]
    visited.add(node.name)
    for (let cursor = 0; cursor < queue.length; cursor += 1) {
      const name = queue[cursor]
      names.push(name)
      adjacency.get(name)?.forEach((neighbor) => {
        if (!visited.has(neighbor)) {
          visited.add(neighbor)
          queue.push(neighbor)
        }
      })
    }
    componentNames.push(names)
  })
  componentNames.sort((a, b) => b.length - a.length)
  return {
    count: componentNames.length,
    smallCount: Math.max(0, componentNames.length - 1),
    smallNames: componentNames.slice(1).flat(),
    mainNames: new Set(componentNames[0] || [])
  }
}

const selectedStation = computed(() =>
  nodes.value.find((node) => node.name === selectedName.value) || null
)

const connectedStations = computed(() => {
  if (!selectedStation.value) {
    return []
  }
  const neighborNames = new Set()
  graphEdges.value.forEach((edge) => {
    if (edge.source === selectedStation.value.name) {
      neighborNames.add(edge.target)
    } else if (edge.target === selectedStation.value.name) {
      neighborNames.add(edge.source)
    }
  })
  return graphNodes.value
    .filter((node) => neighborNames.has(node.name))
    .sort((a, b) => (
      b.voltageKv - a.voltageKv
      || b.degree - a.degree
      || a.name.localeCompare(b.name, 'zh-CN')
    ))
})

// 当前选中集合：多选模式取勾选集合，单选模式取当前站
const activeSelectionNames = computed(() => {
  if (multiSelectMode.value && multiSelectNames.value.size) {
    return [...multiSelectNames.value]
  }
  return selectedName.value ? [selectedName.value] : []
})
const hasActiveSelection = computed(() => activeSelectionNames.value.length > 0)
// 有选中时显示「标记为组」；已有分组时列表继续保留，方便随时开关/改名/删除
const groupPanelVisible = computed(
  () => hasActiveSelection.value || markedGroups.value.length > 0
)

const voltageSummary = computed(() => {
  const counts = new Map()
  allNodes.value.forEach((node) => {
    const voltage = getNominalVoltage(node.voltageKv)
    if (
      voltageFilter.value === 'unknown'
        ? Number(node.voltageKv) > 0
        : voltageFilter.value !== 'all'
          && voltage < Number(voltageFilter.value)
    ) {
      return
    }
    const key = getNominalVoltage(node.voltageKv)
    counts.set(key, (counts.get(key) || 0) + 1)
  })
  return Array.from(counts.entries())
    .sort((a, b) => b[0] - a[0])
    .map(([voltage, count]) => ({
      voltage,
      count,
      color: getVoltageStyle(voltage).color
    }))
})

const dataTimestamp = computed(() => {
  if (!graphData.value?.generatedAt) {
    return ''
  }
  const date = new Date(graphData.value.generatedAt)
  return date.toLocaleTimeString('zh-CN', {
    hour: '2-digit',
    minute: '2-digit'
  })
})

const qualityText = computed(() => {
  const merged = (stats.value.duplicateConnectionCount || 0)
    + (stats.value.duplicateStationCount || 0)
    + (activeGraphModel.value.duplicateConnectionCount || 0)
  return merged > 0 ? `已合并 ${merged} 条重复记录` : '数据校验通过'
})

function displayNodeSize(node) {
  return getNodeSize(node)
}

function nodeLabelText(node) {
  return getStationLabel(node?.name || '')
}

function nodeDisplayName(node) {
  return node?.name || ''
}

const LABEL_NODE_OFFSET = 4

function preferredLabelPlacement(position, width, height) {
  const dx = position.x - width / 2
  const dy = position.y - height / 2
  return Math.abs(dx) >= Math.abs(dy) * 0.85
    ? (dx < 0 ? 'left' : 'right')
    : (dy < 0 ? 'bottom' : 'top')
}

function labelFontSizeForNode(node, mode) {
  return getStationLabelFontSize(node || {}, mode)
}

function labelMaxWidthForNode() {
  return 220
}

function labelPriorityForNode(node, isForced, mode) {
  const weight = getNodeWeight(node, mode)
  if (isForced) {
    return 100000 + weight * 1000 + (node.degree || 0)
  }
  return weight * 1000 + (node.degree || 0)
}

function isTerminalOverviewNode(node, zoom) {
  return zoom < 1.2
    && Number(node.degree) <= 1
    && getNominalVoltage(node.voltageKv) < 330
}

function getLabelCandidateNames(
  layoutNodes,
  width,
  height,
  zoom,
  forcedNames,
  mode
) {
  if (forcedNames.size > 0) {
    return new Set(forcedNames)
  }
  const eligibleNodes = layoutNodes.filter(
    (node) => !isTerminalOverviewNode(node, zoom)
  )
  const budget = getLabelCandidateBudget(
    width,
    height,
    zoom,
    eligibleNodes.length
  )
  const names = getTopWeightNames(
    eligibleNodes,
    eligibleNodes.length ? Math.min(1, budget / eligibleNodes.length) : 0,
    mode
  )
  return names
}

// 名称规划只做一次：先由缩放档位选出候选，再由碰撞器决定最终方向和显隐。
// 这样不会再出现「布局按全部名称避让，G6 又二次隐藏」的不一致。
function buildLabelPlan(layoutNodes, positions, width, height, options = {}) {
  const mode = options.mode || layoutOptions.value.weightMode
  const zoom = Number(options.zoom) || 1
  const forcedNames = options.forcedNames || new Set()
  const sizeFactor = getZoomSizeFactor(zoom)
  const screenScale = getZoomScreenScale(zoom)
  const labelNames = options.candidateNames || getLabelCandidateNames(
    layoutNodes,
    width,
    height,
    zoom,
    forcedNames,
    mode
  )
  const items = []

  layoutNodes.forEach((node) => {
    const isForced = forcedNames.has(node.name)
    if (!isForced && !labelNames.has(node.name)) {
      return
    }
    const position = positions.get(node.name) || {
      x: width / 2,
      y: height / 2
    }
    items.push({
      id: node.name,
      text: nodeLabelText(node),
      x: position.x,
      y: position.y,
      // positions 在刷新时已经是屏幕坐标，名称尺寸也必须使用屏幕系数，
      // 否则放大后会把本来已经拉开的位置误判成标签重叠。
      fontSize: labelFontSizeForNode(node, mode) * screenScale,
      maxWidth: labelMaxWidthForNode(node) * zoom,
      offset: LABEL_NODE_OFFSET * screenScale,
      preferredPlacement: preferredLabelPlacement(position, width, height),
      alwaysVisible: isForced,
      priority: labelPriorityForNode(node, isForced, mode)
    })
  })

  const nodeByName = new Map(layoutNodes.map((node) => [node.name, node]))
  const nodeObstacles = layoutNodes.map((node) => {
    const position = positions.get(node.name) || { x: 0, y: 0 }
    const size = displayNodeSize(node) * screenScale
    const halfWidth = Array.isArray(size) ? size[0] / 2 : size / 2
    const halfHeight = Array.isArray(size) ? size[1] / 2 : size / 2
    return {
      id: node.name,
      left: position.x - halfWidth,
      right: position.x + halfWidth,
      top: position.y - halfHeight,
      bottom: position.y + halfHeight
    }
  })
  const edgeObstacles = (options.edges || [])
    .filter((edge) => {
      const source = nodeByName.get(edge.source)
      const target = nodeByName.get(edge.target)
      if (!source || !target || !positions.has(edge.source) || !positions.has(edge.target)) {
        return false
      }
      const minVoltage = Math.min(
        getNominalVoltage(source.voltageKv),
        getNominalVoltage(target.voltageKv)
      )
      return minVoltage >= 330
    })
    .map((edge) => ({
      edge,
      priority: getNodeWeight(nodeByName.get(edge.source), mode)
        + getNodeWeight(nodeByName.get(edge.target), mode)
    }))
    .sort((first, second) => (
      second.priority - first.priority
      || edgeId(first.edge).localeCompare(edgeId(second.edge), 'zh-CN')
    ))
    .slice(0, 18)
    .map(({ edge }) => ({
      id: edgeId(edge),
      source: edge.source,
      target: edge.target,
      a: positions.get(edge.source),
      b: positions.get(edge.target)
    }))

  return planLabelCollisions(items, {
    width,
    height,
    padding: 4,
    obstaclePadding: 0,
    obstacles: nodeObstacles,
    edgeObstacles
  })
}

function createNodeDatum(node, position, layoutWidth, layoutHeight, labelPlan, weightMode) {
  const size = displayNodeSize(node)
  const labelDecision = labelPlan.get(node.name)
  const showLabel = Boolean(labelDecision?.visible)
  const labelPlacement = labelDecision?.placement
    || preferredLabelPlacement(position, layoutWidth, layoutHeight)
  return {
    id: node.name,
    data: { ...node, size },
    style: {
      x: position.x,
      y: position.y,
      zIndex: 1, // 节点整体高于边（默认同为 0 时边后绘制会盖住站点圆点）
      size,
      fill: getVoltageStyle(node.voltageKv).color,
      stroke: '#061326',
      lineWidth: 1,
      lineDash: [],
      opacity: 1,
      cursor: 'pointer',
      label: showLabel,
      labelText: showLabel ? nodeLabelText(node) : '',
      labelPlacement,
      labelOffsetX: labelDecision?.offsetX ?? (
        ['left', 'right'].includes(labelPlacement) ? LABEL_NODE_OFFSET : 0
      ),
      labelOffsetY: labelDecision?.offsetY ?? (
        ['top', 'bottom'].includes(labelPlacement) ? LABEL_NODE_OFFSET : 0
      ),
      labelFontSize: labelFontSizeForNode(node, weightMode),
      labelFontWeight: 700,
      labelFill: '#f5fbff',
      labelStroke: 'rgba(2, 8, 22, 0.98)',
      labelLineWidth: 2.4,
      labelMaxWidth: labelMaxWidthForNode(node),
      labelWordWrap: false,
      labelTextOverflow: 'ellipsis',
      labelBackground: false
    }
  }
}

// 单条边固定使用直线；主干与普通关系只通过线宽和透明度区分。
function createEdgeDatum(edge, positions, backboneEdgeIds) {
  const layerGap = Math.abs(
    (positions.get(edge.source)?.depth ?? 0)
    - (positions.get(edge.target)?.depth ?? 0)
  )
  const emphasis = layerGap === 0 ? 0 : layerGap === 1 ? 1 : 2
  const isBackbone = backboneEdgeIds.has(edgeId(edge))
  return {
    id: edgeId(edge),
    source: edge.source,
    target: edge.target,
    style: {
      stroke: '#6688a8',
      lineWidth: (
        isBackbone ? [1, 1.2, 1.45] : [0.65, 0.75, 0.85]
      )[emphasis],
      opacity: (
        isBackbone ? [0.2, 0.42, 0.58] : [0.05, 0.1, 0.16]
      )[emphasis],
      endArrow: false,
      // 无论主干还是普通关系都使用实线，避免虚线产生业务歧义。
      lineDash: []
    }
  }
}

async function buildGraphData(width, height) {
  const layoutWidth = Math.max(width, 360)
  const layoutHeight = Math.max(height, 440)
  const layoutNodes = nodes.value
  const layoutEdges = edges.value
  const weightMode = layoutOptions.value.weightMode
  const labelCandidates = getLabelCandidateNames(
    layoutNodes,
    layoutWidth,
    layoutHeight,
    1,
    forcedLabelNames,
    weightMode
  )
  const layoutKey = [
    topologyDataRevision,
    Math.round(layoutWidth),
    Math.round(layoutHeight),
    voltageFilter.value,
    weightMode
  ].join('|')
  let positions = getCachedTopologyLayout(layoutKey)
  if (!positions) {
    // The server radial layout was too schematic for this operational graph.
    // Keep the established topology solver so voltage layers, branches and
    // leaf stations keep their familiar visual structure.
    positions = await requestTopologyLayout(layoutNodes, layoutEdges, {
      width: layoutWidth,
      height: layoutHeight,
      labelNames: labelCandidates,
      layoutProfile: layoutNodes.length > 90 ? 'overview' : undefined,
      voltageTier: Number.parseInt(voltageFilter.value, 10) || 0,
      ...layoutOptions.value
    })
    setCachedTopologyLayout(layoutKey, positions)
  }

  // 新图初始缩放恒为 1（适应画布），先按 100% 档位生成唯一一份名称规划
  const labelPlan = buildLabelPlan(layoutNodes, positions, layoutWidth, layoutHeight, {
    zoom: 1,
    mode: weightMode,
    forcedNames: forcedLabelNames,
    candidateNames: labelCandidates,
    edges: layoutEdges
  })
  const nodeData = layoutNodes.map((node) => {
    const position = positions.get(node.name) || {
      x: layoutWidth / 2,
      y: layoutHeight / 2
    }
    return createNodeDatum(
      node,
      position,
      layoutWidth,
      layoutHeight,
      labelPlan,
      weightMode
    )
  })
  const backboneEdgeIds = buildBackboneEdgeIds(layoutNodes, layoutEdges)
  const edgeData = layoutEdges.map(
    (edge) => createEdgeDatum(edge, positions, backboneEdgeIds)
  )

  // 基础样式数据：updateNodeData 是 style 整体替换，刷新样式时要基于这里完整展开
  baseNodeData = nodeData
  baseEdgeData = edgeData
  lastLabelSignature = ''
  lastEdgeStyleSignature = ''
  return { nodes: nodeData, edges: edgeData }
}

async function renderGraph(revision = loadRevision) {
  if (!containerRef.value || !graphData.value) {
    return
  }
  if (revision !== loadRevision) {
    return
  }
  if (graph && !graph.destroyed) {
    viewportClampGraph = null
  } else if (graph) {
    destroyGraphInstance(graph)
    graph = null
  }
  const panelRect = containerRef.value
    .closest('.canvas-panel')
    ?.getBoundingClientRect()
  const width = Math.max(panelRect?.width || containerRef.value.clientWidth, 320)
  const height = Math.max(panelRect?.height || containerRef.value.clientHeight, 440)
  let nextGraphData
  try {
    nextGraphData = await buildGraphData(width, height)
  } catch (layoutError) {
    if (revision !== loadRevision) {
      return
    }
    throw layoutError
  }
  if (revision !== loadRevision) {
    return
  }
  canvasLayoutKey = viewportLayoutKey(width, height)
  if (graph && !graph.destroyed) {
    // G6 v5 computes an element diff for setData; reusing the instance avoids
    // canvas destruction, event re-binding, and a full renderer rebuild.
    graph.setData(nextGraphData)
  } else {
    if (graph) {
      destroyGraphInstance(graph)
      graph = null
    }
    const { Graph: LoadedGraph } = await import('@antv/g6')
    GraphClass = LoadedGraph
    if (revision !== loadRevision) {
      return
    }
    graph = new GraphClass({
    container: containerRef.value,
    data: nextGraphData,
    autoResize: true,
    padding: 0,
    zoomRange: [0.28, 4],
    node: {
      type: 'circle',
      state: {
        // 组颜色状态：只改站名文字颜色，字号/字重沿用基础样式
        ...GROUP_COLOR_STATES,
        // 自定义选中态（不用 G6 内置的 selected）：内置主题会给选中站名加粗、
        // 字号固定为 12，会破坏「名称大小按权重、选中后不变」的规则
        focused: {
          lineWidth: 3,
          stroke: '#eaf6ff',
          halo: true,
          haloStroke: '#00d4ff',
          haloLineWidth: 8,
          haloOpacity: 0.2
        },
        related: {
          lineWidth: 2.5,
          stroke: '#00d4ff',
          halo: true,
          haloStroke: '#00d4ff',
          haloLineWidth: 4,
          haloOpacity: 0.16
        },
        // 多选模式下与已选站相连的站：图标变黄色、完全不透明，
        // 名称字号/字重沿用基础样式（不缩放、不淡化）
        neighbor: {
          fill: '#ffd34a',
          opacity: 1
        },
        dimmed: {
          fill: '#334b6b',
          stroke: '#5b7ba6',
          opacity: 0.12
        }
      }
    },
    edge: {
      type: 'line',
      state: {
        highlighted: {
          stroke: '#00d4ff',
          lineWidth: 2.4,
          opacity: 0.92,
          shadowColor: 'rgba(0, 212, 255, 0.4)',
          shadowBlur: 8
        },
        // 多选模式下已选站与相连站之间的连线：淡蓝实线、完全不透明，
        // 宽度取非多选连线（highlighted 的 2.4）的一半
        multiLink: {
          stroke: '#77cfff',
          lineWidth: 1.2,
          opacity: 1,
          // 显式写空：G6 状态样式是增量合并，避免残留上一次的虚线/阴影
          lineDash: [],
          shadowBlur: 0
        },
        dimmed: {
          stroke: '#456383',
          opacity: 0.08
        }
      }
    },
    behaviors: [
      {
        type: 'zoom-canvas',
        key: 'zoom-canvas'
      },
      {
        type: 'drag-canvas',
        key: 'drag-canvas'
        // 不配置 range（G6 默认 Infinity = 完全自由平移）。
        // 之前设的 [0.28,...] 把视口中心限制在画布中心 ±28% 内，
        // 放大后靠边的布局边界拖不过来
      },
      {
        type: 'drag-element',
        key: 'drag-element',
        dropEffect: 'move',
        hideEdge: 'none'
      }
    ],
    plugins: [
      {
        type: 'tooltip',
        key: 'station-tooltip',
        trigger: 'hover',
        enable: (event) => event.targetType === 'node',
        onOpenChange: () => {},
        getContent: async (event) => {
          const id = event.target?.id
          const node = displayNodeByName.value.get(id)
          if (!node) {
            return ''
          }
          const content = document.createElement('div')
          content.className = 'topology-tooltip'
          const name = document.createElement('strong')
          const meta = document.createElement('span')
          name.textContent = nodeDisplayName(node)
          meta.textContent = `${node.voltageCode} · ${node.degree} 个连接`
          content.append(name, meta)
          return content
        }
      }
    ]
  })

  graph.on('node:click', (event) => {
    selectStation(event.target.id, false)
  })
  // 拖动只挪位置：不进入选中状态，也不取消/改变已有选中
  graph.on('node:dragend', (event) => {
    const name = event.target?.id
    // 拖拽后的新坐标同步回基础数据：updateNodeData 是 style 整体替换，
    // 基础数据里的 x/y 若停留在布局初值，任何一次样式刷新都会把拖过的节点弹回原位
    if (name && graph && !graph.destroyed) {
      const point = graph.getElementPosition(name)
      syncNodePosition(name, readPointValue(point, 'x'), readPointValue(point, 'y'))
      refreshNodeLabels(graph, { force: true })
    }
  })
  }

  const activeGraph = graph
  activeGraph.on('aftertransform', () => {
    keepGraphInViewport(activeGraph)
    // 缩放会改变名称档位（40%/60%/全部）和 140% 以上的尺寸锁定
    scheduleZoomStyleRefresh(activeGraph)
  })

  // render 途中若被更新的 renderGraph 抢先销毁，G6 的 context 已被清空：
  // 旧实例的 render 可能 reject（TypeError: context.element 不存在），
  // 也可能永远不结束。renderGraphInstance 会在实例被销毁时立即结束等待，
  // 这属于预期内的竞态：旧代次吞掉即可，当前代次仍要照常抛出真错误
  let renderError = null
  try {
    await renderGraphInstance(activeGraph)
  } catch (errorWhileRendering) {
    renderError = errorWhileRendering
  }
  if (revision !== loadRevision || activeGraph.destroyed) {
    // 渲染期间可能已经被更新的 renderGraph 销毁，重复 destroy 会抛错
    destroyGraphInstance(activeGraph)
    if (graph === activeGraph) {
      graph = null
    }
    return
  }
  if (renderError) {
    throw renderError
  }
  activeGraph.resize(width, height)
  await resetGraphViewport(activeGraph)
  refreshNodeLabels(activeGraph, { force: true })
  // 重渲染后没有选中站时，把已打开分组的高亮恢复回来
  if (revision === loadRevision && !selectedName.value && !focusedStationName) {
    await applyGroupOnlyStates()
  }
  if (revision === loadRevision) {
    loading.value = false
  }
}

async function loadGraph(fresh = false) {
  const revision = ++loadRevision
  // 请求序号与渲染代次分离：请求期间切换筛选/视图只会让 revision 变新，
  // 不该把这一次有效响应丢掉（否则 loading 会永远停在「正在读取」）
  const requestId = ++loadRequestId
  if (requestController) {
    requestController.abort()
  }
  requestController = new AbortController()
  loading.value = true
  error.value = ''
  searchError.value = ''
  selectedName.value = ''
  focusedStationName = ''
  // 换数据后旧的勾选站名可能已不存在，必须一起清掉，避免多选面板残留
  multiSelectNames.value = new Set()
  hiddenVoltages.value = new Set()
  showDetachedGroups.value = false
  pinnedRevealedLeaves.value = new Set()
  stateRevision += 1
  stateUpdateChain = Promise.resolve()

  try {
    const data = await getTopologyGraph(requestController.signal, { fresh })
    if (requestId !== loadRequestId) {
      return
    }
    graphData.value = data
    topologyDataRevision += 1
    clearTopologyLayoutCache()
    await nextTick()
    await waitForCanvasLayout()
    // 用最新的渲染代次绘制：请求期间的筛选/视图切换会在新数据上生效
    await renderGraph(loadRevision)
    if (requestId === loadRequestId) {
      loading.value = false
    }
  } catch (requestError) {
    if (requestError.name === 'AbortError' || requestId !== loadRequestId) {
      return
    }
    loading.value = false
    error.value = requestError.message || '拓扑数据读取失败'
  }
}

// 站点可交互判定：必须出现在当前图数据里
function findSelectableNode(name) {
  const node = nodeByName.value.get(name)
  if (!node || !nodes.value.some((item) => item.name === name)) {
    return null
  }
  return node
}

async function revealLeafForStation(name) {
  const node = activeGraphModel.value.nodes.find((item) => item.name === name)
  if (node?.degree !== 1 || !displayGraph.value.hiddenLeafNames.has(name)) {
    return
  }
  const next = new Set(pinnedRevealedLeaves.value)
  next.add(name)
  pinnedRevealedLeaves.value = next
  await applyFilterChange()
}

async function selectStation(name, focus = true) {
  if (!graph || !name || !findSelectableNode(name)) {
    return
  }
  if (multiSelectMode.value) {
    // 多选模式：再次点击已选站 = 取消勾选，焦点 = 所有已勾选站的并集
    const next = new Set(multiSelectNames.value)
    if (next.has(name)) {
      next.delete(name)
    } else {
      next.add(name)
    }
    multiSelectNames.value = next
    selectedName.value = name
    await applyStationFocus(name)
    if (focus) {
      await graph.focusElement(name)
    }
    return
  }
  multiSelectNames.value = new Set()
  selectedName.value = name
  if (focusedStationName !== name) {
    focusedStationName = name
    await applyStationFocus(name)
  }
  if (focus) {
    await graph.focusElement(name)
  }
}

async function activateStation(name) {
  if (!graph || !name || !findSelectableNode(name)) {
    return
  }
  selectedName.value = name
  if (multiSelectMode.value) {
    // 多选模式下拖动/按下不改变勾选，只刷新并集焦点
    if (multiSelectNames.value.size) {
      await applyStationFocus(name)
    }
    return
  }
  if (focusedStationName !== name) {
    focusedStationName = name
    await applyStationFocus(name)
  }
}

async function applyStationFocus(name) {
  const neighborNames = new Set()
  const states = {}
  const focusNodes = nodes.value
  const focusEdges = edges.value
  // 多选模式：焦点站 = 已勾选集合；单选模式：当前站
  const focusNames = multiSelectMode.value && multiSelectNames.value.size
    ? multiSelectNames.value
    : new Set([name])

  // 多选模式且已有勾选时，连线/相连站走多选的淡化规则；单选保持原效果
  const isMulti = multiSelectMode.value && multiSelectNames.value.size > 0

  focusEdges.forEach((edge) => {
    const sourceSelected = focusNames.has(edge.source)
    const targetSelected = focusNames.has(edge.target)
    if (sourceSelected && !targetSelected) {
      neighborNames.add(edge.target)
    } else if (targetSelected && !sourceSelected) {
      neighborNames.add(edge.source)
    }
    const id = edgeId(edge)
    if (isMulti) {
      // 两个已选站之间的连线保持非多选时的连线效果；
      // 已选站与相连站之间用淡蓝实线示意；其余灰化
      states[id] = sourceSelected && targetSelected
        ? ['highlighted']
        : sourceSelected || targetSelected
          ? ['multiLink']
          : ['dimmed']
    } else {
      // 单选：与焦点站相连的边高亮，其余全部灰化（透明度 75%）
      states[id] = sourceSelected || targetSelected
        ? ['highlighted']
        : ['dimmed']
    }
  })

  focusNodes.forEach((node) => {
    if (focusNames.has(node.name)) {
      // 已选站保持原选中效果（多选与单选一致）
      states[node.name] = ['focused']
    } else if (isMulti && neighborNames.has(node.name)) {
      // 多选：相连站等同普通节点，只是整体透明度降到 30%
      states[node.name] = ['neighbor']
    } else if (!isMulti && neighborNames.has(node.name)) {
      states[node.name] = ['related']
    } else {
      states[node.name] = ['dimmed']
    }
  })

  // 「隐藏」打开时，未包含在已打开组里的对象也按选中态的淡化样式处理
  applyHideOverlay(states, focusNodes, focusEdges)

  // 选中站与其相连站、已打开分组里的站，名字强制显示（不受名称档位限制）
  const labeledNames = new Set([...focusNames, ...neighborNames])
  // 已打开的分组把保存下来的状态叠加到当前画面上（后打开的组优先）
  applyEnabledGroupOverlays(states, labeledNames)
  forcedLabelNames = labeledNames

  await commitElementStates(states)
  await refreshNodeLabels(graph)
}

async function clearStationFocus() {
  const hadPinnedLeaves = pinnedRevealedLeaves.value.size > 0
  selectedName.value = ''
  focusedStationName = ''
  multiSelectNames.value = new Set()
  pinnedRevealedLeaves.value = new Set()
  if (hadPinnedLeaves) {
    await applyFilterChange()
  } else {
    // 清除选中后，已打开的分组仍然保持高亮
    await applyGroupOnlyStates()
  }
}

// ---- 标记为组 ----

// 组里保存的状态只对当前图上仍然可见的站生效：换 SQL/筛选后组里可能有已不存在的站
function isNameCurrentlyVisible(name) {
  return Boolean(nodeByName.value.get(name)) && visibleNodeNames.value.has(name)
}

// 标记为组时把「此刻的选中态」存成快照：
// 选中站 + 直接相连站的状态，以及涉及连线的状态（灰色淡化不保存，
// 开关打开时只让组内对象恢复成保存的样子，不接管整张画布）
function captureSelectionSnapshot(focusNames, isMulti) {
  const selected = [...focusNames].filter(isNameCurrentlyVisible)
  const selectedSet = new Set(selected)
  const neighborNames = new Set()
  const nodeStates = {}
  const edgeStates = {}

  edges.value.forEach((edge) => {
    const sourceSelected = selectedSet.has(edge.source)
    const targetSelected = selectedSet.has(edge.target)
    if (!sourceSelected && !targetSelected) {
      return
    }
    const other = sourceSelected ? edge.target : edge.source
    if (isNameCurrentlyVisible(other)) {
      neighborNames.add(other)
    }
    edgeStates[edgeId(edge)] = isMulti
      ? (sourceSelected && targetSelected ? ['highlighted'] : ['multiLink'])
      : ['highlighted']
  })

  selectedSet.forEach((name) => {
    nodeStates[name] = ['focused']
  })
  neighborNames.forEach((name) => {
    if (!selectedSet.has(name)) {
      nodeStates[name] = isMulti ? ['neighbor'] : ['related']
    }
  })

  return {
    selected,
    names: [...new Set([...selectedSet, ...neighborNames])],
    nodeStates,
    edgeStates
  }
}

// 已打开的组按打开先后排序：后打开的组覆盖先打开的组（重叠对象以最后打开的为准）
function enabledGroupsByOrder() {
  return markedGroups.value
    .filter((group) => group.enabled)
    .sort((a, b) => (a.order || 0) - (b.order || 0))
}

// 已打开组涉及的对象集合（含组内相连站与连线）
function enabledGroupCoverage() {
  const nodeNames = new Set()
  const edgeIds = new Set()
  enabledGroupsByOrder().forEach((group) => {
    Object.keys(group.nodeStates || {}).forEach((name) => nodeNames.add(name))
    Object.keys(group.edgeStates || {}).forEach((id) => edgeIds.add(id))
  })
  return { nodeNames, edgeIds }
}

// 「隐藏」开关：未包含在已打开组里的对象套用与选中态一致的 dimmed 样式。
function applyHideOverlay(states, focusNodes, focusEdges) {
  if (!hideUninvolved.value) {
    return
  }
  const covered = enabledGroupCoverage()
  focusNodes.forEach((node) => {
    if (!covered.nodeNames.has(node.name)) {
      states[node.name] = ['dimmed']
    }
  })
  focusEdges.forEach((edge) => {
    if (!covered.edgeIds.has(edgeId(edge))) {
      states[edgeId(edge)] = ['dimmed']
    }
  })
}

async function toggleHideUninvolved() {
  hideUninvolved.value = !hideUninvolved.value
  await refreshFocusStates()
}

// 把已打开组的快照叠加到状态表上，并把组内所有站名加入强制显示名单
function applyEnabledGroupOverlays(states, labeledNames) {
  const groups = enabledGroupsByOrder()
  if (!groups.length) {
    return
  }
  const edgeMap = new Map(edges.value.map((edge) => [edgeId(edge), edge]))

  groups.forEach((group) => {
    const colorState = `groupColor${group.colorIndex}`
    Object.entries(group.nodeStates || {}).forEach(([name, savedStates]) => {
      if (!isNameCurrentlyVisible(name)) {
        return
      }
      states[name] = [...savedStates, colorState]
      labeledNames.add(name)
    })
    Object.entries(group.edgeStates || {}).forEach(([id, savedStates]) => {
      if (!edgeMap.has(id)) {
        return
      }
      states[id] = [...savedStates]
    })
  })
}

// 没有选中站时单独应用分组快照（组开关的默认展示态）
async function applyGroupOnlyStates() {
  if (!graph) {
    return
  }
  const states = {}
  const focusNodes = nodes.value
  const focusEdges = edges.value
  focusNodes.forEach((node) => {
    states[node.name] = []
  })
  focusEdges.forEach((edge) => {
    states[edgeId(edge)] = []
  })
  // 「隐藏」打开时，组外对象置灰半透明
  applyHideOverlay(states, focusNodes, focusEdges)
  const labeledNames = new Set()
  applyEnabledGroupOverlays(states, labeledNames)
  forcedLabelNames = labeledNames
  await commitElementStates(states)
  await refreshNodeLabels(graph)
}

// 选中态/分组态变化后的统一刷新入口
async function refreshFocusStates() {
  if (!graph) {
    return
  }
  if (multiSelectMode.value && multiSelectNames.value.size) {
    await applyStationFocus([...multiSelectNames.value][0])
    return
  }
  if (selectedName.value) {
    await applyStationFocus(selectedName.value)
    return
  }
  await applyGroupOnlyStates()
}

async function markSelectionAsGroup() {
  if (!hasActiveSelection.value) {
    return
  }
  const focusNames = new Set(activeSelectionNames.value)
  const isMulti = multiSelectMode.value && multiSelectNames.value.size > 0
  const snapshot = captureSelectionSnapshot(focusNames, isMulti)
  if (!snapshot.selected.length) {
    return
  }
  groupSerial += 1
  const colorIndex = (groupSerial - 1) % GROUP_COLORS.length
  const group = {
    id: `group-${groupSerial}`,
    name: `组${nextGroupNumber}`,
    enabled: true,
    order: ++groupActivationOrder,
    colorIndex,
    color: GROUP_COLORS[colorIndex],
    ...snapshot
  }
  nextGroupNumber += 1
  markedGroups.value = [...markedGroups.value, group]
  await refreshFocusStates()
}

async function toggleGroup(group) {
  group.enabled = !group.enabled
  if (group.enabled) {
    // 重新打开时置顶：此时它与别的组重叠，以这个组保存的状态/颜色为准
    group.order = ++groupActivationOrder
  }
  await refreshFocusStates()
}

const groupNameInput = ref(null)

async function startGroupRename(group) {
  editingGroupId.value = group.id
  groupNameDraft.value = group.name
  await nextTick()
  // v-for 内的模板 ref 是数组：取第一个输入框聚焦
  const input = Array.isArray(groupNameInput.value)
    ? groupNameInput.value[0]
    : groupNameInput.value
  input?.focus()
  input?.select()
}

function commitGroupRename() {
  const group = markedGroups.value.find((item) => item.id === editingGroupId.value)
  const name = groupNameDraft.value.trim()
  if (group && name) {
    group.name = name
  }
  editingGroupId.value = ''
  groupNameDraft.value = ''
}

function cancelGroupRename() {
  editingGroupId.value = ''
  groupNameDraft.value = ''
}

function handleGroupRenameKeydown(event) {
  if (event.key === 'Enter') {
    event.preventDefault()
    event.currentTarget.blur()
  } else if (event.key === 'Escape') {
    event.preventDefault()
    cancelGroupRename()
  }
}

async function deleteGroup(groupId) {
  markedGroups.value = markedGroups.value.filter((group) => group.id !== groupId)
  if (editingGroupId.value === groupId) {
    cancelGroupRename()
  }
  // 组都删完了，「隐藏」失去意义，避免留下无法关闭的全灰画布
  if (!markedGroups.value.length) {
    hideUninvolved.value = false
  }
  await refreshFocusStates()
}

// 切换多选模式：进入时以当前选中站为起点；退出时恢复单选聚焦
async function toggleMultiSelect() {
  multiSelectMode.value = !multiSelectMode.value
  if (multiSelectMode.value) {
    multiSelectNames.value = selectedName.value
      ? new Set([selectedName.value])
      : new Set()
    if (multiSelectNames.value.size && graph) {
      await applyStationFocus(selectedName.value)
    }
  } else {
    multiSelectNames.value = new Set()
    if (selectedName.value && graph) {
      await applyStationFocus(selectedName.value)
    }
  }
}

async function commitElementStates(states) {
  const revision = ++stateRevision
  const targetGraph = graph
  stateUpdateChain = stateUpdateChain
    .then(() => {
      if (revision !== stateRevision || !targetGraph || graph !== targetGraph) {
        return
      }
      return targetGraph.setElementState(states, false)
    })
    .catch(() => {})
  await stateUpdateChain
}

async function searchStation() {
  const term = searchTerm.value.trim()
  if (!term) {
    return
  }
  searchError.value = ''
  const candidates = graphNodes.value.some((node) => node.name === term)
    ? graphNodes.value
    : allNodes.value
  const exact = candidates.find((node) => node.name === term)
  const partial = candidates.find((node) => node.name.includes(term))
  const match = exact || partial
  if (!match) {
    // 搜索无结果只提示在搜索框旁边，不覆盖画布，也不提供「重试重查」按钮
    searchError.value = `未找到“${term}”`
    return
  }
  let needsRender = false
  // 目标站被电压筛选挡住时，先切回「全部」再定位
  if (!matchesVoltageFilter(match)) {
    voltageFilter.value = 'all'
    needsRender = true
  }
  const voltage = getNominalVoltage(match.voltageKv)
  if (hiddenVoltages.value.has(voltage)) {
    const next = new Set(hiddenVoltages.value)
    next.delete(voltage)
    hiddenVoltages.value = next
    needsRender = true
  }
  if (!componentAnalysis.value.mainNames.has(match.name) && !showDetachedGroups.value) {
    showDetachedGroups.value = true
    needsRender = true
  }
  if (needsRender) {
    await applyFilterChange()
  }
  await revealLeafForStation(match.name)
  await selectStation(match.name, true)
}

async function toggleVoltage(voltage) {
  const next = new Set(hiddenVoltages.value)
  if (next.has(voltage)) {
    next.delete(voltage)
  } else {
    next.add(voltage)
  }
  hiddenVoltages.value = next
  selectedName.value = ''
  focusedStationName = ''
  multiSelectNames.value = new Set()
  await applyFilterChange()
}

async function toggleDetachedGroups() {
  showDetachedGroups.value = !showDetachedGroups.value
  selectedName.value = ''
  focusedStationName = ''
  multiSelectNames.value = new Set()
  await applyFilterChange()
}

function openStationPage() {
  if (!selectedStation.value) {
    return
  }
  const stationName = selectedStation.value.name
  const station = nodeByName.value.get(stationName)
  router.push({
    path: '/topology/station',
    query: {
      station: stationName,
      ...(station?.id ? { stationId: station.id } : {})
    }
  })
}

function openStationDiagramPage() {
  const stationName = selectedStation.value?.name
  const station = nodeByName.value.get(stationName) || selectedStation.value
  if (!station?.id) {
    return
  }
  router.push({
    path: '/station',
    query: { stationName: stationName, stationId: station.id }
  })
}

async function fitGraph() {
  await resetGraphViewport(graph)
}

function zoomGraph(ratio) {
  graph?.zoomBy(ratio)
}

async function resetGraphViewport(activeGraph = graph) {
  if (!activeGraph || activeGraph.destroyed || graph !== activeGraph) {
    return
  }
  await activeGraph.zoomTo(1, false)
  await activeGraph.translateTo([0, 0], false)
  await activeGraph.fitView({ when: 'always', direction: 'both' }, false)
}

function viewportLayoutKey(width, height) {
  return `${Math.round(width / 8)}x${Math.round(height / 8)}`
}

function scheduleCanvasRelayout() {
  if (!graph || !graphData.value || loading.value) {
    return
  }
  const width = Math.max(containerRef.value?.clientWidth || 0, 320)
  const height = Math.max(containerRef.value?.clientHeight || 0, 440)
  const nextKey = viewportLayoutKey(width, height)
  if (nextKey === canvasLayoutKey) {
    return
  }
  clearTimeout(canvasRelayoutTimer)
  canvasRelayoutTimer = window.setTimeout(() => {
    canvasRelayoutTimer = 0
    if (!graph || !graphData.value || loading.value) {
      return
    }
    applyFilterChange()
  }, 180)
}

async function keepGraphInViewport(activeGraph) {
  if (
    !activeGraph
    || activeGraph.destroyed
    || graph !== activeGraph
    || viewportClampGraph === activeGraph
  ) {
    return
  }
  const [viewportWidth, viewportHeight] = activeGraph.getSize()
  const bounds = activeGraph.getCanvas().getBounds()
  const margin = 10
  if (!bounds) {
    return
  }

  const [left, top] = activeGraph.getViewportByCanvas(bounds.min)
  const [right, bottom] = activeGraph.getViewportByCanvas(bounds.max)
  const contentWidth = right - left
  const contentHeight = bottom - top
  let translateX = 0
  let translateY = 0

  if (contentWidth <= viewportWidth - margin * 2) {
    if (left < margin) {
      translateX += margin - left
    } else if (right > viewportWidth - margin) {
      translateX -= right - (viewportWidth - margin)
    }
  }
  if (contentHeight <= viewportHeight - margin * 2) {
    if (top < margin) {
      translateY += margin - top
    } else if (bottom > viewportHeight - margin) {
      translateY -= bottom - (viewportHeight - margin)
    }
  }

  if (!translateX && !translateY) {
    return
  }
  viewportClampGraph = activeGraph
  try {
    if (!activeGraph.destroyed && graph === activeGraph) {
      await activeGraph.translateBy([translateX, translateY], false)
    }
  } catch {
    // A pending viewport update can be superseded by a filter change.
  } finally {
    if (viewportClampGraph === activeGraph) {
      viewportClampGraph = null
    }
  }
}

function clearSearchError() {
  if (searchError.value) {
    searchError.value = ''
  }
}

// getElementPosition 的返回值在不同版本里是 [x, y, z] 元组或 Point 对象，两种都兼容
function readPointValue(point, axis) {
  return Array.isArray(point) ? point[axis === 'x' ? 0 : 1] : point[axis]
}

// 缩放样式同步：用 rAF 合并同一帧内的多次 transform 事件
function scheduleZoomStyleRefresh(activeGraph) {
  if (zoomSyncFrame) {
    return
  }
  zoomSyncFrame = requestAnimationFrame(() => {
    zoomSyncFrame = 0
    refreshNodeLabels(activeGraph)
  })
}

// 边样式的唯一出口：缩放锁定后按基础线宽重新展开
function applyEdgeStyleData(activeGraph) {
  if (!activeGraph || activeGraph.destroyed || graph !== activeGraph || baseEdgeData.length === 0) {
    return false
  }
  const zoom = typeof activeGraph.getZoom === 'function' ? activeGraph.getZoom() : 1
  const sizeFactor = getZoomSizeFactor(zoom)
  const signature = sizeFactor.toFixed(3)
  if (signature === lastEdgeStyleSignature) {
    return false
  }
  lastEdgeStyleSignature = signature
  activeGraph.updateEdgeData(baseEdgeData.map((datum) => ({
    id: datum.id,
    style: {
      ...datum.style,
      lineWidth: (Number(datum.style?.lineWidth) || 1) * sizeFactor
    }
  })))
  return true
}

// 按当前缩放重建名称显隐与元素尺寸。名称数量由画布面积预算决定，
// 超过 140% 后站名/站点/线路按 1.4/zoom 反向补偿。
function refreshNodeLabels(activeGraph, { force = false } = {}) {
  if (!activeGraph || activeGraph.destroyed || baseNodeData.length === 0) {
    return
  }
  const zoom = typeof activeGraph.getZoom === 'function' ? activeGraph.getZoom() : 1
  const sizeFactor = getZoomSizeFactor(zoom)
  const mode = layoutOptions.value.weightMode
  const [graphWidth, graphHeight] = activeGraph.getSize()
  const labelBudget = getLabelCandidateBudget(
    graphWidth,
    graphHeight,
    zoom,
    baseNodeData.length
  )
  // 档位、尺寸系数、强制名单都没变时不必整图重刷
  const signature = [
    labelBudget,
    sizeFactor.toFixed(3),
    mode,
    [...forcedLabelNames].sort().join('\u0001'),
    graphWidth,
    graphHeight
  ].join('|')
  if (!force && signature === lastLabelSignature) {
    return
  }
  lastLabelSignature = signature

  const labelNodes = []
  const labelPositions = new Map()
  baseNodeData.forEach((datum) => {
    const node = displayNodeByName.value.get(datum.id)
    if (!node) {
      return
    }
    labelNodes.push(node)
    const viewportPoint = activeGraph.getViewportByCanvas([
      Number(datum.style?.x) || 0,
      Number(datum.style?.y) || 0
    ])
    labelPositions.set(datum.id, {
      x: readPointValue(viewportPoint, 'x'),
      y: readPointValue(viewportPoint, 'y')
    })
  })
  const labelPlan = buildLabelPlan(
    labelNodes,
    labelPositions,
    graphWidth,
    graphHeight,
    {
      zoom,
      mode,
      forcedNames: forcedLabelNames,
      edges: edges.value
    }
  )

  const updates = []
  baseNodeData.forEach((datum) => {
    const node = displayNodeByName.value.get(datum.id)
    const labelDecision = labelPlan.get(datum.id)
    const showLabel = Boolean(labelDecision?.visible)
    const rawSize = datum.data?.size ?? displayNodeSize(node || {})
    const baseSize = Number(rawSize) || displayNodeSize(node || {})
    const scaledSize = Array.isArray(baseSize)
      ? baseSize.map((value) => value * sizeFactor)
      : baseSize * sizeFactor
    const fontSize = labelFontSizeForNode(node || {}, mode)
    const labelPlacement = labelDecision?.placement || datum.style.labelPlacement
    const sharesHorizontalOffset = ['left', 'right'].includes(labelPlacement)
    const sharesVerticalOffset = ['top', 'bottom'].includes(labelPlacement)
    updates.push({
      id: datum.id,
      style: {
        ...datum.style,
        size: scaledSize,
        label: showLabel,
        labelText: showLabel ? nodeLabelText(node || { name: datum.id }) : '',
        labelPlacement,
        labelFontSize: fontSize * sizeFactor,
        labelLineWidth: 2.4 * sizeFactor,
        labelOffsetX: sharesHorizontalOffset ? LABEL_NODE_OFFSET * sizeFactor : 0,
        labelOffsetY: sharesVerticalOffset ? LABEL_NODE_OFFSET * sizeFactor : 0
      }
    })
  })
  activeGraph.updateNodeData(updates)

  // 线宽同样在 140% 以上锁定，避免放大后线条越来越粗
  applyEdgeStyleData(activeGraph)
  return activeGraph.draw()
}

// 把节点当前坐标写回基础数据，保证后续样式刷新不会把拖过的节点弹回原位
function syncNodePosition(name, x, y) {
  const datum = baseNodeData.find((item) => item.id === name)
  if (datum) {
    datum.style = { ...datum.style, x, y }
  }
}

// 电压筛选/图例开关变化后按当前子集重算布局
async function applyFilterChange() {
  const revision = ++loadRevision
  await nextTick()
  await waitForCanvasLayout()
  await renderGraph(revision)
  if (revision !== loadRevision) {
    return
  }
  await restoreSelectionAfterRerender()
}

async function restoreSelectionAfterRerender() {
  // 多选：先把已不存在的站名剔掉，仍选中就整体恢复
  if (multiSelectMode.value && multiSelectNames.value.size) {
    const remaining = new Set(
      [...multiSelectNames.value].filter((name) => Boolean(findSelectableNode(name)))
    )
    multiSelectNames.value = remaining
    if (remaining.size) {
      selectedName.value = [...remaining][0]
      focusedStationName = selectedName.value
      await applyStationFocus(selectedName.value)
      return
    }
  }
  if (selectedName.value && findSelectableNode(selectedName.value)) {
    focusedStationName = selectedName.value
    await applyStationFocus(selectedName.value)
    return
  }
  selectedName.value = ''
  focusedStationName = ''
  await applyGroupOnlyStates()
}

async function handleNeighborClick(station) {
  await selectStation(station.name, true)
}

function waitForCanvasLayout() {
  return new Promise((resolve) => {
    requestAnimationFrame(() => {
      requestAnimationFrame(resolve)
    })
  })
}

function handleKeydown(event) {
  if (event.key === 'Escape' && (selectedName.value || focusedStationName)) {
    clearStationFocus()
  }
}

// 空白处点击清除选中：在 pointerup 时判定，不再依赖浏览器补发的 click。
// 拖动画布（哪怕松手后浏览器仍补发 click）只要按下的位移超过阈值就一律忽略，
// 避免平移画布把单选/多选状态清掉。
const CANVAS_CLICK_TOLERANCE = 6
let canvasPointer = null

function handleWindowPointerDown(event) {
  if (event.button !== 0 || !containerRef.value?.contains(event.target)) {
    canvasPointer = null
    return
  }
  canvasPointer = { x: event.clientX, y: event.clientY, moved: false }
}

function handleWindowPointerMove(event) {
  if (!canvasPointer || canvasPointer.moved) {
    return
  }
  if (
    Math.hypot(event.clientX - canvasPointer.x, event.clientY - canvasPointer.y)
    > CANVAS_CLICK_TOLERANCE
  ) {
    canvasPointer.moved = true
  }
}

function handleWindowPointerUp(event) {
  const pointer = canvasPointer
  canvasPointer = null
  if (!pointer || pointer.moved || event.button !== 0) {
    return
  }
  // 只处理在画布内按下并松开的单击；点在站点上由 node:click 处理
  if (!containerRef.value?.contains(event.target)) {
    return
  }
  const nearest = nearestStation(event)
  if (nearest.distance <= nearest.radius) {
    return
  }
  clearStationFocus()
}

function handleWindowPointerCancel() {
  canvasPointer = null
}

function nearestStation(event) {
  if (!graph) {
    return { name: '', distance: Number.POSITIVE_INFINITY, radius: 0 }
  }
  let nearest = { name: '', distance: Number.POSITIVE_INFINITY, radius: 0 }
  // 140% 以上节点屏幕尺寸已锁定，命中半径按锁定后的实际观感计算
  const zoom = typeof graph.getZoom === 'function' ? graph.getZoom() : 1
  const visualScale = Math.max(0.01, Math.min(zoom, ZOOM_LOCK_THRESHOLD))
  nodes.value.forEach((node) => {
    const canvasPoint = graph.getElementPosition(node.name)
    const [clientX, clientY] = graph.getClientByCanvas(canvasPoint)
    const size = displayNodeSize(node)
    const hitRadius = size * visualScale / 2 + 9
    const distance = Math.hypot(event.clientX - clientX, event.clientY - clientY)
    if (distance < nearest.distance) {
      nearest = { name: node.name, distance, radius: hitRadius }
    }
  })
  return nearest
}

// 同步清提示：输入一变就清，避免和 searchStation 同一轮里设置的
// 「未找到」提示被稍后才 flush 的 watcher 误清掉
watch(searchTerm, clearSearchError, { flush: 'sync' })

onMounted(() => {
  window.addEventListener('keydown', handleKeydown)
  window.addEventListener('pointerdown', handleWindowPointerDown, true)
  window.addEventListener('pointermove', handleWindowPointerMove, true)
  window.addEventListener('pointerup', handleWindowPointerUp, true)
  window.addEventListener('pointercancel', handleWindowPointerCancel, true)
  if (typeof ResizeObserver !== 'undefined' && containerRef.value) {
    canvasResizeObserver = new ResizeObserver(scheduleCanvasRelayout)
    canvasResizeObserver.observe(containerRef.value)
  }
  loadGraph()
})

onBeforeUnmount(() => {
  loadRevision += 1
  terminateTopologyLayoutWorker()
  requestController?.abort()
  if (zoomSyncFrame) {
    cancelAnimationFrame(zoomSyncFrame)
    zoomSyncFrame = 0
  }
  canvasResizeObserver?.disconnect()
  canvasResizeObserver = null
  clearTimeout(canvasRelayoutTimer)
  canvasRelayoutTimer = 0
  window.removeEventListener('keydown', handleKeydown)
  window.removeEventListener('pointerdown', handleWindowPointerDown, true)
  window.removeEventListener('pointermove', handleWindowPointerMove, true)
  window.removeEventListener('pointerup', handleWindowPointerUp, true)
  window.removeEventListener('pointercancel', handleWindowPointerCancel, true)
  if (graph) {
    destroyGraphInstance(graph)
    graph = null
  }
})
</script>

<template>
  <div class="pt-page topology-page">
    <div class="pt-card pt-corner acc-cyan pt-fill topology-shell">
      <i class="c1"></i><i class="c2"></i>
      <div class="topology-heading">
        <div class="pt-card-title">
          全网拓扑
        </div>
        <div class="header-meta">
        <span class="live-state">
          <i></i>
          {{ dataTimestamp ? `${dataTimestamp} 更新` : '等待数据' }}
        </span>
        <button type="button" class="refresh-button" title="刷新数据" @click="loadGraph(true)">
          <el-icon><Refresh /></el-icon>
          <span>刷新</span>
        </button>
        </div>
      </div>

    <section class="control-band">
      <div class="page-heading">
        <p>
          {{ visibleStationCount }} 座变电站，{{ graphEdges.length }} 组站间连接
          <span v-if="overviewMode"></span>
        </p>
      </div>

      <div class="controls">
        <div class="filter-selects">
          <select
            v-model="voltageFilter"
            class="filter-select voltage-filter-select"
            aria-label="电压等级"
            @change="applyFilterChange"
          >
            <option
              v-for="option in voltageFilterOptions"
              :key="String(option.value)"
              :value="option.value"
            >
              {{ option.label }}
            </option>
          </select>
        </div>

        <button
          type="button"
          class="filter-select multi-select-toggle"
          :class="{ active: multiSelectMode }"
          :aria-pressed="multiSelectMode"
          title="多选模式：可点击多个站，同时查看它们的全部连接关系"
          @click="toggleMultiSelect"
        >
          多选
        </button>

        <form class="station-search" @submit.prevent="searchStation">
          <Search aria-hidden="true" />
          <input
            v-model="searchTerm"
            aria-label="搜索"
            placeholder="搜索"
            autocomplete="off"
            :aria-invalid="Boolean(searchError)"
          />
          <button type="submit" title="定位变电站">
            <Location />
          </button>
          <span v-if="searchError" class="search-error" role="status">
            {{ searchError }}
          </span>
        </form>

        <div class="canvas-actions">
          <button type="button" title="放大" @click="zoomGraph(1.25)">
            <Plus />
          </button>
          <button type="button" title="缩小" @click="zoomGraph(0.8)">
            <Minus />
          </button>
          <button type="button" title="适应画布" @click="fitGraph">
            <Aim />
          </button>
        </div>
      </div>
    </section>

    <main class="workspace">
      <section class="canvas-panel">
        <div ref="containerRef" class="topology-canvas"></div>
        <button
          v-if="selectedStation"
          type="button"
          class="canvas-reset"
          @click="clearStationFocus"
        >
          <RefreshLeft />
          显示全部
        </button>
        <div v-if="loading" class="canvas-state">
          <span class="loading-line"></span>
          正在读取拓扑数据
        </div>
        <div v-else-if="error" class="canvas-state error-state">
          <span>{{ error }}</span>
          <button type="button" @click="loadGraph(true)">重试</button>
        </div>
        <div class="canvas-caption">
          <span>{{ qualityText }}</span>
          <span>站点总数 {{ filteredStationCount }} 座</span>
          <button
            v-if="componentAnalysis.smallCount"
            type="button"
            class="detached-toggle"
            :class="{ active: showDetachedGroups }"
            :aria-pressed="showDetachedGroups"
            @click="toggleDetachedGroups"
          >
            <Share />
            独立组 {{ componentAnalysis.smallCount }}
          </button>
          <span>孤立站 {{ stats.isolatedStationCount || 0 }}</span>
        </div>
      </section>

      <aside class="inspector" aria-live="polite">
        <section class="inspector-section station-section">
          <template v-if="selectedStation">
            <div class="station-heading">
              <div>
                <p class="small-label">当前变电站</p>
                <h2>{{ selectedStation.name }}</h2>
              </div>
              <button
                type="button"
                class="clear-selection"
                title="清除选择"
                @click="clearStationFocus"
              >
                <Close />
              </button>
            </div>
            <div
              class="voltage-token"
              :style="{
                color: getVoltageStyle(selectedStation.voltageKv).color,
                borderColor: getVoltageStyle(selectedStation.voltageKv).color
              }"
            >
              <span
                :style="{ background: getVoltageStyle(selectedStation.voltageKv).color }"
              ></span>
              {{ selectedStation.voltageCode }}
            </div>
            <dl class="station-summary">
              <div>
                <dt>电压等级</dt>
                <dd>{{ selectedStation.voltageCode }}</dd>
              </div>
              <div>
                <dt>连接变电站</dt>
                <dd>{{ selectedStation.degree }}</dd>
              </div>
            </dl>
            <div class="station-nav-actions">
              <button
                type="button"
                class="focus-page-button"
                title="查看该站的关系拓扑"
                @click="openStationPage"
              >
                <TopRight />
                单站拓扑
              </button>
              <button
                type="button"
                class="focus-page-button"
                title="查看该站的厂站接线图"
                @click="openStationDiagramPage"
              >
                <OfficeBuilding />
                厂站接线图
              </button>
            </div>
            <div class="neighbor-section">
              <div class="neighbor-heading">
                <h3>相连变电站</h3>
                <strong>{{ connectedStations.length }}</strong>
              </div>
              <div v-if="connectedStations.length" class="neighbor-list">
                <button
                  v-for="station in connectedStations"
                  :key="station.name"
                  type="button"
                  class="neighbor-row"
                  @click="handleNeighborClick(station)"
                >
                  <span
                    class="neighbor-dot"
                    :style="{ background: getVoltageStyle(station.voltageKv).color }"
                  ></span>
                  <span class="neighbor-name">{{ nodeDisplayName(station) }}</span>
                  <span class="neighbor-voltage">{{ station.voltageCode }}</span>
                  <ArrowRight aria-hidden="true" />
                </button>
              </div>
              <p v-else class="neighbor-empty">该站当前没有相连变电站</p>
            </div>
          </template>
          <div v-else class="empty-selection">
            <Location />
            <p>选择变电站查看相连站点</p>
          </div>
        </section>

        <section class="inspector-section legend-section">
          <h2>电压等级</h2>
          <div class="voltage-legend">
            <label
              v-for="item in voltageSummary"
              :key="item.voltage"
              class="legend-row"
              :class="{ inactive: hiddenVoltages.has(item.voltage) }"
            >
              <input
                class="legend-checkbox"
                type="checkbox"
                :checked="!hiddenVoltages.has(item.voltage)"
                @change="toggleVoltage(item.voltage)"
              />
              <span class="legend-dot" :style="{ background: item.color }"></span>
              <span>{{ item.voltage }}kV</span>
              <strong>{{ item.count }}</strong>
            </label>
          </div>
        </section>

        <section class="inspector-section data-section">
          <h2>数据校验</h2>
          <dl>
            <div>
              <dt>源站点</dt>
              <dd>{{ stats.rawStationCount || 0 }}</dd>
            </div>
            <div>
              <dt>当前阈值</dt>
              <dd>{{ filteredStationCount }}</dd>
            </div>
            <div>
              <dt>有连接站</dt>
              <dd>{{ allNodes.length }}</dd>
            </div>
            <div>
              <dt>孤立站</dt>
              <dd>{{ stats.isolatedStationCount || 0 }}</dd>
            </div>
            <div>
              <dt>源关系</dt>
              <dd>{{ stats.rawConnectionCount || 0 }}</dd>
            </div>
            <div>
              <dt>合并线路记录</dt>
              <dd>{{ (stats.duplicateConnectionCount || 0) + (stats.duplicateStationCount || 0) }}</dd>
            </div>
            <div>
              <dt>筛选关系</dt>
              <dd>{{ stats.filteredConnectionCount || 0 }}</dd>
            </div>
          </dl>
        </section>
      </aside>
    </main>
    </div>
  </div>
</template>

<style scoped>
.topology-page {
  --topo-panel: rgba(7, 20, 44, .72);
  --topo-panel-solid: #091a34;
  --topo-border: rgba(0, 212, 255, .2);
  --topo-border-strong: rgba(0, 212, 255, .48);
  --topo-accent: #00d4ff;
  --topo-text: #dcecff;
  --topo-muted: #8fa8c9;
  --topo-danger: #ff4d5e;
}

.topology-shell {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  padding: 14px 16px 12px;
}

.topology-shell:hover {
  transform: none;
}

.topology-heading {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  flex: none;
}

.topology-heading .pt-card-title {
  margin-bottom: 9px;
}

.t-sub {
  color: var(--topo-muted);
  font-size: 11px;
  font-style: normal;
  font-weight: normal;
  margin-left: 8px;
}

.header-meta {
  display: flex;
  align-items: center;
  gap: 9px;
  flex: none;
}

.live-state {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  color: var(--topo-muted);
  font: 10px Consolas, "Microsoft YaHei", sans-serif;
  white-space: nowrap;
}

.live-state i {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #00ff9d;
  box-shadow: 0 0 8px rgba(0, 255, 157, .8);
}

.refresh-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  min-height: 26px;
  padding: 0 9px;
  border: 1px solid var(--topo-border);
  border-radius: 3px;
  color: var(--topo-accent);
  background: rgba(0, 212, 255, .06);
  font-size: 11px;
  cursor: pointer;
}

.refresh-button:hover,
.refresh-button:focus-visible {
  border-color: var(--topo-border-strong);
  background: rgba(0, 212, 255, .14);
  color: #eaf6ff;
  outline: none;
}

.control-band {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px 16px;
  flex: none;
  margin-bottom: 9px;
  padding: 8px 10px;
  border: 1px solid rgba(0, 212, 255, .14);
  border-radius: 4px;
  background: rgba(3, 12, 30, .34);
}

.page-heading {
  min-width: 168px;
  padding-top: 7px;
}

.page-heading p {
  margin: 0;
  color: var(--topo-muted);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  line-height: 1.5;
}

.controls {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 5px;
  flex: 1;
  flex-wrap: wrap;
  min-width: 0;
}

.filter-selects {
  display: inline-flex;
  gap: 4px;
  min-width: 0;
}

.filter-select,
.group-name-input {
  height: 28px;
  padding: 0 7px;
  color: var(--topo-text);
  background: rgba(8, 20, 42, .84);
  border: 1px solid rgba(0, 212, 255, .22);
  border-radius: 3px;
  font-size: 11px;
  outline: none;
}

.filter-select {
  max-width: 124px;
  cursor: pointer;
}

.voltage-filter-select {
  max-width: 116px;
}

.filter-select:hover,
.filter-select:focus,
.group-name-input:focus {
  border-color: var(--topo-border-strong);
  box-shadow: 0 0 0 2px rgba(0, 212, 255, .08);
}

.multi-select-toggle {
  min-height: 28px;
  padding: 0 8px;
  color: var(--topo-muted);
  background: rgba(8, 20, 42, .84);
  border: 1px solid rgba(0, 212, 255, .22);
  border-radius: 3px;
  font-size: 11px;
  white-space: nowrap;
  cursor: pointer;
}

.multi-select-toggle:hover,
.multi-select-toggle.active,
.sql-toggle.active {
  color: var(--topo-accent);
  border-color: var(--topo-border-strong);
  background: rgba(0, 212, 255, .13);
}

.multi-select-toggle:disabled {
  opacity: .35;
  cursor: default;
}

.station-search {
  position: relative;
  display: flex;
  align-items: center;
  width: 154px;
  height: 28px;
  padding-left: 8px;
  border: 1px solid rgba(0, 212, 255, .22);
  border-radius: 3px;
  color: var(--topo-muted);
  background: rgba(8, 20, 42, .84);
}

.station-search:focus-within {
  border-color: var(--topo-border-strong);
  box-shadow: 0 0 0 2px rgba(0, 212, 255, .08);
}

.station-search > svg {
  width: 13px;
  height: 13px;
  flex: none;
}

.station-search input {
  min-width: 0;
  flex: 1;
  height: 100%;
  padding: 0 6px;
  color: var(--topo-text);
  background: transparent;
  border: 0;
  outline: none;
  font-size: 11px;
}

.station-search input::placeholder {
  color: rgba(143, 168, 201, .55);
}

.station-search button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  padding: 0;
  color: var(--topo-muted);
  background: transparent;
  border: 0;
  cursor: pointer;
}

.station-search button:hover {
  color: var(--topo-accent);
}

.search-error {
  position: absolute;
  top: calc(100% + 5px);
  right: 0;
  z-index: 30;
  max-width: 260px;
  padding: 5px 8px;
  overflow: hidden;
  border: 1px solid rgba(255, 77, 94, .45);
  border-radius: 3px;
  color: #ffb3ba;
  background: rgba(48, 12, 24, .96);
  box-shadow: 0 8px 20px rgba(0, 0, 0, .3);
  font-size: 11px;
  white-space: nowrap;
  text-overflow: ellipsis;
  pointer-events: none;
}

.canvas-actions {
  display: flex;
  gap: 3px;
  margin-left: auto;
}

.canvas-actions button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  padding: 0;
  color: var(--topo-muted);
  background: rgba(8, 20, 42, .84);
  border: 1px solid rgba(0, 212, 255, .18);
  border-radius: 3px;
  cursor: pointer;
}

.canvas-actions button:hover {
  color: var(--topo-accent);
  border-color: var(--topo-border-strong);
  background: rgba(0, 212, 255, .11);
}

.sql-panel {
  flex: none;
  margin-bottom: 9px;
  padding: 10px;
  border: 1px solid rgba(0, 212, 255, .2);
  border-radius: 4px;
  background: rgba(5, 16, 36, .86);
}

.sql-form {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.sql-form-heading {
  display: flex;
  align-items: baseline;
  gap: 12px;
  flex-wrap: wrap;
}

.sql-form-heading h2 {
  margin: 0;
  color: #eaf6ff;
  font-size: 12px;
  font-weight: 600;
}

.sql-form-heading p {
  margin: 0;
  color: var(--topo-muted);
  font-size: 10px;
}

.sql-editor {
  width: 100%;
  min-height: 104px;
  max-height: 180px;
  padding: 8px 10px;
  resize: vertical;
  color: #cfe9ff;
  background: rgba(2, 8, 24, .82);
  border: 1px solid rgba(0, 212, 255, .22);
  border-radius: 3px;
  font: 11px/1.6 Consolas, "Courier New", monospace;
  outline: none;
}

.sql-editor:focus {
  border-color: var(--topo-border-strong);
  box-shadow: 0 0 0 2px rgba(0, 212, 255, .07);
}

.sql-editor::placeholder {
  color: rgba(143, 168, 201, .5);
}

.sql-form-actions {
  display: flex;
  justify-content: flex-end;
}

.sql-run-button {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-height: 28px;
  padding: 0 11px;
  border: 1px solid var(--topo-border-strong);
  border-radius: 3px;
  color: #eaf6ff;
  background: rgba(0, 212, 255, .14);
  font-size: 11px;
  cursor: pointer;
}

.sql-run-button:hover:not(:disabled) {
  background: rgba(0, 212, 255, .23);
}

.sql-run-button:disabled {
  opacity: .5;
  cursor: default;
}

.workspace {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 280px;
  flex: 1 1 0;
  min-height: 0;
  overflow: hidden;
  border: 1px solid rgba(0, 212, 255, .16);
  border-radius: 4px;
}

.canvas-panel {
  position: relative;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  background:
    radial-gradient(circle at 50% 45%, rgba(0, 212, 255, .055), transparent 36%),
    linear-gradient(rgba(0, 212, 255, .028) 1px, transparent 1px),
    linear-gradient(90deg, rgba(0, 212, 255, .028) 1px, transparent 1px),
    rgba(2, 8, 24, .38);
  background-size: auto, 34px 34px, 34px 34px, auto;
}

.topology-canvas {
  position: absolute;
  inset: 0;
  overflow: hidden;
}

.canvas-state {
  position: absolute;
  top: 14px;
  left: 14px;
  z-index: 3;
  display: inline-flex;
  align-items: center;
  gap: 9px;
  max-width: calc(100% - 28px);
  padding: 7px 10px;
  border: 1px solid rgba(0, 212, 255, .22);
  border-radius: 3px;
  color: var(--topo-muted);
  background: rgba(5, 16, 36, .92);
  font-size: 11px;
}

.error-state {
  color: #ffb3ba;
  border-color: rgba(255, 77, 94, .42);
}

.error-state button {
  padding: 0;
  border: 0;
  color: inherit;
  background: transparent;
  text-decoration: underline;
  cursor: pointer;
}

.loading-line {
  width: 24px;
  height: 2px;
  background: var(--topo-accent);
  box-shadow: 0 0 8px var(--topo-accent);
  transform-origin: left;
  animation: loading-pulse 1.1s ease-in-out infinite alternate;
}

@keyframes loading-pulse {
  from { transform: scaleX(.35); opacity: .45; }
  to { transform: scaleX(1); opacity: 1; }
}

.canvas-reset,
.group-mark-button {
  position: absolute;
  z-index: 4;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 28px;
  padding: 0 9px;
  border: 1px solid rgba(0, 212, 255, .26);
  border-radius: 3px;
  color: #cfe8ff;
  background: rgba(5, 16, 36, .92);
  font-size: 11px;
  cursor: pointer;
  backdrop-filter: blur(6px);
}

.canvas-reset {
  top: 14px;
  right: 14px;
}

.canvas-reset:hover,
.group-mark-button:hover {
  color: var(--topo-accent);
  border-color: var(--topo-border-strong);
}

.group-panel {
  position: absolute;
  top: 14px;
  left: 14px;
  z-index: 5;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 6px;
  max-width: calc(100% - 28px);
}

.group-mark-button {
  position: static;
}

.group-list {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 4px;
}

.group-row,
.group-hide-row {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 4px 6px;
  border: 1px solid rgba(0, 212, 255, .16);
  border-radius: 3px;
  background: rgba(5, 16, 36, .92);
  box-shadow: 0 4px 14px rgba(0, 0, 0, .28);
  backdrop-filter: blur(6px);
}

.group-row.enabled,
.group-hide-row.enabled {
  border-color: color-mix(in srgb, var(--group-color, var(--topo-accent)) 52%, transparent);
  background: rgba(7, 24, 46, .95);
}

.group-switch {
  padding: 0;
  border: 0;
  background: transparent;
  line-height: 0;
  cursor: pointer;
}

.group-switch-track {
  position: relative;
  display: inline-block;
  width: 28px;
  height: 16px;
  border-radius: 8px;
  background: #314966;
}

.group-switch-thumb {
  position: absolute;
  top: 2px;
  left: 2px;
  width: 12px;
  height: 12px;
  border-radius: 50%;
  background: #dcecff;
  transition: transform .16s ease;
}

.group-switch[aria-checked="true"] .group-switch-track {
  background: var(--group-color, var(--topo-accent));
}

.group-switch[aria-checked="true"] .group-switch-thumb {
  transform: translateX(12px);
}

.group-color-dot {
  width: 7px;
  height: 7px;
  flex: none;
  border-radius: 50%;
  background: var(--group-color, var(--topo-accent));
}

.group-name,
.group-hide-label {
  max-width: 138px;
  overflow: hidden;
  color: #dcecff;
  font-size: 10px;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.group-name-input {
  width: auto;
  min-width: 2ch;
  max-width: 138px;
  height: 22px;
  padding: 0 4px;
}

.group-row-actions {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin-left: 2px;
}

.group-icon-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  padding: 0;
  border: 0;
  border-radius: 2px;
  color: var(--topo-muted);
  background: transparent;
  cursor: pointer;
}

.group-icon-button:hover {
  color: var(--topo-accent);
  background: rgba(0, 212, 255, .1);
}

.group-icon-button.danger:hover {
  color: #ffb3ba;
  background: rgba(255, 77, 94, .12);
}

.canvas-caption {
  position: absolute;
  right: 14px;
  bottom: 10px;
  z-index: 2;
  display: inline-flex;
  align-items: center;
  gap: 13px;
  padding: 5px 8px;
  border: 1px solid rgba(0, 212, 255, .14);
  border-radius: 3px;
  color: rgba(143, 168, 201, .82);
  background: rgba(5, 16, 36, .84);
  font: 10px Consolas, "Microsoft YaHei", sans-serif;
  pointer-events: none;
  backdrop-filter: blur(6px);
}

.detached-toggle {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 1px 5px;
  border: 1px solid rgba(0, 212, 255, .2);
  border-radius: 2px;
  color: var(--topo-muted);
  background: transparent;
  font-size: 9px;
  cursor: pointer;
  pointer-events: auto;
}

.detached-toggle:hover,
.detached-toggle.active {
  color: var(--topo-accent);
  border-color: var(--topo-border-strong);
}

.inspector {
  min-height: 0;
  overflow-y: auto;
  border-left: 1px solid rgba(0, 212, 255, .16);
  background: rgba(7, 20, 44, .56);
}

.inspector::-webkit-scrollbar {
  width: 4px;
}

.inspector::-webkit-scrollbar-thumb {
  border-radius: 2px;
  background: rgba(0, 212, 255, .26);
}

.inspector-section {
  padding: 14px;
  border-bottom: 1px solid rgba(0, 212, 255, .12);
}

.inspector-section:last-child {
  border-bottom: 0;
}

.inspector-section h2 {
  margin: 0;
  color: #dcecff;
  font-size: 11px;
  font-weight: 600;
}

.legend-section h2,
.data-section h2 {
  color: var(--topo-muted);
}

.small-label {
  margin: 0 0 4px;
  color: var(--topo-accent);
  font-size: 9px;
}

.station-heading {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
}

.station-section h2 {
  margin: 0;
  overflow-wrap: anywhere;
  color: #eaf6ff;
  font-size: 16px;
  line-height: 1.4;
}

.clear-selection {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 25px;
  height: 25px;
  flex: none;
  padding: 0;
  border: 1px solid rgba(0, 212, 255, .2);
  border-radius: 3px;
  color: var(--topo-muted);
  background: transparent;
  cursor: pointer;
}

.clear-selection:hover {
  color: var(--topo-accent);
  border-color: var(--topo-border-strong);
}

.voltage-token {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 22px;
  margin-top: 10px;
  padding: 2px 7px;
  border: 1px solid currentColor;
  border-radius: 3px;
  background: rgba(2, 8, 24, .42);
  font: 10px Consolas, monospace;
}

.voltage-token span {
  width: 6px;
  height: 6px;
  border-radius: 50%;
}

.station-summary,
.data-section dl {
  display: grid;
  gap: 7px;
  margin: 13px 0 0;
}

.station-summary div,
.data-section dl div {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
}

.topology-shell dt {
  color: var(--topo-muted);
  font-size: 10px;
}

.topology-shell dd {
  margin: 0;
  color: #dcecff;
  font: 600 11px Consolas, monospace;
  font-variant-numeric: tabular-nums;
}

.station-nav-actions {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px;
  margin-top: 11px;
}

.focus-page-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  width: 100%;
  min-height: 34px;
  padding: 0 7px;
  border: 1px solid rgba(0, 212, 255, .26);
  border-radius: 3px;
  color: var(--topo-accent);
  background: rgba(0, 212, 255, .07);
  font-size: 10px;
  white-space: nowrap;
  cursor: pointer;
}

.focus-page-button:hover {
  border-color: var(--topo-border-strong);
  background: rgba(0, 212, 255, .14);
}

.neighbor-section {
  margin-top: 13px;
  padding-top: 12px;
  border-top: 1px solid rgba(0, 212, 255, .12);
}

.neighbor-heading {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 7px;
}

.neighbor-heading h3 {
  margin: 0;
  color: var(--topo-muted);
  font-size: 10px;
  font-weight: 600;
}

.neighbor-heading strong {
  color: var(--topo-accent);
  font: 10px Consolas, monospace;
}

.neighbor-list {
  display: grid;
  grid-template-columns: 1fr;
  gap: 2px;
}

.neighbor-row {
  display: grid;
  grid-template-columns: 7px minmax(0, 1fr) auto 12px;
  align-items: center;
  gap: 6px;
  min-height: 30px;
  padding: 4px 5px;
  border: 1px solid transparent;
  border-radius: 3px;
  color: #c7dcf4;
  background: rgba(0, 212, 255, .02);
  text-align: left;
  cursor: pointer;
}

.neighbor-row:hover {
  color: #eaf6ff;
  border-color: rgba(0, 212, 255, .2);
  background: rgba(0, 212, 255, .07);
}

.neighbor-row > svg {
  width: 11px;
  opacity: 0;
  transition: opacity .16s;
}

.neighbor-row:hover > svg,
.neighbor-row:focus-visible > svg {
  opacity: 1;
}

.neighbor-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
}

.neighbor-name {
  overflow: hidden;
  font-size: 10px;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.neighbor-voltage {
  color: var(--topo-muted);
  font: 9px Consolas, monospace;
}

.neighbor-empty,
.empty-selection p {
  margin: 0;
  color: var(--topo-muted);
  font-size: 10px;
  line-height: 1.6;
}

.empty-selection {
  display: flex;
  align-items: flex-start;
  gap: 7px;
  min-height: 56px;
  color: var(--topo-muted);
}

.empty-selection > svg {
  width: 16px;
  height: 16px;
  flex: none;
}

.voltage-legend {
  display: grid;
  gap: 5px;
  margin-top: 10px;
}

.legend-row {
  display: grid;
  grid-template-columns: auto 7px minmax(0, 1fr) auto;
  align-items: center;
  gap: 7px;
  min-height: 24px;
  padding: 2px 4px;
  border-radius: 3px;
  color: var(--topo-muted);
  font-size: 10px;
  cursor: pointer;
}

.legend-row:hover {
  background: rgba(0, 212, 255, .06);
}

.legend-row.inactive {
  opacity: .32;
}

.legend-checkbox {
  width: 11px;
  height: 11px;
  margin: 0;
  accent-color: var(--topo-accent);
  cursor: pointer;
}

.legend-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
}

.legend-row strong {
  color: #dcecff;
  font: 10px Consolas, monospace;
}

.topology-page :deep(.tooltip) {
  padding: 0 !important;
  min-width: 0 !important;
  max-width: none !important;
  border: 0 !important;
  background: transparent !important;
  box-shadow: none !important;
}

:global(.topology-tooltip) {
  display: grid;
  gap: 3px;
  max-width: 260px;
  padding: 7px 9px;
  border: 1px solid rgba(0, 212, 255, .28);
  border-radius: 3px;
  color: var(--topo-muted);
  background: rgba(5, 16, 36, .97);
  box-shadow: 0 8px 24px rgba(0, 0, 0, .34), 0 0 14px rgba(0, 212, 255, .1);
  font-size: 10px;
  pointer-events: none;
}

:global(.topology-tooltip strong) {
  color: #eaf6ff;
  font-size: 11px;
  font-weight: 600;
}

@media (prefers-reduced-motion: reduce) {
  .loading-line {
    animation: none;
  }

  .neighbor-row > svg,
  .group-switch-thumb {
    transition: none;
  }
}

@media (max-width: 1260px) {
  .control-band {
    flex-direction: column;
  }

  .page-heading {
    padding-top: 0;
  }

  .controls {
    width: 100%;
    justify-content: flex-start;
  }

  .canvas-actions {
    margin-left: 0;
  }
}

@media (max-width: 1020px) {
  .workspace {
    grid-template-columns: minmax(0, 1fr) 238px;
  }

  .filter-select {
    max-width: 108px;
  }

  .station-search {
    width: 142px;
  }
}

@media (max-width: 860px) {
  .topology-page {
    overflow-y: auto;
  }

  .topology-shell {
    height: auto;
    min-height: 100%;
  }

  .workspace {
    grid-template-columns: 1fr;
    flex: none;
    overflow: visible;
  }

  .canvas-panel {
    min-height: 520px;
  }

  .inspector {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    border-top: 1px solid rgba(0, 212, 255, .14);
    border-left: 0;
  }

  .station-section {
    grid-column: 1 / -1;
  }

  .inspector-section:nth-child(2n) {
    border-right: 0;
  }

  .canvas-caption {
    left: 14px;
    right: auto;
  }
}

@media (max-width: 620px) {
  .topology-shell {
    padding: 12px;
  }

  .topology-heading {
    align-items: flex-start;
  }

  .live-state {
    display: none;
  }

  .t-sub {
    display: block;
    margin: 4px 0 0;
  }

  .filter-selects {
    width: 100%;
  }

  .filter-select {
    flex: 1;
    max-width: none;
  }

  .station-search {
    width: calc(100% - 120px);
  }

  .canvas-actions {
    width: 117px;
  }

  .canvas-actions button {
    flex: 1;
  }

  .inspector {
    grid-template-columns: 1fr;
  }

  .canvas-panel {
    min-height: 470px;
  }

  .canvas-caption {
    max-width: calc(100% - 28px);
    overflow: hidden;
    white-space: nowrap;
  }
}
</style>









