import assert from 'node:assert/strict'
import test from 'node:test'
import { buildStationSubgraph, computeStationLayout } from './stationTopology.js'

const nodes = [
  { name: '中心站', voltageKv: 330, degree: 3 },
  { name: '一站', voltageKv: 750, degree: 2 },
  { name: '二站', voltageKv: 330, degree: 2 },
  { name: '三站', voltageKv: 110, degree: 2 },
  { name: '远端站', voltageKv: 35, degree: 1 }
]

const edges = [
  { source: '中心站', target: '一站' },
  { source: '中心站', target: '二站' },
  { source: '中心站', target: '三站' },
  { source: '二站', target: '远端站' }
]

test('builds depth-limited station subgraphs', () => {
  const direct = buildStationSubgraph(nodes, edges, '中心站', {
    depth: 1,
    minVoltage: 35
  })
  assert.deepEqual(
    new Set(direct.nodes.map((node) => node.name)),
    new Set(['中心站', '一站', '二站', '三站'])
  )
  assert.equal(direct.edges.length, 3)

  const twoHops = buildStationSubgraph(nodes, edges, '中心站', {
    depth: 2,
    minVoltage: 35
  })
  assert.equal(twoHops.nodes.length, 5)
})

test('filters low-voltage neighbors while retaining the center', () => {
  const subgraph = buildStationSubgraph(nodes, edges, '中心站', {
    depth: 2,
    minVoltage: 110
  })
  assert.ok(subgraph.nodes.some((node) => node.name === '中心站'))
  assert.ok(!subgraph.nodes.some((node) => node.name === '远端站'))
})

test('places the center station in the middle of a stable ego layout', () => {
  const subgraph = buildStationSubgraph(nodes, edges, '中心站', {
    depth: 2,
    minVoltage: 35
  })
  const first = computeStationLayout(
    subgraph.nodes,
    subgraph.edges,
    '中心站',
    { width: 900, height: 600 }
  )
  const second = computeStationLayout(
    subgraph.nodes,
    subgraph.edges,
    '中心站',
    { width: 900, height: 600 }
  )

  assert.deepEqual(first.get('中心站'), { x: 450, y: 300 })
  assert.deepEqual(first.get('远端站'), second.get('远端站'))
})

test('increases radial spacing when the spacing option grows', () => {
  const subgraph = buildStationSubgraph(nodes, edges, '中心站', {
    depth: 1,
    minVoltage: 35
  })
  const compact = computeStationLayout(
    subgraph.nodes,
    subgraph.edges,
    '中心站',
    { width: 900, height: 600, spacing: 0.7 }
  )
  const wide = computeStationLayout(
    subgraph.nodes,
    subgraph.edges,
    '中心站',
    { width: 900, height: 600, spacing: 1.4 }
  )
  const distance = (layout) => {
    const center = layout.get('中心站')
    const neighbor = layout.get('一站')
    return Math.hypot(neighbor.x - center.x, neighbor.y - center.y)
  }

  assert.ok(distance(wide) > distance(compact) * 1.15)
})

test('keeps a dense ego graph inside the canvas bounds', () => {
  const denseNodes = [
    { name: '中心站', voltageKv: 330, degree: 36 },
    ...Array.from({ length: 36 }, (_, index) => ({
      name: `邻站-${index}`,
      voltageKv: index % 2 ? 110 : 220,
      degree: 1
    }))
  ]
  const denseEdges = denseNodes.slice(1).map((node) => ({
    source: '中心站',
    target: node.name
  }))
  const layout = computeStationLayout(
    denseNodes,
    denseEdges,
    '中心站',
    { width: 900, height: 600 }
  )

  assert.equal(layout.size, denseNodes.length)
  layout.forEach((position) => {
    assert.ok(position.x >= 60 && position.x <= 840)
    assert.ok(position.y >= 40 && position.y <= 560)
  })
})
