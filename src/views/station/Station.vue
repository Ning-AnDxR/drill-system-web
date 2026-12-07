<template>
  <div class="pt-page">
    <div class="pt-card pt-corner acc-cyan pt-fill">
      <i class="c1"></i><i class="c2"></i>
      <div class="pt-card-title">
        厂站接线图
      </div>

      <div class="toolbar">
        <el-select v-model="stationId" size="small" filterable placeholder="下拉或输入厂站名称搜索"
          style="width:300px" @change="onStation">
          <el-option v-for="s in stations" :key="s.id" :label="s.name" :value="s.id">
            <span class="opt-name">{{ s.name }}</span>
            <el-tag size="small" :type="stationStatus(s).type">
              {{ stationStatus(s).text }}
            </el-tag>
          </el-option>
        </el-select>

        <el-button size="small" :loading="loading" @click="load">刷新</el-button>
        <el-button size="small" type="primary" plain :disabled="importing" @click="pickSingle">导入 SVG</el-button>
        <el-button size="small" type="success" plain :disabled="importing" @click="pickFolder">批量导入</el-button>
        <el-button
          v-if="hasDiagram"
          size="small"
          type="warning"
          plain
          class="station-btn"
          :disabled="importing"
          @click="pickReimport"
        >
          重新导入
        </el-button>

        <span class="zoom-box">
          <el-button size="small" :disabled="scale <= 0.5" @click="zoom(-0.1)">−</el-button>
          <span class="zoom-val">{{ Math.round(scale * 100) }}%</span>
          <el-button size="small" :disabled="scale >= 2.2" @click="zoom(0.1)">＋</el-button>
        </span>


        <el-tag v-if="diagramLoaded && !hasDiagram" size="small" type="info">该厂站尚未导入 SVG</el-tag>
      </div>

      <div class="svg-wrap" ref="wrap" v-loading="loading">
        <div v-if="svgUrl" class="svg-size" :style="stageStyle">
          <img
            class="svg-image"
            :src="svgUrl"
            :style="imageStyle"
            alt="厂站接线图"
            decoding="async"
            @load="onSvgImageLoad"
          >
        </div>
        <el-empty v-else-if="diagramLoaded" description="该厂站暂无外部 SVG，请先导入" />
      </div>

      <el-progress v-if="importing" class="import-progress" :percentage="progress" :stroke-width="8" />

      <input ref="fileInput" type="file" accept=".svg" hidden @change="onFilePicked" />
      <input ref="folderInput" type="file" accept=".svg" webkitdirectory directory multiple hidden @change="onFolderPicked" />

      <el-dialog v-model="manual.visible" title="选择导入厂站" width="560px" :close-on-click-modal="false">
        <div class="manual-file">
          <span>文件</span><b>{{ manual.fileName }}</b>
        </div>
        <div class="manual-tip">
          文件名无法唯一匹配厂站，请手动选择。一个厂站只保留一个当前有效 SVG。
        </div>
        <el-select v-model="manual.stationId" filterable placeholder="搜索并选择厂站" style="width:100%">
          <el-option v-for="s in manual.stations" :key="s.id" :label="s.name" :value="s.id">
            <span class="opt-name">{{ s.name }}</span>
            <el-tag v-if="s.hasSvg" size="small" type="warning">将覆盖</el-tag>
          </el-option>
        </el-select>
        <template #footer>
          <el-button @click="manual.visible = false">取消</el-button>
          <el-button type="primary" :disabled="!manual.stationId" @click="confirmManual">确定导入</el-button>
        </template>
      </el-dialog>

      <el-dialog v-model="conflict.visible" title="批量导入冲突处理" width="920px" :close-on-click-modal="false">
        <el-alert type="warning" :closable="false"
          title="以下厂站已有 SVG。请选择覆盖或跳过，未选择的冲突默认跳过。" />
        <el-table :data="conflict.rows" border max-height="380" class="conflict-table">
          <el-table-column prop="fileName" label="新文件" min-width="230" show-overflow-tooltip />
          <el-table-column prop="stationName" label="厂站" min-width="150" show-overflow-tooltip />
          <el-table-column prop="existingFileName" label="当前 SVG" min-width="230" show-overflow-tooltip />
          <el-table-column label="处理方式" width="150">
            <template #default="{ row }">
              <el-select v-model="row.action" size="small">
                <el-option label="跳过" value="skip" />
                <el-option label="覆盖" value="overwrite" />
              </el-select>
            </template>
          </el-table-column>
        </el-table>
        <template #footer>
          <el-button @click="allConflicts('skip')">全部跳过</el-button>
          <el-button type="warning" plain @click="allConflicts('overwrite')">全部覆盖</el-button>
          <el-button @click="conflict.visible = false">取消</el-button>
          <el-button type="primary" @click="confirmConflicts">继续导入</el-button>
        </template>
      </el-dialog>

      <el-dialog v-model="report.visible" title="SVG 导入结果" width="980px">
        <div class="report-summary">
          <span>总数：{{ report.total }}</span>
          <span class="ok">新增：{{ report.imported }}</span>
          <span class="warn">覆盖：{{ report.overwritten }}</span>
          <span>无变化：{{ report.unchanged }}</span>
          <span>跳过：{{ report.skipped }}</span>
          <span class="err">失败：{{ report.failed }}</span>
        </div>
        <el-table :data="report.rows" border max-height="440">
          <el-table-column prop="fileName" label="文件" min-width="230" show-overflow-tooltip />
          <el-table-column prop="stationName" label="厂站" min-width="150" show-overflow-tooltip />
          <el-table-column label="结果" width="100">
            <template #default="{ row }">
              <el-tag size="small" :type="statusType(row.status)">{{ statusText(row.status) }}</el-tag>
            </template>
          </el-table-column>
          <el-table-column prop="message" label="说明" min-width="280" show-overflow-tooltip />
        </el-table>
        <template #footer>
          <el-button type="primary" @click="report.visible = false">关闭</el-button>
        </template>
      </el-dialog>
    </div>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, shallowRef } from 'vue'
import { useRoute } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import {
  stationDiagramImage,
  stationDiagramMeta,
  stationList,
  stationSvgImport,
  stationSvgImportBatch,
  stationSvgMatch
} from '../../api/scene'

const route = useRoute()
const wrap = ref(null)
const fileInput = ref(null)
const folderInput = ref(null)

const stations = shallowRef([])
const stationId = ref('')
const svgUrl = ref('')
const meta = ref(null)
const loading = ref(false)
const diagramLoaded = ref(false)
const hasDiagram = computed(() => Boolean(svgUrl.value || meta.value?.hasSvg))
const importing = ref(false)
const progress = ref(0)
const scale = ref(1)
const baseWidth = ref(0)
const baseHeight = ref(0)
const inputMode = ref('single')
const stationSvgObjectUrls = new Map()
const pendingFile = ref(null)

const manual = reactive({
  visible: false,
  fileName: '',
  stationId: '',
  stations: []
})

const conflict = reactive({
  visible: false,
  rows: [],
  files: [],
  matches: []
})

const report = reactive({
  visible: false,
  total: 0,
  imported: 0,
  overwritten: 0,
  unchanged: 0,
  skipped: 0,
  failed: 0,
  rows: []
})

const stageStyle = computed(() => ({
  width: baseWidth.value ? `${baseWidth.value * scale.value}px` : '100%',
  height: baseHeight.value ? `${baseHeight.value * scale.value}px` : 'auto'
}))
const imageStyle = computed(() => (baseWidth.value ? {
  width: `${baseWidth.value}px`,
  height: `${baseHeight.value}px`,
  transform: `scale(${scale.value})`
} : {
  width: '100%',
  height: 'auto'
}))


function normalize(value) {
  return String(value ?? '').replace(/\s/g, '').toLowerCase()
}

/* 加载中的当前站不显示“未导入”，避免接口返回前误导。 */
function stationStatus(station) {
  if (station.hasSvg) {
    return { type: 'success', text: '已导入' }
  }
  if (loading.value && String(station.id) === String(stationId.value)) {
    return { type: 'warning', text: '读取中' }
  }
  return { type: 'info', text: '未导入' }
}

function findStationByRouteName(name) {
  const target = normalize(name)
  return target ? stations.value.find(item => normalize(item.name) === target) : null
}

async function loadStations() {
  stations.value = await stationList('', 500)
}

async function initStations() {
  await loadStations()
  const routeName = route.query.stationName || route.query.station
  const byName = findStationByRouteName(routeName)
  const byId = route.query.stationId
    ? stations.value.find(item => String(item.id) === String(route.query.stationId))
    : null
  const target = byName || byId
    || stations.value.find(item => item.hasSvg)
    || stations.value[0]
  stationId.value = target ? target.id : ''
  if (stationId.value) await load()
}

async function load() {
  if (!stationId.value) {
    svgUrl.value = ''
    meta.value = null
    diagramLoaded.value = false
    return
  }
  loading.value = true
  diagramLoaded.value = false
  svgUrl.value = ''
  meta.value = null
  scale.value = 1
  baseWidth.value = 0
  baseHeight.value = 0
  try {
    const metaData = await stationDiagramMeta(stationId.value)
    meta.value = metaData
    syncStationSvgStatus(metaData)

    const cacheKey = stationSvgCacheKey(stationId.value, metaData)
    const cached = stationSvgObjectUrls.get(cacheKey)
    if (cached) {
      svgUrl.value = cached.url
      baseWidth.value = cached.width
      baseHeight.value = cached.height
      diagramLoaded.value = true
      await nextTick()
      fitToViewport()
      return
    }

    const imageResponse = await stationDiagramImage(stationId.value, metaData?.version)
    const blob = imageResponse?.data
    if (blob && blob.size > 0) {
      const url = URL.createObjectURL(blob)
      stationSvgObjectUrls.set(cacheKey, { url, width: 0, height: 0 })
      trimStationSvgCache()
      svgUrl.value = url
    }
    diagramLoaded.value = true
  } finally {
    loading.value = false
  }
}

/* 二进制 SVG 不走 JSON 字符串转义；Blob URL 交给浏览器图片管线渲染。 */
function stationSvgCacheKey(stationIdValue, diagramMeta) {
  const version = diagramMeta?.version ?? diagramMeta?.fileName ?? diagramMeta?.importedAt ?? 'default'
  return `${stationIdValue}:${version}`
}

function trimStationSvgCache() {
  while (stationSvgObjectUrls.size > 12) {
    const oldestKey = stationSvgObjectUrls.keys().next().value
    const oldest = stationSvgObjectUrls.get(oldestKey)
    stationSvgObjectUrls.delete(oldestKey)
    URL.revokeObjectURL(oldest.url)
  }
}

function onSvgImageLoad(event) {
  if (meta.value && !meta.value.hasSvg) {
    meta.value = { ...meta.value, hasSvg: true }
  }
  syncStationSvgStatus({ stationId: stationId.value, hasSvg: true })
  const image = event.target
  const width = Number(image.naturalWidth) || Number(image.width) || 1000
  const height = Number(image.naturalHeight) || Number(image.height) || 700
  baseWidth.value = width
  baseHeight.value = height

  if (meta.value) {
    const cacheKey = stationSvgCacheKey(stationId.value, meta.value)
    const cached = stationSvgObjectUrls.get(cacheKey)
    if (cached) {
      cached.width = width
      cached.height = height
    }
  }
  fitToViewport()
}

/* 初次加载时先按视口自适应，避免大图默认 100% 只露左上角。 */
function fitToViewport() {
  if (!wrap.value || !baseWidth.value || !baseHeight.value) return
  const padding = 32
  const availableWidth = Math.max(wrap.value.clientWidth - padding, 1)
  const availableHeight = Math.max(wrap.value.clientHeight - padding, 1)
  const fitScale = Math.min(availableWidth / baseWidth.value, availableHeight / baseHeight.value)
  scale.value = Math.round(Math.min(2.2, Math.max(0.5, fitScale)) * 100) / 100
}


function onStation() {
  load()
}

/* 接口返回后同步下拉里的导入状态，避免列表状态滞后。 */
function syncStationSvgStatus(nextMeta) {
  if (!nextMeta?.stationId) return
  stations.value = stations.value.map((station) => (
    String(station.id) === String(nextMeta.stationId)
      ? { ...station, hasSvg: Boolean(nextMeta.hasSvg) }
      : station
  ))
}

function zoom(step) {
  scale.value = Math.round(Math.min(2.2, Math.max(0.5, scale.value + step)) * 100) / 100
}

function pickSingle() {
  inputMode.value = 'single'
  fileInput.value.value = ''
  fileInput.value.click()
}

function pickReimport() {
  if (!meta.value?.hasSvg) return
  inputMode.value = 'reimport'
  fileInput.value.value = ''
  fileInput.value.click()
}

function pickFolder() {
  folderInput.value.value = ''
  folderInput.value.click()
}

async function onFilePicked(event) {
  const file = event.target.files && event.target.files[0]
  event.target.value = ''
  if (!file) return
  if (!/\.svg$/i.test(file.name)) {
    ElMessage.warning('请选择 .svg 文件')
    return
  }

  if (inputMode.value === 'reimport') {
    const ok = await confirmOverwrite(`确定覆盖「${meta.value.stationName}」当前 SVG 吗？`)
    if (!ok) return
    await uploadSingle(file, stationId.value, true)
    return
  }

  const matches = await stationSvgMatch([file.name])
  const match = matches && matches[0]
  if (!match) {
    ElMessage.error('文件匹配失败')
    return
  }
  if (match.status === 'MATCHED') {
    await uploadSingle(file, match.stationId, match.existing)
    return
  }
  if (match.status === 'AMBIGUOUS' && Array.isArray(match.candidates)) {
    manual.stations = match.candidates.map(item => ({ ...item, hasSvg: item.existing }))
  } else {
    manual.stations = stations.value
  }
  pendingFile.value = file
  manual.fileName = file.name
  manual.stationId = ''
  manual.visible = true
}

async function confirmOverwrite(message) {
  try {
    await ElMessageBox.confirm(message, '覆盖确认', {
      type: 'warning',
      confirmButtonText: '覆盖',
      cancelButtonText: '跳过',
      distinguishCancelAndClose: true
    })
    return true
  } catch {
    return false
  }
}

async function uploadSingle(file, targetStationId, existing) {
  let overwrite = false
  if (existing) {
    overwrite = await confirmOverwrite('该厂站已有 SVG，是否覆盖？')
    if (!overwrite) {
      ElMessage.info('已跳过')
      return
    }
  }
  importing.value = true
  progress.value = 10
  try {
    const result = await stationSvgImport(file, targetStationId, overwrite)
    showReport([result], result.status === 'IMPORTED' || result.status === 'OVERWRITTEN'
      ? 1 : 0, result.status === 'OVERWRITTEN' ? 1 : 0,
      result.status === 'UNCHANGED' ? 1 : 0,
      result.status === 'IMPORTED' || result.status === 'OVERWRITTEN' || result.status === 'UNCHANGED' ? 0 : 1,
      result.status === 'IMPORTED' || result.status === 'OVERWRITTEN' || result.status === 'UNCHANGED' ? 0 : 1)
    stationId.value = targetStationId
    await loadStations()
    await load()
  } finally {
    importing.value = false
  }
}

async function confirmManual() {
  if (!pendingFile.value || !manual.stationId) return
  const target = stations.value.find(item => item.id === manual.stationId)
  const file = pendingFile.value
  manual.visible = false
  await uploadSingle(file, manual.stationId, Boolean(target && target.hasSvg))
}

async function onFolderPicked(event) {
  const files = Array.from(event.target.files || []).filter(file => /\.svg$/i.test(file.name))
  event.target.value = ''
  if (!files.length) {
    ElMessage.warning('所选文件夹中没有 .svg 文件')
    return
  }
  if (files.length > 100) {
    ElMessage.warning('单次最多导入 100 个 SVG 文件')
    return
  }

  const matches = await stationSvgMatch(files.map(file => file.name))
  const matched = matches.filter(item => item.status === 'MATCHED')
  const conflicts = matched.filter(item => item.existing)
  if (conflicts.length) {
    conflict.rows = conflicts.map(item => ({ ...item, action: 'skip' }))
    conflict.files = files
    conflict.matches = matches
    conflict.visible = true
    return
  }
  await executeBatch(files, matches)
}

function allConflicts(action) {
  conflict.rows.forEach(row => { row.action = action })
}

async function confirmConflicts() {
  const decisions = buildBatchDecisions(conflict.matches)
  conflict.rows.forEach(row => {
    if (decisions[row.fileName]) {
      decisions[row.fileName].overwrite = row.action === 'overwrite'
    }
  })
  conflict.visible = false
  await executeBatch(conflict.files, conflict.matches, decisions)
}

function buildBatchDecisions(matches) {
  const decisions = {}
  matches.forEach(item => {
    if (item.status === 'MATCHED') {
      decisions[item.fileName] = {
        stationId: item.stationId,
        overwrite: false
      }
    }
  })
  return decisions
}

async function executeBatch(files, matches, presetDecisions = null) {
  const decisions = presetDecisions || buildBatchDecisions(matches)
  const uploadFiles = files.filter(file => decisions[file.name])
  const skipped = matches
    .filter(item => item.status !== 'MATCHED')
    .map(item => ({
      fileName: item.fileName,
      status: 'SKIPPED',
      message: item.message || '未匹配厂站'
    }))
  if (!uploadFiles.length) {
    showReport(skipped, skipped.length, 0, 0, 0, skipped.length, 0)
    return
  }

  importing.value = true
  progress.value = 0
  const allRows = [...skipped]
  let imported = 0
  let overwritten = 0
  let unchanged = 0
  let failed = 0
  try {
    const chunkSize = 5
    for (let index = 0; index < uploadFiles.length; index += chunkSize) {
      const chunk = uploadFiles.slice(index, index + chunkSize)
      const chunkDecisions = {}
      chunk.forEach(file => { chunkDecisions[file.name] = decisions[file.name] })
      const result = await stationSvgImportBatch(chunk, chunkDecisions)
      imported += Number(result.imported) || 0
      overwritten += Number(result.overwritten) || 0
      unchanged += Number(result.unchanged) || 0
      failed += Number(result.failed) || 0
      allRows.push(...(result.list || []))
      progress.value = Math.round(Math.min(index + chunk.length, uploadFiles.length) / uploadFiles.length * 100)
    }
    showReport(allRows, allRows.length, imported, overwritten, unchanged,
      allRows.filter(row => ['CONFLICT', 'SKIPPED', 'DUPLICATE'].includes(row.status)).length, failed)
    await loadStations()
    if (stationId.value) await load()
  } finally {
    importing.value = false
  }
}

function showReport(rows) {
  const list = Array.isArray(rows) ? rows : []
  report.rows = list
  report.total = list.length
  report.imported = list.filter(row => row.status === 'IMPORTED').length
  report.overwritten = list.filter(row => row.status === 'OVERWRITTEN').length
  report.unchanged = list.filter(row => row.status === 'UNCHANGED').length
  report.skipped = list.filter(row => ['CONFLICT', 'SKIPPED', 'DUPLICATE'].includes(row.status)).length
  report.failed = list.filter(row => row.status === 'FAILED').length
  report.visible = true
}
function statusType(status) {
  if (status === 'IMPORTED') return 'success'
  if (status === 'OVERWRITTEN') return 'warning'
  if (status === 'UNCHANGED') return 'info'
  if (status === 'FAILED' || status === 'CONFLICT') return 'danger'
  return 'info'
}

function statusText(status) {
  return {
    IMPORTED: '新增',
    OVERWRITTEN: '覆盖',
    UNCHANGED: '无变化',
    CONFLICT: '冲突',
    SKIPPED: '跳过',
    DUPLICATE: '重复',
    FAILED: '失败'
  }[status] || status
}

onMounted(() => {
  initStations().catch(() => {})
})

onBeforeUnmount(() => {
  stationSvgObjectUrls.forEach((item) => URL.revokeObjectURL(item.url))
  stationSvgObjectUrls.clear()
})
</script>

<style scoped>
.t-sub { font-size: 11px; color: var(--pt-text2); font-weight: normal; margin-left: 8px; font-style: normal; }
.toolbar { display: flex; align-items: center; gap: 10px; margin-bottom: 10px; flex: none; flex-wrap: wrap; }
.toolbar :deep(.el-select__wrapper) { min-width: 0; }
.opt-name { margin-right: 8px; }
.zoom-box { display: inline-flex; align-items: center; gap: 4px; }
.zoom-val { font-size: 12px; color: var(--pt-text2); width: 44px; text-align: center; font-family: Consolas, monospace; }

.svg-wrap { position: relative; flex: 1 1 0; min-height: 320px; overflow: auto; border: 1px solid rgba(0, 212, 255, .18); border-radius: 4px; background: rgba(2, 8, 24, .35); display: flex; }
.svg-wrap::-webkit-scrollbar { width: 6px; height: 6px }
.svg-wrap::-webkit-scrollbar-thumb { background: rgba(0, 212, 255, .3); border-radius: 3px }
.station-btn:not(.is-disabled) {
  border-color: rgba(255, 211, 74, .38);
  background: rgba(255, 211, 74, .07);
  color: #ffe8a8;
}
.station-btn:not(.is-disabled):hover {
  border-color: rgba(255, 211, 74, .62);
  background: rgba(255, 211, 74, .14);
  color: #fff2cd;
}
.station-btn:not(.is-disabled):focus-visible {
  outline: 1px solid rgba(255, 211, 74, .6);
  outline-offset: 1px;
}
.svg-size { position: relative; margin: auto; }
.svg-wrap :deep(.el-empty) { margin: auto; width: auto; }
.svg-image { display: block; max-width: none; transform-origin: left top; }
.import-progress { margin-top: 8px; }
.manual-file { display: flex; gap: 10px; margin-bottom: 12px; word-break: break-all; }
.manual-file span { color: var(--pt-text2); flex: none; }
.manual-tip { color: var(--pt-text2); font-size: 12px; line-height: 1.7; margin-bottom: 10px; }
.conflict-table { margin-top: 10px; }
.report-summary { display: flex; flex-wrap: wrap; gap: 12px; margin-bottom: 10px; color: var(--pt-text2); }
.report-summary .ok { color: #67c23a; }
.report-summary .warn { color: #e6a23c; }
.report-summary .err { color: #f56c6c; }
</style>


