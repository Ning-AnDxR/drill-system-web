import assert from 'node:assert/strict'
import test from 'node:test'
import { buildCollapsedLeafGraph } from './topologyLeaves.js'

const nodes = [
  { name: '中枢', degree: 3 },
  { name: '中间站', degree: 2 },
  { name: '末梢A', degree: 1 },
  { name: '末梢B', degree: 1 }
]
const edges = [
  { source: '中枢', target: '中间站' },
  { source: '中枢', target: '末梢A' },
  { source: '中间站', target: '末梢B' }
]

test('collapses degree-1 leaves from the default overview', () => {
  const result = buildCollapsedLeafGraph(nodes, edges)

  assert.deepEqual(result.nodes.map((node) => node.name), ['中枢', '中间站'])
  assert.deepEqual(result.edges, [{ source: '中枢', target: '中间站' }])
  assert.deepEqual(result.hiddenLeavesByParent.get('中枢'), ['末梢A'])
  assert.deepEqual(result.hiddenLeavesByParent.get('中间站'), ['末梢B'])
})

test('reveals requested leaves without exposing unrelated terminals', () => {
  const result = buildCollapsedLeafGraph(nodes, edges, {
    revealedNames: new Set(['末梢A'])
  })

  assert.ok(result.nodes.some((node) => node.name === '末梢A'))
  assert.ok(!result.nodes.some((node) => node.name === '末梢B'))
})

test('keeps a two-station isolated line visible', () => {
  const pairNodes = [{ name: '甲' }, { name: '乙' }]
  const pairEdges = [{ source: '甲', target: '乙' }]
  const result = buildCollapsedLeafGraph(pairNodes, pairEdges)

  assert.equal(result.nodes.length, 2)
  assert.equal(result.edges.length, 1)
})

test('can preserve every terminal for high-voltage filter tiers', () => {
  const result = buildCollapsedLeafGraph(nodes, edges, {
    collapse: false
  })

  assert.equal(result.nodes.length, nodes.length)
  assert.equal(result.edges.length, edges.length)
  assert.equal(result.hiddenLeafNames.size, 0)
})
