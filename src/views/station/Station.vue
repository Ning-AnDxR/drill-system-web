<template>
  <div class="pt-page">
    <div class="pt-card pt-corner acc-cyan pt-fill">
      <i class="c1"></i><i class="c2"></i>
      <div class="pt-card-title">厂站接线图<em class="t-sub">模型镜像自动成图 · 遥信 5 秒轮询着色 · 点击图元查看详情</em></div>

      <div class="toolbar">
        <el-select v-model="stationId" size="small" filterable remote :remote-method="stSearch" :loading="searching"
          placeholder="检索厂站（名称）" style="width:240px" @change="onStation">
          <el-option v-for="s in stations" :key="s.id" :label="s.name" :value="s.id">
            <span class="opt-name">{{ s.name }}</span>
            <el-tag size="small" class="opt-volt">{{ fmtVolt(s.volt) }}</el-tag>
          </el-option>
        </el-select>
        <el-button size="small" :loading="loading" @click="load">刷新</el-button>
        <span class="zoom-box">
          <el-button size="small" :disabled="scale <= 0.5" @click="zoom(-0.1)">−</el-button>
          <span class="zoom-val">{{ Math.round(scale * 100) }}%</span>
          <el-button size="small" :disabled="scale >= 1.8" @click="zoom(0.1)">＋</el-button>
        </span>
        <span class="meta" v-if="meta">{{ meta.stationName }} · {{ meta.bayCount }} 间隔 · {{ meta.volts.map(fmtVolt).join(' / ') }}</span>
        <span class="legend">
          <i class="lg-dot on"></i>合
          <i class="lg-dot off"></i>分
          <i class="lg-dot na"></i>无遥信
          <i class="lg-dot maint"></i>检修
        </span>
        <el-tag v-if="rtLost" size="small" type="danger" class="rt-lost">遥信轮询中断 · 点「刷新」重试</el-tag>
      </div>

      <div class="svg-wrap" ref="wrap" v-loading="loading" v-html="svg" @click="onDevClick"></div>

      <el-dialog v-model="dlg" title="设备详情" width="440px">
        <div class="dev-kvs" v-if="cur">
          <span>设备名称</span><b>{{ cur.name || '—' }}</b>
          <span>设备类型</span><b>{{ TYPE_NAMES[cur.type] || cur.type || '—' }}</b>
          <span>设备 ID</span><b class="mono">{{ cur.dev }}</b>
          <span>遥信状态</span>
          <b>
            <span :class="cur.point === 1 ? 'st-on' : cur.point === 0 ? 'st-off' : 'st-na'">
              {{ cur.point === 1 ? '● 合' : cur.point === 0 ? '● 分' : '○ 无遥信' }}
            </span>
          </b>
        </div>
      </el-dialog>
    </div>
  </div>
</template>

<!-- P3 厂站接线图：/api/station/diagram 自动成图 + /api/realtime/status 遥信着色 -->
<script setup>
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { realtimeStatus, stationDiagram, stationList } from '../../api/scene'

/** 仅开关类图元参与遥信着色（母线/线路/主变/负荷无遥信，保持原色） */
const COLORABLE = new Set(['breaker', 'disconnector', 'earth'])
const TYPE_NAMES = {
  breaker: '断路器', disconnector: '隔离开关（刀闸）', earth: '接地刀闸',
  bus: '母线', line: '线路', transformer: '主变', load: '负荷', stub: '连线', 'tie-bridge': '跨接桥'
}

const route = useRoute()
const wrap = ref(null)
const stations = ref([])
const stationId = ref('')
const svg = ref('')
const meta = ref(null)
const loading = ref(false)
const searching = ref(false)
const rtLost = ref(false)

const dlg = ref(false)
const cur = ref(null)

const scale = ref(1)
let vbW = 0
let vbH = 0
let timer = null
let rtMap = {}       // 最近一次遥信缓存 devId → POINT（详情弹窗用）
let fails = 0

const fmtVolt = v => {
  if (v === null || v === undefined || v === '') return '—'
  const n = Number(v)
  return (n % 1 === 0 ? n.toFixed(0) : n) + 'kV'
}

async function stSearch(kw) {
  searching.value = true
  try {
    stations.value = await stationList(kw)
  } finally {
    searching.value = false
  }
}

async function initStations() {
  await stSearch('')
  const q = route.query.stationId
  if (q && String(q).trim()) {
    stationId.value = String(q)
  } else {
    // 默认取列表第一个 330kV 站（无则第一个）
    const hit = stations.value.find(s => s.volt === 330) || stations.value[0]
    stationId.value = hit ? hit.id : ''
  }
  if (stationId.value) await load()
}

function onStation() {
  scale.value = 1
  load()
}

async function load() {
  if (!stationId.value) return
  loading.value = true
  try {
    const d = await stationDiagram(stationId.value)
    svg.value = d.svg
    vbW = 0 // 新图重取 viewBox
    meta.value = d.meta
    // 路由带入的 stationId 可能不在列表前 50，补一个选项避免下拉显示裸 ID
    if (!stations.value.some(s => s.id === stationId.value)) {
      stations.value = [{ id: stationId.value, name: d.meta.stationName, volt: d.meta.volts[0] }, ...stations.value]
    }
    await nextTick()
    applyZoom()
    startPoll()
    await colorize()
  } finally {
    loading.value = false
  }
}

function applyZoom() {
  const el = wrap.value && wrap.value.querySelector('svg')
  if (!el) return
  if (!vbW) {
    const vb = (el.getAttribute('viewBox') || '').split(/[\s,]+/)
    vbW = Number(vb[2]) || el.clientWidth
    vbH = Number(vb[3]) || el.clientHeight
  }
  el.style.width = vbW * scale.value + 'px'
  el.style.height = vbH * scale.value + 'px'
}

function zoom(step) {
  scale.value = Math.round(Math.min(1.8, Math.max(0.5, scale.value + step)) * 10) / 10
  applyZoom()
}

async function colorize() {
  if (!stationId.value || !wrap.value || !wrap.value.querySelector('svg')) return
  try {
    const d = await realtimeStatus(stationId.value)
    rtMap = {}
    d.list.forEach(r => { rtMap[String(r.ID)] = r.POINT })   // 键统一字符串
    wrap.value.querySelectorAll('[data-dev]').forEach(el => {
      if (!COLORABLE.has(el.dataset.type)) return
      const p = rtMap[el.dataset.dev]
      el.classList.remove('dev-on', 'dev-off', 'dev-na', 'bay-maint')
      el.classList.add(p === 1 ? 'dev-on' : p === 0 ? 'dev-off' : 'dev-na')
      // 接地刀闸在合位 → 间隔检修：直接黄虚线标注图元；若后端成图提供 .bay 分组则整列挂牌
      if (el.dataset.type === 'earth' && p === 1) {
        el.classList.add('bay-maint')
        el.closest('.bay')?.classList.add('bay-maint')
      }
    })
    fails = 0
    rtLost.value = false
  } catch (e) {
    // 连续 3 次失败（源库中断等）停止轮询，避免每 5 秒报错刷屏；手动刷新可恢复
    if (++fails >= 3) {
      stopPoll()
      rtLost.value = true
    }
  }
}

function startPoll() {
  stopPoll()
  fails = 0
  rtLost.value = false
  timer = setInterval(colorize, 5000)
}

function stopPoll() {
  if (timer) { clearInterval(timer); timer = null }
}

/** 事件委托：点击图元 → 详情弹窗（遥信取最近一次轮询缓存） */
function onDevClick(e) {
  const el = e.target.closest('[data-dev]')
  if (!el) return
  const dev = el.dataset.dev
  cur.value = { name: el.dataset.name, type: el.dataset.type, dev, point: rtMap[String(dev)] }
  dlg.value = true
}

onMounted(() => {
  initStations().catch(() => {})   // 失败提示由 axios 拦截器统一弹出
})

onBeforeUnmount(() => stopPoll())
</script>

<style scoped>
.t-sub { font-size: 11px; color: var(--pt-text2); font-weight: normal; margin-left: 8px; font-style: normal; }
.mono { font-family: Consolas, monospace; }

.toolbar { display: flex; align-items: center; gap: 10px; margin-bottom: 10px; flex: none; flex-wrap: wrap; }
.toolbar :deep(.el-select__wrapper) { min-width: 0; }
.opt-name { margin-right: 8px; }
.opt-volt { margin-left: auto; transform: scale(.9); }
.zoom-box { display: inline-flex; align-items: center; gap: 4px; }
.zoom-val { font-size: 12px; color: var(--pt-text2); width: 38px; text-align: center; font-family: Consolas, monospace; }
.meta { font-size: 12px; color: var(--pt-text2); }
.rt-lost { margin-left: auto; }

.legend { margin-left: auto; font-size: 12px; color: var(--pt-text2); display: inline-flex; align-items: center; gap: 5px; flex: none; }
.lg-dot { width: 9px; height: 9px; border-radius: 50%; display: inline-block; margin-left: 8px; }
.lg-dot:first-child { margin-left: 0; }
.lg-dot.on { background: #ff5757; box-shadow: 0 0 6px rgba(255, 87, 87, .8); }
.lg-dot.off { background: #00ff9d; box-shadow: 0 0 6px rgba(0, 255, 157, .8); }
.lg-dot.na { background: #5b7ba6; }
.lg-dot.maint { background: transparent; border: 2px dashed #ffd34a; border-radius: 50%; }

.svg-wrap { flex: 1 1 0; min-height: 320px; overflow: auto; border: 1px solid rgba(0, 212, 255, .18); border-radius: 4px;
  background: rgba(2, 8, 24, .35); }
.svg-wrap::-webkit-scrollbar { width: 5px; height: 5px }
.svg-wrap::-webkit-scrollbar-thumb { background: rgba(0, 212, 255, .3); border-radius: 3px }
.svg-wrap :deep(svg) { display: block }
.svg-wrap :deep([data-dev]) { cursor: pointer; }

/* 遥信着色（加 .svg-wrap 前缀提高优先级，压过 SVG 内嵌 <style> 的同级别规则） */
.svg-wrap :deep(.dev-on) { fill: #ff5757; stroke: #ff5757; }
.svg-wrap :deep(.dev-off) { fill: #0a1a38; stroke: #00ff9d; }
.svg-wrap :deep(.dev-na) { fill: #0a1a38; stroke: #5b7ba6; }
.svg-wrap :deep(path.dev-on) { fill: rgba(255, 87, 87, .18); }        /* 刀闸斜线半透明红 */
.svg-wrap :deep(path.dev-off) { fill: none; }
.svg-wrap :deep(.bay-maint) { fill: rgba(255, 211, 74, .22); stroke: #ffd34a; stroke-dasharray: 4 3; }
.svg-wrap :deep(.bay-maint .stub) { stroke: #ffd34a; stroke-dasharray: 4 3; }

.dev-kvs { display: grid; grid-template-columns: auto 1fr; gap: 8px 12px; font-size: 13px; color: var(--pt-text2); }
.dev-kvs b { color: #dcecff; font-weight: normal; word-break: break-all; }
.st-on { color: #ff5757; }
.st-off { color: #00ff9d; }
.st-na { color: #8fa8c9; }
</style>
