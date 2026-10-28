<template>
  <div class="pt-page topo-flex">
    <!-- 左：分层拓扑图 -->
    <div class="pt-card pt-corner acc-cyan pt-fill graph-card">
      <i class="c1"></i><i class="c2"></i>
      <div class="pt-card-title">全网拓扑<em class="t-sub">分层布局 · 正交连线 · 电压撞色 · 点击站点进入厂站接线图</em></div>

      <div class="toolbar">
        <el-radio-group v-model="minVolt" size="small" @change="load">
          <el-radio-button value="330">330及以上</el-radio-button>
          <el-radio-button value="110">110及以上</el-radio-button>
          <el-radio-button value="35">全部</el-radio-button>
        </el-radio-group>
        <span class="zoom-box">
          <el-button size="small" :disabled="scale <= 0.4" @click="zoom(-0.1)">−</el-button>
          <span class="zoom-val">{{ Math.round(scale * 100) }}%</span>
          <el-button size="small" :disabled="scale >= 2" @click="zoom(0.1)">＋</el-button>
        </span>
        <el-button size="small" @click="resetZoom">重置缩放</el-button>
        <span class="meta" v-if="graph.nodes.length">{{ graph.nodes.length }} 站 · {{ graph.edges.length }} 线</span>
        <span class="legend">
          <i class="lg-dot" style="background:#ff7a45"></i>750
          <i class="lg-dot" style="background:#ffd34a"></i>330
          <i class="lg-dot" style="background:#b47aff"></i>220
          <i class="lg-dot" style="background:#00ff9d"></i>110
          <i class="lg-dot" style="background:#cfe8ff"></i>35
          <i class="lg-dot heavy"></i>重载≥80%
        </span>
      </div>

      <div class="svg-wrap" ref="wrap" v-loading="loading" v-html="svg" @click="onSvgClick"></div>
    </div>

    <!-- 右：站点 / 线路双列表 -->
    <div class="pt-card pt-corner acc-blue pt-fill side-card">
      <i class="c1"></i><i class="c2"></i>
      <el-tabs v-model="tab" class="side-tabs">
        <el-tab-pane label="站点" name="station">
          <div class="side-tools">
            <el-input v-model="stKw" size="small" placeholder="站名检索" clearable />
            <span class="cnt">{{ stRows.length }}</span>
          </div>
          <div class="tbl-grow">
            <el-table :data="stRows" size="small" height="100%" @row-click="goStation"
              :row-class-name="() => 'row-click'" v-loading="loading">
              <el-table-column label="站名" min-width="130" show-overflow-tooltip>
                <template #default="s"><span class="st-dot" :style="{ background: voltColor(s.row.volt) }"></span>{{ s.row.name }}</template>
              </el-table-column>
              <el-table-column label="电压" width="64" align="center">
                <template #default="s">{{ fmtVolt(s.row.volt) }}</template>
              </el-table-column>
              <el-table-column prop="lineCount" label="出线" width="52" align="center" />
            </el-table>
          </div>
        </el-tab-pane>
        <el-tab-pane label="线路" name="line">
          <div class="side-tools">
            <el-input v-model="lnKw" size="small" placeholder="线名检索" clearable />
            <span class="cnt">{{ lnRows.length }}</span>
          </div>
          <div class="tbl-grow">
            <el-table :data="lnRows" size="small" height="100%"
              @cell-mouse-enter="r => hlLine(r.id)" @cell-mouse-leave="() => hlLine('')" v-loading="loading">
              <el-table-column label="线名" min-width="130" show-overflow-tooltip>
                <template #default="s"><span class="st-dot" :style="{ background: voltColor(s.row.volt) }"></span>{{ s.row.name }}</template>
              </el-table-column>
              <el-table-column label="电压" width="64" align="center">
                <template #default="s">{{ fmtVolt(s.row.volt) }}</template>
              </el-table-column>
              <el-table-column label="P(MW)" width="66" align="center">
                <template #default="s">{{ s.row.p == null ? '—' : Math.round(s.row.p) }}</template>
              </el-table-column>
              <el-table-column label="负载率" width="70" align="center">
                <template #default="s">
                  <span :class="s.row.loadRate >= 0.8 ? 'lr-heavy' : ''">{{ pct(s.row.loadRate) }}</span>
                </template>
              </el-table-column>
            </el-table>
          </div>
        </el-tab-pane>
      </el-tabs>
    </div>
  </div>
</template>

<!-- P2 全网拓扑：/api/topo/graph 分层带状布局（上层连接度优先 + 层内蛇形折行） -->
<script setup>
import { computed, nextTick, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { topoGraph } from '../../api/scene'

const PER_ROW = 12      // 层内超 12 个节点折行（列距≈88px 与站名宽度匹配）
const ROW_H = 70        // 折行行距
const BAND_GAP = 55     // 层带间距
const W = 1100          // 画布宽（层内 14 列 × 80px 间距）

const router = useRouter()
const wrap = ref(null)
const loading = ref(false)
const minVolt = ref('330')
const tab = ref('station')
const stKw = ref('')
const lnKw = ref('')
const graph = ref({ nodes: [], edges: [] })

const scale = ref(1)

/** 电压撞色：数据为实际额定值（115/230/37.5…），按档位归色 */
function voltColor(v) {
  if (v >= 500) return '#ff7a45'   // 750
  if (v >= 300) return '#ffd34a'   // 330
  if (v >= 200) return '#b47aff'   // 220
  if (v >= 100) return '#00ff9d'   // 110
  return '#cfe8ff'                 // 35
}

const fmtVolt = v => {
  if (v === null || v === undefined || v === '') return '—'
  const n = Number(v)
  return (n % 1 === 0 ? n.toFixed(0) : n) + 'kV'
}
const pct = v => (v === null || v === undefined ? '—' : (v * 100).toFixed(1) + '%')
const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** 分层带状布局：层按电压降序；层内按相邻层连接重心（barycenter）双向迭代排序，
 *  让有连线的新旧层节点尽量对齐以减少交叉；超 14 个折行（正序，不蛇形） */
function layout(nodes, edges) {
  const levels = [...new Set(nodes.map(n => n.volt))].sort((a, b) => b - a)
  const byId = new Map(nodes.map(n => [n.id, n]))
  const nb = new Map()
  nodes.forEach(n => nb.set(n.id, []))
  edges.forEach(e => { if (nb.has(e.from) && nb.has(e.to)) { nb.get(e.from).push(e.to); nb.get(e.to).push(e.from) } })
  const layerIds = new Map()
  levels.forEach(lv => layerIds.set(lv, nodes.filter(n => n.volt === lv).map(n => n.id)))
  const order = new Map()
  levels.forEach(lv => {
    layerIds.get(lv).sort((a, b) => (byId.get(b).lineCount || 0) - (byId.get(a).lineCount || 0))
    layerIds.get(lv).forEach((id, i) => order.set(id, i))
  })
  for (let pass = 0; pass < 4; pass++) {
    const seq = pass % 2 === 0 ? levels : [...levels].reverse()
    for (const lv of seq) {
      const ids = layerIds.get(lv)
      const bary = id => {
        const ns = nb.get(id).filter(t => byId.get(t).volt !== lv)
        if (!ns.length) return null
        return ns.reduce((s, t) => s + order.get(t), 0) / ns.length
      }
      ids.sort((a, b) => {
        const ba = bary(a), bb = bary(b)
        if (ba == null && bb == null) return (byId.get(b).lineCount || 0) - (byId.get(a).lineCount || 0)
        if (ba == null) return 1
        if (bb == null) return -1
        return ba - bb
      })
      ids.forEach((id, i) => order.set(id, i))
    }
  }
  const pos = new Map()
  const bands = []
  let bandTop = 70
  levels.forEach(lv => {
    const ids = layerIds.get(lv)
    const rowCount = Math.max(1, Math.ceil(ids.length / PER_ROW))
    ids.forEach((id, i) => {
      const rowIdx = Math.floor(i / PER_ROW)
      const rowStart = rowIdx * PER_ROW
      const cols = Math.min(PER_ROW, ids.length - rowStart)   // 末行可能不满
      const col = i % PER_ROW
      const x = 70 + col * (W - 140) / Math.max(cols - 1, 1)
      pos.set(id, { x, y: bandTop + rowIdx * ROW_H })
    })
    bands.push({ volt: lv, y0: bandTop - 26, y1: bandTop + (rowCount - 1) * ROW_H + 30 })
    bandTop += rowCount * ROW_H + BAND_GAP
  })
  return { pos, bands }
}

/** SVG 字符串：层背景带 → 边（跨层正交折线/同层直线） → 站点圆点+站名 */
const svg = computed(() => {
  const { nodes, edges } = graph.value
  if (!nodes.length) return ''
  const byId = new Map(nodes.map(n => [n.id, n]))
  const { pos, bands } = layout(nodes, edges)
  const xs = [...pos.values()].map(p => p.x)
  const ys = [...pos.values()].map(p => p.y)
  const x0 = Math.min(...xs) - 55, x1 = Math.max(...xs) + 55
  const y0 = Math.min(...ys) - 40, y1 = Math.max(...ys) + 45
  const bandRects = bands.map(b =>
    `<rect x="${x0.toFixed(0)}" y="${b.y0.toFixed(0)}" width="${(x1 - x0).toFixed(0)}" height="${(b.y1 - b.y0).toFixed(0)}" fill="rgba(0,212,255,.06)" rx="8"/>` +
    `<line x1="${x0.toFixed(0)}" y1="${(b.y0 + 30).toFixed(0)}" x2="${x1.toFixed(0)}" y2="${(b.y0 + 30).toFixed(0)}" stroke="rgba(0,212,255,.18)" stroke-dasharray="4 6"/>` +
    `<text x="${(x0 + 12).toFixed(0)}" y="${(b.y0 + 20).toFixed(0)}" font-size="13" fill="rgba(0,212,255,.6)">${fmtVolt(b.volt)}</text>`).join('')
  const lines = edges.map(e => {
    const a = pos.get(e.from), b = pos.get(e.to)
    if (!a || !b) return ''
    const heavy = e.loadRate != null && e.loadRate >= 0.8
    const c = voltColor(e.volt)
    const t = `${esc(e.name || e.id)}\n电压 ${fmtVolt(e.volt)} · P ${e.p == null ? '—' : Math.round(e.p) + ' MW'} · 负载率 ${pct(e.loadRate)}`
    const va = byId.get(e.from).volt, vb = byId.get(e.to).volt
    // 同行：直线；跨行/跨层：垂直出发 → 中点水平 → 垂直到端（正交折线，避免斜穿交叉）
    const d = a.y === b.y
      ? `M ${a.x.toFixed(1)} ${a.y.toFixed(1)} L ${b.x.toFixed(1)} ${b.y.toFixed(1)}`
      : `M ${a.x.toFixed(1)} ${a.y.toFixed(1)} V ${((a.y + b.y) / 2).toFixed(1)} H ${b.x.toFixed(1)} V ${b.y.toFixed(1)}`
    return `<path data-line="${esc(e.id)}" d="${d}" fill="none"` +
      ` stroke="${heavy ? '#ff5757' : c}" stroke-width="${heavy ? 2.5 : 1.1}"${heavy ? '' : ' stroke-opacity=".5"'}><title>${t}</title></path>`
  }).join('')
  const circles = nodes.map(n => {
    const p = pos.get(n.id)
    const r = n.lineCount >= 8 ? 9 : n.lineCount >= 4 ? 8 : 6.5
    const label = esc(n.name && n.name.length > 8 ? n.name.slice(0, 8) + '…' : n.name)
    const t = `${esc(n.name)}\n${fmtVolt(n.volt)} · 出线 ${n.lineCount} 回`
    return `<g data-station="${esc(n.id)}"><circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${r}" fill="${voltColor(n.volt)}" stroke="#0a1226" stroke-width="2"><title>${t}</title></circle>` +
      `<text x="${p.x.toFixed(1)}" y="${(p.y + r + 13).toFixed(1)}" font-size="11" text-anchor="middle" fill="#cfe0f5">${label}</text></g>`
  }).join('')
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${(x0).toFixed(0)} ${(y0).toFixed(0)} ${(x1 - x0).toFixed(0)} ${(y1 - y0).toFixed(0)}" preserveAspectRatio="xMidYMid meet">` +
    `<g>${bandRects}</g><g>${lines}</g><g>${circles}</g></svg>`
})

const stRows = computed(() => {
  const kw = stKw.value.trim()
  return kw ? graph.value.nodes.filter(n => (n.name || '').includes(kw)) : graph.value.nodes
})
const lnRows = computed(() => {
  const kw = lnKw.value.trim()
  return kw ? graph.value.edges.filter(e => (e.name || '').includes(kw)) : graph.value.edges
})

async function load() {
  loading.value = true
  try {
    graph.value = await topoGraph(minVolt.value)
    resetZoom()
    await nextTick()
    applyZoom()
  } finally {
    loading.value = false
  }
}

function applyZoom() {
  // :scope > svg 只取 v-html 的直接子级——v-loading 的旋转图标也是 <svg viewBox="0 0 50 50">，会被 querySelector('svg') 误中
  const el = wrap.value && wrap.value.querySelector(':scope > svg')
  if (!el) return
  const vb = (el.getAttribute('viewBox') || '').split(/[\s,]+/).filter(Boolean)
  const w = Number(vb[2]) || 1200
  const h = Number(vb[3]) || 800
  el.style.width = w * scale.value + 'px'
  el.style.height = h * scale.value + 'px'
}

function zoom(step) {
  scale.value = Math.round(Math.min(2, Math.max(0.4, scale.value + step)) * 10) / 10
  applyZoom()
}

function resetZoom() {
  scale.value = 1
  applyZoom()
}

/** 事件委托：SVG 内 v-html 无法绑 Vue 事件，点击站点圆点 → P3 厂站接线图 */
function onSvgClick(e) {
  const el = e.target.closest('[data-station]')
  if (!el) return
  goStation({ id: el.dataset.station })
}

function goStation(row) {
  if (!row || !row.id) return
  router.push({ path: '/station', query: { stationId: row.id } })
}

/** 线路表悬浮/离开 → 高亮 SVG 同名边（无参调用=清除） */
function hlLine(id) {
  const svgEl = wrap.value && wrap.value.querySelector(':scope > svg')
  if (!svgEl) return
  svgEl.querySelectorAll('[data-line]').forEach(el => {
    el.classList.toggle('line-hl', !!id && el.dataset.line === String(id))
  })
}

onMounted(() => { load().catch(() => {}) })
</script>

<style scoped>
.t-sub { font-size: 11px; color: var(--pt-text2); font-weight: normal; margin-left: 8px; font-style: normal; }

.topo-flex { flex-direction: row; }
.graph-card { flex: 1 1 0; min-width: 0; }
.side-card { flex: 0 0 340px; }

.toolbar { display: flex; align-items: center; gap: 10px; margin-bottom: 10px; flex: none; flex-wrap: wrap; }
.zoom-box { display: inline-flex; align-items: center; gap: 4px; }
.zoom-val { font-size: 12px; color: var(--pt-text2); width: 38px; text-align: center; font-family: Consolas, monospace; }
.meta { font-size: 12px; color: var(--pt-text2); font-family: Consolas, monospace; }

.legend { margin-left: auto; font-size: 12px; color: var(--pt-text2); display: inline-flex; align-items: center; gap: 5px; flex: none; }
.lg-dot { width: 9px; height: 9px; border-radius: 50%; display: inline-block; margin-left: 8px; }
.lg-dot:first-child { margin-left: 0; }
.lg-dot.heavy { background: transparent; border: 2px solid #ff5757; width: 7px; height: 7px; }

.svg-wrap { flex: 1 1 0; min-height: 320px; overflow: auto; border: 1px solid rgba(0, 212, 255, .18); border-radius: 4px;
  background: rgba(2, 8, 24, .35); }
.svg-wrap::-webkit-scrollbar { width: 5px; height: 5px }
.svg-wrap::-webkit-scrollbar-thumb { background: rgba(0, 212, 255, .3); border-radius: 3px }
.svg-wrap :deep(svg) { display: block }
.svg-wrap :deep([data-station]) { cursor: pointer; }
.svg-wrap :deep([data-station]:hover circle) { stroke: #eaf6ff; stroke-width: 1.5; }
.svg-wrap :deep(.line-hl) { stroke: #fff !important; stroke-width: 3 !important; stroke-opacity: 1 !important; }

.side-card { padding-top: 6px; }
.side-tabs { flex: 1 1 0; min-height: 0; display: flex; flex-direction: column; }
.side-tabs :deep(.el-tabs__content) { flex: 1 1 0; min-height: 0; }
.side-tabs :deep(.el-tab-pane) { height: 100%; display: flex; flex-direction: column; }
.side-tools { display: flex; align-items: center; gap: 8px; margin-bottom: 8px; flex: none; }
.cnt { font-size: 12px; color: var(--pt-text2); font-family: Consolas, monospace; flex: none; }
.tbl-grow { flex: 1 1 0; min-height: 0; }

.st-dot { display: inline-block; width: 8px; height: 8px; border-radius: 50%; margin-right: 5px; vertical-align: 1px; }
:deep(.row-click) { cursor: pointer; }
.lr-heavy { color: #ff5757; }
</style>
