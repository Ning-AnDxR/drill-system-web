import assert from 'node:assert/strict'
import test from 'node:test'
import {
  getLabelCandidateBudget,
  getLabelVisibilityRatio,
  getNominalVoltage,
  getStationLabel,
  getStationLabelFontSize,
  getTopWeightNames,
  getVoltageStyle,
  getZoomScreenScale,
  getZoomSizeFactor,
  ZOOM_LOCK_THRESHOLD
} from './topologyVisuals.js'

test('normalizes database voltage values to nominal grades', () => {
  assert.equal(getNominalVoltage(38), 35)
  assert.equal(getNominalVoltage(115), 110)
  assert.equal(getNominalVoltage(230), 220)
  assert.equal(getNominalVoltage(330), 330)
  assert.equal(getNominalVoltage(750), 750)
})

test('uses distinct colors for all supported voltage grades', () => {
  const colors = [35, 110, 220, 330, 500, 750].map(
    (voltage) => getVoltageStyle(voltage).color
  )
  assert.equal(new Set(colors).size, colors.length)
})

test('shows 40% / 60% / all station names at 100% / 120% / 140% zoom', () => {
  assert.equal(getLabelVisibilityRatio(1), 0.4)
  assert.equal(getLabelVisibilityRatio(1.19), 0.4)
  assert.equal(getLabelVisibilityRatio(1.2), 0.6)
  assert.equal(getLabelVisibilityRatio(1.39), 0.6)
  assert.equal(getLabelVisibilityRatio(1.4), 1)
  assert.equal(getLabelVisibilityRatio(2.5), 1)
})

test('uses canvas area and zoom to budget visible labels', () => {
  assert.equal(getLabelCandidateBudget(1000, 600, 1, 200), 30)
  assert.equal(getLabelCandidateBudget(1000, 600, 1.2, 200), 41)
  assert.equal(getLabelCandidateBudget(1000, 600, 1.4, 200), 200)
  assert.equal(getLabelCandidateBudget(1000, 600, 2, 200), 200)
  assert.equal(getLabelCandidateBudget(1000, 600, 2, 18), 18)
})

test('removes repeated city and voltage prefixes from canvas labels', () => {
  assert.equal(getStationLabel('兰州.750kV秦川变'), '秦川变')
  assert.equal(getStationLabel('交流330千伏兰州东变'), '兰州东变')
  assert.equal(getStationLabel('兰州东变'), '兰州东变')
})

test('locks element sizes on screen above 140% zoom', () => {
  assert.equal(getZoomSizeFactor(1), 1)
  assert.equal(getZoomSizeFactor(1.2), 1)
  assert.equal(getZoomSizeFactor(1.4), 1)
  // 屏幕观感尺寸 = 世界尺寸系数 × 缩放，超过阈值后恒等于 1.4 倍基准
  ;[1.5, 2, 3, 4].forEach((zoom) => {
    assert.ok(
      Math.abs(getZoomSizeFactor(zoom) * zoom - ZOOM_LOCK_THRESHOLD) < 1e-6
    )
  })
  assert.equal(getZoomScreenScale(1), 1)
  assert.equal(getZoomScreenScale(1.4), ZOOM_LOCK_THRESHOLD)
  ;[1.5, 2, 3, 4].forEach((zoom) => {
    assert.equal(getZoomScreenScale(zoom), ZOOM_LOCK_THRESHOLD)
  })
})

test('picks the top weight share of station names deterministically', () => {
  const nodes = [
    { name: '甲站', voltageKv: 750, degree: 12 },
    { name: '乙站', voltageKv: 220, degree: 2 },
    { name: '丙站', voltageKv: 110, degree: 1 },
    { name: '丁站', voltageKv: 35, degree: 0 },
    { name: '戊站', voltageKv: 35, degree: 0 }
  ]

  const top40 = getTopWeightNames(nodes, 0.4)
  assert.deepEqual([...top40], ['甲站', '乙站'])
  assert.ok(getTopWeightNames(nodes, 0.6).has('丙站'))
  assert.equal(getTopWeightNames(nodes, 1).size, nodes.length)
  assert.deepEqual([...getTopWeightNames(nodes, 0.4)], [...top40])
})

test('sizes station labels by weight', () => {
  const heavy = getStationLabelFontSize({ voltageKv: 750, degree: 10 })
  const light = getStationLabelFontSize({ voltageKv: 35, degree: 0 })
  assert.ok(heavy > light)
  // 大屏展示基准：普通站至少 11px，重点站最高 13.5px
  assert.ok(light >= 11 && light < 12)
  assert.ok(heavy > 13 && heavy <= 13.5)

  // 权重模式切换后排序依据随之切换
  const degreeTop = getTopWeightNames(
    [
      { name: '枢纽站', voltageKv: 110, degree: 12 },
      { name: '高压站', voltageKv: 750, degree: 1 }
    ],
    0.5,
    'degree'
  )
  assert.deepEqual([...degreeTop], ['枢纽站'])
})
