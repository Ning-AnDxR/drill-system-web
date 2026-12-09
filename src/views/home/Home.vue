<template>
  <div v-if="d" class="pt-page home-page">
    <!-- 统计卡 -->
    <div class="stat-row">
      <div class="pt-card pt-corner stat-card" v-for="s in stats" :key="s.key" @click="onStat(s)" :style="{'--accent': s.color}">
        <i class="c1"></i><i class="c2"></i>
        <span class="stat-aura" aria-hidden="true"></span>
        <span class="stat-scan" aria-hidden="true"></span>
        <div class="stat-top">
          <div>
            <div class="stat-label">{{ s.label }}</div>
            <div class="stat-num pt-num" :style="{color:'var(--accent)','text-shadow':'0 0 12px '+glow(s.color)}">{{ s.show }}<span class="stat-unit">{{ s.unit }}</span></div>
          </div>
          <div class="stat-icon-wrap"><el-icon class="ic"><component :is="s.icon" /></el-icon></div>
        </div>
        <div class="stat-sub">{{ s.sub }}</div>
      </div>
    </div>

    <!-- 主体三栏：左（概况+预警+演练）/ 中（3D地图通顶到底）/ 右（统计图+快捷入口） -->
    <div class="main-row">
      <div class="left-col">
        <div class="pt-card pt-corner acc-blue pt-fill">
          <i class="c1"></i><i class="c2"></i>
          <div class="pt-card-title">电网概况</div>
          <div class="pt-scroll pt-grow">
            <div class="station-summary">
              <div class="kv"><span>厂站数量</span><b>{{ d.grid.stationTotal }} 座</b></div>
              <div class="voltage-counts">
                <div v-for="item in d.grid.stationVoltages" :key="item.label" class="voltage-item">
                  <span>{{ item.label }}</span>
                  <b>{{ item.value }}</b>
                </div>
              </div>
            </div>
            <div class="kv"><span>线路数量</span><b>{{ d.grid.lines }}</b></div>
            <div class="kv"><span>主变台数</span><b>{{ d.grid.transformers }}</b></div>
            <div class="kv"><span>当前运行方式</span><b style="color:var(--pt-ok)"><span class="pt-pulse" style="margin-right:5px"></span>{{ d.grid.mode }}</b></div>
          </div>
        </div>
        <div class="pt-card pt-corner acc-amber pt-fill">
          <i class="c1"></i><i class="c2"></i>
          <div class="pt-card-title">失效预警</div>
          <div class="pt-scroll pt-grow">
            <div class="warn-item" v-for="w in d.warnings" :key="w.plan" @click="goWarn(w)">
              <div class="warn-bar"></div>
              <div>
                <div class="warn-name">{{ w.plan }}</div>
                <div class="warn-reason">{{ w.reason }} · {{ w.date }}</div>
              </div>
            </div>
          </div>
        </div>
        <div class="pt-card pt-corner acc-blue drill-table pt-fill">
          <i class="c1"></i><i class="c2"></i>
          <div class="pt-card-title">最近演练</div>
          <div class="drill-list">
            <el-table :data="d.drills.slice(0,4)" size="small" height="100%">
              <el-table-column prop="name" label="演练名称" min-width="170" show-overflow-tooltip></el-table-column>
              <el-table-column prop="time" label="时间" width="140"></el-table-column>
            </el-table>
          </div>
        </div>
      </div>

      <!-- 中央：示例区域 3D 地图 · 电网潮流态势 -->
      <div class="pt-card pt-corner acc-cyan pt-fill flow-card">
        <i class="c1"></i><i class="c2"></i>
        <div class="pt-card-title">
          区域电网 · 潮流态势
          <em class="map-source" title="内置示意网架，潮流与负载率为演示值，不代表实时调度数据">示意网架 · 非实时潮流</em>
        </div>
        <div class="map-legend">
          <span><i style="background:#ffd34a;box-shadow:0 0 6px #ffd34a"></i>330kV 枢纽变</span>
          <span><i style="background:#00ff9d;box-shadow:0 0 6px #00ff9d"></i>110kV 厂站</span>
          <span><i style="background:#d9ecff"></i>35kV 厂站</span>
          <span><i style="background:#00ffe1;box-shadow:0 0 6px #00ffe1"></i>潮流飞线（330/110kV）</span>
        </div>
        <div class="flow-wrap">
          <MapFlow3d v-if="mapReady" :stations="d.mapStations" :lines="d.mapLines" />
        </div>
      </div>

      <div class="right-col">
        <div class="pt-card pt-corner acc-purple pt-fill">
          <i class="c1"></i><i class="c2"></i>
          <div class="pt-card-title">预案产出分布</div>
          <div ref="distEl" class="chart-fill"></div>
        </div>
        <div class="pt-card pt-corner acc-green pt-fill">
          <i class="c1"></i><i class="c2"></i>
          <div class="pt-card-title">月度编制量（近12月）</div>
          <div ref="monthEl" class="chart-fill"></div>
        </div>
        <div class="pt-card pt-corner acc-cyan pt-fill quick-card">
          <i class="c1"></i><i class="c2"></i>
          <div class="pt-card-title">快捷入口</div>
          <div class="quick-grid">
            <router-link class="quick-btn" v-for="q in quicks" :key="q.label" :to="q.to">
              <el-icon><component :is="q.icon" /></el-icon><span>{{ q.label }}</span>
            </router-link>
          </div>
        </div>
      </div>
    </div>
  </div>

  <!-- 数据未就绪 / 加载失败占位 -->
  <div v-else class="pt-page home-page">
    <div class="pt-card pt-fill fail-fill">
      <span class="fail-txt">{{ failed ? '数据加载失败' : '数据加载中…' }}</span>
    </div>
  </div>
</template>

<!-- 首页驾驶舱（index.html 121~233 模板 + 15~119 样式移植，script setup 对接 /api/home/summary） -->
<script setup>
import * as echarts from 'echarts/core'
import { LineChart, PieChart } from 'echarts/charts'
import { GridComponent, LegendComponent, TooltipComponent } from 'echarts/components'
import { CanvasRenderer, SVGRenderer } from 'echarts/renderers'
import { Bell, Clock, DataAnalysis, Document, EditPen, FolderOpened, Share, VideoPlay, Warning } from '@element-plus/icons-vue'
import { ElMessage } from 'element-plus'
import { computed, defineAsyncComponent, markRaw, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { useRouter } from 'vue-router'
import { homeSummary } from '../../api/home'
import { useUserStore } from '../../stores/user'
echarts.use([PieChart, LineChart, TooltipComponent, LegendComponent, GridComponent, CanvasRenderer, SVGRenderer])

const MapFlow3d = defineAsyncComponent(() => import('./MapFlow3d.vue'))

const router = useRouter()
const store = useUserStore()

const d = shallowRef(null)
const failed = ref(false)
const stats = ref([])
const mapReady = ref(false)
let monthlyChartTimer = 0
let distChartTimer = 0
let mapDeferTimer = 0
const distEl = ref(null)
const monthEl = ref(null)
let distChart = null
let monthChart = null
let unmounted = false

/* 统计卡图标：key → EP icon 组件（markRaw 防止组件被 reactive 代理） */
const STAT_ICONS = { plans: markRaw(FolderOpened), pending: markRaw(Clock), faults: markRaw(Warning), warnings: markRaw(Bell) }
const PLAN_DIST_COLORS = ['#56d7f2', '#5b91e8', '#52d6a5', '#e7bc63', '#e47f90', '#9e8bea', '#61c9c0', '#e19a69']

/* 快捷入口：按 store.menus flatten 的 path 集合过滤，无权限不渲染 */
const QUICKS = [
  { label: '全网拓扑', path: '/topology', to: '/topology', icon: Share },
  { label: '预想故障集', path: '/fault-set', to: '/fault-set', icon: Warning },
  { label: '预案编制', path: '/plan-edit', to: '/plan-edit', icon: EditPen },
  { label: '预案验证·校核', path: '/plan-verify', to: '/plan-verify', icon: DataAnalysis },
  { label: '预案验证·推演', path: '/plan-verify', to: { path: '/plan-verify', query: { view: 'drill' } }, icon: VideoPlay },
  { label: '校验报告', path: '/report', to: '/report', icon: Document }
]
const quicks = computed(() => {
  const allowed = new Set()
  const walk = list => (list || []).forEach(m => {
    if (m.path) allowed.add(m.path)
    if (m.children) walk(m.children)
  })
  walk(store.menus)
  return QUICKS.filter(q => allowed.has(q.path))
})

onMounted(async () => {
  try {
    d.value = await homeSummary()
  } catch (e) {
    if (!unmounted) failed.value = true
  }
})

/* 数据到达后再初始化统计数字与图表（DOM 随 v-if 渲染） */
watch(d, v => {
  if (!v) return
  stats.value = (v.stats || []).map(s => ({ ...s, target: s.value, show: 0, icon: STAT_ICONS[s.key] || Share }))
  nextTick(() => {
    if (unmounted) return
    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    const chartDelay = reducedMotion ? 0 : 360
    const monthlyDelay = chartDelay + 320
    const mapDelay = reducedMotion ? 500 : 1250

    // 统计卡数字先动；2D 图错峰初始化，3D 地图放到图表入场后，
    // 避免 ECharts、echarts-gl、CSS 动画和 Vue 更新在同一帧争抢主线程。
    stats.value.forEach(countUp)
    distChartTimer = window.setTimeout(() => {
      if (!unmounted) initDist(v)
    }, chartDelay)
    monthlyChartTimer = window.setTimeout(() => {
      if (!unmounted) initMonthly(v)
    }, monthlyDelay)
    mapDeferTimer = window.setTimeout(() => {
      if (!unmounted) mapReady.value = true
    }, mapDelay)
  })
})

onBeforeUnmount(() => {
  unmounted = true
  clearTimeout(chartResizeTimer)
  chartResizeTimer = 0
  clearTimeout(distChartTimer)
  distChartTimer = 0
  clearTimeout(monthlyChartTimer)
  monthlyChartTimer = 0
  clearTimeout(mapDeferTimer)
  mapDeferTimer = 0
  mapReady.value = false
  window.removeEventListener('resize', scheduleChartResize)
  if (distChart) { distChart.dispose(); distChart = null }
  if (monthChart) { monthChart.dispose(); monthChart = null }
})

let chartResizeTimer = 0
function onResize() {
  distChart && distChart.resize()
  monthChart && monthChart.resize()
}
function scheduleChartResize() {
  clearTimeout(chartResizeTimer)
  chartResizeTimer = window.setTimeout(onResize, 100)
}

/* 数字缓动（index.html 264~272 平移）：三次缓出，1300ms */
function countUp(s) {
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
    s.show = s.target
    return
  }
  let start = null
  const dur = 320
  function frame(ts) {
    if (!start) start = ts
    const p = Math.min((ts - start) / dur, 1)
    s.show = Math.round(s.target * (1 - Math.pow(1 - p, 3)))
    if (p < 1) requestAnimationFrame(frame)
    else s.show = s.target
  }
  requestAnimationFrame(frame)
}

/* ---- 预案产出分布：按 PLAN_INFO 实际类型动态统计 ---- */
function initDist(v) {
  if (!distEl.value) return
  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  distChart = echarts.init(distEl.value, null, { renderer: 'svg', useDirtyRect: true })
  const keys = Object.keys(v.planDist || {})
  const total = keys.reduce((sum, key) => sum + Number(v.planDist[key] || 0), 0)
  distChart.setOption({
    animation: !reducedMotion,
    animationDuration: 240,
    animationEasing: 'cubicOut',
    tooltip: {
      trigger: 'item',
      formatter: '{b}<br/>{c} 份 · {d}%',
      backgroundColor: '#0a1b31',
      borderColor: 'rgba(86,215,242,.42)',
      textStyle: { color: '#d8e6f2' }
    },
    legend: { type: 'scroll', bottom: 0, textStyle: { color: '#b7c9da', fontSize: 11 }, itemWidth: 12, itemHeight: 8, pageIconColor: '#56d7f2', pageTextStyle: { color: '#b7c9da' } },
    series: [{
      type: 'pie', radius: ['44%', '68%'], center: ['50%', '44%'],
      label: { show: false },
      itemStyle: { borderColor: '#071427', borderWidth: 3, borderRadius: 2 },
      emphasis: { scaleSize: 4 },
      animationDuration: 240,
      animationEasing: 'cubicOut',
      animationDurationUpdate: 0,
      progressive: 200,
      data: keys.map((k, i) => {
        const color = PLAN_DIST_COLORS[i % PLAN_DIST_COLORS.length]
        return {
          name: k,
          value: v.planDist[k],
          itemStyle: {
            color,
            shadowBlur: 12,
            shadowColor: rgbaColor(color, .38),
            shadowOffsetY: 1
          },
          emphasis: {
            itemStyle: {
              shadowBlur: 20,
              shadowColor: rgbaColor(color, .58),
              shadowOffsetY: 2
            }
          }
        }
      })
    }, {
      type: 'pie', radius: ['0%', '0%'], center: ['50%', '44%'],
      label: { show: true, position: 'center', formatter: total + '\n总数', fontSize: 15, fontWeight: 'bold', color: '#eaf6ff', lineHeight: 20 }
    }]
  })
  window.addEventListener('resize', scheduleChartResize)
}

/* ---- 月度编制量 渐变面积线（index.html initMonthly 平移） ---- */
function initMonthly(v) {
  if (!monthEl.value) return
  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  monthChart = echarts.init(monthEl.value, null, { renderer: 'svg', useDirtyRect: true })
  monthChart.setOption({
    animation: !reducedMotion,
    animationDuration: 260,
    animationEasing: 'linear',
    grid: { left: 36, right: 14, top: 22, bottom: 24 },
    tooltip: { trigger: 'axis', backgroundColor: '#0b1c3c', borderColor: 'rgba(0,212,255,.4)', textStyle: { color: '#dcecff' } },
    xAxis: { type: 'category', boundaryGap: false, data: (v.monthly || []).map(x => x.m), axisLine: { lineStyle: { color: 'rgba(0,212,255,.3)' } }, axisLabel: { color: '#8fa8c9', fontSize: 10 } },
    yAxis: { type: 'value', splitLine: { lineStyle: { color: 'rgba(0,212,255,.1)' } }, axisLabel: { color: '#8fa8c9' } },
    series: [{
      type: 'line',
      smooth: true,
      showSymbol: false,
      symbolSize: 5,
      sampling: 'lttb',
      data: (v.monthly || []).map(x => x.v),
      lineStyle: {
        color: '#00ff9d',
        width: 2.2,
        shadowColor: 'rgba(0, 255, 157, .32)',
        shadowBlur: 8,
        shadowOffsetY: 1
      },
      itemStyle: { color: '#00ff9d', borderColor: '#060d1f', borderWidth: 2 },
      areaStyle: { opacity: .82, color: { type: 'linear', x: 0, y: 0, x2: 0, y2: 1, colorStops: [
        { offset: 0, color: 'rgba(0,255,157,.34)' }, { offset: 1, color: 'rgba(0,255,157,0)' }
      ] } },
      animationDuration: 260,
      animationEasing: 'linear',
      animationDurationUpdate: 0,
      progressive: 200
    }]
  })
}

function rgbaColor(hex, alpha) {
  const n = parseInt(hex.slice(1), 16)
  return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + alpha + ')'
}

function glow(hex) {
  return rgbaColor(hex, .7)
}

function onStat(s) {
  if (s.to) router.push(s.to)
}

function goWarn(w) {
  if (w.to) { router.push(w.to); return }
  ElMessage.info('演示环境：跳转预案「' + w.plan + '」联动校核')
}

</script>

<style scoped>
/* 统计卡 HUD（紧凑一屏版） */
.stat-row{flex:0 0 118px;display:grid;grid-template-columns:repeat(4,1fr);gap:12px;}
.stat-card{
  padding:14px 16px;
  overflow:hidden;
  cursor:pointer;
  isolation:isolate;
  border-color:color-mix(in srgb,var(--accent) 20%,var(--pt-border));
  animation:stat-card-in .48s cubic-bezier(.2,.72,.3,1) both;
}
.stat-card:nth-child(2){animation-delay:.055s}
.stat-card:nth-child(3){animation-delay:.11s}
.stat-card:nth-child(4){animation-delay:.165s}
.stat-card::before{
  border-top-color:var(--accent);
  border-left-color:var(--accent);
  filter:drop-shadow(0 0 4px color-mix(in srgb,var(--accent) 60%,transparent));
}
.stat-card::after{
  border-top-color:var(--accent);
  border-right-color:var(--accent);
  filter:drop-shadow(0 0 4px color-mix(in srgb,var(--accent) 60%,transparent));
}
.stat-card>i.c1,.stat-card>i.c2{
  border-color:var(--accent);
  opacity:.72;
  filter:drop-shadow(0 0 4px color-mix(in srgb,var(--accent) 50%,transparent));
  transition:opacity .25s,filter .25s;
}
.stat-aura{
  position:absolute;
  inset:0;
  z-index:0;
  pointer-events:none;
  background:
    radial-gradient(circle at 84% 18%,color-mix(in srgb,var(--accent) 14%,transparent),transparent 36%),
    linear-gradient(115deg,transparent 55%,color-mix(in srgb,var(--accent) 5%,transparent));
  opacity:.5;
  transition:opacity .3s ease;
}
.stat-scan{
  position:absolute;
  top:-25%;
  bottom:-25%;
  left:-42%;
  z-index:1;
  width:32%;
  pointer-events:none;
  opacity:0;
  transform:skewX(-18deg);
  background:linear-gradient(90deg,transparent,color-mix(in srgb,var(--accent) 17%,transparent),transparent);
  animation:stat-scan-in 1.05s .22s ease-out both;
}
.stat-card:hover{
  transform:translateY(-3px);
  border-color:color-mix(in srgb,var(--accent) 48%,var(--pt-border));
  box-shadow:
    0 0 0 1px color-mix(in srgb,var(--accent) 9%,transparent) inset,
    0 0 24px color-mix(in srgb,var(--accent) 14%,transparent) inset,
    0 10px 30px color-mix(in srgb,var(--accent) 12%,rgba(0,0,0,.42));
}
.stat-card:hover .stat-aura{opacity:1}
.stat-card:hover .stat-scan{animation:stat-scan-hover .95s ease-out}
.stat-card:hover>i.c1,.stat-card:hover>i.c2{opacity:1;filter:drop-shadow(0 0 6px color-mix(in srgb,var(--accent) 78%,transparent))}
.stat-card:hover .stat-icon-wrap::before{transform:rotate(90deg);opacity:1}
.stat-card:hover .stat-num{filter:brightness(1.12);transform:translateY(-1px)}
.stat-top,.stat-sub{position:relative;z-index:2}
.stat-top{display:flex;justify-content:space-between;align-items:center;}
.stat-label{font-size:12px;color:var(--pt-text2);letter-spacing:2px;margin-bottom:6px;}
.stat-num{font-size:34px;line-height:1;transition:filter .25s,transform .25s;}
.stat-unit{font-size:13px;margin-left:3px;color:var(--pt-text2);font-weight:normal;}
.stat-sub{font-size:11px;color:var(--pt-text2);margin-top:7px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
.stat-icon-wrap{
  position:relative;
  width:48px;
  height:48px;
  flex:0 0 48px;
  display:flex;
  align-items:center;
  justify-content:center;
  border-radius:8px;
  border:1px solid color-mix(in srgb,var(--accent) 18%,transparent);
  background:linear-gradient(145deg,color-mix(in srgb,var(--accent) 13%,transparent),color-mix(in srgb,var(--accent) 4%,transparent));
  box-shadow:0 0 14px color-mix(in srgb,var(--accent) 9%,transparent) inset;
}
.stat-icon-wrap::before{
  content:"";
  position:absolute;
  inset:-4px;
  border:1px solid color-mix(in srgb,var(--accent) 38%,transparent);
  border-right-color:transparent;
  border-bottom-color:transparent;
  border-radius:10px;
  opacity:.54;
  transition:transform .42s ease,opacity .25s ease;
}
.stat-icon-wrap::after{
  content:"";
  position:absolute;
  inset:8px;
  border-radius:50%;
  background:color-mix(in srgb,var(--accent) 10%,transparent);
  filter:blur(7px);
}
.stat-icon-wrap i.ic{position:relative;z-index:1;font-size:22px;color:var(--accent);text-shadow:0 0 14px var(--accent);}
@keyframes stat-card-in{
  from{opacity:0;transform:translateY(7px)}
  to{opacity:1;transform:translateY(0)}
}
@keyframes stat-scan-in{
  0%{opacity:0;transform:translateX(0) skewX(-18deg)}
  22%{opacity:.9}
  100%{opacity:0;transform:translateX(430%) skewX(-18deg)}
}
@keyframes stat-scan-hover{
  0%{opacity:0;transform:translateX(0) skewX(-18deg)}
  18%{opacity:.9}
  100%{opacity:0;transform:translateX(430%) skewX(-18deg)}
}

/* 主体三栏（地图通顶到底） */
.main-row{flex:1 1 0;min-height:0;display:grid;grid-template-columns:420px minmax(280px,1fr) 442px;gap:12px;}
.left-col,.right-col{display:flex;flex-direction:column;gap:12px;min-height:0;}
.left-col>.pt-card,.right-col>.pt-card{min-height:0;}
.chart-fill{flex:1 1 0;min-height:0;}
.kv{display:flex;justify-content:space-between;padding:8px 4px;border-bottom:1px dashed rgba(0,212,255,.15);font-size:12.5px;}
.kv b{color:#eaf6ff;font-weight:normal;font-family:Consolas,monospace;}
.kv:last-child{border-bottom:none;}
.station-summary{padding-bottom:5px;border-bottom:1px dashed rgba(0,212,255,.15);}
.station-summary .kv{padding-bottom:4px;border-bottom:none;}
.voltage-counts{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:6px;padding:1px 4px 0;}
.voltage-item{display:flex;flex-direction:column;align-items:center;gap:3px;min-width:0;padding-top:5px;border-top:1px solid rgba(0,212,255,.14);}
.voltage-item span{width:100%;color:var(--pt-text2);font-size:10px;line-height:1.2;text-align:center;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
.voltage-item b{color:#bfeaff;font-family:Consolas,monospace;font-size:13px;font-weight:normal;line-height:1;}

/* 预警 */
.warn-item{display:flex;align-items:center;gap:10px;padding:9px 8px;border:1px solid rgba(255,211,74,.22);border-radius:4px;margin-bottom:8px;background:rgba(255,211,74,.04);transition:all .25s;cursor:pointer;}
.warn-item:hover{box-shadow:0 0 16px rgba(255,211,74,.3);border-color:rgba(255,211,74,.6);}
.warn-bar{width:4px;height:30px;border-radius:2px;background:var(--pt-warn);box-shadow:0 0 8px var(--pt-warn);flex:0 0 4px;}
.warn-name{font-size:12.5px;color:#eaf6ff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:240px;}
.warn-reason{font-size:11px;color:var(--pt-text2);margin-top:2px;}

/* 潮流引擎 3D 卡 */
.map-legend{position:absolute;right:14px;top:44px;z-index:5;font-size:11px;color:var(--pt-text2);display:flex;flex-direction:column;gap:5px;background:rgba(9,22,48,.6);padding:8px 10px;border:1px solid rgba(0,212,255,.25);border-radius:4px;}
.map-legend i{display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:6px;vertical-align:middle;}
.map-source{font-size:10.5px;color:#7f99ad;font-weight:normal;letter-spacing:0;margin-left:9px;font-style:normal;}
.flow-wrap{flex:1 1 0;min-height:430px;position:relative;}

/* 演练表 / 快捷入口（分列左右栏底部） */
.drill-table :deep(.el-table){font-size:12px;}
.drill-list :deep(.el-table__body-wrapper){scrollbar-width:none;-ms-overflow-style:none;}
.drill-list :deep(.el-table__body-wrapper)::-webkit-scrollbar{display:none;width:0;height:0;}
.quick-grid{flex:1;display:grid;grid-template-columns:repeat(3,1fr);grid-template-rows:1fr 1fr;gap:10px;min-height:0;}
.quick-card{flex:0 0 auto;}
.quick-card .quick-grid{min-height:150px;}
.quick-btn{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:5px;border:1px solid var(--pt-border);border-radius:6px;cursor:pointer;background:rgba(0,212,255,.05);transition:all .25s;text-decoration:none;position:relative;overflow:hidden;}
.quick-btn::after{content:"";position:absolute;top:0;left:-80%;width:50%;height:100%;transform:skewX(-24deg);
  background:linear-gradient(90deg,transparent,rgba(0,212,255,.16),transparent);}
.quick-btn:hover{background:rgba(0,212,255,.14);box-shadow:0 0 18px rgba(0,212,255,.35);}
.quick-btn:hover::after{animation:q-sweep .8s ease;}
@keyframes q-sweep{to{left:130%}}
.quick-btn i{font-size:22px;color:var(--pt-main);text-shadow:0 0 12px var(--pt-main);}
.quick-btn span{font-size:12px;color:var(--pt-text);}

/* 加载失败占位 */
.fail-fill{align-items:center;justify-content:center;}
.fail-txt{color:var(--pt-text2);font-size:14px;letter-spacing:2px;}

/* ===== 一屏自适应：无页面滚动条，内容完整 ===== */
/* 页面根：补齐 Layout 未移植的 #app 填充规则 */
.home-page{flex:1 1 0;min-height:0;}
.left-col>.pt-card{flex:none;height:auto}
.left-col>.pt-card:last-child{flex:1 1 auto;min-height:0}
.left-col .pt-scroll{overflow:visible;flex:none}
.left-col .drill-list{flex:1 1 auto;min-height:0;overflow-y:auto}
.right-col>.pt-card{flex:1 1 0;height:auto;min-height:0}
.right-col>.pt-card.quick-card{flex:0 0 auto}
.flow-card{min-height:0;height:auto}
.flow-wrap{min-height:0}
.drill-table :deep(.pt-grow){flex:1 1 auto;min-height:0}
/* 紧凑化：保证 1080p 一屏容纳全部内容 */
.pt-card{padding:12px 14px}
.pt-card-title{margin-bottom:10px}
.kv{padding:6px 4px}
.warn-item{padding:7px 8px;margin-bottom:7px}
.stat-row{flex-basis:104px}
.stat-num{font-size:30px}
.stat-icon-wrap{width:46px;height:46px;flex-basis:46px}
.stat-sub{margin-top:5px}
/* 矮屏（<950，如 125% 缩放的 1536x864）：进一步压缩 */
@media (max-height:950px){
  :global(.pt-crumb){display:none}
  .stat-row{flex-basis:92px}
  .stat-num{font-size:26px}
  .pt-card{padding:10px 12px}
  .kv{padding:5px 4px}
}
@media (prefers-reduced-motion:reduce){
  .stat-card,.stat-scan,.stat-card:hover .stat-scan{animation:none}
  .stat-scan{display:none}
  .stat-card,.stat-icon-wrap::before,.stat-num{transition:none}
}
</style>





