<template>
  <div class="pt-page" v-if="d">
    <!-- 统计 + 生成按钮 -->
    <div class="stat-strip">
      <div class="pt-card pt-corner acc-cyan stat-card">
        <i class="c1"></i><i class="c2"></i>
        <div>
          <div class="ps-label">预想故障总数</div>
          <div class="ps-num cyan">{{ d.total }}</div>
          <div class="ps-sub">覆盖 {{ d.stations?.length || 0 }} 厂站 · {{ d.lines?.length || 0 }} 条线路 · {{ d.transformers?.length || 0 }} 台主变</div>
        </div>
      </div>
      <div class="pt-card pt-corner acc-amber stat-card">
        <i class="c1"></i><i class="c2"></i>
        <div>
          <div class="ps-label">高风险故障</div>
          <div class="ps-num amber">{{ d.highCount }}</div>
        </div>
      </div>
      <div class="pt-card pt-corner acc-cyan gen-btn-card">
        <i class="c1"></i><i class="c2"></i>
        <el-button class="gen-btn" :loading="auxLoading" :disabled="auxLoading" @click="openWiz"><el-icon><MagicStick /></el-icon>&nbsp;新建预想故障</el-button>
      </div>
    </div>

    <!-- 主表格 -->
    <div class="pt-card pt-corner acc-blue pt-fill tbl-card">
      <i class="c1"></i><i class="c2"></i>
      <div class="tbl-head">
        <div class="pt-card-title">预想故障清单</div>
        <div class="tbl-filters">
          <GooeyDeleteConfirm
            v-if="selectedRows.length"
            :open="batchDeleteOpen"
            :loading="batchDeleting"
            :disabled="!!deletingId"
            :trigger-label="`批量删除 (${selectedRows.length})`"
            trigger-title="批量删除预想故障"
            heading="批量删除预想故障"
            :message="batchDeleteMessage"
            confirm-text="确认删除"
            cancel-text="取消"
            footer-text="删除后不可恢复，已生成的预案仍会保留。"
            @update:open="batchDeleteOpen = $event"
            @confirm="removeSelectedFaults"
          />
          <el-select v-model="fType" size="small" style="width:118px" @change="resetTablePage">
            <el-option label="全部类型" value="ALL" />
            <el-option v-for="t in typeOptions" :key="t" :label="t" :value="t" />
          </el-select>
          <el-select v-model="fRisk" size="small" style="width:100px" @change="resetTablePage">
            <el-option label="全部风险" value="ALL" />
            <el-option label="高风险" value="高" /><el-option label="中风险" value="中" /><el-option label="低风险" value="低" />
            <el-option label="待校核" value="待校核" />
          </el-select>
        </div>
      </div>
      <div class="tbl-grow">
        <el-table ref="tableRef" class="fault-table" :data="pagedRows" size="small" height="100%" row-key="id"
          :row-class-name="rowCls" highlight-current-row @row-click="selectFault"
          @current-change="cur = $event">
          <el-table-column width="56" align="center" class-name="selection-column" label-class-name="selection-column">
            <template #header>
              <el-checkbox
                :model-value="allRowsSelected"
                :indeterminate="partlyRowsSelected"
                :disabled="!rows.length"
                @change="selectAllRows"
              />
            </template>
            <template #default="{ row }">
              <el-checkbox
                :model-value="isRowSelected(row)"
                @change="checked => setRowSelected(row, checked)"
                @click.stop
              />
            </template>
          </el-table-column>
          <el-table-column prop="id" label="故障编号" width="120">
            <template #default="s"><b class="mono cyan">{{ s.row.id }}</b></template>
          </el-table-column>
          <el-table-column label="故障类型" width="104" align="center">
            <template #default="s"><span class="ft-tag" :class="TYPE_CLS[s.row.type] || 'ft-line'">{{ s.row.type }}</span></template>
          </el-table-column>
          <el-table-column prop="loc" label="故障位置" min-width="350" align="center" />
          <el-table-column prop="mode" label="OMS检修计划" min-width="175" align="center" />
          <el-table-column label="后果概述" min-width="160" align="center" show-overflow-tooltip>
            <template #default="s"><span :style="{ color: s.row.ovr ? '#ffc9d2' : 'var(--pt-text2)' }">{{ s.row.desc || '待系统 N-1 校核定级' }}</span></template>
          </el-table-column>
          <el-table-column label="越限 / 失压" width="96" align="center">
            <template #default="s">
              <b :class="s.row.ovr ? 'ovr-num' : 'ok-num'">{{ s.row.ovr ? s.row.ovr + ' 项' : '—' }}</b>
            </template>
          </el-table-column>
          <el-table-column label="最大负载率" width="148" align="center">
            <template #default="s">
              <template v-if="s.row.rk === '待校核'">
                <b class="pending-num">待校核</b>
              </template>
              <template v-else-if="s.row.lr === 0 && s.row.ovr">
                <b class="lost">失压</b>
              </template>
              <template v-else>
                <span class="lr-bar"><i :style="{ width: Math.min(100, s.row.lr) + '%', background: lrColor(s.row.lr), boxShadow: '0 0 6px ' + lrColor(s.row.lr) }"></i></span>
                <b class="mono" :style="{ color: lrColor(s.row.lr) }">{{ s.row.lr }}%</b>
              </template>
            </template>
          </el-table-column>
          <el-table-column label="风险等级" width="90" align="center">
            <template #default="s"><span class="ft-tag" :class="'rk-' + (RK_CLS[s.row.rk] || 'pending')">{{ riskLabel(s.row.rk) }}</span></template>
          </el-table-column>
          <el-table-column label="操作" width="58" align="center">
            <template #default="s">
              <GooeyDeleteConfirm
                :open="deleteConfirmId === s.row.id"
                :loading="deletingId === s.row.id"
                :disabled="!!deletingId || batchDeleting"
                trigger-title="删除预想故障"
                heading="删除预想故障"
                :message="`将删除 ${s.row.id}（${s.row.type} · ${s.row.loc}）。`"
                confirm-text="确认删除"
                cancel-text="取消"
                footer-text="删除后不可恢复，已生成的预案仍会保留。"
                @update:open="value => setDeleteConfirm(s.row, value)"
                @confirm="removeFault(s.row)"
              />
            </template>
          </el-table-column>
        </el-table>
      </div>
      <div class="tbl-pager">
        <el-pagination
          v-model:current-page="page"
          :page-size="PAGE_SIZE"
          :total="rows.length"
          size="small"
          layout="total, prev, pager, next, jumper"
          hide-on-single-page
        />
      </div>
    </div>

    <!-- 底部操作条 -->
    <div class="pt-card pt-corner acc-green bottom-bar">
      <i class="c1"></i><i class="c2"></i>
      <template v-if="cur">
        <el-icon style="color:#ffd34a"><WarningFilled /></el-icon>
        已选：<b class="sel-txt">{{ cur.id }} · {{ cur.type }} · {{ cur.loc }}</b>
        <span class="sel-mode">（{{ cur.mode }}）</span>
        <el-button size="small" type="primary" style="margin-left:auto;letter-spacing:2px" @click="genPlan">
          <el-icon><EditPen /></el-icon>&nbsp;生成处置预案
        </el-button>
      </template>
      <template v-else>
        <el-icon style="color:var(--pt-main)"><InfoFilled /></el-icon>
        <span class="sel-mode">未选择预想故障</span>
      </template>
    </div>

    <!-- 新建向导 -->
    <el-dialog v-model="wiz" width="min(760px, calc(100vw - 32px))" :close-on-click-modal="false" @close="resetWizard">
      <template #header>
        <div class="wizard-title-row">
          <span>新建预想故障</span>
        </div>
      </template>
      <el-steps :active="step" finish-status="success" simple class="wizard-steps">
        <el-step title="① 故障要素" /><el-step title="② 故障位置" />
      </el-steps>

      <div class="wizard-body">
        <div v-show="step === 0" class="wizard-panel">
          <div v-if="wzLocked" class="lock-card">
            <span class="lock-icon"><el-icon><Lock /></el-icon></span>
            <div class="lock-copy">
              <div class="lock-title">运行方式</div>
              <div class="lock-mode">{{ wzMode }}</div>
            </div>
            <span class="lock-state">已锁定</span>
          </div>
          <div v-else class="mode-field">
            <div class="field-title">运行方式</div>
            <el-select v-model="wzMode" size="small" style="width:100%">
              <el-option-group label="正常方式">
                <el-option label="正常方式" value="正常方式" />
              </el-option-group>
              <el-option-group label="检修方式 · OMS 检修计划">
                <el-option v-for="m in modeOptions" :key="m.value" :label="m.label" :value="m.value" />
              </el-option-group>
            </el-select>
          </div>
          <div class="wz-types">
            <div class="field-title">故障类型</div>
            <el-radio-group v-model="wzType" class="fault-type-grid">
              <el-radio v-for="t in wizardTypes" :key="t" :value="t">{{ t }}</el-radio>
            </el-radio-group>
          </div>
          <div class="wz-weather">
            <div class="field-title">天气条件</div>
            <el-radio-group v-model="wzWeather" class="weather-grid">
              <el-radio v-for="weather in WEATHER_OPTIONS" :key="weather" :value="weather">{{ weather }}</el-radio>
            </el-radio-group>
          </div>
          <div class="wz-plan-type">
            <div class="field-title">预案类型</div>
            <el-radio-group v-model="wzPlanType" class="plan-type-grid">
              <el-radio v-for="type in PLAN_TYPE_OPTIONS" :key="type" :value="type">{{ type }}</el-radio>
            </el-radio-group>
          </div>
        </div>

        <div v-show="step === 1" class="wizard-panel">
          <div class="area-head">
            <div class="area-title">
              <span class="area-cap">故障位置</span>
              <span v-if="d.locationSource === 'TEST'" class="source-tag">测试数据</span>
            </div>
            <el-input
              v-model="treeSearch"
              size="small"
              clearable
              :prefix-icon="Search"
              placeholder="搜索厂站、线路、母线或主变"
              class="area-search"
            />
          </div>
          <div class="dev-tree">
            <el-tree :data="tree" show-checkbox node-key="k" :filter-node-method="filterTreeNode"
              :props="{ children: 'children', label: 'label' }" ref="treeRef"
              @check="handleTreeCheck" />
          </div>
          <div v-if="pickedLocation" class="picked-location">
            <span>已选故障位置</span>
            <b>{{ pickedLocation }}</b>
          </div>
        </div>

      </div>

      <template #footer>
        <el-button size="small" v-if="step > 0" @click="step--">上一步</el-button>
        <el-button size="small" v-if="step === 0" type="primary" :disabled="!wzType" @click="step = 1">下一步</el-button>
        <el-button size="small" v-if="step === 1" type="primary" :loading="generating" @click="run">
          {{ generating ? '保存中…' : '保存预想故障' }}
        </el-button>
      </template>
    </el-dialog>
  </div>

  <div v-else class="pt-page"><div class="pt-card pt-fill load-fill"><span class="load-txt">{{ failed ? '数据加载失败' : '数据加载中…' }}</span></div></div>
</template>

<!-- P7 预想故障集（原型 fault-set.html 移植；向导方式下拉去保电组） -->
<script setup>
import { EditPen, InfoFilled, Lock, MagicStick, Search, WarningFilled } from '@element-plus/icons-vue'
import { ElMessage } from 'element-plus'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import GooeyDeleteConfirm from '../../components/GooeyDeleteConfirm.vue'
import { createFaults, deleteFault, deleteFaults, faultSetSummary, modeSummary } from '../../api/plan'
import { planConfigFaults } from '../../api/sys'

const route = useRoute()
const router = useRouter()

const FALLBACK_TYPES = ['线路故障', '变压器故障', '母线故障']
const WEATHER_OPTIONS = [
  '晴', '阴', '雨', '雷阵雨', '大风',
  '降雪', '覆冰', '高温', '雾霾', '沙尘'
]
const PLAN_TYPE_OPTIONS = ['日常故障', '检修', '典型事故处置', '专项预案']
const TYPE_CLS = {
  线路故障: 'ft-line',
  变压器故障: 'ft-tr',
  母线故障: 'ft-bus',
  线路故障跳闸: 'ft-line',
  线路短路: 'ft-line',
  变压器跳闸: 'ft-tr',
  母线失压: 'ft-bus',
  同塔双回线故障: 'ft-line',
  '35kV配网线路故障': 'ft-line',
  接地故障: 'ft-line',
  设备过载: 'ft-ovr'
}
const RK_CLS = { 高: 'high', 中: 'mid', 低: 'low' }
const PAGE_SIZE = 30

const d = shallowRef(null)
const failed = ref(false)
const auxLoading = ref(false)
const faults = shallowRef([])
const fType = ref('ALL')
const fRisk = ref('ALL')
const page = ref(1)
const cur = shallowRef(null)
const wiz = ref(false)
const step = ref(0)
const wzType = ref('线路故障')
const wzWeather = ref('晴')
const wzPlanType = ref('日常故障')
const wzMode = ref('正常方式')
const wzLocked = ref(false)
const tree = shallowRef([])
const treeRef = ref(null)
const treeSearch = ref('')
const pickedLocation = ref('')
const autoFocusLocationKey = ref('')
const tableRef = ref(null)
const modePlans = shallowRef([])
const configuredTypes = ref([...FALLBACK_TYPES])
const generating = ref(false)
const deletingId = ref('')
const deleteConfirmId = ref('')
const selectedRows = shallowRef([])
const batchDeleting = ref(false)
const batchDeleteOpen = ref(false)

const deviceIndex = new Map()
let treeBuilt = false
let treeBuildIdleId = 0
let treeBuildTimer = 0
const batchDeleteMessage = computed(() => {
  const selected = selectedRows.value
  const ids = selected.slice(0, 3).map(row => row.id).join('、')
  if (!selected.length) return ''
  return selected.length > 3
    ? `将删除选中的 ${selected.length} 条预想故障，包括 ${ids} 等。`
    : `将删除选中的 ${selected.length} 条预想故障：${ids}。`
})
const typeOptions = computed(() => {
  const seen = new Set()
  const options = []
  for (const type of configuredTypes.value.concat(faults.value.map(f => f.type))) {
    if (type && !seen.has(type)) {
      seen.add(type)
      options.push(type)
    }
  }
  return options
})
const wizardTypes = computed(() => configuredTypes.value.length
  ? configuredTypes.value
  : typeOptions.value)
const modeOptions = computed(() => modePlans.value.map(plan => ({
  label: `${plan.ticket} ${plan.projectShort}（${plan.time}）`,
  value: formatMode(plan)
})))
const rows = computed(() => faults.value.filter(f => (fType.value === 'ALL' || f.type === fType.value) && (fRisk.value === 'ALL' || f.rk === fRisk.value)))
const pagedRows = computed(() => {
  const start = (page.value - 1) * PAGE_SIZE
  return rows.value.slice(start, start + PAGE_SIZE)
})
const selectedIds = computed(() => new Set(selectedRows.value.map(row => row.id)))
const selectedFilteredCount = computed(() => rows.value.filter(row => selectedIds.value.has(row.id)).length)
const allRowsSelected = computed(() => rows.value.length > 0 && selectedFilteredCount.value === rows.value.length)
const partlyRowsSelected = computed(() => selectedFilteredCount.value > 0 && !allRowsSelected.value)
const lrColor = v => (v >= 100 ? '#ff4d5e' : (v >= 90 ? '#ffd34a' : (v >= 80 ? '#ffb84d' : '#00ff9d')))
const rowCls = o => (o.row.rk === '高' ? 'row-high' : '')
const riskLabel = value => value === '待校核' ? '待校核' : `${value || '待校核'}风险`

watch(rows, () => {
  const maxPage = Math.max(1, Math.ceil(rows.value.length / PAGE_SIZE))
  if (page.value > maxPage) page.value = maxPage
})
watch(page, () => {
  nextTick(() => tableRef.value?.setScrollTop(0))
})
let treeFilterTimer = 0
watch(treeSearch, (value) => {
  // 设备树较大，逐字符过滤会连续遍历全部节点；延迟 180ms 合并输入。
  clearTimeout(treeFilterTimer)
  treeFilterTimer = window.setTimeout(() => {
    treeRef.value?.filter(value || '')
  }, 180)
})
onBeforeUnmount(() => {
  clearTimeout(treeFilterTimer)
  treeFilterTimer = 0
  cancelScheduledTreeBuild()
})
watch(step, value => {
  if (value === 1) {
    ensureTreeBuilt()
    nextTick(focusSelectedTreeDevice)
  }
})

onMounted(async () => {
  try {
    // 主清单先返回并渲染，向导辅助数据在后台继续加载。
    const summary = await faultSetSummary()
    d.value = summary
    faults.value = d.value.faults
    scheduleTreeBuild()
  } catch (e) {
    failed.value = true
    return
  }

  auxLoading.value = true
  try {
    const [modeData, configs] = await Promise.all([
      modeSummary().catch(() => null),
      planConfigFaults().catch(() => [])
    ])
    modePlans.value = modeData?.mnt || []
    const published = configs
      .filter(item => item.status === 'PUBLISHED')
      .map(item => item.faultName)
      .filter(Boolean)
    if (published.length) configuredTypes.value = [...new Set(published)]
    wzType.value = wizardTypes.value[0] || ''
  } finally {
    auxLoading.value = false
  }
  /* P4 检修计划带入：人工编制——自动开向导并预填/锁定方式；dev=红点直达 */
  const tk = route.query.ticket
  if (route.query.from === 'mnt' && tk) {
    const plan = modePlans.value.find(item => item.ticket === tk)
    const hit = faults.value.filter(f => f.mode.indexOf(tk) >= 0)[0]
    cur.value = hit || null
    wzMode.value = plan ? formatMode(plan) : tk
    wzLocked.value = true
    const preset = plan ? findPlanDevice(plan) : null
    if (preset) {
      const inferredType = faultTypeForDevice(preset.device)
      if (inferredType && wizardTypes.value.includes(inferredType)) wzType.value = inferredType
    }
    wizardOpen(preset?.key || '')
  }
})

function scheduleTreeBuild() {
  if (treeBuilt || !d.value) return
  if (typeof window.requestIdleCallback === 'function') {
    treeBuildIdleId = window.requestIdleCallback(() => {
      treeBuildIdleId = 0
      buildTree(d.value.stations, d.value.lines, d.value.buses, d.value.transformers)
    }, { timeout: 1000 })
    return
  }
  treeBuildTimer = window.setTimeout(() => {
    treeBuildTimer = 0
    buildTree(d.value.stations, d.value.lines, d.value.buses, d.value.transformers)
  }, 200)
}

function cancelScheduledTreeBuild() {
  if (treeBuildIdleId && typeof window.cancelIdleCallback === 'function') {
    window.cancelIdleCallback(treeBuildIdleId)
  }
  treeBuildIdleId = 0
  clearTimeout(treeBuildTimer)
  treeBuildTimer = 0
}

function ensureTreeBuilt() {
  if (treeBuilt || !d.value) return
  cancelScheduledTreeBuild()
  buildTree(d.value.stations, d.value.lines, d.value.buses, d.value.transformers)
}

function buildTree(stations = [], lines = [], buses = [], transformers = []) {
  const stationById = {}
  const stationNodes = {}
  const groups = new Map()
  deviceIndex.clear()

  const roots = stations.map(station => {
    stationById[station.id] = station
    const node = {
      label: `${station.name}（${voltageText(station.voltage)}kV）`,
      k: `station:${station.id}`,
      children: []
    }
    stationNodes[station.id] = node
    return node
  })

  const ensureGroup = (stationId, voltage) => {
    const station = stationById[stationId]
    const root = stationNodes[stationId]
    if (!station || !root) return null
    const volt = voltageText(voltage || station.voltage)
    const groupKey = `${stationId}:${volt}`
    let group = groups.get(groupKey)
    if (!group) {
      group = { label: `${volt}kV 设备`, k: `group:${groupKey}`, children: [] }
      groups.set(groupKey, group)
      root.children.push(group)
    }
    return group
  }

  buses.forEach(bus => {
    const group = ensureGroup(bus.stationId, bus.voltage)
    const station = stationById[bus.stationId]
    if (!group || !station) return
    const key = `bus:${bus.id}`
    const label = `${station.name} ${bus.name}`
    group.children.push({ label: bus.name, k: key })
    deviceIndex.set(key, { label, voltage: bus.voltage, line: false, kind: 'bus' })
  })

  transformers.forEach(transformer => {
    const group = ensureGroup(transformer.stationId, transformer.voltage)
    const station = stationById[transformer.stationId]
    if (!group || !station) return
    const key = `transformer:${transformer.id}`
    const label = `${station.name} ${transformer.name}`
    group.children.push({ label: transformer.name, k: key })
    deviceIndex.set(key, { label, voltage: transformer.voltage, line: false, kind: 'transformer' })
  })

  lines.forEach(line => {
    const from = stationById[line.from]
    const to = stationById[line.to]
    if (!from || !to) return
    const label = `${line.name}（${from.name}～${to.name}）`
    ;[from, to].forEach(station => {
      const group = ensureGroup(station.id, line.voltage)
      if (!group) return
      const key = `line:${line.id}:${station.id}`
      group.children.push({ label, k: key })
      deviceIndex.set(key, {
        label: line.name,
        voltage: line.voltage,
        fromName: from.name,
        toName: to.name,
        line: true,
        kind: 'line'
      })
    })
  })

  roots.forEach(root => {
    root.children.sort((a, b) => Number.parseFloat(b.label) - Number.parseFloat(a.label))
    root.children.forEach(group => {
      group.children.sort((a, b) => String(a.label).localeCompare(String(b.label), 'zh-CN'))
    })
  })
  tree.value = roots
  treeBuilt = true
}

function voltageText(value) {
  const number = Number(value)
  return Number.isFinite(number) && number > 0 ? String(number) : ''
}

function filterTreeNode(value, data) {
  const terms = String(value || '').trim().toLowerCase().split(/\s+/).filter(Boolean)
  if (!terms.length) return true
  const text = String(data?.label || '').toLowerCase()
  return terms.every(term => text.includes(term))
}

function findPlanDevice(plan) {
  const priority = { 方式调整: 0, 合环: 0, 热备: 1, 转供: 1, 保电锁定: 2, 停役: 3, 退出: 3 }
  const candidates = [...(plan?.devices || [])].sort((a, b) =>
    (priority[a.op] ?? 2) - (priority[b.op] ?? 2))
  const entries = [...deviceIndex.entries()]
  for (const candidate of candidates) {
    const source = normalizeDeviceText(candidate.dev)
    const code = source.match(/\d{4}/)?.[0]
    if (code) {
      const hit = entries.find(([, device]) =>
        normalizeDeviceText(`${device.label}${device.fromName || ''}${device.toName || ''}`).includes(code))
      if (hit) return { key: hit[0], device: hit[1] }
    }
    const tokens = source.match(/[\u4e00-\u9fa5]{2,}|\d{2,}/g) || []
    const meaningful = tokens.filter(token => !['设备', '线路', '母线', '主变', '牵引变'].includes(token))
    const hit = entries.find(([, device]) => {
      const text = normalizeDeviceText(`${device.label}${device.fromName || ''}${device.toName || ''}`)
      return meaningful.length && meaningful.every(token => text.includes(token))
    })
    if (hit) return { key: hit[0], device: hit[1] }
  }
  return null
}

function normalizeDeviceText(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[（）()、，,·#\s]/g, '')
}

function faultTypeForDevice(device) {
  if (device?.kind === 'bus') return wizardTypes.value.includes('母线故障') ? '母线故障' : ''
  if (device?.kind === 'transformer') return wizardTypes.value.includes('变压器故障') ? '变压器故障' : ''
  if (device?.kind === 'line') {
    return wizardTypes.value.includes('线路故障') ? '线路故障' : ''
  }
  return ''
}

function openWiz() {
  ensureTreeBuilt()
  wzLocked.value = false
  wzMode.value = '正常方式'
  wzType.value = wizardTypes.value[0] || ''
  wizardOpen()
}

function wizardOpen(defaultKey = '') {
  ensureTreeBuilt()
  wiz.value = true
  step.value = 0
  autoFocusLocationKey.value = defaultKey
  wzWeather.value = '晴'
  wzPlanType.value = wzLocked.value ? '检修' : '日常故障'
  generating.value = false
  treeSearch.value = ''
  pickedLocation.value = ''
  nextTick(() => {
    treeRef.value?.filter('')
    treeRef.value?.setCheckedKeys([])
    if (defaultKey) {
      treeRef.value?.setChecked(defaultKey, true, false)
      treeRef.value?.setCurrentKey(defaultKey)
      revealTreeKey(defaultKey)
      const device = deviceIndex.get(defaultKey)
      pickedLocation.value = device ? deviceLocation(device) : ''
    }
  })
}

function revealTreeKey(key) {
  const treeApi = treeRef.value
  const node = treeApi?.getNode?.(key)
  if (!node) return
  let parent = node.parent
  while (parent && parent.level > 0) {
    parent.expand?.()
    parent = parent.parent
  }
  node.expand?.()
}

function focusSelectedTreeDevice() {
  const treeApi = treeRef.value
  if (!treeApi) return
  const checkedKeys = treeApi.getCheckedKeys(false)
  const key = checkedKeys.find(item => deviceIndex.has(item)) || autoFocusLocationKey.value
  if (!key || !deviceIndex.has(key)) return
  treeApi.setCurrentKey(key, true)
  nextTick(() => {
    const escapedKey = key.replace(/["\\]/g, '\\$&')
    treeApi.$el
      ?.querySelector(`[data-key="${escapedKey}"]`)
      ?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  })
}

function formatMode(plan) {
  return [plan.ticket, plan.projectShort].filter(Boolean).join(' ')
}

function handleTreeCheck() {
  nextTick(() => {
    pickedLocation.value = resolveFaultLocation(wzType.value)
  })
}

function closeWiz() {
  wiz.value = false
  resetWizard()
}

function resetWizard() {
  step.value = 0
  generating.value = false
}

async function run() {
  if (generating.value) return
  if (!wzType.value) {
    ElMessage.warning('请选择故障类型')
    step.value = 0
    return
  }
  const location = resolveFaultLocation(wzType.value)
  if (!location) {
    ElMessage.warning('请选择故障位置')
    step.value = 1
    return
  }
  generating.value = true
  try {
    const created = await createFaults([{
      type: wzType.value,
      loc: location,
      mode: wzMode.value,
      weather: wzWeather.value,
      planType: wzPlanType.value,
      ovr: 0,
      lr: 0,
      rk: '待校核',
      desc: '待系统 N-1 校核定级'
    }])
    if (!created || !created.length) throw new Error('新增预想故障失败')
    fType.value = 'ALL'
    fRisk.value = 'ALL'
    page.value = 1
    faults.value = created.concat(faults.value)
    if (d.value) {
  d.value = {
    ...d.value,
    faults: faults.value,
    total: Number(d.value.total || 0) + created.length,
    highCount: Number(d.value.highCount || 0) + created.filter(f => f.rk === '高').length
  }
}
    closeWiz()
    nextTick(() => {
      if (tableRef.value) {
        tableRef.value.setScrollTop(0)
        tableRef.value.setCurrentRow(created[0])
      }
      selectFault(created[0])
    })
    ElMessage.success('预想故障已保存，等待系统 N-1 校核定级')
  } catch (error) {
    ElMessage.error(error?.message || '新增预想故障失败')
  } finally {
    generating.value = false
  }
}

function resolveFaultLocation(type) {
  const checked = treeRef.value?.getCheckedNodes(true) || []
  const node = checked.find(item => item.k && deviceIndex.has(item.k))
  const device = node ? deviceIndex.get(node.k) : null
  if (!device) return ''
  return deviceLocation(device)
}

function deviceLocation(device) {
  return device.line
    ? `${device.voltage}kV ${device.label}（${device.fromName}～${device.toName}）`
    : device.label
}

function selectFault(row) {
  if (!row) return
  cur.value = row
  if (tableRef.value) tableRef.value.setCurrentRow(row)
}

function isRowSelected(row) {
  return selectedIds.value.has(row.id)
}

function setRowSelected(row, checked) {
  if (checked) {
    if (!isRowSelected(row)) selectedRows.value = selectedRows.value.concat(row)
  } else {
    selectedRows.value = selectedRows.value.filter(item => item.id !== row.id)
  }
}

function selectAllRows(checked) {
  const currentIds = new Set(rows.value.map(row => row.id))
  if (checked) {
    const selected = new Map(selectedRows.value.map(row => [row.id, row]))
    rows.value.forEach(row => selected.set(row.id, row))
    selectedRows.value = [...selected.values()]
  } else {
    selectedRows.value = selectedRows.value.filter(row => !currentIds.has(row.id))
  }
}

function resetTablePage() {
  page.value = 1
  selectedRows.value = []
  nextTick(() => tableRef.value?.setScrollTop(0))
}

function setDeleteConfirm(row, open) {
  if (deletingId.value || batchDeleting.value) return
  deleteConfirmId.value = open ? row.id : ''
}

function genPlan() {
  if (!cur.value) {
    ElMessage.warning('请先选择一条预想故障')
    return
  }
  router.push({ path: '/plan-edit', query: { fault: cur.value.id } })
}

async function removeFault(row) {
  if (deletingId.value) return
  deletingId.value = row.id
  try {
    await deleteFault(row.id)
    deleteConfirmId.value = ''
    faults.value = faults.value.filter(f => f.id !== row.id)
    selectedRows.value = selectedRows.value.filter(item => item.id !== row.id)
    if (cur.value && cur.value.id === row.id) cur.value = null
    if (d.value) {
  d.value = {
    ...d.value,
    faults: faults.value,
    total: Math.max(0, Number(d.value.total || 0) - 1),
    highCount: Math.max(0, Number(d.value.highCount || 0) - (row.rk === '高' ? 1 : 0))
  }
}
    ElMessage.success('预想故障 ' + row.id + ' 已删除')
  } catch (e) {
    // Keep the confirmation open so the user can retry or cancel.
  } finally {
    deletingId.value = ''
  }
}

async function removeSelectedFaults() {
  if (!selectedRows.value.length || batchDeleting.value) return
  const rows = [...selectedRows.value]
  batchDeleting.value = true
  try {
    await deleteFaults(rows.map(row => row.id))
    const ids = new Set(rows.map(row => row.id))
    faults.value = faults.value.filter(row => !ids.has(row.id))
    if (cur.value && ids.has(cur.value.id)) cur.value = null
    if (d.value) {
  const removedHigh = rows.filter(row => row.rk === '高').length
  d.value = {
    ...d.value,
    faults: faults.value,
    total: Math.max(0, Number(d.value.total || 0) - rows.length),
    highCount: Math.max(0, Number(d.value.highCount || 0) - removedHigh)
  }
}
    selectedRows.value = []
    tableRef.value?.clearSelection()
    batchDeleteOpen.value = false
    ElMessage.success(`已删除 ${rows.length} 条预想故障`)
  } catch (error) {
    ElMessage.error(error?.message || '批量删除失败')
  } finally {
    batchDeleting.value = false
  }
}

</script>

<style scoped>
.mono { font-family: Consolas, monospace; }
.mono.cyan { color: #7fe0ff; }
.ps-num.cyan { color: #00d4ff; text-shadow: 0 0 12px #00d4ff; }
.ps-num.amber { color: #ffd34a; text-shadow: 0 0 12px #ffd34a; }
.tbl-grow { flex: 1 1 0; min-height: 0; }
.tbl-pager { flex: 0 0 30px; display: flex; align-items: center; justify-content: flex-end; margin-top: 6px; }
.load-fill { align-items: center; justify-content: center; }
.load-txt { color: var(--pt-text2); letter-spacing: 2px; }

.stat-strip { flex: 0 0 96px; display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; }
.stat-card { display: flex; align-items: center; gap: 16px; padding: 0 18px; }
.ps-num { font-size: 29px; font-weight: bold; line-height: 1; font-family: Consolas, monospace; }
.ps-label { font-size: 12px; color: var(--pt-text2); letter-spacing: 2px; margin-bottom: 5px; }
.ps-sub { font-size: 11px; color: var(--pt-text2); margin-top: 4px; }
.gen-btn-card { display: flex; align-items: center; justify-content: center; }
.gen-btn { width: 86%; height: 52px; font-size: 15px; letter-spacing: 3px; font-weight: bold; white-space: nowrap; background: linear-gradient(90deg, #0079c4, #00d4ff); border: none; color: #04101f; box-shadow: 0 0 20px rgba(0, 212, 255, .45); transition: all .25s; }
.gen-btn:hover { box-shadow: 0 0 34px rgba(0, 212, 255, .85); transform: translateY(-1px); color: #04101f; }

.tbl-card {
  display: flex;
  flex-direction: column;
  --el-table-bg-color: transparent;
  --el-table-tr-bg-color: transparent;
  --el-table-header-bg-color: transparent;
  --el-table-row-hover-bg-color: rgba(0, 212, 255, .07);
  --el-table-current-row-bg-color: rgba(0, 212, 255, .12);
}
.tbl-card:hover {
  transform: none;
  box-shadow: 0 0 18px rgba(47, 128, 255, .16) inset, 0 4px 20px rgba(2, 8, 24, .5);
}
.tbl-head { display: flex; align-items: center; gap: 10px; margin-bottom: 10px; flex-wrap: wrap; }
.tbl-head .pt-card-title { margin: 0; }
.t-sub { font-size: 11px; color: var(--pt-text2); font-weight: normal; letter-spacing: 0; margin-left: 8px; font-style: normal; }
.tbl-filters { margin-left: auto; display: flex; align-items: center; gap: 10px; }
.ft-tag { font-size: 11px; padding: 1px 8px; border-radius: 3px; white-space: nowrap; }
.ft-line { background: rgba(0, 212, 255, .13); color: #7fe0ff; border: 1px solid rgba(0, 212, 255, .4); }
.ft-tr { background: rgba(255, 211, 74, .12); color: #ffe8a8; border: 1px solid rgba(255, 211, 74, .4); }
.ft-bus { background: rgba(167, 139, 250, .14); color: #d9ccff; border: 1px solid rgba(167, 139, 250, .4); }
.ft-ovr { background: rgba(255, 120, 80, .12); color: #ffab8f; border: 1px solid rgba(255, 120, 80, .4); }
.rk-high { background: rgba(255, 77, 94, .16); color: #ff8ba0; border: 1px solid rgba(255, 77, 94, .5); font-weight: bold; }
.rk-mid { background: rgba(255, 211, 74, .12); color: #ffe8a8; border: 1px solid rgba(255, 211, 74, .4); }
.rk-low { background: rgba(143, 168, 201, .1); color: #a9bdd6; border: 1px solid rgba(143, 168, 201, .35); }
.rk-pending { background: rgba(111, 158, 184, .1); color: #8fa8b8; border: 1px solid rgba(111, 158, 184, .28); }
.fault-table,
:deep(.fault-table .el-table__inner-wrapper),
:deep(.fault-table .el-table__header-wrapper),
:deep(.fault-table .el-table__body-wrapper),
:deep(.fault-table .el-table__header),
:deep(.fault-table .el-table__body) {
  background: transparent !important;
}
.fault-table :deep(.el-table__row) { cursor: pointer; }
.fault-table :deep(.el-table__row > td.el-table__cell) {
  background-color: transparent !important;
  transition: background-color .12s linear;
}
.fault-table :deep(.el-table__row.row-high > td.el-table__cell) {
  background-color: rgba(255, 77, 94, .07) !important;
}
.fault-table :deep(.el-table__row:hover > td.el-table__cell) {
  background-color: rgba(0, 212, 255, .07) !important;
}
.fault-table :deep(.el-table__row.current-row > td.el-table__cell) {
  background-color: rgba(0, 212, 255, .12) !important;
}
.fault-table :deep(.el-checkbox__inner) {
  background: rgba(7, 21, 35, .82);
  border-color: rgba(121, 163, 187, .38);
}
.fault-table :deep(.el-checkbox__input.is-checked .el-checkbox__inner) {
  background: #4aaabe !important;
  border-color: #4aaabe !important;
}
.fault-table :deep(.selection-column .cell) {
  height: 100%;
  padding: 0;
  display: flex;
  align-items: center;
  justify-content: center;
}
.fault-table :deep(.selection-column .el-checkbox) {
  width: 100%;
  height: 100%;
  min-height: 34px;
  margin: 0;
  padding: 7px 0;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}
.ovr-num { color: #ff8ba0; font-family: Consolas, monospace; }
.ok-num { color: #7dffc4; font-family: Consolas, monospace; font-weight: normal; }
.lost { color: #ff4d5e; font-family: Consolas, monospace; }
.pending-num { color: #8fa8b8; font-size: 11px; font-weight: normal; }
.lr-bar { display: inline-block; width: 64px; height: 5px; border-radius: 3px; background: rgba(143, 168, 201, .15); vertical-align: middle; margin-right: 6px; overflow: hidden; }
.lr-bar i { display: block; height: 100%; border-radius: 3px; }

.bottom-bar { flex: 0 0 50px; display: flex; align-items: center; gap: 14px; padding: 0 16px; font-size: 12.5px; }
.sel-txt { color: #eaf6ff; }
.sel-mode { color: var(--pt-text2); }

.wizard-body { min-height: 266px; }
.wizard-panel { width: 100%; }
.field-title { margin-bottom: 8px; color: #7896a8; font-size: 11.5px; font-weight: 500; }
.mode-field { margin-bottom: 18px; }
.lock-card {
  display: grid;
  grid-template-columns: 34px minmax(0, 1fr) auto;
  align-items: center;
  gap: 11px;
  margin-bottom: 20px;
  padding: 12px 14px;
  border: 1px solid rgba(94, 161, 187, .2);
  border-radius: 6px;
  background: rgba(32, 83, 106, .12);
}
.lock-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  border-radius: 50%;
  background: rgba(76, 176, 199, .1);
  color: #6bc1d5;
  font-size: 14px;
}
.lock-copy { min-width: 0; }
.lock-title { color: #7899aa; font-size: 10.5px; }
.lock-mode { margin-top: 3px; color: #dcecf4; font-size: 13px; line-height: 1.45; }
.lock-state {
  padding: 2px 8px;
  border-radius: 8px;
  background: rgba(76, 176, 199, .09);
  color: #7ec4d3;
  font-size: 10px;
  white-space: nowrap;
}
.wz-types :deep(.fault-type-grid) {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
  width: 100%;
}
.wz-types :deep(.el-radio) {
  width: 100%;
  height: 44px;
  margin: 0;
  padding: 0 12px;
  border: 1px solid rgba(94, 145, 169, .18);
  border-radius: 6px;
  background: rgba(6, 20, 34, .42);
  transition: border-color .16s, background .16s, box-shadow .16s;
}
.wz-types :deep(.el-radio:hover) {
  border-color: rgba(94, 176, 199, .34);
  background: rgba(24, 77, 96, .12);
}
.wz-types :deep(.el-radio.is-checked) {
  border-color: rgba(74, 170, 190, .55);
  background: rgba(49, 139, 160, .12);
  box-shadow: inset 3px 0 0 #4aaabe;
}
.wz-types :deep(.el-radio__input) { display: none; }
.wz-types :deep(.el-radio__label) {
  display: block;
  width: 100%;
  padding: 0;
  overflow: hidden;
  color: #a8bfcc;
  font-size: 12.5px;
  line-height: 42px;
  text-align: center;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.wz-types :deep(.el-radio.is-checked .el-radio__label) { color: #e1f5f8; font-weight: 600; }
.wz-types :deep(.el-radio:focus-within) { outline: 1px solid rgba(91, 193, 219, .55); outline-offset: 2px; }
.wz-weather { margin-top: 18px; }
.wz-weather :deep(.weather-grid) {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 7px;
  width: 100%;
}
.wz-weather :deep(.el-radio) {
  width: 100%;
  height: 34px;
  margin: 0;
  padding: 0 8px;
  border: 1px solid rgba(94, 145, 169, .14);
  border-radius: 5px;
  background: rgba(6, 20, 34, .28);
  transition: border-color .16s, background .16s, color .16s;
}
.wz-weather :deep(.el-radio:hover) {
  border-color: rgba(94, 176, 199, .3);
  background: rgba(24, 77, 96, .1);
}
.wz-weather :deep(.el-radio.is-checked) {
  border-color: rgba(74, 170, 190, .48);
  background: rgba(49, 139, 160, .11);
}
.wz-weather :deep(.el-radio__input) { display: none; }
.wz-weather :deep(.el-radio__label) {
  display: block;
  width: 100%;
  padding: 0;
  overflow: hidden;
  color: #8fa8b8;
  font-size: 11.5px;
  line-height: 32px;
  text-align: center;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.wz-weather :deep(.el-radio.is-checked .el-radio__label) { color: #d9f4f7; }
.wz-weather :deep(.el-radio:focus-within) { outline: 1px solid rgba(91, 193, 219, .45); outline-offset: 1px; }
.wz-plan-type { margin-top: 16px; }
.wz-plan-type :deep(.plan-type-grid) {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 8px;
  width: 100%;
}
.wz-plan-type :deep(.el-radio) {
  width: 100%;
  height: 36px;
  margin: 0;
  padding: 0 8px;
  border: 1px solid rgba(94, 145, 169, .16);
  border-radius: 5px;
  background: rgba(6, 20, 34, .3);
}
.wz-plan-type :deep(.el-radio.is-checked) {
  border-color: rgba(74, 170, 190, .5);
  background: rgba(49, 139, 160, .12);
}
.wz-plan-type :deep(.el-radio__input) { display: none; }
.wz-plan-type :deep(.el-radio__label) {
  display: block;
  width: 100%;
  padding: 0;
  color: #8fa8b8;
  font-size: 11.5px;
  line-height: 34px;
  text-align: center;
}
.wz-plan-type :deep(.el-radio.is-checked .el-radio__label) { color: #d9f4f7; }
.area-head { display: flex; align-items: center; gap: 12px; margin-bottom: 9px; }
.area-title { display: flex; align-items: center; gap: 8px; flex: none; }
.area-cap { font-size: 12px; color: #8fcfe0; letter-spacing: .5px; }
.source-tag { padding: 1px 7px; border-radius: 8px; background: rgba(122, 157, 177, .1); color: #8da8b8; font-size: 10px; line-height: 17px; }
.area-search { width: 320px; margin-left: auto; }
.area-search :deep(.el-input__wrapper) {
  min-height: 30px;
  padding: 2px 10px;
  border-radius: 6px;
  background: rgba(7, 20, 34, .5);
  box-shadow: inset 0 0 0 1px rgba(111, 158, 184, .16);
  transition: box-shadow .18s, background .18s;
}
.area-search :deep(.el-input__wrapper:hover) {
  background: rgba(9, 26, 43, .68);
  box-shadow: inset 0 0 0 1px rgba(111, 170, 197, .28);
}
.area-search :deep(.el-input__wrapper.is-focus) {
  background: rgba(8, 24, 40, .78);
  box-shadow: inset 0 0 0 1px rgba(91, 193, 219, .48), 0 0 0 3px rgba(91, 193, 219, .07);
}
.area-search :deep(.el-input__inner) { color: #d8e8f1; font-size: 12px; }
.area-search :deep(.el-input__inner::placeholder) { color: #667f90; }
.area-search :deep(.el-input__prefix-inner) { color: #6ea9bc; }
.dev-tree {
  max-height: 360px;
  overflow: auto;
  border: 1px solid rgba(111, 158, 184, .1);
  border-radius: 6px;
  padding: 6px;
  background: rgba(5, 16, 29, .38);
}
.dev-tree :deep(.el-tree-node__content) {
  height: 30px;
  padding-right: 6px;
  border-radius: 4px;
  transition: background .15s;
}
.dev-tree :deep(.el-tree-node__content:hover) { background: rgba(91, 180, 207, .07) !important; }
.dev-tree :deep(.el-tree-node.is-current > .el-tree-node__content),
.dev-tree :deep(.el-tree-node:focus > .el-tree-node__content) {
  background: rgba(74, 170, 190, .12) !important;
}
.dev-tree :deep(.el-tree-node__label) { color: #b8cbd7; font-size: 12px; }
.dev-tree :deep(.el-tree-node__expand-icon) { color: #6e8fa2; }
.dev-tree :deep(.el-checkbox__inner) {
  width: 14px;
  height: 14px;
  border-radius: 3px;
  background: rgba(7, 21, 35, .82);
  border-color: rgba(121, 163, 187, .38);
}
.dev-tree :deep(.el-checkbox__input.is-checked .el-checkbox__inner) {
  background: #4aaabe !important;
  border-color: #4aaabe !important;
}
.dev-tree :deep(.el-checkbox__input.is-checked .el-checkbox__inner::after) { border-color: #e9fbfd; }
.picked-location {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 8px;
  padding: 7px 10px;
  border-radius: 5px;
  background: rgba(66, 148, 173, .07);
  color: #718e9f;
  font-size: 10.5px;
}
.picked-location b {
  min-width: 0;
  overflow: hidden;
  color: #c9e1e9;
  font-size: 11.5px;
  font-weight: 500;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.wizard-steps.el-steps--simple {
  margin-bottom: 16px;
  padding: 6px 2px 12px;
  border: 0;
  border-bottom: 1px solid rgba(94, 145, 169, .12);
  border-radius: 0;
  background: transparent !important;
}
.wizard-title-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding-right: 2px;
  color: #eaf6ff;
  font-size: 15px;
  font-weight: 700;
}
.wizard-title-row :deep(.el-button) {
  flex: none;
  color: #8fa8c9;
}
.wizard-title-row :deep(.el-button:hover) {
  color: #eaf6ff;
  background: rgba(0, 212, 255, .12);
}
.wizard-steps :deep(.el-step__title) {
  color: #8fa8c9 !important;
  font-size: 12px;
}
.wizard-steps :deep(.el-step__title.is-process) {
  color: #7fe0ff !important;
  font-weight: 700;
}
.wizard-steps :deep(.el-step__title.is-finish) {
  color: #7dffc4 !important;
}
.wizard-steps :deep(.el-step__head.is-process) {
  color: #00d4ff;
  border-color: #00d4ff;
}
.wizard-steps :deep(.el-step__head.is-finish) {
  color: #00ff9d;
  border-color: #00ff9d;
}
.wizard-steps :deep(.el-step__arrow::before),
.wizard-steps :deep(.el-step__arrow::after) {
  background: rgba(126, 167, 199, .35);
}

@media (max-width: 760px) {
  .wz-types :deep(.fault-type-grid) { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .wz-weather :deep(.weather-grid) { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .wz-plan-type :deep(.plan-type-grid) { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .area-head { flex-wrap: wrap; }
  .area-search { width: 100%; margin-left: 0; }
}

</style>



