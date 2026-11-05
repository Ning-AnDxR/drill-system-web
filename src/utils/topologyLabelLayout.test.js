import assert from 'node:assert/strict'
import test from 'node:test'
import { estimateLabelWidth, planLabelCollisions } from './topologyLabelLayout.js'

function item(id, x, priority, extra = {}) {
  return {
    id,
    text: `站-${id}`,
    x,
    y: 100,
    fontSize: 12,
    preferredPlacement: 'right',
    priority,
    ...extra
  }
}

test('tries another side before hiding a normal label', () => {
  const result = planLabelCollisions([
    item('A', 100, 20, { fontSize: 30, maxWidth: 60 }),
    item('B', 100, 10, { y: 130, fontSize: 30, maxWidth: 60 })
  ], { width: 500, height: 300 })

  assert.equal(result.get('A').visible, true)
  assert.equal(result.get('B').visible, true)
  assert.equal(result.get('A').placement, 'right')
  assert.notEqual(result.get('B').placement, 'right')
})

test('keeps selected labels visible when space is exhausted', () => {
  const result = planLabelCollisions([
    item('selected', 100, 100, { alwaysVisible: true }),
    item('related', 100, 90, { alwaysVisible: true }),
    item('normal', 100, 10)
  ], { width: 500, height: 300 })

  assert.equal(result.get('selected').visible, true)
  assert.equal(result.get('related').visible, true)
  assert.equal(result.get('normal').visible, false)
})

test('produces stable results and estimates CJK label width', () => {
  const items = [item('B', 140, 10), item('A', 100, 20)]
  const first = planLabelCollisions(items, { width: 500, height: 300 })
  const second = planLabelCollisions(items, { width: 500, height: 300 })

  assert.deepEqual([...first], [...second])
  assert.ok(estimateLabelWidth('兰州变电站', 12) > estimateLabelWidth('A变', 12))
})

test('avoids other station nodes when choosing a label side', () => {
  const result = planLabelCollisions([
    item('A', 200, 20, { y: 150 })
  ], {
    width: 500,
    height: 300,
    obstacles: [
      { id: 'blocker', left: 210, right: 238, top: 138, bottom: 162 }
    ]
  })

  assert.equal(result.get('A').visible, true)
  assert.notEqual(result.get('A').placement, 'right')
})

test('avoids backbone edges before falling back to hiding', () => {
  const result = planLabelCollisions([
    item('A', 200, 20, { y: 150, text: '甲乙丙变', fontSize: 14 })
  ], {
    width: 500,
    height: 300,
    padding: 2,
    edgeObstacles: [
      { a: { x: 224, y: 80 }, b: { x: 224, y: 220 } }
    ]
  })

  assert.equal(result.get('A').visible, true)
  assert.notEqual(result.get('A').placement, 'right')
  assert.equal(result.get('A').edgeCrossings, 0)
})
