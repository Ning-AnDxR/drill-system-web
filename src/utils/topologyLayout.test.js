import assert from 'node:assert/strict'
import test from 'node:test'
import { getNodeSize } from '../config/topologyVisuals.js'
import {
  balancePositionsToBox,
  compactRevealedLeaves,
  countEdgeCrossings,
  computeOutlierEdgePenalty,
  computeTopologyHierarchy,
  computeTopologyLayout,
  expandVoltageTierPositions,
  getHardEdgeLimit,
  getTopologyLayoutProfile,
  reduceBackboneCrossings,
  reduceCrossingsByLocalOrbits,
  relaxGraphStress,
  relaxTriangularBackbone,
  repairOutlierEdgePositions,
  spreadBackboneNodes,
  spreadHubBranches,
  separateNodeCollisions
} from './topologyLayout.js'

const nodes = [
  { name: '甲站', voltageKv: 750, degree: 2 },
  { name: '乙站', voltageKv: 330, degree: 2 },
  { name: '丙站', voltageKv: 330, degree: 2 },
  { name: '丁站', voltageKv: 110, degree: 1 },
  { name: '戊站', voltageKv: 110, degree: 1 }
]

const edges = [
  { source: '甲站', target: '乙站' },
  { source: '乙站', target: '丙站' },
  { source: '乙站', target: '丁站' },
  { source: '丙站', target: '戊站' }
]

test('places every node within stable finite coordinates', () => {
  const first = computeTopologyLayout(nodes, edges, { width: 1000, height: 620 })
  const second = computeTopologyLayout(nodes, edges, { width: 1000, height: 620 })

  assert.equal(first.size, nodes.length)
  nodes.forEach((node) => {
    const position = first.get(node.name)
    assert.ok(position)
    assert.ok(Number.isFinite(position.x))
    assert.ok(Number.isFinite(position.y))
    assert.deepEqual(
      position,
      second.get(node.name)
    )
  })
})

test('keeps unrelated components in separate regions', () => {
  const disconnectedNodes = [
    ...nodes,
    { name: '己站', voltageKv: 330, degree: 1 },
    { name: '庚站', voltageKv: 330, degree: 1 }
  ]
  const layout = computeTopologyLayout(disconnectedNodes, edges, {
    width: 1100,
    height: 700
  })
  const firstComponentCenter = averagePoint(
    ['甲站', '乙站', '丙站', '丁站', '戊站'].map((name) => layout.get(name))
  )
  const secondComponentCenter = averagePoint(
    ['己站', '庚站'].map((name) => layout.get(name))
  )

  assert.ok(
    Math.hypot(
      firstComponentCenter.x - secondComponentCenter.x,
      firstComponentCenter.y - secondComponentCenter.y
    ) > 180
  )
})

test('handles graphs with every node at the same voltage', () => {
  const uniformNodes = nodes.map((node) => ({ ...node, voltageKv: 330 }))
  const layout = computeTopologyLayout(uniformNodes, edges, {
    width: 900,
    height: 560
  })

  assert.equal(layout.size, uniformNodes.length)
  assert.notDeepEqual(layout.get('乙站'), layout.get('丙站'))
})

test('fills both canvas dimensions while keeping the graph stable', () => {
  // 只保留一个主根后，第一层需要足够多的「枝干」节点才能围出完整椭圆；
  // 这里用 1 个根站 + 24 个成环的中间站（没有度 1 叶子），
  // 确保检验的是同心圆形状本身，而不是叶子挂在父节点外侧后的包围盒。
  const ringCount = 24
  const starNodes = Array.from({ length: ringCount + 1 }, (_, index) => ({
    name: `站-${index}`,
    voltageKv: index === 0 ? 750 : 330,
    degree: index === 0 ? ringCount : 3
  }))
  const starEdges = [
    ...Array.from({ length: ringCount }, (_, index) => ({
      source: '站-0',
      target: `站-${index + 1}`
    })),
    // 中间站之间成环，保证 25 个点是一个连通分量（否则会拆成 24 个独立分支）
    ...Array.from({ length: ringCount }, (_, index) => ({
      source: `站-${index + 1}`,
      target: `站-${index === ringCount - 1 ? 1 : index + 2}`
    }))
  ]
  // 显式给 1.2：这条用例检验的是参数生效，而不是当前默认值
  const layout = computeTopologyLayout(starNodes, starEdges, {
    width: 900,
    height: 560,
    aspectRatio: 1.2
  })
  const values = [...layout.values()]
  const width = Math.max(...values.map((point) => point.x))
    - Math.min(...values.map((point) => point.x))
  const height = Math.max(...values.map((point) => point.y))
    - Math.min(...values.map((point) => point.y))

  // 空间均衡允许轻微各向异性拉伸，确保横纵两个方向都铺满可用区域
  assert.ok(height / 560 > 0.85)
  assert.ok(width / 900 > 0.85)
})

test('keeps every high-degree leaf visible without stacking them', () => {
  const leafCount = 12
  const starNodes = [
    { name: '根站', voltageKv: 750, degree: 2 },
    { name: '母站', voltageKv: 330, degree: leafCount + 1 },
    ...Array.from({ length: leafCount }, (_, index) => ({
      name: `末端-${index}`,
      voltageKv: 110,
      degree: 1
    }))
  ]
  const starEdges = [
    { source: '根站', target: '母站' },
    ...starNodes.slice(2).map((node) => ({
      source: '母站',
      target: node.name
    }))
  ]
  const layout = computeTopologyLayout(starNodes, starEdges, {
    width: 1000,
    height: 620
  })

  assert.equal(layout.size, starNodes.length)
  for (let first = 0; first < starNodes.length; first += 1) {
    for (let second = first + 1; second < starNodes.length; second += 1) {
      const a = layout.get(starNodes[first].name)
      const b = layout.get(starNodes[second].name)
      assert.ok(
        Math.hypot(a.x - b.x, a.y - b.y) >= 30,
        `${starNodes[first].name} 与 ${starNodes[second].name} 不应重叠`
      )
    }
  }
})

test('spreads crowded backbone nodes while keeping them inside the canvas', () => {
  const component = [
    { name: '枢纽A', voltageKv: 750, degree: 6 },
    { name: '枢纽B', voltageKv: 330, degree: 5 }
  ]
  const positions = new Map([
    ['枢纽A', { x: 498, y: 300 }],
    ['枢纽B', { x: 506, y: 300 }]
  ])
  const box = { left: 0, top: 0, width: 1000, height: 600 }
  const spread = spreadBackboneNodes(positions, component, box)
  const first = spread.get('枢纽A')
  const second = spread.get('枢纽B')

  assert.ok(Math.hypot(first.x - second.x, first.y - second.y) >= 44)
  assert.ok(first.x >= 0 && first.x <= 1000)
  assert.ok(second.x >= 0 && second.x <= 1000)
})

test('separates overlapping station symbols without moving the whole graph', () => {
  const crowdedNodes = Array.from({ length: 8 }, (_, index) => ({
    name: `重叠站-${index}`,
    voltageKv: index < 3 ? 750 : 110,
    degree: index < 3 ? 8 : 2
  }))
  const positions = new Map(
    crowdedNodes.map((node, index) => [
      node.name,
      {
        x: 500 + (index % 4) * 9,
        y: 300 + Math.floor(index / 4) * 9
      }
    ])
  )
  const box = { left: 0, top: 0, width: 1000, height: 600 }
  const separated = separateNodeCollisions(positions, crowdedNodes, box)

  for (let first = 0; first < crowdedNodes.length; first += 1) {
    const firstNode = crowdedNodes[first]
    const firstPosition = separated.get(firstNode.name)
    assert.ok(firstPosition.x >= 0 && firstPosition.x <= 1000)
    assert.ok(firstPosition.y >= 0 && firstPosition.y <= 600)
    for (let second = first + 1; second < crowdedNodes.length; second += 1) {
      const secondNode = crowdedNodes[second]
      const secondPosition = separated.get(secondNode.name)
      const requiredDistance = (
        getNodeSize(firstNode) + getNodeSize(secondNode)
      ) / 2 + 4
      assert.ok(
        Math.hypot(
          firstPosition.x - secondPosition.x,
          firstPosition.y - secondPosition.y
        ) >= requiredDistance - 0.01
      )
    }
  }
  assert.deepEqual(
    [...separateNodeCollisions(positions, crowdedNodes, box)],
    [...separated]
  )
})

test('compacts a revealed terminal leaf to a short attachment edge', () => {
  const component = [
    { name: '主干站', voltageKv: 330, degree: 4 },
    { name: '末端站', voltageKv: 110, degree: 1 }
  ]
  const positions = new Map([
    ['主干站', { x: 500, y: 300 }],
    ['末端站', { x: 900, y: 300 }]
  ])
  const box = { left: 0, top: 0, width: 1000, height: 600 }
  const compacted = compactRevealedLeaves(
    positions,
    component,
    [['主干站', '末端站']],
    box
  )
  const parent = compacted.get('主干站')
  const leaf = compacted.get('末端站')

  assert.ok(Math.hypot(leaf.x - parent.x, leaf.y - parent.y) <= 104)
})

test('fans clustered branches around a hub without moving the backbone', () => {
  const component = [
    { name: '枢纽站', voltageKv: 330, degree: 5 },
    { name: '主干邻站', voltageKv: 750, degree: 3 },
    { name: '分支A', voltageKv: 110, degree: 2 },
    { name: '分支B', voltageKv: 110, degree: 2 },
    { name: '分支C', voltageKv: 110, degree: 2 }
  ]
  const positions = new Map([
    ['枢纽站', { x: 300, y: 300 }],
    ['主干邻站', { x: 200, y: 300 }],
    ['分支A', { x: 310, y: 272 }],
    ['分支B', { x: 332, y: 277 }],
    ['分支C', { x: 328, y: 289 }]
  ])
  const edges = [
    ['枢纽站', '主干邻站'],
    ['枢纽站', '分支A'],
    ['枢纽站', '分支B'],
    ['枢纽站', '分支C']
  ]
  const fanned = spreadHubBranches(
    positions,
    component,
    edges,
    { left: 0, top: 0, width: 600, height: 400 }
  )
  const hub = fanned.get('枢纽站')
  const angles = ['分支A', '分支B', '分支C']
    .map((name) => {
      const point = fanned.get(name)
      return Math.atan2(point.y - hub.y, point.x - hub.x)
    })
    .sort((first, second) => first - second)

  assert.deepEqual(fanned.get('主干邻站'), positions.get('主干邻站'))
  assert.ok(angles[1] - angles[0] >= 25 * Math.PI / 180)
  assert.ok(angles[2] - angles[1] >= 25 * Math.PI / 180)
})

test('prefers high-voltage corridors when building the backbone hierarchy', () => {
  const hierarchyNodes = [
    { name: '根站', voltageKv: 750 },
    { name: '低压站A', voltageKv: 110 },
    { name: '低压站B', voltageKv: 110 },
    { name: '高压枢纽', voltageKv: 500 },
    { name: '目标站', voltageKv: 500 }
  ]
  const nodeByName = new Map(hierarchyNodes.map((node) => [node.name, node]))
  const adjacency = new Map([
    ['根站', new Set(['低压站A', '高压枢纽'])],
    ['低压站A', new Set(['根站', '低压站B'])],
    ['低压站B', new Set(['低压站A', '目标站'])],
    ['高压枢纽', new Set(['根站', '目标站'])],
    ['目标站', new Set(['低压站B', '高压枢纽'])]
  ])
  const hierarchy = computeTopologyHierarchy(
    hierarchyNodes,
    [hierarchyNodes[0]],
    adjacency,
    nodeByName
  )

  assert.equal(hierarchy.parents.get('目标站'), '高压枢纽')
  assert.equal(hierarchy.depths.get('目标站'), 2)
  assert.ok(hierarchy.distances.get('目标站') < 3)
})

test('switches solver work by graph size', () => {
  assert.equal(getTopologyLayoutProfile(80, 120).name, 'full')
  assert.equal(getTopologyLayoutProfile(180, 300).name, 'balanced')
  assert.equal(getTopologyLayoutProfile(320, 700).name, 'overview')
  assert.equal(
    getTopologyLayoutProfile(180, 300, { layoutProfile: 'overview' }).name,
    'overview'
  )
  assert.ok(getTopologyLayoutProfile(80, 120).pairSwapBudget > 0)
  assert.ok(
    getTopologyLayoutProfile(320, 700).relaxIterations
      < getTopologyLayoutProfile(80, 120).relaxIterations
  )
})

test('penalizes only the anomalous long edges', () => {
  const component = [
    { name: 'A', voltageKv: 330 },
    { name: 'B', voltageKv: 330 },
    { name: 'C', voltageKv: 750 }
  ]
  const positions = new Map([
    ['A', { x: 0, y: 0 }],
    ['B', { x: 100, y: 0 }],
    ['C', { x: 1100, y: 0 }]
  ])
  const shortEdges = Array.from({ length: 9 }, () => ['A', 'B'])
  const penalty = computeOutlierEdgePenalty(
    positions,
    [...shortEdges, ['A', 'C']],
    component
  )
  const uniformPenalty = computeOutlierEdgePenalty(
    positions,
    shortEdges,
    component
  )

  assert.ok(penalty > 0)
  assert.equal(uniformPenalty, 0)
})

test('hard-repairs an outlier edge by moving its lower-priority endpoint', () => {
  const box = { left: 0, top: 0, width: 1000, height: 600 }
  const component = [
    { name: '高压站', voltageKv: 750, degree: 3 },
    { name: '低压站', voltageKv: 330, degree: 1 }
  ]
  const positions = new Map([
    ['高压站', { x: 700, y: 300, depth: 0 }],
    ['低压站', { x: 100, y: 300, depth: 1 }]
  ])
  const repaired = repairOutlierEdgePositions(
    positions,
    [['高压站', '低压站']],
    component,
    box
  )
  const first = repaired.get('高压站')
  const second = repaired.get('低压站')
  const repairedLength = Math.hypot(second.x - first.x, second.y - first.y)

  assert.equal(getHardEdgeLimit(box), 210)
  assert.ok(repairedLength < 600)
  assert.ok(repairedLength <= getHardEdgeLimit(box))
  assert.ok(repaired.get('高压站').x >= 0 && repaired.get('高压站').x <= 1000)
  assert.ok(repaired.get('低压站').x >= 0 && repaired.get('低压站').x <= 1000)
})

test('balances a component across its full allocated box', () => {
  const positions = new Map([
    ['A', { x: 100, y: 100 }],
    ['B', { x: 400, y: 100 }],
    ['C', { x: 100, y: 300 }],
    ['D', { x: 400, y: 300 }]
  ])
  const box = { left: 0, top: 0, width: 1000, height: 600 }
  balancePositionsToBox(positions, box)
  const xs = [...positions.values()].map((position) => position.x)
  const ys = [...positions.values()].map((position) => position.y)

  assert.ok((Math.min(...xs) + Math.max(...xs)) / 2 === box.width / 2)
  assert.ok((Math.min(...ys) + Math.max(...ys)) / 2 === box.height / 2)
  assert.ok(Math.max(...xs) - Math.min(...xs) > 880)
  assert.ok(Math.max(...ys) - Math.min(...ys) > 500)
})

test('expands only the 330kV tier and leaves other tier positions unchanged', () => {
  const names = Array.from({ length: 8 }, (_, index) => `站-${index}`)
  const createPositions = () => new Map(names.map((name, index) => [
    name,
    {
      x: 500 + (index % 3) * 16,
      y: 300 + Math.floor(index / 3) * 16
    }
  ]))
  const box = { left: 0, top: 0, width: 1000, height: 600 }
  const original = createPositions()
  const otherTier = new Map(
    [...original].map(([name, point]) => [name, { ...point }])
  )
  const expanded = new Map(
    [...original].map(([name, point]) => [name, { ...point }])
  )

  expandVoltageTierPositions(otherTier, box, 220)
  expandVoltageTierPositions(expanded, box, 330)
  const spanX = (positions) => {
    const values = [...positions.values()]
    return Math.max(...values.map((point) => point.x))
      - Math.min(...values.map((point) => point.x))
  }

  assert.deepEqual(otherTier, original)
  assert.ok(spanX(expanded) > spanX(original) * 1.4)
})

test('keeps small components compact and only centers them', () => {
  const positions = new Map([
    ['A', { x: 100, y: 100 }],
    ['B', { x: 300, y: 100 }],
    ['C', { x: 200, y: 200 }]
  ])
  const box = { left: 0, top: 0, width: 1000, height: 600 }
  balancePositionsToBox(positions, box, { minNodesToStretch: 8 })
  const xs = [...positions.values()].map((position) => position.x)
  const ys = [...positions.values()].map((position) => position.y)

  assert.ok(Math.max(...xs) - Math.min(...xs) < 300)
  assert.ok(Math.max(...ys) - Math.min(...ys) < 300)
  assert.equal((Math.min(...xs) + Math.max(...xs)) / 2, 500)
  assert.equal((Math.min(...ys) + Math.max(...ys)) / 2, 300)
})

test('triangular backbone relaxation removes a simple crossing deterministically', () => {
  const positions = new Map([
    ['A', { x: 80, y: 80 }],
    ['B', { x: 320, y: 320 }],
    ['C', { x: 320, y: 80 }],
    ['D', { x: 80, y: 320 }]
  ])
  const edges = [['A', 'C'], ['B', 'D'], ['A', 'B'], ['C', 'D']]
  const box = { left: 0, top: 0, width: 400, height: 400 }
  const first = reduceBackboneCrossings(
    relaxTriangularBackbone(positions, edges, box, { meshIterations: 72 }),
    edges,
    box,
    3
  )
  const second = reduceBackboneCrossings(
    relaxTriangularBackbone(positions, edges, box, { meshIterations: 72 }),
    edges,
    box,
    3
  )

  assert.deepEqual([...first], [...second])
  assert.ok(countEdgeCrossings(first, edges) < countEdgeCrossings(positions, edges))
  ;[...first.values()].forEach((position) => {
    assert.ok(Number.isFinite(position.x))
    assert.ok(Number.isFinite(position.y))
  })
})

test('stress embedding keeps graph neighbours together and removes outlier edges', () => {
  const names = Array.from({ length: 10 }, (_, index) => `站-${index}`)
  const edges = [
    ...Array.from({ length: 9 }, (_, index) => [`站-${index}`, `站-${index + 1}`]),
    ['站-0', '站-4'],
    ['站-2', '站-6'],
    ['站-5', '站-9'],
    ['站-1', '站-7']
  ]
  const positions = new Map(names.map((name, index) => [
    name,
    {
      x: index % 2 === 0 ? 24 : 976,
      y: 24 + index * 58,
      depth: index
    }
  ]))
  const original = new Map(
    [...positions].map(([name, position]) => [name, { ...position }])
  )
  const box = { left: 0, top: 0, width: 1000, height: 620 }
  const embedded = relaxGraphStress(positions, edges, box, {
    iterations: 120,
    aspectRatio: 2
  })

  assert.ok(embedded)
  const lengths = edges.map(([source, target]) => Math.hypot(
    embedded.get(source).x - embedded.get(target).x,
    embedded.get(source).y - embedded.get(target).y
  ))
  const originalLengths = edges.map(([source, target]) => Math.hypot(
    original.get(source).x - original.get(target).x,
    original.get(source).y - original.get(target).y
  ))
  assert.ok(Math.max(...lengths) < Math.max(...originalLengths) * 0.7)
  assert.ok(Number.isFinite(countEdgeCrossings(embedded, edges)))
  names.forEach((name) => {
    assert.equal(embedded.get(name).depth, positions.get(name).depth)
    assert.ok(embedded.get(name).x >= 0 && embedded.get(name).x <= box.width)
    assert.ok(embedded.get(name).y >= 0 && embedded.get(name).y <= box.height)
  })
})

test('local orbit search does not increase crossings or exceed edge limits', () => {
  const positions = new Map([
    ['A', { x: 80, y: 80 }],
    ['B', { x: 320, y: 320 }],
    ['C', { x: 320, y: 80 }],
    ['D', { x: 80, y: 320 }]
  ])
  const edges = [['A', 'B'], ['C', 'D'], ['A', 'C'], ['B', 'D']]
  const box = { left: 0, top: 0, width: 400, height: 400 }
  const optimized = reduceCrossingsByLocalOrbits(positions, edges, box, 3)
  const lengths = edges.map(([source, target]) => Math.hypot(
    optimized.get(source).x - optimized.get(target).x,
    optimized.get(source).y - optimized.get(target).y
  ))

  assert.ok(
    countEdgeCrossings(optimized, edges)
      <= countEdgeCrossings(positions, edges)
  )
  const originalLengths = edges.map(([source, target]) => Math.hypot(
    positions.get(source).x - positions.get(target).x,
    positions.get(source).y - positions.get(target).y
  ))
  assert.ok(Math.max(...lengths) <= Math.max(...originalLengths))
})

function averagePoint(points) {
  return points.reduce(
    (result, point) => ({
      x: result.x + point.x / points.length,
      y: result.y + point.y / points.length
    }),
    { x: 0, y: 0 }
  )
}
