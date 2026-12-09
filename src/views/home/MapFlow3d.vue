<template>
  <div ref="el" class="map3d"></div>
</template>

<!-- 示例区域 3D 地图 · 电网潮流态势（index.html initMap3D 移植，props 驱动） -->
<script setup>
import * as echarts from 'echarts'
import 'echarts-gl'
import { onBeforeUnmount, onMounted, ref } from 'vue'
import REGION_GEO from '../../assets/region-geo'

const props = defineProps({
  stations: { type: Array, default: () => [] },   // [{id,name,voltage,geo:[lon,lat]}]
  lines: { type: Array, default: () => [] }       // [{id,name,from,to,voltage,mw,loadRate,fault?}]
})

const el = ref(null)
let chart = null

let chartResizeTimer = 0
function onResize() {
  chart && chart.resize()
}
function scheduleChartResize() {
  clearTimeout(chartResizeTimer)
  chartResizeTimer = window.setTimeout(onResize, 100)
}

onMounted(() => {
  if (!el.value) return
  echarts.registerMap('region', REGION_GEO)
  chart = echarts.init(el.value)
  chart.setOption(buildOption(props.stations, props.lines))
  window.addEventListener('resize', scheduleChartResize)
})

onBeforeUnmount(() => {
  clearTimeout(chartResizeTimer)
  chartResizeTimer = 0
  window.removeEventListener('resize', scheduleChartResize)
  if (chart) { chart.dispose(); chart = null }
})

function buildOption(stations, lines) {
  /* 厂站经纬度查表（id → geo） */
  const GEO = {}
  stations.forEach(s => { GEO[s.id] = s.geo })
  const VC = { 330: '#ffd34a', 110: '#00ff9d', 35: '#d9ecff' }   /* 撞色：金黄/翠绿/淡白，跳出蓝色底图 */
  const VZ = { 330: 4.9, 110: 4.5, 35: 4.2 }   /* 悬浮于地图表面(regionHeight 3.2)上方 */

  const stSeries = [330, 110, 35].map(v => ({
    type: 'scatter3D', coordinateSystem: 'geo3D',
    symbolSize: v === 330 ? 11 : (v === 110 ? 7 : 4),
    data: stations.filter(s => s.voltage === v && GEO[s.id])
      .map(s => ({ name: s.name, value: GEO[s.id].concat([VZ[v]]) })),
    itemStyle: { color: VC[v], opacity: v === 35 ? .9 : 1 },
    label: {
      show: v === 330, formatter: '{b}', position: 'right',
      color: '#ffe9a8', fontSize: 18
    },
    emphasis: { label: { show: true, color: '#ffffff', fontSize: 12 } }
  }))

  const norm = [], fault = []
  /* 县区名称：计算几何中心，以零尺寸散点标签贴附地块上表面（任意视角均朝向观察者） */
  const countyLabels = []
  ;(REGION_GEO.features || []).forEach(f => {
    if (!f.geometry) return
    const polys = f.geometry.type === 'MultiPolygon' ? f.geometry.coordinates : [f.geometry.coordinates]
    const ring = polys[0][0] || []
    let sx = 0, sy = 0
    ring.forEach(pt => { sx += pt[0]; sy += pt[1] })
    if (ring.length) countyLabels.push({ name: f.properties.name, value: [sx / ring.length, sy / ring.length, 3.3] })
  })
  lines.forEach(l => {
    if (l.voltage === 35) return   /* 飞线只保留 330/110kV，避免过密 */
    const a = GEO[l.from], b = GEO[l.to]
    if (!a || !b) return
    const isFault = !!l.fault
    const alt = isFault ? 4.95 : 4.6   /* 线路抬升至地图表面上方（高于厂站点更醒目） */
    const rec = {
      name: l.name, mw: l.mw, lr: l.loadRate,
      coords: [[a[0], a[1], alt], [b[0], b[1], alt]],
      lineStyle: {
        width: l.voltage === 330 ? 3 : 2,
        color: l.voltage === 330 ? 'rgba(0,220,255,.95)' : 'rgba(120,220,255,.8)',
        opacity: 1
      }
    }
    if (isFault) {
      rec.lineStyle = { width: 3, color: '#ff4d5e', opacity: .95 }
      rec.faultMark = true
    }
    ;(isFault ? fault : norm).push(rec)
  })

  /* 预想故障点：取故障线两端 geo 中点，标注名取线路名中（编号 名称）段 */
  let faultPoint = null
  if (fault.length) {
    const c = fault[0].coords
    const m = /（(\d+ [^）]+)）/.exec(fault[0].name)
    const tag = m ? m[1] : fault[0].name
    faultPoint = {
      name: '预想故障点', tip: '预想故障点 · ' + tag,
      value: [(c[0][0] + c[1][0]) / 2, (c[0][1] + c[1][1]) / 2, 5.3],
      label: '预想故障点 · ' + tag
    }
  }

  return {
    backgroundColor: 'transparent',
    tooltip: {
      backgroundColor: '#0b1c3c', borderColor: 'rgba(0,212,255,.4)',
      textStyle: { color: '#dcecff', fontSize: 12 },
      formatter(p) {
        if (p.seriesType === 'scatter3D') return (p.data && p.data.tip) || p.name
        if (p.seriesType === 'lines3D' && p.data) {
          return p.data.name + '<br/><span style="color:#8fa8c9">示意值</span> ' + p.data.mw + ' MW · 负载率 ' + p.data.lr + '%' +
            (p.data.faultMark ? '<br/><span style="color:#ff8ba0">预想故障点（N-1 基准）</span>' : '')
        }
        return p.name
      }
    },
    geo3D: {
      map: 'region', regionHeight: 3.2,
      shading: 'lambert', environment: 'none',
      itemStyle: { color: '#164595', borderColor: '#35d3ff', borderWidth: 2, opacity: .52 },
      /* 分县区微渐变色，增强立体层次（全息半透明） */
      regions: [
        { name: '安定区', itemStyle: { color: '#1d55b5', opacity: .58 } },
        { name: '城东县', itemStyle: { color: '#14479a', opacity: .54 } },
        { name: '城西县', itemStyle: { color: '#1a4fa8', opacity: .56 } },
        { name: '城北县', itemStyle: { color: '#123f85', opacity: .52 } },
        { name: '城东南县', itemStyle: { color: '#17509f', opacity: .55 } },
        { name: '城西', itemStyle: { color: '#164595', opacity: .53 } },
        { name: '城南', itemStyle: { color: '#1e5abb', opacity: .57 } }
      ],
      label: { show: false, color: 'rgba(225,240,255,1)', fontSize: 14.5, fontWeight: 'bold' },
      emphasis: {
        itemStyle: { color: '#2f74d8', opacity: .8 },
        label: { show: true, color: '#ffffff', fontSize: 13, fontWeight: 'bold' }
      },
      light: {
        main: { intensity: 1.45, alpha: 42, beta: 40, shadow: false },
        ambient: { intensity: .42 },
        ambientCubemap: undefined
      },
      postEffect: { enable: true, bloom: { enable: true, bloomIntensity: .22 } },
      viewControl: { autoRotate: false, distance: 115, alpha: 60, beta: 90, minDistance: 60, maxDistance: 200 },
      silent: false
    },
    series: stSeries.concat([
      {
        type: 'lines3D', coordinateSystem: 'geo3D', data: norm,
        symbol: ['none', 'arrow'], symbolSize: 5,
        lineStyle: { opacity: 1 }, effect: { show: true, period: 4.5, trailWidth: 2.6, trailLength: .4, trailColor: '#00ffe1', trailOpacity: 1 }
      },
      {
        type: 'lines3D', coordinateSystem: 'geo3D', data: fault,
        symbol: ['none', 'arrow'], symbolSize: 7,
        lineStyle: { opacity: 1 }, effect: { show: true, period: 2.6, trailWidth: 3, trailLength: .4, trailColor: '#ff4d5e', trailOpacity: 1 }
      },
      {
        type: 'scatter3D', coordinateSystem: 'geo3D', symbolSize: 9,
        data: faultPoint ? [faultPoint] : [],
        itemStyle: { color: '#ff4d5e', opacity: 1 },
        label: { show: true, formatter: () => faultPoint.label, position: 'right',
          color: '#ffb3c2', fontSize: 15 }
      },
      {
        type: 'scatter3D', coordinateSystem: 'geo3D', symbolSize: 0.5, silent: true,
        data: countyLabels,
        itemStyle: { color: 'rgba(0,212,255,0)', opacity: 0 },
        label: { show: true, formatter: '{b}', position: 'top',
          color: '#f2f8ff', fontSize: 30, fontWeight: 'bold' },
        tooltip: { show: false }
      }
    ])
  }
}
</script>

<style scoped>
.map3d { position: absolute; inset: 0; }
</style>

