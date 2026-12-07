<template>
  <div class="pt-page" v-if="d">
    <!-- 统计卡 -->
    <div class="stat-strip">
      <div class="pt-card pt-corner stat-card" v-for="s in d.stats" :key="s.label"
        :class="s.label === '编制中' ? 'acc-cyan' : (s.label === '待审批' ? 'acc-amber' : (s.label === '已发布' ? 'acc-green' : ''))"
        :style="{ '--accent': s.color }" @click="fStatus = s.f">
        <i class="c1"></i><i class="c2"></i>
        <div class="pm-label">{{ s.label }}</div>
        <div class="pm-num">{{ s.num }}</div>
      </div>
    </div>

    <!-- 筛选 -->
    <div class="pt-card pt-corner acc-blue filter-bar">
      <i class="c1"></i><i class="c2"></i>
      <span class="f-label">预案类型</span>
      <el-select v-model="fType" size="small" style="width:130px" clearable placeholder="全部类型" popper-class="plan-filter-popper">
        <el-option label="全部类型" value="" />
        <el-option v-for="t in typeOptions" :key="t" :label="t" :value="t" />
      </el-select>
      <span class="f-label">状态</span>
      <el-select v-model="fStatus" size="small" style="width:110px" clearable placeholder="全部状态" popper-class="plan-filter-popper">
        <el-option label="全部状态" value="" />
        <el-option v-for="t in statusOptions" :key="t" :label="t" :value="t" />
      </el-select>
      <el-input v-model="kw" size="small" placeholder="检索预案名称" style="width:210px" clearable />
      <div class="filter-right">
        <el-button size="small" :icon="Upload" @click="openImport">导入预案</el-button>
        <Transition name="batch-delete">
          <GooeyDeleteConfirm
            v-if="selectedRows.length"
            class="batch-delete"
            :open="batchDeleteOpen"
            :loading="batchDeleting"
            :disabled="!!deletingRowId"
            :trigger-label="`批量删除 ${selectedRows.length}`"
            trigger-title="批量删除预案"
            heading="批量删除预案"
            :message="batchDeleteMessage"
            confirm-text="确认删除"
            cancel-text="取消"
            @update:open="batchDeleteOpen = $event"
            @confirm="removeSelectedPlans"
          />
        </Transition>
        <span class="cnt">共 <b>{{ rows.length }}</b> 份</span>
      </div>
    </div>

    <!-- 主表 -->
    <div class="pt-card pt-corner acc-cyan pt-fill main-table">
      <i class="c1"></i><i class="c2"></i>
      <div class="pt-card-title">预案全流程台账</div>
      <div class="tbl-grow">
        <el-table
          ref="tableRef"
          :data="rows"
          size="small"
          height="100%"
          row-key="id"
          highlight-current-row
          @selection-change="onSelectionChange"
        >
          <el-table-column type="selection" width="42" align="center" />
          <el-table-column prop="id" label="编号" width="112">
            <template #default="s"><b class="mono cyan">{{ s.row.id }}</b></template>
          </el-table-column>
          <el-table-column label="预案名称" min-width="265">
            <template #default="s">
              <div class="plan-name">
                <b>{{ s.row.name }}</b><span>V{{ s.row.ver }}</span>
                <span class="badge-warn" v-if="s.row.warn">{{ s.row.warn }}</span>
                <span class="badge-bad" v-if="s.row.fail">仿真校核未通过</span>
              </div>
            </template>
          </el-table-column>
          <el-table-column prop="type" label="类型" width="100" />
          <el-table-column label="状态" width="86" align="center">
            <template #default="s"><span class="st-tag" :class="'st-' + ST_CLS[s.row.status]">{{ s.row.status }}</span></template>
          </el-table-column>
          <el-table-column prop="valid" label="有效期至" width="96" align="center" />
          <el-table-column prop="mode" label="关联方式" width="128" show-overflow-tooltip />
          <el-table-column label="操作" width="220" align="left">
            <template #default="s">
              <div class="row-actions">
                <div class="row-primary">
                  <el-button v-if="s.row.status === '编制中'" size="small" type="primary" plain @click="toEdit(s.row)">继续编制</el-button>
                  <el-button v-if="s.row.status === '待审批'" size="small" type="primary" plain @click="audit(s.row)">审批</el-button>
                </div>
                <el-dropdown
                  class="row-more"
                  trigger="hover"
                  :show-timeout="80"
                  :hide-timeout="180"
                  popper-class="plan-action-popper"
                  @command="command => handleRowCommand(s.row, command)"
                >
                  <el-button
                    size="small"
                    circle
                    :icon="MoreFilled"
                    title="更多操作"
                    aria-label="更多操作"
                  />
                  <template #dropdown>
                    <el-dropdown-menu>
                      <el-dropdown-item command="verify" :icon="DataAnalysis">仿真校核</el-dropdown-item>
                      <el-dropdown-item command="drill" :icon="VideoPlay">应急演练</el-dropdown-item>
                      <el-dropdown-item command="trace" :icon="Document">审核留痕</el-dropdown-item>
                      <el-dropdown-item command="export" :icon="Download" divided>导出 Word</el-dropdown-item>
                      <el-dropdown-item command="delete" :icon="Delete" divided class="delete-command">删除预案</el-dropdown-item>
                    </el-dropdown-menu>
                  </template>
                </el-dropdown>
              </div>
            </template>
          </el-table-column>
        </el-table>
      </div>
    </div>

    <GooeyDeleteConfirm
      :hide-trigger="true"
      :open="deleteOpen"
      :loading="!!deletingRowId"
      :disabled="!!deletingRowId || batchDeleting"
      heading="删除预案"
      :message="deleteMessage"
      confirm-text="确认删除"
      cancel-text="取消"
      @update:open="deleteOpen = $event"
      @confirm="removePlan(deleteRow)"
    />

    <!-- 审批弹窗（一次审批：通过即发布） -->
    <el-dialog v-model="dlgAudit" width="470px" :title="'预案审批 — ' + (auditRow ? auditRow.name : '')" v-if="dlgAudit">
      <template v-if="auditRow">
        <div class="aud-name">{{ auditRow.name }} V{{ auditRow.ver }}</div>
        <div class="aud-meta">编制人：{{ auditRow.owner || '未记录' }} · 审批人：方式专责或系统管理员</div>
        <div class="aud-conc">校验结论：{{ auditRow.fail ? '仿真校核未通过（不可审批通过）' : '仿真校核通过' }}</div>
        <el-radio-group v-model="auditPass">
          <div style="margin-bottom:12px"><el-radio :label="true">通过（发布入在管预案库，开始有效期计时）</el-radio></div>
          <div><el-radio :label="false">驳回（退回编制人修订）</el-radio></div>
        </el-radio-group>
        <el-input type="textarea" :rows="3" v-model="auditNote" placeholder="审批意见（必填，随版本留痕）" style="margin-top:14px" />
      </template>
      <template #footer>
        <el-button size="small" @click="dlgAudit = false">取 消</el-button>
        <el-button size="small" type="primary" @click="doAudit">提交审批意见</el-button>
      </template>
    </el-dialog>

    <!-- 审核记录 -->
    <el-dialog v-model="dlgTrace" width="560px" title="审核留痕记录">
      <el-timeline v-if="traceRow">
        <el-timeline-item v-for="t in traceRow.logs" :key="t.t" :timestamp="t.t" placement="top" :color="t.c">
          <div class="tl-item"><b>{{ t.who }}</b> · {{ t.act }}<span v-if="t.note" class="tl-note"> — {{ t.note }}</span></div>
        </el-timeline-item>
      </el-timeline>
    </el-dialog>

    <el-dialog v-model="dlgImport" width="min(920px, calc(100vw - 28px))" title="批量导入事故预案" @closed="resetImport">
      <div class="import-box">
        <input ref="importInputRef" class="import-input" type="file" multiple
          accept=".doc,.docx,.wps" @change="handleImportFiles" />
        <div class="import-head">
          <div>
            <b>选择预案文档</b>
            <span>支持一次选择多个 DOCX、DOC、WPS 文档；日期优先读取文档正文。</span>
          </div>
          <el-button size="small" :icon="Upload" @click="importInputRef?.click()">选择文档</el-button>
        </div>

        <div v-if="importBusy" class="import-loading">
          <el-icon class="is-loading"><Loading /></el-icon>
          <span>正在读取文档信息和月份…</span>
        </div>

        <template v-else-if="importRows.length">
          <div class="import-summary">
            已识别 <b>{{ importRows.length }}</b> 份文档，已勾选 <b>{{ importCheckedRows.length }}</b> 份。
          </div>
          <el-table ref="importTableRef" :data="importRows" size="small" max-height="430" border
            @selection-change="importCheckedRows = $event">
            <el-table-column type="selection" width="44" align="center" />
            <el-table-column prop="sourceFile" label="文档" min-width="210" show-overflow-tooltip />
            <el-table-column prop="title" label="识别标题" min-width="230" show-overflow-tooltip />
            <el-table-column label="文档时间" width="132" align="center">
              <template #default="s">
                <el-date-picker
                  v-model="s.row.documentDate"
                  size="small"
                  style="width:100%"
                  :clearable="false"
                  :type="String(s.row.documentDate || '').length === 10 ? 'date' : 'month'"
                  :value-format="String(s.row.documentDate || '').length === 10 ? 'YYYY-MM-DD' : 'YYYY-MM'"
                  placeholder="选择时间"
                  @change="s.row.dateSource = '人工确认'"
                />
              </template>
            </el-table-column>
            <el-table-column prop="dateSource" label="日期依据" width="96" align="center" />
            <el-table-column label="预案类型" width="150">
              <template #default="s">
                <el-select v-model="s.row.type" size="small" style="width:100%">
                  <el-option v-for="type in IMPORT_TYPES" :key="type" :label="type" :value="type" />
                </el-select>
              </template>
            </el-table-column>
          </el-table>
          <div v-if="importWarnings.length" class="import-warnings">
            <div v-for="warning in importWarnings" :key="warning">{{ warning }}</div>
          </div>
        </template>

        <div v-else class="import-empty">
          选择一个或多个文档后，系统会先解析文档月份并给出建议类型，不会立即入库。
        </div>
      </div>
      <template #footer>
        <el-button size="small" @click="dlgImport = false">取消</el-button>
        <el-button size="small" :disabled="!importFiles.length || importBusy" @click="importInputRef?.click()">重新选择</el-button>
        <el-button size="small" type="primary" :loading="importing" :disabled="!importCheckedRows.length || importBusy"
          @click="confirmImport">确认导入 {{ importCheckedRows.length }} 份</el-button>
      </template>
    </el-dialog>
  </div>

  <div v-else class="pt-page"><div class="pt-card pt-fill load-fill"><span class="load-txt">{{ failed ? '数据加载失败' : '数据加载中…' }}</span></div></div>
</template>

<!-- P12 预案管理（原型 plan-manage.html 移植；9-04 决议：一次审批流、删存量导入、仅预案导出 Word） -->
<script setup>
import { ElMessage } from 'element-plus'
import { DataAnalysis, Delete, Document, Download, Loading, MoreFilled, Upload, VideoPlay } from '@element-plus/icons-vue'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import GooeyDeleteConfirm from '../../components/GooeyDeleteConfirm.vue'
import { auditPlan, deletePlan, deletePlanBatch, downloadBlob, exportPlanWord, importPlans, planManageSummary, previewPlanImport } from '../../api/plan'

const router = useRouter()
const route = useRoute()

const STATUS_ORDER = ['编制中', '待审批', '已发布', '已归档']
const ST_CLS = { 编制中: 'edit', 待审批: 'first', 已发布: 'pub', 已归档: 'arch' }

const d = shallowRef(null)
const failed = ref(false)
const fType = ref('')
const fStatus = ref('')
const kw = ref('')
const activeKw = ref('')
let keywordFilterTimer = 0
const dlgAudit = ref(false)
const auditRow = ref(null)
const auditPass = ref(true)
const auditNote = ref('')
const dlgTrace = ref(false)
const traceRow = ref(null)
const deleteOpen = ref(false)
const deleteRow = ref(null)
const deletingRowId = ref('')
const tableRef = ref(null)
const selectedRows = ref([])
const batchDeleteOpen = ref(false)
const batchDeleting = ref(false)
const dlgImport = ref(false)
const importing = ref(false)
const importBusy = ref(false)
const importInputRef = ref(null)
const importTableRef = ref(null)
const importFiles = ref([])
const importRows = ref([])
const importCheckedRows = ref([])
const IMPORT_TYPES = ['日常故障', '检修', '典型事故处置', '专项预案']

const rows = computed(() => (d.value ? d.value.plans.filter(p =>
  (!fType.value || p.type === fType.value) &&
  (!fStatus.value || p.status === fStatus.value) &&
  (!activeKw.value.trim() || p.name.indexOf(activeKw.value.trim()) !== -1)) : []))
const typeOptions = computed(() => [...new Set(
  (d.value?.plans || []).map(plan => plan.type).filter(Boolean)
)].sort((a, b) => a.localeCompare(b, 'zh-CN')))
const statusOptions = computed(() => {
  const extras = [...new Set(
    (d.value?.plans || []).map(plan => plan.status).filter(Boolean)
  )].filter(status => !STATUS_ORDER.includes(status))
  return [...STATUS_ORDER, ...extras]
})
const deleteMessage = computed(() => deleteRow.value
  ? `将删除 ${deleteRow.value.id}「${deleteRow.value.name}」及其审批留痕。`
  : '请确认是否删除这条预案。')
const batchDeleteMessage = computed(() => `将删除选中的 ${selectedRows.value.length} 份预案及其审批留痕。`)
const importWarnings = computed(() => [...new Set(
  importRows.value.map(row => row.parseWarning).filter(Boolean)
)])

// 关键字过滤延迟 250ms，避免每个输入字符都触发整表筛选和重渲染。
watch(kw, (value) => {
  clearTimeout(keywordFilterTimer)
  keywordFilterTimer = window.setTimeout(() => {
    activeKw.value = value
  }, 250)
})
watch([fType, fStatus, activeKw], () => {
  nextTick(() => tableRef.value?.clearSelection())
})
onBeforeUnmount(() => {
  clearTimeout(keywordFilterTimer)
  keywordFilterTimer = 0
})

onMounted(async () => {
  try {
    d.value = await planManageSummary()
    await focusIncomingPlan()
  } catch (e) {
    failed.value = true
  }
})

async function focusIncomingPlan() {
  const planId = String(route.query.plan || '').trim()
  if (!planId || !d.value) return
  const plan = d.value.plans.find(item => item.id === planId)
  if (!plan) return
  fType.value = ''
  fStatus.value = ''
  kw.value = ''
  activeKw.value = ''
  await nextTick()
  await nextTick()
  const index = rows.value.findIndex(item => item.id === planId)
  if (index < 0) return
  tableRef.value?.setCurrentRow(plan)
  nextTick(() => tableRef.value?.setScrollTop(Math.max(0, index * 42 - 92)))
  if (route.query.action === 'audit' && plan.status === '待审批') {
    nextTick(() => audit(plan))
  }
}

function openImport() {
  resetImport()
  dlgImport.value = true
}

function resetImport() {
  importFiles.value = []
  importRows.value = []
  importCheckedRows.value = []
  importBusy.value = false
  importing.value = false
  if (importInputRef.value) importInputRef.value.value = ''
}

function importFileMetadata(files, withTypes = false) {
  return files.map(file => {
    const row = withTypes ? importRows.value.find(item => item.sourceFile === file.name) : null
    return {
      name: file.name,
      relativePath: file.webkitRelativePath || file.name,
      lastModified: file.lastModified,
      documentDate: row?.documentDate || '',
      type: row?.type || ''
    }
  })
}

async function handleImportFiles(event) {
  const selected = Array.from(event.target?.files || []).filter(file => {
    const name = file.name.toLowerCase()
    return !name.startsWith('~$') && /\.(docx?|wps)$/.test(name)
  })
  event.target.value = ''
  importFiles.value = selected
  importRows.value = []
  importCheckedRows.value = []
  if (!selected.length) {
    ElMessage.warning('所选文件夹中没有可导入的 DOC、DOCX 或 WPS 文件')
    return
  }
  importBusy.value = true
  try {
    const rows = await previewPlanImport(selected, importFileMetadata(selected))
    importRows.value = (rows || []).map(row => ({
      ...row,
      type: row.suggestedType || '日常故障'
    }))
  } catch (e) {
    console.warn('plan import preview failed', e)
  } finally {
    importBusy.value = false
  }
  if (importRows.value.length) {
    await nextTick()
    importTableRef.value?.toggleAllSelection()
  }
}

async function confirmImport() {
  const checked = importCheckedRows.value
  if (!checked.length || importing.value || importBusy.value) return
  const checkedNames = new Set(checked.map(row => row.sourceFile))
  const selectedFiles = importFiles.value.filter(file => checkedNames.has(file.name))
  importing.value = true
  try {
    const result = await importPlans(selectedFiles, importFileMetadata(selectedFiles, true))
    dlgImport.value = false
    try {
      d.value = await planManageSummary()
    } catch (e) {
      console.warn('plan ledger refresh after import failed', e)
      ElMessage.warning('导入成功，台账刷新失败，请刷新页面')
    }
    ElMessage.success(`已导入 ${result.imported} 份预案` +
      (result.skipped ? `，跳过重复文件 ${result.skipped} 份` : ''))
  } catch (e) {
    console.warn('plan import failed', e)
  } finally {
    importing.value = false
  }
}

function audit(row) {
  auditRow.value = row
  auditPass.value = true
  auditNote.value = ''
  dlgAudit.value = true
}

function doAudit() {
  const r = auditRow.value
  if (!auditNote.value.trim()) {
    ElMessage.warning('请填写审批意见')
    return
  }
  auditPlan(r.id, { pass: auditPass.value, note: auditNote.value }).then(async out => {
    dlgAudit.value = false
    ElMessage.success('审批意见已留痕落库 · 状态更新为「' + out.status + '」')
    d.value = await planManageSummary()
  }).catch(() => {})
}

function showTrace(row) {
  traceRow.value = row
  dlgTrace.value = true
}

function toVerify(row) {
  router.push({ path: '/plan-verify', query: { plan: row.id } })
}

function toDrill(row) {
  router.push({ path: '/plan-verify', query: { view: 'drill', plan: row.id } })
}

function toEdit(row) {
  ElMessage.info('打开《' + row.name + '》V' + row.ver + ' 草稿，继续编制…')
  setTimeout(() => {
    router.push({ path: '/plan-edit', query: { plan: row.id } })
  }, 700)
}

function exportWord(row) {
  exportPlanWord(row.id).then(resp => {
    downloadBlob(resp, row.name.replaceAll(/[\\/:*?"<>|]/g, '') + '.docx')
    ElMessage.success('《' + row.name + '》V' + row.ver + ' 已导出 Word')
  }).catch(() => {})
}

function handleRowCommand(row, command) {
  if (command === 'verify') toVerify(row)
  else if (command === 'drill') toDrill(row)
  else if (command === 'trace') showTrace(row)
  else if (command === 'export') exportWord(row)
  else if (command === 'delete') {
    if (deletingRowId.value || batchDeleting.value) return
    deleteRow.value = row
    deleteOpen.value = true
  }
}

async function removePlan(row) {
  if (!row || deletingRowId.value || batchDeleting.value) return
  deletingRowId.value = row.id
  try {
    await deletePlan(row.id)
    deleteOpen.value = false
    deleteRow.value = null
    try {
      removePlansLocally([row.id])
    } catch (e) {
      console.warn('plan list local update failed', e)
      ElMessage.warning('删除成功，列表更新失败，请刷新页面')
    }
    refreshPlansInBackground()
    ElMessage.success('预案 ' + row.id + ' 已删除')
  } catch (e) {
    console.warn('plan delete failed', e)
  } finally {
    deletingRowId.value = ''
  }
}

function onSelectionChange(rows) {
  selectedRows.value = rows
  if (!rows.length) batchDeleteOpen.value = false
}

async function removeSelectedPlans() {
  if (!selectedRows.value.length || batchDeleting.value || deletingRowId.value) return
  const ids = selectedRows.value.map(row => row.id)
  batchDeleting.value = true
  try {
    const result = await deletePlanBatch(ids)
    batchDeleteOpen.value = false
    selectedRows.value = []
    tableRef.value?.clearSelection()
    try {
      removePlansLocally(Array.isArray(result.ids) && result.ids.length ? result.ids : ids)
    } catch (e) {
      console.warn('plan list local update failed', e)
      ElMessage.warning('删除成功，列表更新失败，请刷新页面')
    }
    refreshPlansInBackground()
    ElMessage.success(`已删除 ${result.deleted || ids.length} 份预案`)
  } catch (e) {
    console.warn('plan batch delete failed', e)
  } finally {
    batchDeleting.value = false
  }
}

function removePlansLocally(ids) {
  if (!d.value || !ids.length) return
  const removed = new Set(ids)
  const plans = d.value.plans.filter(plan => !removed.has(plan.id))
  const stats = d.value.stats.map(stat => ({
    ...stat,
    num: plans.filter(plan => plan.status === stat.f).length
  }))
  d.value = { ...d.value, plans, stats }
}

function refreshPlansInBackground() {
  planManageSummary().then(fresh => {
    if (!deletingRowId.value && !batchDeleting.value) d.value = fresh
  }).catch(e => console.warn('plan ledger background refresh failed', e))
}
</script>

<style scoped>
.mono { font-family: Consolas, monospace; }
.mono.cyan { color: #7fe0ff; }
.tbl-grow { flex: 1 1 0; min-height: 0; }
.load-fill { align-items: center; justify-content: center; }
.load-txt { color: var(--pt-text2); letter-spacing: 2px; }

.stat-strip { flex: 0 0 92px; display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; }
.stat-card { display: flex; flex-direction: column; justify-content: center; padding: 0 16px; cursor: pointer; transition: all .2s; }
.stat-card:hover { transform: translateY(-2px); }
.pm-num { font-size: 26px; font-weight: bold; font-family: Consolas, monospace; line-height: 1; color: var(--accent); text-shadow: 0 0 12px var(--accent); }
.pm-label { font-size: 11.5px; color: var(--pt-text2); letter-spacing: 2px; margin-bottom: 6px; }

.filter-bar { flex: 0 0 50px; display: flex; align-items: center; gap: 13px; padding: 0 16px; }
.f-label { font-size: 12px; color: var(--pt-text2); white-space: nowrap; }
.filter-right { margin-left: auto; display: flex; align-items: center; gap: 12px; }
.cnt { font-size: 12px; color: var(--pt-text2); white-space: nowrap; }
.cnt b { color: #eaf6ff; font-family: Consolas; font-size: 14px; }

.import-input { display: none; }
.import-box { min-height: 290px; }
.import-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 18px;
  padding: 12px 14px;
  border: 1px solid rgba(94, 161, 187, .18);
  border-radius: 6px;
  background: rgba(8, 27, 45, .38);
}
.import-head b,
.import-head span { display: block; }
.import-head b { color: #eaf6ff; font-size: 13px; }
.import-head span { margin-top: 4px; color: var(--pt-text2); font-size: 11px; }
.import-loading,
.import-empty {
  min-height: 190px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 9px;
  color: var(--pt-text2);
  font-size: 12px;
  text-align: center;
}
.import-loading :deep(.el-icon) { color: var(--pt-main); font-size: 19px; }
.import-summary { padding: 12px 2px 9px; color: var(--pt-text2); font-size: 11.5px; }
.import-summary b { color: #7fe0ff; font-family: Consolas; }
.import-box :deep(.el-table) { font-size: 11.5px; }
.import-warnings {
  margin-top: 9px;
  padding: 8px 10px;
  border-left: 2px solid rgba(255, 211, 74, .5);
  background: rgba(255, 211, 74, .05);
  color: #c5ae71;
  font-size: 10.5px;
  line-height: 1.7;
}

.main-table { display: flex; flex-direction: column; }
.main-table :deep(.el-table) { font-size: 12px; }
.main-table :deep(.el-table__row.current-row > td.el-table__cell) {
  background: rgba(0, 212, 255, .1) !important;
}
.main-table :deep(.el-table__row.current-row > td.el-table__cell:first-child) {
  box-shadow: inset 3px 0 0 #3fd4ed;
}
.main-table :deep(.el-checkbox__inner) {
  width: 14px;
  height: 14px;
  border-radius: 3px;
  background: rgba(7, 21, 35, .82);
  border-color: rgba(121, 163, 187, .38);
  transition: background .15s, border-color .15s;
}
.main-table :deep(.el-checkbox__inner:hover) {
  border-color: rgba(121, 163, 187, .62);
}
.main-table :deep(.el-checkbox__input.is-checked .el-checkbox__inner),
.main-table :deep(.el-checkbox__input.is-indeterminate .el-checkbox__inner) {
  background: #4aaabe !important;
  border-color: #4aaabe !important;
}
.main-table :deep(.el-checkbox__input.is-checked .el-checkbox__inner::after) {
  border-color: #e9fbfd;
}
.main-table :deep(.el-checkbox__input.is-indeterminate .el-checkbox__inner::before) {
  background: #e9fbfd;
}
.t-sub { font-size: 11px; color: var(--pt-text2); font-weight: normal; margin-left: 8px; font-style: normal; }
.row-actions { display: grid; grid-template-columns: 72px 30px; align-items: center; gap: 7px; min-height: 30px; }
.row-primary { width: 72px; display: flex; align-items: center; }
.row-primary .el-button { width: 72px; margin-left: 0; padding-left: 6px; padding-right: 6px; }
.row-more { width: 30px; display: inline-flex; }
.row-actions .el-button { margin-left: 0; }
.row-actions .el-button.is-circle {
  border-color: rgba(0, 212, 255, .24);
  background: rgba(0, 212, 255, .04);
  color: #6fd7eb;
  box-shadow: none;
}
.row-actions .el-button.is-circle:hover,
.row-actions .el-button.is-circle[aria-expanded="true"] {
  border-color: rgba(0, 212, 255, .5);
  background: rgba(0, 212, 255, .12);
  color: #eaf6ff;
  box-shadow: inset 0 0 10px rgba(0, 212, 255, .08);
}
.row-actions .el-button.is-circle:focus:not(:focus-visible),
.row-actions .el-button.is-circle:active,
.row-actions .el-button.is-circle.is-active {
  border-color: rgba(0, 212, 255, .24);
  background: rgba(0, 212, 255, .04);
  color: #6fd7eb;
  box-shadow: none;
  outline: none;
}
.row-actions .el-button.is-circle:focus-visible {
  outline: 1px solid rgba(0, 212, 255, .66);
  outline-offset: 2px;
}
.delete-command { color: #ff9aaa !important; }
.batch-delete-enter-active,
.batch-delete-leave-active { transition: opacity .16s, transform .16s; }
.batch-delete-enter-from,
.batch-delete-leave-to { opacity: 0; transform: translateY(3px); }

.st-tag { font-size: 10.5px; padding: 2px 9px; border-radius: 3px; letter-spacing: 1px; white-space: nowrap; display: inline-block; }
.st-edit { background: rgba(0, 212, 255, .13); color: #7fe0ff; border: 1px solid rgba(0, 212, 255, .45); }
.st-first { background: rgba(255, 211, 74, .12); color: #ffe8a8; border: 1px solid rgba(255, 211, 74, .45); animation: st-pulse 2s infinite; }
@keyframes st-pulse { 0%, 100% { box-shadow: 0 0 5px rgba(255, 211, 74, .25); } 50% { box-shadow: 0 0 14px rgba(255, 211, 74, .6); } }
.st-pub { background: rgba(0, 255, 157, .11); color: #7dffc4; border: 1px solid rgba(0, 255, 157, .42); }
.st-arch { background: rgba(143, 168, 201, .1); color: #a9bdd6; border: 1px solid rgba(143, 168, 201, .35); }
.badge-warn { font-size: 9.5px; padding: 1px 6px; border-radius: 3px; margin-left: 6px; white-space: nowrap; background: rgba(255, 211, 74, .14); color: #ffe8a8; border: 1px solid rgba(255, 211, 74, .5); }
.badge-bad { font-size: 9.5px; padding: 1px 6px; border-radius: 3px; margin-left: 6px; white-space: nowrap; background: rgba(255, 77, 94, .13); color: #ff8ba0; border: 1px solid rgba(255, 77, 94, .5); }
.plan-name b { color: #eaf6ff; font-weight: normal; }
.plan-name span { color: var(--pt-text2); font-size: 11px; margin-left: 6px; }

.aud-name { font-size: 13.5px; color: #eaf6ff; margin-bottom: 6px; }
.aud-meta { font-size: 11.5px; color: var(--pt-text2); margin-bottom: 6px; }
.aud-conc { font-size: 11.5px; color: var(--pt-text2); margin-bottom: 14px; }
.tl-item { font-size: 12.5px; }
.tl-item b { color: #eaf6ff; font-weight: normal; }
.tl-note { color: var(--pt-text2); }
</style>


