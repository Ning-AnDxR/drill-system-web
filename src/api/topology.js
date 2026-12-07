import request from './request'

const TOPOLOGY_CACHE_KEY = 'dx-topology-cache-v3'
const TOPOLOGY_CACHE_TTL = 60_000
let topologyCache = null

// 查询语句由后端统一维护，页面只请求默认拓扑数据。
export async function getTopologyGraph(signal, { fresh = false } = {}) {
  const cached = fresh ? null : readCachedTopology()
  if (cached) {
    return cached
  }
  const result = await request.post('/topology/generate-default', null, {
    signal,
    timeout: 120000,
    params: { fresh: Boolean(fresh) }
  })
  const data = adaptTopologyData(result)
  writeCachedTopology(data)
  return data
}

function readCachedTopology() {
  const now = Date.now()
  if (topologyCache && now - topologyCache.at < TOPOLOGY_CACHE_TTL) {
    return topologyCache.data
  }
  if (typeof window === 'undefined') {
    return null
  }
  try {
    const cached = JSON.parse(window.sessionStorage.getItem(TOPOLOGY_CACHE_KEY) || 'null')
    if (cached?.data && now - Number(cached.at || 0) < TOPOLOGY_CACHE_TTL) {
      topologyCache = cached
      return cached.data
    }
  } catch {
    window.sessionStorage.removeItem(TOPOLOGY_CACHE_KEY)
  }
  return null
}

function writeCachedTopology(data) {
  topologyCache = { at: Date.now(), data }
  if (typeof window === 'undefined') {
    return
  }
  try {
    window.sessionStorage.setItem(TOPOLOGY_CACHE_KEY, JSON.stringify(topologyCache))
  } catch {
    // Session storage can be unavailable or full; the in-memory cache still works.
  }
}

/**
 * 后端返回: { nodes: [{id, name, voltage}], edges: [{source, target, lineId}] }
 * 边的两端是节点 id。页面（G6 及布局算法）统一用站名 name 作为节点标识，
 * 且节点需要 voltageKv / voltageCode / degree，边需要按名称连接，这里统一转换。
 */
function adaptTopologyData(raw) {
  const rawNodes = Array.isArray(raw?.nodes) ? raw.nodes : []
  const rawEdges = Array.isArray(raw?.edges) ? raw.edges : []

  // id -> 站名 映射（后端边引用的是 id）
  const nameById = new Map()
  rawNodes.forEach((node) => {
    if (node?.id == null) {
      return
    }
    const id = String(node.id)
    if (!nameById.has(id)) {
      nameById.set(id, String(node.name || id).trim() || id)
    }
  })

  // G6 以 name 作为节点 id，不同 id 同名时合并为一个节点（保留电压等级更高的一条记录）
  const mergedByName = new Map()
  rawNodes.forEach((node) => {
    if (node?.id == null) {
      return
    }
    const name = nameById.get(String(node.id))
    const voltageKv = parseVoltage(node.voltage)
    const existing = mergedByName.get(name)
    if (!existing || voltageKv > existing.voltageKv) {
      mergedByName.set(name, {
        id: node.id,
        name,
        voltageKv,
        voltageCode: formatVoltageCode(node.voltage, voltageKv),
        layoutX: numberOrNull(node.layoutX),
        layoutY: numberOrNull(node.layoutY)
      })
    }
  })

  // 边：id 换成站名；两端缺节点或自环的直接丢弃
  const edges = []
  rawEdges.forEach((edge) => {
    const source = nameById.get(String(edge?.source))
    const target = nameById.get(String(edge?.target))
    if (!source || !target || source === target) {
      return
    }
    edges.push({
      source,
      target,
      lineId: edge?.lineId == null ? '' : String(edge.lineId)
    })
  })

  // 度数（相连站数量）：布局与节点大小都会用到
  const degreeByName = new Map()
  edges.forEach((edge) => {
    degreeByName.set(edge.source, (degreeByName.get(edge.source) || 0) + 1)
    degreeByName.set(edge.target, (degreeByName.get(edge.target) || 0) + 1)
  })

  const nodes = [...mergedByName.values()].map((node) => ({
    ...node,
    degree: degreeByName.get(node.name) || 0
  }))

  return {
    nodes,
    edges,
    stats: {
      rawStationCount: nodes.length,
      filteredStationCount: nodes.length,
      isolatedStationCount: nodes.filter((node) => !node.degree).length,
      rawConnectionCount: rawEdges.length,
      filteredConnectionCount: edges.length,
      duplicateConnectionCount: 0,
      duplicateStationCount: 0
    },
    generatedAt: new Date().toISOString()
  }
}

function numberOrNull(value) {
  const number = Number(value)
  return Number.isFinite(number) ? number : null
}

// 电压等级形如 "330"、"330kV"、"交流500千伏"，取其中的数字
function parseVoltage(value) {
  const match = String(value ?? '').match(/\d+(?:\.\d+)?/)
  return match ? Math.round(Number(match[0])) : 0
}

function formatVoltageCode(value, voltageKv) {
  const text = String(value ?? '').trim()
  if (text) {
    return text
  }
  return voltageKv ? `${voltageKv}kV` : '未知'
}



