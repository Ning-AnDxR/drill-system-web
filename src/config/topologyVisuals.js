export const voltageStyles = {
  35: { color: '#cfe8ff', size: 8 },
  110: { color: '#00ff9d', size: 9 },
  220: { color: '#b47aff', size: 10 },
  330: { color: '#ffd34a', size: 11 },
  500: { color: '#ff9a62', size: 12 },
  750: { color: '#ff7a45', size: 13 }
}

export function getNominalVoltage(voltage) {
  const value = Number(voltage) || 0
  if (value <= 40) {
    return 35
  }
  if (value <= 120) {
    return 110
  }
  if (value <= 240) {
    return 220
  }
  if (value <= 340) {
    return 330
  }
  if (value <= 520) {
    return 500
  }
  return 750
}

const fallbackColors = [
  '#cfe8ff',
  '#00ff9d',
  '#b47aff',
  '#ffd34a',
  '#ff9a62',
  '#ff7a45',
  '#6be4ff',
  '#7dffc4'
]

export function getVoltageStyle(voltage) {
  const key = getNominalVoltage(voltage)
  if (voltageStyles[key]) {
    return voltageStyles[key]
  }
  return {
    color: fallbackColors[Math.abs(key) % fallbackColors.length],
    size: 9
  }
}

export function getNodeSize(node) {
  const base = getVoltageStyle(node.voltageKv).size
  return base + Math.min(node.degree || 0, 12) * 0.55
}

// 电压等级的基础分（主因素），与 voltageStyles 的档位一一对应
const voltageWeights = {
  35: 0.30,
  110: 0.50,
  220: 0.64,
  330: 0.78,
  500: 0.90,
  750: 1.0
}

// 节点权重：归一化到 [0, 1]，支持两种模式——
// 'voltage'：电压为主（0.65）度数为辅（0.35）；'degree'：连接数为主（0.75）电压为辅（0.25）。
// 度数用 1 - e^(-d/4) 压缩长尾：1跳≈0.22、2跳≈0.39、4跳≈0.63、8跳≈0.86，
// 避免枢纽站度数大到几十后权重饱和、失去区分度。
export function getNodeWeight(node, mode = 'voltage') {
  const voltage = Number(node?.voltageKv) || 0
  const voltageScore = voltage > 0
    ? (voltageWeights[getNominalVoltage(voltage)] ?? 0.5)
    : 0.12
  const degreeScore = 1 - Math.exp(-(node?.degree || 0) / 4)
  const weight = mode === 'degree'
    ? 0.75 * degreeScore + 0.25 * voltageScore
    : 0.65 * voltageScore + 0.35 * degreeScore
  return Math.min(1, Math.max(0, weight))
}

export function getStationLabel(name) {
  return String(name)
    .trim()
    .replace(/^兰州[.．]\s*/, '')
    .replace(/^(?:交流)?\s*\d+(?:\.\d+)?\s*(?:kV|千伏)\s*/i, '')
}

// ---- 名称显示档位与缩放锁定 ----

const LABEL_BUDGET_AREA = 19000
const LABEL_BUDGET_MIN = 20
const LABEL_BUDGET_MAX = 30
const LABEL_BUDGET_LIMIT = 52

// 同屏名称数量由画布面积决定，而不是简单按站数百分比。
// 字体大小保持不变，通过减少同时出现的名称保证拓扑结构简洁。
// 放大到 140% 后进入细节查看，不再限制候选站名数量；此时由屏幕坐标
// 碰撞计算决定是否避让，避免低权重站即使放大也永远没有名字。
export function getLabelCandidateBudget(width, height, zoom = 1, nodeCount = Infinity) {
  const count = Math.max(0, Number(nodeCount) || 0)
  const value = Number(zoom) || 1
  if (value >= 1.4) {
    return count
  }
  const area = Math.max(Number(width) || 0, 1) * Math.max(Number(height) || 0, 1)
  const baseBudget = Math.min(
    LABEL_BUDGET_MAX,
    Math.max(LABEL_BUDGET_MIN, Math.round(area / LABEL_BUDGET_AREA))
  )
  const multiplier = value >= 1.2 ? 1.35 : 1
  return Math.min(
    count,
    LABEL_BUDGET_LIMIT,
    Math.round(baseBudget * multiplier)
  )
}

// 缩放档位 → 显示名称的权重占比：100% 显示前 40%，120% 前 60%，140% 起全部。
// 画布默认「适应画布」= 100%，阈值用 1e-3 的容差吸收 zoom 浮点误差。
export const LABEL_ZOOM_TIERS = [
  { minZoom: 1.4, ratio: 1 },
  { minZoom: 1.2, ratio: 0.6 },
  { minZoom: 0, ratio: 0.4 }
]

// 超过 140% 后站名/站点/线路不再随画布继续放大
export const ZOOM_LOCK_THRESHOLD = 1.4

const ZOOM_EPSILON = 1e-3

export function getLabelVisibilityRatio(zoom) {
  const value = Number(zoom) || 1
  const tier = LABEL_ZOOM_TIERS.find((item) => value >= item.minZoom - ZOOM_EPSILON)
  return tier ? tier.ratio : 0.4
}

// 世界坐标尺寸系数：100%~140% 之间保持 1（随画布正常放大），
// 超过 140% 后取 1.4/zoom 反向补偿，使屏幕上的观感尺寸锁定在 140% 时的大小
export function getZoomSizeFactor(zoom) {
  const value = Math.max(Number(zoom) || 1, 0.01)
  return Math.min(1, ZOOM_LOCK_THRESHOLD / value)
}

// 名称碰撞计算使用屏幕坐标，元素在屏幕上的最终系数是
// 「世界尺寸系数 × 当前缩放」。140% 后它会锁定为 1.4。
export function getZoomScreenScale(zoom) {
  const value = Math.max(Number(zoom) || 1, 0.01)
  return getZoomSizeFactor(value) * value
}

// 按权重取前 ratio（0~1）比例的站名。权重相等时依次比较连接数、电压、站名，
// 保证同一份数据每次得到的结果完全一致。
export function getTopWeightNames(nodes, ratio, mode = 'voltage') {
  const list = Array.isArray(nodes) ? nodes.filter((node) => node?.name) : []
  if (list.length === 0 || ratio <= 0) {
    return new Set()
  }
  if (ratio >= 1) {
    return new Set(list.map((node) => node.name))
  }
  const count = Math.max(1, Math.ceil(list.length * ratio))
  const ranked = [...list].sort((a, b) => (
    getNodeWeight(b, mode) - getNodeWeight(a, mode)
    || (b.degree || 0) - (a.degree || 0)
    || (Number(b.voltageKv) || 0) - (Number(a.voltageKv) || 0)
    || String(a.name).localeCompare(String(b.name), 'zh-CN')
  ))
  return new Set(ranked.slice(0, count).map((node) => node.name))
}

// 名称字号与站点大小同源：都由权重决定，权重越高字号越大。
// 大屏汇报场景优先保证站名可读，高于原 5~7px 的密集视图基准。
const LABEL_FONT_MIN = 11
const LABEL_FONT_MAX = 13.5

export function getStationLabelFontSize(node, mode = 'voltage') {
  const weight = getNodeWeight(node, mode)
  return LABEL_FONT_MIN + (LABEL_FONT_MAX - LABEL_FONT_MIN) * weight
}
