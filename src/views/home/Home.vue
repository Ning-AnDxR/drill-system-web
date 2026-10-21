<template>
  <div v-if="d" class="pt-page home-page">
    <!-- 公告滚动 -->
    <div class="notice-bar">
      <span class="tag"><span class="pt-pulse" style="margin-right:6px"></span>系统动态</span>
      <span class="notice-inner">{{ noticeText }}</span>
    </div>

    <!-- 统计卡 -->
    <div class="stat-row">
      <div class="pt-card pt-corner stat-card" v-for="s in stats" :key="s.key" @click="onStat(s)" :style="{'--accent': s.color}">
        <i class="c1"></i><i class="c2"></i><span class="beam"></span>
        <div class="stat-top">
          <div>
            <div class="stat-label">{{ s.label }}</div>
            <div class="stat-num pt-num" :style="{color:'var(--accent)','text-shadow':'0 0 12px '+glow(s.color)}">{{ s.show }}<span class="stat-unit">{{ s.unit }}</span></div>
          </div>
          <div class="stat-icon-wrap"><span class="ring"></span><span class="ring r2"></span><el-icon class="ic"><component :is="s.icon" /></el-icon></div>
        </div>
        <div class="stat-sub">{{ s.sub }}</div>
        <div class="stat-trend"><i :style="{width:s.trend}"></i></div>
      </div>
    </div>

    <!-- 主体三栏：左（概况+预警+演练）/ 中（3D地图通顶到底）/ 右（统计图+快捷入口） -->
    <div class="main-row">
      <div class="left-col">
        <div class="pt-card pt-corner acc-blue pt-fill">
          <i class="c1"></i><i class="c2"></i>
          <div class="pt-card-title">电网概况</div>
          <div class="pt-scroll pt-grow">
            <div class="kv"><span>厂站数量</span><b>{{ d.grid.stations }}</b></div>
            <div class="kv"><span>线路数量</span><b>{{ d.grid.lines }}</b></div>
            <div class="kv"><span>主变台数</span><b>{{ d.grid.transformers }}</b></div>
            <div class="kv"><span>当前运行方式</span><b style="color:var(--pt-ok)"><span class="pt-pulse" style="margin-right:5px"></span>{{ d.grid.mode }}</b></div>
          </div>
        </div>
        <div class="pt-card pt-corner acc-amber pt-fill">
          <i class="c1"></i><i class="c2"></i>
          <div class="pt-card-title">失效预警提醒</div>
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
          <div class="pt-card-title">最近演练记录</div>
          <div class="drill-list">
            <el-table :data="d.drills.slice(0,4)" size="small" height="100%">
              <el-table-column prop="name" label="演练名称" min-width="170" show-overflow-tooltip></el-table-column>
              <el-table-column prop="time" label="时间" width="140"></el-table-column>
            </el-table>
          </div>
        </div>
      </div>

      <!-- 中央：定西市 3D 地图 · 电网潮流态势 -->
      <div class="pt-card pt-corner acc-cyan pt-fill flow-card">
        <i class="c1"></i><i class="c2"></i>
        <div class="pt-card-title">定西电网 · 3D 潮流态势<em class="flow-hint">定西市县区 · 滚轮缩放 · 拖拽调整视角 · 悬停查看厂站/线路</em></div>
        <div class="flow-hud">
          <div class="hud-row"><span class="hud-dot ok"></span>潮流计算收敛<b>迭代 5 次 · 2.3e-6 pu</b></div>
          <div class="hud-row"><span class="hud-dot ok"></span>N-1 扫描<b>24/24 断面通过</b></div>
          <div class="hud-row"><span class="hud-dot warn"></span>预想故障校核<b>1114 漳大牵线强送校验</b></div>
        </div>
        <div class="map-legend">
          <span><i style="background:#ffd34a;box-shadow:0 0 6px #ffd34a"></i>330kV 枢纽变</span>
          <span><i style="background:#00ff9d;box-shadow:0 0 6px #00ff9d"></i>110kV 厂站</span>
          <span><i style="background:#d9ecff"></i>35kV 厂站</span>
          <span><i style="background:#00ffe1;box-shadow:0 0 6px #00ffe1"></i>潮流飞线（330/110kV）</span>
          <span><i style="background:#ff4d5e;box-shadow:0 0 6px #ff4d5e"></i>预想故障点</span>
        </div>
        <div class="flow-wrap">
          <MapFlow3d :stations="d.mapStations" :lines="d.mapLines" />
        </div>
      </div>

      <div class="right-col">
        <div class="pt-card pt-corner acc-purple pt-fill">
          <i class="c1"></i><i class="c2"></i>
          <div class="pt-card-title">四类预案分布</div>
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
            <a class="quick-btn" v-for="q in quicks" :key="q.label" @click="goQuick(q)">
              <el-icon><component :is="q.icon" /></el-icon><span>{{ q.label }}</span>
            </a>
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
import * as echarts from 'echarts'
import { Bell, Clock, DataAnalysis, Document, EditPen, FolderOpened, Share, VideoPlay, Warning } from '@element-plus/icons-vue'
import { ElMessage } from 'element-plus'
import { computed, markRaw, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { homeSummary } from '../../api/home'
import { useUserStore } from '../../stores/user'
import MapFlow3d from './MapFlow3d.vue'

const router = useRouter()
const store = useUserStore()

const d = ref(null)
const failed = ref(false)
const stats = ref([])
const distEl = ref(null)
const monthEl = ref(null)
let distChart = null
let monthChart = null
let unmounted = false

/* 统计卡图标：key → EP icon 组件（markRaw 防止组件被 reactive 代理） */
const STAT_ICONS = { plans: markRaw(FolderOpened), pending: markRaw(Clock), faults: markRaw(Warning), warnings: markRaw(Bell) }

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

const noticeText = computed(() => (d.value && d.value.notices || []).join('　|　'))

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
    stats.value.forEach(countUp)
    initDist(v)
    initMonthly(v)
  })
})

onBeforeUnmount(() => {
  unmounted = true
  window.removeEventListener('resize', onResize)
  if (distChart) { distChart.dispose(); distChart = null }
  if (monthChart) { monthChart.dispose(); monthChart = null }
})

function onResize() {
  distChart && distChart.resize()
  monthChart && monthChart.resize()
}

/* 数字缓动（index.html 264~272 平移）：三次缓出，1300ms */
function countUp(s) {
  let start = null
  const dur = 1300
  function frame(ts) {
    if (!start) start = ts
    const p = Math.min((ts - start) / dur, 1)
    s.show = Math.round(s.target * (1 - Math.pow(1 - p, 3)))
    if (p < 1) requestAnimationFrame(frame)
    else s.show = s.target
  }
  requestAnimationFrame(frame)
}

/* ---- 四类预案分布 环形饼（index.html initDist 平移） ---- */
function initDist(v) {
  if (!distEl.value) return
  distChart = echarts.init(distEl.value)
  const keys = Object.keys(v.planDist || {})
  const total = (v.stats.find(s => s.key === 'plans') || {}).value
  distChart.setOption({
    tooltip: { trigger: 'item', backgroundColor: '#0b1c3c', borderColor: 'rgba(0,212,255,.4)', textStyle: { color: '#dcecff' } },
    legend: { bottom: 0, textStyle: { color: '#8fa8c9', fontSize: 11 }, itemWidth: 12, itemHeight: 8 },
    series: [{
      type: 'pie', radius: ['44%', '68%'], center: ['50%', '44%'],
      label: { color: '#8fa8c9', fontSize: 11, formatter: '{b}\n{c} 份' },
      itemStyle: { borderColor: '#060d1f', borderWidth: 3 },
      emphasis: { scaleSize: 8, itemStyle: { shadowBlur: 24, shadowColor: 'rgba(0,212,255,.6)' } },
      data: keys.map((k, i) => ({ name: k, value: v.planDist[k], itemStyle: { color: ['#a78bfa', '#2f80ff', '#00ff9d', '#ffd34a'][i] } }))
    }, {
      type: 'pie', radius: ['0%', '0%'], center: ['50%', '44%'],
      label: { show: true, position: 'center', formatter: total + '\n总数', fontSize: 15, fontWeight: 'bold', color: '#eaf6ff', lineHeight: 20 }
    }]
  })
  window.addEventListener('resize', onResize)
}

/* ---- 月度编制量 渐变面积线（index.html initMonthly 平移） ---- */
function initMonthly(v) {
  if (!monthEl.value) return
  monthChart = echarts.init(monthEl.value)
  monthChart.setOption({
    grid: { left: 36, right: 14, top: 22, bottom: 24 },
    tooltip: { trigger: 'axis', backgroundColor: '#0b1c3c', borderColor: 'rgba(0,212,255,.4)', textStyle: { color: '#dcecff' } },
    xAxis: { type: 'category', boundaryGap: false, data: (v.monthly || []).map(x => x.m), axisLine: { lineStyle: { color: 'rgba(0,212,255,.3)' } }, axisLabel: { color: '#8fa8c9', fontSize: 10 } },
    yAxis: { type: 'value', splitLine: { lineStyle: { color: 'rgba(0,212,255,.1)' } }, axisLabel: { color: '#8fa8c9' } },
    series: [{
      type: 'line', smooth: true, symbol: 'circle', symbolSize: 6,
      data: (v.monthly || []).map(x => x.v),
      lineStyle: { color: '#00ff9d', width: 2.5, shadowColor: '#00ff9d', shadowBlur: 14 },
      itemStyle: { color: '#00ff9d', borderColor: '#060d1f', borderWidth: 2 },
      areaStyle: { color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
        { offset: 0, color: 'rgba(0,255,157,.42)' }, { offset: 1, color: 'rgba(0,255,157,0)' }
      ]) },
      animationDuration: 1600
    }]
  })
}

function glow(hex) {
  const n = parseInt(hex.slice(1), 16)
  return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',.7)'
}

function onStat(s) {
  if (s.to) router.push(s.to)
}

function goWarn(w) {
  if (w.to) { router.push(w.to); return }
  ElMessage.info('演示环境：跳转预案「' + w.plan + '」联动校核')
}

function goQuick(q) {
  router.push(q.to)
}
</script>

<style scoped>
/* 公告滚动条 */
.notice-bar{position:relative;overflow:hidden;flex:0 0 30px;border:1px solid rgba(0,212,255,.25);border-radius:4px;
  background:rgba(9,22,48,.55);white-space:nowrap;display:flex;align-items:center;}
.notice-bar .tag{position:absolute;left:0;top:0;bottom:0;display:flex;align-items:center;padding:0 14px;z-index:2;
  background:linear-gradient(90deg,rgba(0,212,255,.22),transparent);color:var(--pt-main);font-size:12px;letter-spacing:2px;}
.notice-inner{display:inline-block;padding-left:100%;animation:notice-move 26s linear infinite;color:var(--pt-text2);font-size:12px;letter-spacing:1px;}
@keyframes notice-move{to{transform:translateX(-100%)}}

/* 统计卡 HUD（紧凑一屏版） */
.stat-row{flex:0 0 118px;display:grid;grid-template-columns:repeat(4,1fr);gap:12px;}
.stat-card{padding:14px 16px;overflow:hidden;cursor:pointer;}
.stat-card .beam{position:absolute;top:0;left:0;height:2px;width:46%;
  background:linear-gradient(90deg,transparent,var(--accent),transparent);
  filter:drop-shadow(0 0 6px var(--accent));animation:beam 3.2s linear infinite;}
@keyframes beam{0%{transform:translateX(-110%)}100%{transform:translateX(320%)}}
.stat-top{display:flex;justify-content:space-between;align-items:center;}
.stat-label{font-size:12px;color:var(--pt-text2);letter-spacing:2px;margin-bottom:6px;}
.stat-num{font-size:34px;line-height:1;}
.stat-unit{font-size:13px;margin-left:3px;color:var(--pt-text2);font-weight:normal;}
.stat-sub{font-size:11px;color:var(--pt-text2);margin-top:7px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
.stat-icon-wrap{position:relative;width:54px;height:54px;flex:0 0 54px;display:flex;align-items:center;justify-content:center;}
.stat-icon-wrap i.ic{font-size:22px;color:var(--accent);text-shadow:0 0 14px var(--accent);z-index:1;}
.stat-icon-wrap .ring{position:absolute;inset:0;border-radius:50%;border:1px dashed var(--accent);opacity:.5;animation:ring-rotate 10s linear infinite;}
.stat-icon-wrap .ring.r2{inset:5px;animation-duration:7s;animation-direction:reverse;opacity:.35;}
@keyframes ring-rotate{to{transform:rotate(360deg)}}
.stat-trend{position:absolute;left:0;right:0;bottom:0;height:3px;background:rgba(143,168,201,.12);}
.stat-trend i{display:block;height:100%;background:linear-gradient(90deg,transparent,var(--accent));box-shadow:0 0 8px var(--accent);animation:trend-grow 1.6s ease-out;}
@keyframes trend-grow{from{width:0}}

/* 主体三栏（地图通顶到底） */
.main-row{flex:1 1 0;min-height:0;display:grid;grid-template-columns:420px minmax(280px,1fr) 442px;gap:12px;}
.left-col,.right-col{display:flex;flex-direction:column;gap:12px;min-height:0;}
.left-col>.pt-card,.right-col>.pt-card{min-height:0;}
.chart-fill{flex:1 1 0;min-height:0;}
.kv{display:flex;justify-content:space-between;padding:8px 4px;border-bottom:1px dashed rgba(0,212,255,.15);font-size:12.5px;}
.kv b{color:#eaf6ff;font-weight:normal;font-family:Consolas,monospace;}
.kv:last-child{border-bottom:none;}

/* 预警 */
.warn-item{display:flex;align-items:center;gap:10px;padding:9px 8px;border:1px solid rgba(255,211,74,.22);border-radius:4px;margin-bottom:8px;background:rgba(255,211,74,.04);transition:all .25s;cursor:pointer;}
.warn-item:hover{box-shadow:0 0 16px rgba(255,211,74,.3);border-color:rgba(255,211,74,.6);}
.warn-bar{width:4px;height:30px;border-radius:2px;background:var(--pt-warn);box-shadow:0 0 8px var(--pt-warn);flex:0 0 4px;}
.warn-name{font-size:12.5px;color:#eaf6ff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:240px;}
.warn-reason{font-size:11px;color:var(--pt-text2);margin-top:2px;}

/* 潮流引擎 3D 卡 */
.map-legend{position:absolute;right:14px;top:44px;z-index:5;font-size:11px;color:var(--pt-text2);display:flex;flex-direction:column;gap:5px;background:rgba(9,22,48,.6);padding:8px 10px;border:1px solid rgba(0,212,255,.25);border-radius:4px;}
.map-legend i{display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:6px;vertical-align:middle;}
.flow-hint{font-size:11px;color:var(--pt-text2);font-weight:normal;letter-spacing:0;margin-left:10px;font-style:normal;}
.flow-wrap{flex:1 1 0;min-height:430px;position:relative;}
.flow-hud{position:absolute;left:12px;top:46px;z-index:5;width:250px;padding:10px 12px;font-size:11.5px;
  background:rgba(9,22,48,.62);border:1px solid rgba(0,212,255,.25);border-radius:4px;display:flex;flex-direction:column;gap:8px;}
.hud-row{display:flex;align-items:center;gap:7px;color:var(--pt-text2);white-space:nowrap;}
.hud-row b{margin-left:auto;color:#eaf6ff;font-weight:normal;font-family:Consolas,monospace;font-size:11px;padding-left:8px;}
.hud-dot{width:7px;height:7px;border-radius:50%;flex:0 0 7px;box-shadow:0 0 8px currentColor;}
.hud-dot.ok{background:#00ff9d;color:#00ff9d;}
.hud-dot.warn{background:#ffd34a;color:#ffd34a;animation:hud-blink 1.8s ease-in-out infinite;}
@keyframes hud-blink{0%,100%{opacity:1}50%{opacity:.35}}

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
  .notice-bar{flex-basis:26px}
  .stat-row{flex-basis:92px}
  .stat-num{font-size:26px}
  .pt-card{padding:10px 12px}
  .kv{padding:5px 4px}
}
</style>
