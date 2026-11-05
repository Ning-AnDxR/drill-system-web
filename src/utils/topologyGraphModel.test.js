import assert from 'node:assert/strict'
import test from 'node:test'
import { buildTopologyViewModel } from './topologyGraphModel.js'

test('folds reversed and parallel station relationships', () => {
  const result = buildTopologyViewModel(
    [
      { name: 'A', voltageKv: 110, degree: 99 },
      { name: 'B', voltageKv: 220, degree: 99 },
      { name: 'C', voltageKv: 110, degree: 99 }
    ],
    [
      { source: 'A', target: 'B', lineId: 'l1' },
      { source: 'B', target: 'A', lineId: 'l2' },
      { source: 'B', target: 'C', lineId: 'l3' }
    ]
  )

  assert.equal(result.edges.length, 2)
  assert.equal(result.duplicateConnectionCount, 1)
  assert.equal(result.neighborsByName.get('A').size, 1)
  assert.deepEqual(
    result.nodes.map((node) => [node.name, node.degree, node.lineCount]),
    [['A', 1, 1], ['B', 2, 2], ['C', 1, 1]]
  )
})

test('ignores invalid and self relationships', () => {
  const result = buildTopologyViewModel(
    [{ name: 'A', voltageKv: 110 }, { name: 'B', voltageKv: 110 }],
    [
      { source: 'A', target: 'A' },
      { source: 'A', target: 'missing' },
      { source: 'A', target: 'B' }
    ]
  )

  assert.equal(result.edges.length, 1)
  assert.equal(result.nodes.find((node) => node.name === 'A').degree, 1)
  assert.equal(result.nodes.find((node) => node.name === 'B').degree, 1)
})

test('remerges duplicate node names by voltage and derives active degree', () => {
  const result = buildTopologyViewModel(
    [
      { name: 'A', voltageKv: 110, id: 'low' },
      { name: 'A', voltageKv: 330, id: 'high' },
      { name: 'B', voltageKv: 110, id: 'b' }
    ],
    [{ source: 'A', target: 'B' }]
  )

  assert.equal(result.nodes.length, 2)
  assert.equal(result.nodes.find((node) => node.name === 'A').id, 'high')
  assert.equal(result.nodes.find((node) => node.name === 'A').degree, 1)
})
