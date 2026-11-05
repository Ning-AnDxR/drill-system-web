<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Graph } from '@antv/g6'
import {
  Aim,
  Back,
  Minus,
  Plus,
  Refresh
} from '@element-plus/icons-vue'
import { getTopologyGraph } from '../../api/topology'
import {
  getNodeSize,
  getNominalVoltage,
  getStationLabel,
  getVoltageStyle
} from '../../config/topologyVisuals'
import {
  buildStationSubgraph,
  computeStationLayout
} from '../../utils/stationTopology'
import { destroyGraphInstance, renderGraphInstance } from '../../utils/graphLifecycle'

const route = useRoute()
const router = useRouter()

const depthOptions = [
  { value: 1, label: '直接相连' },
  { value: 2, label: '两跳' },
  { value: 3, label: '三跳' }
]

const voltageOptions = [110, 220, 330, 500, 750]
const canvasRef = ref(null)
const loading = ref(true)
const error = ref('')
const sourceGraph = ref(null)
const centerName = ref(String(route.query.station || ''))
const activeName = ref(String(route.query.station || ''))
const depth = ref(1)
const minVoltage = ref(110)
let graph = null
let requestController = null
let renderRevision = 0

const centerStation = computed(() => (
  sourceGraph.value?.nodes.find((node) => node.name === centerName.value) || null
))

const subgraph = computed(() => {
  if (!sourceGraph.value || !centerStation.value) {
    return { nodes: [], edges: [], distances: new Map() }
  }
  return buildStationSubgraph(
    sourceGraph.value.nodes,
    sourceGraph.value.edges,
    centerName.value,
    {
      depth: Number(depth.value),
      minVoltage: Math.min(minVoltage.value, centerStation.value.voltageKv)
    }
  )
})

const activeStation = computed(() => (
  subgraph.value.nodes.find((node) => node.name === activeName.value)
  || centerStation.value
))

const directNeighbors = computed(() => {
  if (!sourceGraph.value || !centerStation.value) {
    return []
  }
  const names = new Set()
  sourceGraph.value.edges.forEach((edge) => {
    if (edge.source === centerName.value) {
      names.add(edge.target)
    } else if (edge.target === centerName.value) {
      names.add(edge.source)
    }
  })
  return sourceGraph.value.nodes
    .filter((node) => names.has(node.name))
    .sort((a, b) => (
      b.voltageKv - a.voltageKv
      || b.degree - a.degree
      || a.name.localeCompare(b.name, 'zh-CN')
    ))
})

const activeNeighbors = computed(() => {
  if (!sourceGraph.value || !activeStation.value) {
    return []
  }
  const names = new Set()
  sourceGraph.value.edges.forEach((edge) => {
    if (edge.source === activeStation.value.name) {
      names.add(edge.target)
    } else if (edge.target === activeStation.value.name) {
      names.add(edge.source)
    }
  })
  return sourceGraph.value.nodes.filter((node) => names.has(node.name))
})

const voltageSummary = computed(() => {
  const counts = new Map()
  subgraph.value.nodes.forEach((node) => {
    const voltage = getNominalVoltage(node.voltageKv)
    counts.set(voltage, (counts.get(voltage) || 0) + 1)
  })
  return [...counts.entries()]
    .sort((a, b) => b[0] - a[0])
    .map(([voltage, count]) => ({
      voltage,
      count,
      color: getVoltageStyle(voltage).color
    }))
})

function buildGraphData(width, height) {
  const positions = computeStationLayout(
    subgraph.value.nodes,
    subgraph.value.edges,
    centerName.value,
    {
      width,
      height
    }
  )

  return {
    nodes: subgraph.value.nodes.map((node) => {
      const position = positions.get(node.name) || {
        x: width / 2,
        y: height / 2
      }
      const isCenter = node.name === centerName.value
      const size = getNodeSize(node) + (isCenter ? 5 : 0)
      const dx = position.x - width / 2
      const dy = position.y - height / 2
      const labelPlacement = Math.abs(dx) >= Math.abs(dy) * 0.8
        ? (dx < 0 ? 'left' : 'right')
        : (dy < 0 ? 'bottom' : 'top')
      const compact = width < 560
      const responsiveLabelPlacement = compact
        ? (dy < 0 ? 'bottom' : 'top')
        : labelPlacement
      return {
        id: node.name,
        data: { ...node, isCenter },
        style: {
          x: position.x,
          y: position.y,
          size,
          fill: getVoltageStyle(node.voltageKv).color,
          stroke: isCenter ? '#eaf6ff' : '#061326',
          lineWidth: isCenter ? 3 : 1.5,
          shadowColor: getVoltageStyle(node.voltageKv).color,
          shadowBlur: isCenter ? 18 : 8,
          cursor: 'pointer',
          label: true,
          labelText: getStationLabel(node.name),
          labelPlacement: responsiveLabelPlacement,
          labelOffsetX: ['left', 'right'].includes(responsiveLabelPlacement) ? 8 : 0,
          labelOffsetY: ['top', 'bottom'].includes(responsiveLabelPlacement) ? 8 : 0,
          labelFontSize: isCenter ? (compact ? 13.5 : 15) : (compact ? 11 : 12.5),
          labelFontWeight: isCenter ? 800 : 700,
          labelFill: '#f5fbff',
          labelStroke: 'rgba(2, 8, 22, 0.98)',
          labelLineWidth: 2.6,
          labelMaxWidth: compact ? Math.max(96, Math.round(width * 0.28)) : 220,
          labelBackground: false,
          halo: isCenter,
          haloStroke: '#00d4ff',
          haloLineWidth: 8,
          haloOpacity: 0.14
        }
      }
    }),
    edges: subgraph.value.edges.map((edge, index) => ({
      id: `ego-edge-${index}`,
      source: edge.source,
      target: edge.target,
      style: {
        stroke: '#6688a8',
        lineWidth: 1.15,
        opacity: 0.38,
        endArrow: false
      }
    }))
  }
}

async function renderGraph() {
  if (!canvasRef.value || subgraph.value.nodes.length === 0) {
    return
  }
  const revision = ++renderRevision
  if (graph) {
    destroyGraphInstance(graph)
    graph = null
  }

  const width = Math.max(canvasRef.value.clientWidth, 360)
  const height = Math.max(canvasRef.value.clientHeight, 440)
  const activeGraph = new Graph({
    container: canvasRef.value,
    data: buildGraphData(width, height),
    autoResize: true,
    padding: 0,
    zoomRange: [0.3, 4],
    node: {
      type: 'circle',
      state: {
        selected: {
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
          haloOpacity: 0.18
        }
      }
    },
    edge: {
      type: 'line',
      state: {
        highlighted: {
          stroke: '#00d4ff',
          lineWidth: 2.3,
          opacity: 0.92,
          shadowColor: 'rgba(0, 212, 255, 0.4)',
          shadowBlur: 7
        }
      }
    },
    behaviors: [
      { type: 'zoom-canvas', key: 'zoom-canvas' },
      {
        type: 'drag-canvas',
        key: 'drag-canvas',
        range: [0.35, 0.35, 0.35, 0.35]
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
          const node = subgraph.value.nodes.find(
            (item) => item.name === event.target?.id
          )
          if (!node) {
            return ''
          }
          const content = document.createElement('div')
          content.className = 'topology-tooltip'
          const name = document.createElement('strong')
          name.textContent = node.name
          const meta = document.createElement('span')
          meta.textContent = `${node.voltageCode} · ${node.degree} 个连接`
          content.append(name, meta)
          return content
        }
      }
    ]
  })

  graph = activeGraph
  activeGraph.on('node:click', (event) => {
    setActiveStation(event.target.id)
  })
  activeGraph.on('canvas:click', () => {
    setActiveStation(centerName.value)
  })

  // 渲染途中若被更新的 renderGraph 抢先销毁，旧实例的 context 已清空：
  // render 可能 reject 也可能永远不结束，renderGraphInstance 保证销毁即返回；
  // 重复 destroy 会因 model 不存在而抛 TypeError，由 destroyGraphInstance 兜住
  let renderError = null
  try {
    await renderGraphInstance(activeGraph)
  } catch (errorWhileRendering) {
    renderError = errorWhileRendering
  }
  if (revision !== renderRevision || graph !== activeGraph || activeGraph.destroyed) {
    destroyGraphInstance(activeGraph)
    if (graph === activeGraph) {
      graph = null
    }
    return
  }
  if (renderError) {
    throw renderError
  }
  await resetViewport()
  await applyActiveState(activeName.value)
  if (revision === renderRevision) {
    loading.value = false
  }
}

async function applyActiveState(name) {
  if (!graph || !subgraph.value.nodes.some((node) => node.name === name)) {
    return
  }
  activeName.value = name
  const neighbors = new Set()
  const states = {}
  subgraph.value.edges.forEach((edge, index) => {
    const related = edge.source === name || edge.target === name
    if (related) {
      neighbors.add(edge.source === name ? edge.target : edge.source)
    }
    states[`ego-edge-${index}`] = related ? ['highlighted'] : []
  })
  subgraph.value.nodes.forEach((node) => {
    states[node.name] = node.name === name
      ? ['selected']
      : neighbors.has(node.name) ? ['related'] : []
  })
  await graph.setElementState(states, false)
}

function setActiveStation(name) {
  applyActiveState(name)
}

async function centerOn(name) {
  centerName.value = name
  activeName.value = name
  const station = sourceGraph.value?.nodes.find(node => node.name === name)
  router.replace({
    path: '/topology/station',
    query: {
      station: name,
      ...(station?.id ? { stationId: station.id } : {})
    }
  })
  await nextTick()
  await renderGraph()
}

async function resetViewport() {
  if (!graph) {
    return
  }
  await graph.zoomTo(1, false)
  await graph.translateTo([0, 0], false)
}

function zoomGraph(ratio) {
  graph?.zoomBy(ratio)
}

function backToOverview() {
  router.push('/topology')
}

async function loadGraph() {
  requestController?.abort()
  requestController = new AbortController()
  loading.value = true
  error.value = ''
  try {
    const data = await getTopologyGraph(requestController.signal)
    sourceGraph.value = data
    const selected = data.nodes.find((node) => node.name === centerName.value)
      || data.nodes.find((node) => String(node.id) === String(route.query.stationId || ''))
      || data.nodes[0]
    if (!selected) {
      error.value = '当前拓扑数据中没有可展示的变电站'
      loading.value = false
      return
    }
    centerName.value = selected.name
    activeName.value = centerName.value
    await router.replace({
      path: '/topology/station',
      query: { station: selected.name, ...(selected.id ? { stationId: selected.id } : {}) }
    })
    await nextTick()
    await renderGraph()
    loading.value = false
  } catch (requestError) {
    if (requestError.name === 'AbortError') {
      return
    }
    loading.value = false
    error.value = requestError.message || '拓扑数据读取失败'
  }
}

watch([depth, minVoltage], async () => {
  if (!sourceGraph.value || !centerStation.value) {
    return
  }
  activeName.value = centerName.value
  await nextTick()
  await renderGraph()
})

onMounted(loadGraph)

onBeforeUnmount(() => {
  requestController?.abort()
  renderRevision += 1
  if (graph) {
    destroyGraphInstance(graph)
    graph = null
  }
})
</script>

<template>
  <div class="pt-page">
    <div class="pt-card pt-corner acc-cyan pt-fill station-focus-page">
      <i class="c1"></i><i class="c2"></i>
      <div class="focus-page-head">
        <div class="pt-card-title">
          单站拓扑
          <em class="t-sub">以变电站为中心的关系视图 · 支持关系深度与中心站切换</em>
        </div>
        <button type="button" class="focus-back" @click="backToOverview">
          <el-icon><Back /></el-icon>
          返回全网拓扑
        </button>
      </div>

    <section class="focus-titlebar">
      <div>
        <p class="small-label">当前中心站</p>
        <h1>{{ centerStation?.name || centerName || '正在加载' }}</h1>
      </div>
      <div class="focus-heading-meta">
        <span
          v-if="centerStation"
          class="voltage-token"
          :style="{
            color: getVoltageStyle(centerStation.voltageKv).color,
            borderColor: getVoltageStyle(centerStation.voltageKv).color
          }"
        >
          <span :style="{ background: getVoltageStyle(centerStation.voltageKv).color }"></span>
          {{ centerStation.voltageCode }}
        </span>
        <strong>{{ subgraph.nodes.length }} 站</strong>
        <strong>{{ subgraph.edges.length }} 关系</strong>
      </div>
    </section>

    <main class="focus-workspace">
      <section class="focus-canvas-panel">
        <div class="focus-toolbar">
          <div class="focus-control">
            <span>关系深度</span>
            <div class="focus-segments">
              <button
                v-for="option in depthOptions"
                :key="option.value"
                type="button"
                :class="{ active: depth === option.value }"
                @click="depth = option.value"
              >
                {{ option.label }}
              </button>
            </div>
          </div>
          <label class="focus-control">
            <span>邻站最低电压</span>
            <select v-model.number="minVoltage">
              <option v-for="voltage in voltageOptions" :key="voltage" :value="voltage">
                {{ voltage }}kV
              </option>
            </select>
          </label>
        </div>

        <div ref="canvasRef" class="focus-canvas"></div>
        <div v-if="loading" class="canvas-state">
          <span class="loading-line"></span>
          正在生成单站拓扑
        </div>
        <div v-else-if="error" class="canvas-state error-state">
          <span>{{ error }}</span>
          <button type="button" @click="loadGraph">重试</button>
        </div>
        <div class="focus-canvas-actions">
          <button type="button" title="放大" @click="zoomGraph(1.25)">
            <Plus />
          </button>
          <button type="button" title="缩小" @click="zoomGraph(0.8)">
            <Minus />
          </button>
          <button type="button" title="适应画布" @click="resetViewport">
            <Aim />
          </button>
        </div>
        <div class="focus-canvas-caption">
          中心站固定 · {{ depth }} 跳
        </div>
      </section>

      <aside class="focus-sidebar">
        <section class="focus-side-section">
          <div class="focus-side-heading">
            <h2>{{ activeStation?.name }}</h2>
            <button
              v-if="activeStation && activeStation.name !== centerName"
              type="button"
              class="focus-center-button"
              @click="centerOn(activeStation.name)"
            >
              <Refresh />
              设为中心
            </button>
          </div>
          <dl v-if="activeStation" class="focus-detail-list">
            <div>
              <dt>电压等级</dt>
              <dd>{{ activeStation.voltageCode }}</dd>
            </div>
            <div>
              <dt>连接数量</dt>
              <dd>{{ activeStation.degree }}</dd>
            </div>
            <div>
              <dt>距中心站</dt>
              <dd>{{ subgraph.distances.get(activeStation.name) ?? '—' }} 跳</dd>
            </div>
          </dl>
        </section>

        <section class="focus-side-section">
          <div class="focus-side-heading">
            <h2>中心站相邻</h2>
            <strong>{{ directNeighbors.length }}</strong>
          </div>
          <div class="focus-neighbor-list">
            <button
              v-for="node in directNeighbors"
              :key="node.name"
              type="button"
              @click="centerOn(node.name)"
            >
              <span :style="{ background: getVoltageStyle(node.voltageKv).color }"></span>
              <span>{{ node.name }}</span>
              <small>{{ node.voltageCode }}</small>
            </button>
          </div>
        </section>

        <section class="focus-side-section">
          <h2>电压组成</h2>
          <div class="focus-legend">
            <div v-for="item in voltageSummary" :key="item.voltage">
              <span :style="{ background: item.color }"></span>
              <span>{{ item.voltage }}kV</span>
              <strong>{{ item.count }}</strong>
            </div>
          </div>
        </section>
      </aside>
    </main>
    </div>
  </div>
</template>

<style scoped>
.station-focus-page {
  --focus-border: rgba(0, 212, 255, .2);
  --focus-accent: #00d4ff;
  --focus-muted: #8fa8c9;
  --focus-text: #dcecff;
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  padding: 14px 16px 12px;
}

.station-focus-page:hover {
  transform: none;
}

.focus-page-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  flex: none;
}

.focus-page-head .pt-card-title {
  margin-bottom: 9px;
}

.t-sub {
  color: var(--focus-muted);
  font-size: 11px;
  font-style: normal;
  font-weight: normal;
  margin-left: 8px;
}

.focus-back {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-height: 26px;
  padding: 0 9px;
  border: 1px solid var(--focus-border);
  border-radius: 3px;
  color: var(--focus-accent);
  background: rgba(0, 212, 255, .06);
  font-size: 11px;
  white-space: nowrap;
  cursor: pointer;
}

.focus-back:hover {
  border-color: rgba(0, 212, 255, .5);
  background: rgba(0, 212, 255, .13);
  color: #eaf6ff;
}

.focus-titlebar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 18px;
  flex: none;
  margin-bottom: 9px;
  padding: 9px 11px;
  border: 1px solid rgba(0, 212, 255, .14);
  border-radius: 4px;
  background: rgba(3, 12, 30, .34);
}

.small-label {
  margin: 0 0 3px;
  color: var(--focus-accent);
  font-size: 10px;
}

.focus-titlebar h1 {
  margin: 0;
  overflow-wrap: anywhere;
  color: #eaf6ff;
  font-size: 17px;
  font-weight: 600;
  line-height: 1.35;
}

.focus-heading-meta {
  display: flex;
  align-items: center;
  gap: 13px;
  flex: none;
  color: var(--focus-muted);
  font: 11px Consolas, monospace;
}

.focus-heading-meta strong {
  color: #cfeeff;
  font-weight: 600;
}

.voltage-token {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 22px;
  padding: 2px 7px;
  border: 1px solid currentColor;
  border-radius: 3px;
  background: rgba(2, 8, 24, .42);
  font-size: 11px;
}

.voltage-token span {
  width: 6px;
  height: 6px;
  border-radius: 50%;
}

.focus-workspace {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 272px;
  flex: 1 1 0;
  min-height: 0;
  overflow: hidden;
  border: 1px solid rgba(0, 212, 255, .16);
  border-radius: 4px;
}

.focus-canvas-panel {
  position: relative;
  display: grid;
  grid-template-rows: auto minmax(0, 1fr);
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  background:
    radial-gradient(circle at 50% 50%, rgba(0, 212, 255, .055), transparent 34%),
    linear-gradient(rgba(0, 212, 255, .028) 1px, transparent 1px),
    linear-gradient(90deg, rgba(0, 212, 255, .028) 1px, transparent 1px),
    rgba(2, 8, 24, .38);
  background-size: auto, 34px 34px, 34px 34px, auto;
}

.focus-toolbar {
  position: relative;
  z-index: 4;
  display: flex;
  align-items: flex-end;
  gap: 16px;
  padding: 8px 10px;
  border-bottom: 1px solid rgba(0, 212, 255, .13);
  background: rgba(5, 16, 36, .8);
}

.focus-control {
  display: grid;
  gap: 4px;
  color: var(--focus-muted);
  font-size: 10px;
}

.focus-segments {
  display: inline-flex;
  gap: 2px;
  padding: 2px;
  border: 1px solid rgba(0, 212, 255, .17);
  border-radius: 3px;
  background: rgba(2, 8, 24, .35);
}

.focus-segments button {
  min-height: 24px;
  padding: 0 7px;
  border: 0;
  border-radius: 2px;
  color: var(--focus-muted);
  background: transparent;
  font-size: 10px;
  cursor: pointer;
}

.focus-segments button:hover {
  color: #eaf6ff;
  background: rgba(0, 212, 255, .07);
}

.focus-segments button.active {
  color: var(--focus-accent);
  background: rgba(0, 212, 255, .15);
  box-shadow: inset 0 -2px 0 var(--focus-accent);
}

.focus-control select {
  min-width: 76px;
  height: 26px;
  padding: 0 6px;
  border: 1px solid rgba(0, 212, 255, .22);
  border-radius: 3px;
  color: var(--focus-text);
  background: rgba(8, 20, 42, .84);
  font-size: 11px;
  outline: none;
}

.focus-control select:focus {
  border-color: rgba(0, 212, 255, .55);
}

.focus-switch {
  grid-template-columns: auto auto;
  align-items: center;
  min-height: 26px;
}

.focus-switch input {
  width: 12px;
  height: 12px;
  accent-color: var(--focus-accent);
  cursor: pointer;
}

.focus-range {
  min-width: 96px;
}

.focus-range input {
  width: 96px;
  accent-color: var(--focus-accent);
  cursor: pointer;
}

.focus-canvas {
  position: relative;
  min-height: 0;
  overflow: hidden;
}

.canvas-state {
  position: absolute;
  top: 14px;
  left: 14px;
  z-index: 6;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  max-width: calc(100% - 28px);
  padding: 6px 9px;
  border: 1px solid rgba(0, 212, 255, .22);
  border-radius: 3px;
  color: var(--focus-muted);
  background: rgba(5, 16, 36, .93);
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
  width: 22px;
  height: 2px;
  background: var(--focus-accent);
  box-shadow: 0 0 8px var(--focus-accent);
  transform-origin: left;
  animation: focus-loading 1.1s ease-in-out infinite alternate;
}

@keyframes focus-loading {
  from { transform: scaleX(.35); opacity: .45; }
  to { transform: scaleX(1); opacity: 1; }
}

.focus-canvas-actions {
  position: absolute;
  right: 12px;
  bottom: 12px;
  z-index: 5;
  display: flex;
  gap: 3px;
  padding: 3px;
  border: 1px solid rgba(0, 212, 255, .2);
  border-radius: 3px;
  background: rgba(5, 16, 36, .9);
  backdrop-filter: blur(6px);
}

.focus-canvas-actions button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 27px;
  height: 27px;
  padding: 0;
  border: 1px solid transparent;
  border-radius: 2px;
  color: var(--focus-muted);
  background: transparent;
  cursor: pointer;
}

.focus-canvas-actions button:hover {
  color: var(--focus-accent);
  border-color: rgba(0, 212, 255, .32);
  background: rgba(0, 212, 255, .08);
}

.focus-canvas-caption {
  position: absolute;
  bottom: 12px;
  left: 12px;
  z-index: 4;
  padding: 4px 7px;
  border: 1px solid rgba(0, 212, 255, .13);
  border-radius: 3px;
  color: var(--focus-muted);
  background: rgba(5, 16, 36, .82);
  font: 10px Consolas, "Microsoft YaHei", sans-serif;
  pointer-events: none;
}

.focus-sidebar {
  min-height: 0;
  overflow-y: auto;
  border-left: 1px solid rgba(0, 212, 255, .16);
  background: rgba(7, 20, 44, .55);
}

.focus-sidebar::-webkit-scrollbar {
  width: 4px;
}

.focus-sidebar::-webkit-scrollbar-thumb {
  border-radius: 2px;
  background: rgba(0, 212, 255, .25);
}

.focus-side-section {
  padding: 13px;
  border-bottom: 1px solid rgba(0, 212, 255, .12);
}

.focus-side-section:last-child {
  border-bottom: 0;
}

.focus-side-heading {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 9px;
}

.focus-side-heading h2 {
  margin: 0;
  overflow-wrap: anywhere;
  color: #eaf6ff;
  font-size: 14px;
  font-weight: 600;
  line-height: 1.45;
}

.focus-side-heading > strong {
  color: var(--focus-accent);
  font: 11px Consolas, monospace;
}

.focus-side-section > h2 {
  margin: 0;
  color: var(--focus-muted);
  font-size: 11px;
  font-weight: 600;
}

.focus-center-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  min-height: 24px;
  padding: 0 7px;
  flex: none;
  border: 1px solid rgba(0, 212, 255, .24);
  border-radius: 3px;
  color: var(--focus-accent);
  background: rgba(0, 212, 255, .06);
  font-size: 10px;
  cursor: pointer;
}

.focus-center-button:hover {
  border-color: rgba(0, 212, 255, .5);
  background: rgba(0, 212, 255, .13);
}

.focus-detail-list {
  display: grid;
  gap: 7px;
  margin: 11px 0 0;
}

.focus-detail-list div {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
}

.focus-detail-list dt {
  color: var(--focus-muted);
  font-size: 10px;
}

.focus-detail-list dd {
  margin: 0;
  color: #dcecff;
  font: 600 11px Consolas, monospace;
}

.focus-neighbor-list {
  display: grid;
  gap: 2px;
  max-height: 230px;
  margin-top: 9px;
  overflow-y: auto;
}

.focus-neighbor-list button {
  display: grid;
  grid-template-columns: 7px minmax(0, 1fr) auto;
  align-items: center;
  gap: 6px;
  min-height: 29px;
  padding: 4px 5px;
  border: 1px solid transparent;
  border-radius: 3px;
  color: #c7dcf4;
  background: rgba(0, 212, 255, .02);
  text-align: left;
  cursor: pointer;
}

.focus-neighbor-list button:hover {
  color: #eaf6ff;
  border-color: rgba(0, 212, 255, .2);
  background: rgba(0, 212, 255, .07);
}

.focus-neighbor-list button > span:first-child,
.focus-legend > div > span:first-child {
  width: 7px;
  height: 7px;
  border-radius: 50%;
}

.focus-neighbor-list button > span:nth-child(2) {
  overflow: hidden;
  font-size: 10.5px;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.focus-neighbor-list small {
  color: var(--focus-muted);
  font: 9px Consolas, monospace;
}

.focus-legend {
  display: grid;
  gap: 6px;
  margin-top: 9px;
}

.focus-legend > div {
  display: grid;
  grid-template-columns: 7px minmax(0, 1fr) auto;
  align-items: center;
  gap: 7px;
  color: var(--focus-muted);
  font-size: 10px;
}

.focus-legend strong {
  color: #dcecff;
  font: 10px Consolas, monospace;
}

/* G6 默认 tooltip 外壳是白底、阴影和 12px 内边距，这里全部移除。 */
.station-focus-page :deep(.tooltip) {
  padding: 0 !important;
  min-width: 0 !important;
  max-width: none !important;
  border: 0 !important;
  background: transparent !important;
  box-shadow: none !important;
}

.station-focus-page :deep(.topology-tooltip) {
  display: grid;
  gap: 3px;
  max-width: 260px;
  padding: 7px 9px;
  border: 1px solid rgba(0, 212, 255, .28);
  border-radius: 3px;
  color: var(--focus-muted);
  background: rgba(5, 16, 36, .97);
  box-shadow: 0 8px 24px rgba(0, 0, 0, .34), 0 0 14px rgba(0, 212, 255, .1);
  font-size: 11px;
  pointer-events: none;
}

.station-focus-page :deep(.topology-tooltip strong) {
  color: #eaf6ff;
  font-size: 13px;
  font-weight: 600;
}

@media (prefers-reduced-motion: reduce) {
  .loading-line {
    animation: none;
  }
}

@media (max-width: 980px) {
  .focus-workspace {
    grid-template-columns: 1fr;
    overflow: visible;
  }

  .station-focus-page {
    height: auto;
    min-height: 100%;
    overflow-y: auto;
  }

  .focus-canvas-panel {
    min-height: 540px;
  }

  .focus-sidebar {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    overflow: visible;
    border-top: 1px solid rgba(0, 212, 255, .14);
    border-left: 0;
  }

  .focus-side-section {
    border-right: 1px solid rgba(0, 212, 255, .12);
  }

  .focus-side-section:last-child {
    border-right: 0;
  }
}

@media (max-width: 700px) {
  .station-focus-page {
    padding: 12px;
  }

  .focus-page-head {
    align-items: flex-start;
  }

  .t-sub {
    display: block;
    margin: 4px 0 0;
  }

  .focus-titlebar {
    align-items: flex-start;
    flex-direction: column;
    gap: 8px;
  }

  .focus-heading-meta {
    width: 100%;
  }

  .focus-toolbar {
    flex-wrap: wrap;
  }

  .focus-sidebar {
    grid-template-columns: 1fr;
  }

  .focus-side-section {
    border-right: 0;
  }
}
</style>
