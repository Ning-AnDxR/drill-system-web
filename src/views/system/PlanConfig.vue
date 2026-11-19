<template>
  <div class="pt-page plan-config-page">
    <div class="summary-strip">
      <div class="summary-title">
        <el-icon><Setting /></el-icon>
        <div>
          <b>预案配置</b>
          <span>故障大类、处置流程、步骤单元和正式版式统一管理</span>
        </div>
      </div>
      <div class="summary-metrics">
        <div><b>{{ faults.length }}</b><span>故障大类</span></div>
        <div><b>{{ publishedCount }}</b><span>已发布</span></div>
        <div><b>{{ blocks.length }}</b><span>步骤单元</span></div>
      </div>
    </div>

    <div class="config-shell">
      <aside class="fault-rail">
        <div class="rail-head">
          <span>故障大类</span>
          <el-button :icon="Plus" circle size="small" @click="createFault" />
        </div>
        <el-input
          v-model="keyword"
          size="small"
          clearable
          placeholder="搜索名称、编码或流程"
          :prefix-icon="Search"
          @keyup.enter="loadFaults"
          @clear="loadFaults"
        />
        <div class="fault-list" v-loading="loadingFaults">
          <button
            v-for="item in faults"
            :key="item.id"
            class="fault-item"
            :class="{ active: selectedId === item.id }"
            @click="selectFault(item)"
          >
            <span class="fault-state" :class="item.status.toLowerCase()"></span>
            <span class="fault-copy">
              <b>{{ item.faultName }}</b>
              <small>{{ item.faultCode }}</small>
            </span>
            <el-tag size="small" effect="plain" :type="statusType(item.status)">
              {{ statusLabel(item.status) }}
            </el-tag>
          </button>
          <div v-if="!faults.length && !loadingFaults" class="empty-rail">
            当前没有故障大类配置
          </div>
        </div>
      </aside>

      <section class="editor" v-if="form.id || isNew">
        <header class="editor-head">
          <div>
            <h2>{{ form.id ? form.faultName : '新增故障大类' }}</h2>
            <p>{{ form.id ? `配置版本 V${form.version || 1} · ${form.updatedBy || 'system'}` : '从现有处置流程和步骤单元组合新场景' }}</p>
          </div>
          <div class="head-actions">
            <el-button v-if="form.id" :icon="DocumentCopy" @click="copyFault">复制为草稿</el-button>
            <el-button v-if="form.id && form.status === 'PUBLISHED'" :icon="Upload" type="success" plain @click="publish">
              重新发布
            </el-button>
            <el-button type="primary" @click="save">保存配置</el-button>
          </div>
        </header>

        <div class="editor-scroll">
          <section class="form-section">
            <div class="section-title">
              <span>场景定义</span>
              <small>故障类型按线路、变压器、母线三类统一维护</small>
            </div>
            <el-form :model="form" label-position="top" class="config-form">
              <div class="field-grid">
                <el-form-item label="故障名称" required>
                  <el-input v-model="form.faultName" placeholder="如 线路故障" />
                </el-form-item>
                <el-form-item label="故障编码" required>
                  <el-input v-model="form.faultCode" :disabled="!!form.id" placeholder="LINE_FAULT" />
                </el-form-item>
                <el-form-item label="故障对象">
                  <el-select v-model="form.objectType" style="width:100%" @change="syncCapability">
                    <el-option v-for="item in optionList('objectTypes')" :key="item" :label="objectLabel(item)" :value="item" />
                  </el-select>
                </el-form-item>
                <el-form-item label="故障机理">
                  <el-select v-model="form.faultMode" style="width:100%" @change="syncCapability">
                    <el-option v-for="item in optionList('faultModes')" :key="item" :label="modeLabel(item)" :value="item" />
                  </el-select>
                </el-form-item>
                <el-form-item label="适用电压等级">
                  <el-input v-model="form.voltageLevel" placeholder="35kV/110kV/330kV" />
                </el-form-item>
                <el-form-item label="发布状态">
                  <el-select v-model="form.status" style="width:100%">
                    <el-option label="草稿" value="DRAFT" />
                    <el-option label="已发布" value="PUBLISHED" :disabled="form.status !== 'PUBLISHED'" />
                    <el-option label="停用" value="DISABLED" />
                  </el-select>
                </el-form-item>
              </div>
              <el-form-item label="配置说明">
                <el-input v-model="form.remark" type="textarea" :rows="2" placeholder="说明该类型的适用边界和复用关系" />
              </el-form-item>
            </el-form>
          </section>

          <section class="form-section">
            <div class="section-title">
              <span>处置流程与输出</span>
              <small>首版通过处置引擎复用成熟流程，步骤顺序作为配置契约保留</small>
            </div>
            <div class="field-grid">
              <el-form-item label="处置流程编码">
                <el-input v-model="form.processProfile" placeholder="LINE_FAULT" />
              </el-form-item>
              <el-form-item label="处置引擎">
                <el-select v-model="form.engineFamily" style="width:100%" @change="syncCapabilityLayout">
                  <el-option v-for="item in capabilityEngines" :key="item" :label="engineLabel(item)" :value="item" />
                </el-select>
              </el-form-item>
              <el-form-item label="正式 Word 版式">
                <el-select v-model="form.layoutCode" style="width:100%">
                  <el-option v-for="item in capabilityLayouts" :key="item" :label="layoutLabel(item)" :value="item" />
                </el-select>
              </el-form-item>
              <el-form-item label="必填场景字段">
                <el-select v-model="form.requiredFields" multiple filterable allow-create style="width:100%">
                  <el-option v-for="item in requiredFieldOptions" :key="item" :label="fieldLabel(item)" :value="item" />
                </el-select>
              </el-form-item>
            </div>
          </section>

          <section class="form-section block-section">
            <div class="section-title">
              <span>可复用步骤单元</span>
              <small>顺序就是生成时的处置顺序，单元定义在步骤库中统一维护</small>
            </div>
            <div class="block-picker">
              <el-select v-model="blockToAdd" filterable placeholder="选择一个步骤单元加入流程" style="width:320px">
                <el-option
                  v-for="item in addableBlocks"
                  :key="item.blockCode"
                  :label="`${item.blockName} · ${item.blockCode}`"
                  :value="item.blockCode"
                />
              </el-select>
              <el-button :icon="Plus" :disabled="!blockToAdd" @click="addBlock">加入流程</el-button>
              <el-button plain @click="openBlockLibrary">维护步骤库</el-button>
            </div>
            <div class="flow-list">
              <div v-for="(code, index) in form.blockCodes" :key="code" class="flow-row">
                <span class="flow-index">{{ String(index + 1).padStart(2, '0') }}</span>
                <span class="flow-copy">
                  <b>{{ blockName(code) }}</b>
                  <small>{{ blockOf(code)?.textTemplate || code }}</small>
                </span>
                <div class="flow-actions">
                  <el-button :icon="Top" circle size="small" :disabled="index === 0" @click="moveBlock(index, -1)" />
                  <el-button :icon="Bottom" circle size="small" :disabled="index === form.blockCodes.length - 1" @click="moveBlock(index, 1)" />
                  <el-button :icon="Delete" circle size="small" type="danger" plain @click="form.blockCodes.splice(index, 1)" />
                </div>
              </div>
              <div v-if="!form.blockCodes.length" class="empty-flow">
                从上方步骤库选择可复用单元，组成该故障类型的处置流程
              </div>
            </div>
          </section>

          <section class="form-section publish-section">
            <div>
              <b>发布前检查</b>
              <p>{{ readinessText }}</p>
            </div>
            <el-button v-if="form.id" :icon="Upload" type="success" @click="publish">发布为运行版本</el-button>
            <el-button v-else type="primary" @click="save">先保存草稿</el-button>
          </section>
        </div>
      </section>

      <section v-else class="empty-editor">
        <el-icon><Setting /></el-icon>
        <b>选择一个故障大类开始配置</b>
        <span>新类型优先复用已有处置引擎和步骤单元</span>
      </section>
    </div>

    <el-dialog v-model="blockDialog" title="步骤单元库" width="980px" top="5vh">
      <div class="library-toolbar">
        <el-input v-model="blockKeyword" size="small" placeholder="搜索单元名称或编码" style="width:260px" clearable @keyup.enter="loadBlocks" @clear="loadBlocks" />
        <el-button :icon="Plus" @click="createBlock">新增步骤单元</el-button>
      </div>
      <el-table :data="blocks" height="480" size="small" border class="step-block-table">
        <el-table-column prop="blockCode" label="编码" width="160" />
        <el-table-column prop="blockName" label="名称" width="150" />
        <el-table-column prop="category" label="类别" width="90" />
        <el-table-column prop="role" label="执行角色" width="110" />
        <el-table-column prop="textTemplate" label="参数化模板" min-width="280" show-overflow-tooltip />
        <el-table-column label="操作" width="120">
          <template #default="{ row }">
            <div class="block-row-actions">
              <el-button link type="primary" @click="editBlock(row)">编辑</el-button>
              <el-button link type="danger" @click="removeBlock(row)">删除</el-button>
            </div>
          </template>
        </el-table-column>
      </el-table>
    </el-dialog>

    <el-dialog v-model="blockFormDialog" :title="blockForm.id ? '编辑步骤单元' : '新增步骤单元'" width="620px">
      <el-form :model="blockForm" label-width="92px">
        <el-form-item label="单元编码" required><el-input v-model="blockForm.blockCode" :disabled="!!blockForm.id" /></el-form-item>
        <el-form-item label="单元名称" required><el-input v-model="blockForm.blockName" /></el-form-item>
        <el-form-item label="类别"><el-input v-model="blockForm.category" /></el-form-item>
        <el-form-item label="执行角色"><el-input v-model="blockForm.role" /></el-form-item>
        <el-form-item label="排序"><el-input-number v-model="blockForm.sort" :min="0" /></el-form-item>
        <el-form-item label="文本模板"><el-input v-model="blockForm.textTemplate" type="textarea" :rows="4" placeholder="使用 {faultObject}、{affectedObject} 等占位符" /></el-form-item>
        <el-form-item label="必填参数">
          <el-select v-model="blockForm.requiredFields" multiple filterable allow-create style="width:100%">
            <el-option v-for="item in requiredFieldOptions" :key="item" :label="fieldLabel(item)" :value="item" />
          </el-select>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="blockFormDialog = false">取消</el-button>
        <el-button type="primary" @click="saveBlock">保存</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import {
  Bottom, Delete, DocumentCopy, Plus, Search, Setting, Top, Upload
} from '@element-plus/icons-vue'
import {
  createPlanConfigBlock, createPlanConfigFault, deletePlanConfigBlock,
  planConfigBlocks, planConfigFaults, planConfigOptions,
  publishPlanConfigFault, updatePlanConfigBlock, updatePlanConfigFault
} from '../../api/sys'

const faults = ref([])
const blocks = ref([])
const options = ref({})
const keyword = ref('')
const blockKeyword = ref('')
const loadingFaults = ref(false)
const selectedId = ref(null)
const isNew = ref(false)
const blockToAdd = ref('')
const blockDialog = ref(false)
const blockFormDialog = ref(false)

const emptyFault = () => ({
  id: null,
  faultCode: 'LINE_FAULT',
  faultName: '',
  objectType: 'LINE',
  faultMode: 'TRIP',
  voltageLevel: '35kV/110kV/330kV',
  processProfile: 'LINE_FAULT',
  engineFamily: 'LINE_TRIP',
  layoutCode: 'line_trip_v1',
  status: 'DRAFT',
  version: 1,
  blockCodes: [],
  requiredFields: ['faultObject', 'affectedObject', 'operationMode'],
  conditions: {},
  remark: '',
  updatedBy: '',
  updatedTime: null
})

const form = reactive(emptyFault())
const blockForm = reactive({
  id: null, blockCode: '', blockName: '', category: '处置步骤',
  role: '地调', textTemplate: '', requiredFields: [], sort: 0, status: '1'
})

const publishedCount = computed(() => faults.value.filter(item => item.status === 'PUBLISHED').length)
const requiredFieldOptions = ['faultObject', 'affectedObject', 'operationMode', 'protectionState', 'affectedLoad', 'topology']
const addableBlocks = computed(() => blocks.value.filter(item => !form.blockCodes.includes(item.blockCode)))
const faultCapabilities = computed(() => options.value.faultCapabilities || [])
const capabilityEngines = computed(() => {
  const values = faultCapabilities.value
    .filter(item => item.objectType === form.objectType && item.faultMode === form.faultMode)
    .map(item => item.engineFamily)
  return [...new Set(values)]
})
const capabilityLayouts = computed(() => {
  const values = faultCapabilities.value
    .filter(item => item.objectType === form.objectType
      && item.faultMode === form.faultMode
      && item.engineFamily === form.engineFamily)
    .map(item => item.layoutCode)
  return [...new Set(values)]
})
const readinessText = computed(() => {
  if (!capabilityEngines.value.length) return '当前故障对象和故障机理暂无已接入的处置能力'
  if (!capabilityLayouts.value.length) return '当前处置引擎暂无匹配的正式 Word 版式'
  const issues = []
  if (!form.faultName) issues.push('故障名称')
  if (!form.processProfile) issues.push('处置流程')
  if (!form.engineFamily) issues.push('处置引擎')
  if (!form.layoutCode) issues.push('Word 版式')
  if (!form.blockCodes.length) issues.push('步骤单元')
  return issues.length ? `待补充：${issues.join('、')}` : '配置完整，可保存并发布为运行版本。'
})

function optionList(key) {
  return options.value[key] || []
}

function statusLabel(value) {
  return { DRAFT: '草稿', PUBLISHED: '已发布', DISABLED: '停用' }[value] || value
}

function statusType(value) {
  return { DRAFT: 'info', PUBLISHED: 'success', DISABLED: 'warning' }[value] || 'info'
}

function objectLabel(value) {
  return { LINE: '线路', FEEDER: '馈线', BUS: '母线', TRANSFORMER: '主变', BREAKER: '断路器', LINE_GROUP: '线路组' }[value] || value
}

function modeLabel(value) {
  return {
    SHORT_CIRCUIT: '短路', TRIP: '跳闸', GROUND: '接地', VOLTAGE_LOSS: '失压',
    OVERLOAD: '过载', DOUBLE_CIRCUIT: '双回故障'
  }[value] || value
}

function fieldLabel(value) {
  return {
    faultObject: '故障对象',
    affectedObject: '受影响对象',
    operationMode: '运行方式',
    protectionState: '保护状态',
    affectedLoad: '受影响负荷',
    topology: '电网拓扑'
  }[value] || value
}

function withoutWeatherField(values) {
  return (values || []).filter(value => value !== 'weather')
}

function engineLabel(value) {
  return {
    LINE_SHORT_CIRCUIT: '线路故障处置', LINE_TRIP: '线路故障处置', DISTRIBUTION_LINE: '线路故障处置',
    BUS: '母线故障处置', TRANSFORMER: '变压器故障处置', DOUBLE_CIRCUIT: '线路故障处置',
    GROUND: '线路故障处置', OVERLOAD: '设备故障处置'
  }[value] || value
}

function layoutLabel(value) {
  return {
    line_short_circuit_v1: '线路故障正式版式', line_trip_v1: '线路故障正式版式',
    bus_outage_v1: '母线故障正式版式', transformer_trip_v1: '变压器故障正式版式',
    double_circuit_fault_v1: '线路故障正式版式', ground_fault_v1: '线路故障正式版式',
    overload_v1: '设备故障正式版式'
  }[value] || value
}

function syncCapability() {
  if (!capabilityEngines.value.includes(form.engineFamily)) {
    form.engineFamily = capabilityEngines.value[0] || ''
  }
  syncCapabilityLayout()
}

function syncCapabilityLayout() {
  if (!capabilityLayouts.value.includes(form.layoutCode)) {
    form.layoutCode = capabilityLayouts.value[0] || ''
  }
}

function blockOf(code) {
  return blocks.value.find(item => item.blockCode === code)
}

function blockName(code) {
  return blockOf(code)?.blockName || code
}

async function loadAll() {
  const [faultRows, blockRows, optionData] = await Promise.all([
    planConfigFaults({ keyword: keyword.value || undefined }),
    planConfigBlocks({ keyword: blockKeyword.value || undefined }),
    planConfigOptions()
  ])
  faults.value = faultRows || []
  blocks.value = blockRows || []
  options.value = optionData || {}
  if (!selectedId.value && faults.value.length) selectFault(faults.value[0])
}

async function loadFaults() {
  loadingFaults.value = true
  try {
    faults.value = await planConfigFaults({ keyword: keyword.value || undefined }) || []
    if (selectedId.value && !faults.value.some(item => item.id === selectedId.value)) {
      selectedId.value = null
      isNew.value = false
    }
  } finally {
    loadingFaults.value = false
  }
}

async function loadBlocks() {
  blocks.value = await planConfigBlocks({ keyword: blockKeyword.value || undefined }) || []
}

function selectFault(item) {
  Object.assign(form, emptyFault(), item, {
    blockCodes: [...(item.blockCodes || [])],
    requiredFields: withoutWeatherField(item.requiredFields),
    conditions: { ...(item.conditions || {}) }
  })
  selectedId.value = item.id
  isNew.value = false
  syncCapability()
}

function createFault() {
  Object.assign(form, emptyFault())
  selectedId.value = null
  isNew.value = true
  syncCapability()
}

function copyFault() {
  Object.assign(form, {
    ...form,
    id: null,
    faultCode: `${form.faultCode}_COPY`,
    faultName: `${form.faultName}（副本）`,
    status: 'DRAFT',
    version: 1,
    blockCodes: [...form.blockCodes],
    requiredFields: withoutWeatherField(form.requiredFields)
  })
  selectedId.value = null
  isNew.value = true
  syncCapability()
}

async function save() {
  const payload = {
    ...form,
    blockCodes: [...form.blockCodes],
    requiredFields: withoutWeatherField(form.requiredFields),
    conditions: { ...form.conditions }
  }
  if (form.id) await updatePlanConfigFault(form.id, payload)
  else await createPlanConfigFault(payload)
  ElMessage.success('配置已保存')
  const code = form.faultCode
  isNew.value = false
  await loadFaults()
  const saved = faults.value.find(item => item.faultCode === code)
  if (saved) selectFault(saved)
}

async function publish() {
  if (!form.id) {
    ElMessage.warning('请先保存配置，再发布运行版本')
    return
  }
  await ElMessageBox.confirm(`发布 ${form.faultName} 后，新生成的预案将使用该配置。确认发布？`, '发布配置', {
    type: 'warning', confirmButtonText: '发布', cancelButtonText: '取消'
  })
  await publishPlanConfigFault(form.id)
  ElMessage.success('配置已发布')
  await loadFaults()
  const saved = faults.value.find(item => item.id === form.id)
  if (saved) selectFault(saved)
}

function addBlock() {
  if (blockToAdd.value && !form.blockCodes.includes(blockToAdd.value)) {
    form.blockCodes.push(blockToAdd.value)
  }
  blockToAdd.value = ''
}

function moveBlock(index, offset) {
  const target = index + offset
  if (target < 0 || target >= form.blockCodes.length) return
  const [value] = form.blockCodes.splice(index, 1)
  form.blockCodes.splice(target, 0, value)
}

function openBlockLibrary() {
  blockDialog.value = true
  loadBlocks()
}

function createBlock() {
  Object.assign(blockForm, {
    id: null, blockCode: '', blockName: '', category: '处置步骤',
    role: '地调', textTemplate: '', requiredFields: [], sort: blocks.value.length * 10 + 10, status: '1'
  })
  blockFormDialog.value = true
}

function editBlock(row) {
  Object.assign(blockForm, {
    ...row,
    requiredFields: withoutWeatherField(row.requiredFields)
  })
  blockFormDialog.value = true
}

async function saveBlock() {
  const payload = { ...blockForm, requiredFields: withoutWeatherField(blockForm.requiredFields) }
  if (blockForm.id) await updatePlanConfigBlock(blockForm.id, payload)
  else await createPlanConfigBlock(payload)
  ElMessage.success('步骤单元已保存')
  blockFormDialog.value = false
  await loadBlocks()
}

async function removeBlock(row) {
  await ElMessageBox.confirm(`确认删除步骤单元 ${row.blockName}？`, '删除确认', { type: 'warning' })
  await deletePlanConfigBlock(row.id)
  ElMessage.success('已删除')
  await loadBlocks()
}

onMounted(loadAll)
</script>

<style scoped>
.plan-config-page {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-height: 0;
}
.summary-strip {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 62px;
  padding: 0 18px;
  border: 1px solid rgba(107, 190, 255, .24);
  background: linear-gradient(90deg, rgba(13, 50, 79, .88), rgba(17, 31, 53, .72));
  border-radius: 4px;
}
.summary-title {
  display: flex;
  align-items: center;
  gap: 12px;
  color: #eaf8ff;
}
.summary-title .el-icon {
  color: #4fd7ff;
  font-size: 24px;
}
.summary-title b,
.summary-title span {
  display: block;
}
.summary-title b {
  font-size: 17px;
  letter-spacing: 0;
}
.summary-title span {
  margin-top: 3px;
  color: #8da6bb;
  font-size: 12px;
}
.summary-metrics {
  display: flex;
  gap: 28px;
}
.summary-metrics div {
  min-width: 54px;
  text-align: right;
}
.summary-metrics b,
.summary-metrics span {
  display: block;
}
.summary-metrics b {
  color: #6fe8c2;
  font-size: 20px;
  line-height: 1.1;
}
.summary-metrics span {
  margin-top: 4px;
  color: #8298ad;
  font-size: 11px;
}
.config-shell {
  flex: 1 1 0;
  min-height: 0;
  display: grid;
  grid-template-columns: 300px minmax(0, 1fr);
  gap: 12px;
}
.fault-rail,
.editor,
.empty-editor {
  min-height: 0;
  border: 1px solid rgba(105, 161, 203, .18);
  background: rgba(9, 24, 42, .78);
  border-radius: 4px;
}
.fault-rail {
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.rail-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  color: #d9f5ff;
  font-weight: 700;
}
.fault-list {
  flex: 1 1 0;
  min-height: 0;
  overflow: auto;
}
.fault-item {
  width: 100%;
  border: 0;
  border-bottom: 1px solid rgba(115, 154, 185, .12);
  background: transparent;
  color: inherit;
  text-align: left;
  display: grid;
  grid-template-columns: 8px minmax(0, 1fr) auto;
  align-items: center;
  gap: 10px;
  padding: 12px 8px;
  cursor: pointer;
}
.fault-item:hover,
.fault-item.active {
  background: rgba(34, 122, 172, .16);
}
.fault-state {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #8298ad;
}
.fault-state.published { background: #4dd5aa; }
.fault-state.draft { background: #e4b44c; }
.fault-state.disabled { background: #7f8c99; }
.fault-copy {
  min-width: 0;
}
.fault-copy b,
.fault-copy small {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.fault-copy b {
  color: #eaf8ff;
  font-size: 13px;
}
.fault-copy small {
  margin-top: 4px;
  color: #7792a9;
  font-family: Consolas, monospace;
  font-size: 11px;
}
.empty-rail,
.empty-flow {
  padding: 28px 12px;
  color: #6f879b;
  font-size: 12px;
  text-align: center;
}
.editor {
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.editor-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 16px 20px;
  border-bottom: 1px solid rgba(105, 161, 203, .16);
  background: rgba(13, 34, 55, .72);
}
.editor-head h2 {
  margin: 0;
  color: #eefaff;
  font-size: 18px;
}
.editor-head p {
  margin: 5px 0 0;
  color: #7c95aa;
  font-size: 12px;
}
.head-actions {
  display: flex;
  gap: 8px;
}
.editor-scroll {
  flex: 1 1 0;
  min-height: 0;
  overflow: auto;
  padding: 14px 20px 24px;
}
.form-section {
  padding: 16px 0 20px;
  border-bottom: 1px solid rgba(105, 161, 203, .12);
}
.section-title {
  display: flex;
  align-items: baseline;
  gap: 12px;
  margin-bottom: 14px;
}
.section-title span {
  color: #ccefff;
  font-size: 14px;
  font-weight: 700;
}
.section-title small {
  color: #728ba0;
  font-size: 11px;
}
.field-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0 18px;
}
.block-picker {
  display: flex;
  gap: 8px;
  align-items: center;
  margin-bottom: 12px;
}
.flow-list {
  border: 1px solid rgba(105, 161, 203, .16);
}
.flow-row {
  display: grid;
  grid-template-columns: 48px minmax(0, 1fr) auto;
  align-items: center;
  gap: 12px;
  min-height: 64px;
  padding: 8px 12px;
  border-bottom: 1px solid rgba(105, 161, 203, .12);
  background: rgba(8, 22, 38, .5);
}
.flow-row:last-child { border-bottom: 0; }
.flow-index {
  color: #4fd7ff;
  font-family: Consolas, monospace;
  font-size: 18px;
}
.flow-copy {
  min-width: 0;
}
.flow-copy b,
.flow-copy small {
  display: block;
}
.flow-copy b {
  color: #deeffb;
  font-size: 13px;
}
.flow-copy small {
  margin-top: 4px;
  color: #728ba0;
  font-size: 11px;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.flow-actions {
  display: flex;
  gap: 4px;
}
.publish-section {
  display: flex;
  align-items: center;
  justify-content: space-between;
  border-bottom: 0;
}
.publish-section b {
  color: #dff7ff;
}
.publish-section p {
  margin: 5px 0 0;
  color: #7f98ad;
  font-size: 12px;
}
.empty-editor {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-direction: column;
  gap: 10px;
  color: #70899e;
}
.empty-editor .el-icon {
  font-size: 42px;
  color: #376780;
}
.empty-editor b {
  color: #a9c6d9;
}
.library-toolbar {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 10px;
}
.step-block-table {
  --el-table-bg-color: transparent;
  --el-table-tr-bg-color: transparent;
  --el-table-row-hover-bg-color: rgba(0, 212, 255, .07);
}
.block-row-actions {
  display: flex;
  align-items: center;
  gap: 14px;
  min-height: 28px;
}
.block-row-actions :deep(.el-button.is-link) {
  min-height: 24px;
  margin-left: 0 !important;
  padding: 0 2px;
  border: 0;
  background: transparent !important;
  box-shadow: none !important;
  outline: none !important;
  text-shadow: none !important;
}
.block-row-actions :deep(.el-button.is-link.el-button--primary) {
  color: #6fd3e8 !important;
}
.block-row-actions :deep(.el-button.is-link.el-button--danger) {
  color: #ef8e97 !important;
}
.block-row-actions :deep(.el-button.is-link:focus),
.block-row-actions :deep(.el-button.is-link:focus-visible),
.block-row-actions :deep(.el-button.is-link:hover) {
  border: 0;
  background: transparent !important;
  box-shadow: none !important;
  outline: none !important;
}
:deep(.el-form-item__label) {
  color: #8da6ba;
  padding-bottom: 4px;
}
:deep(.el-input__wrapper),
:deep(.el-textarea__inner),
:deep(.el-select__wrapper) {
  background: rgba(7, 20, 35, .72);
  box-shadow: 0 0 0 1px rgba(105, 161, 203, .22) inset;
}
@media (max-width: 1100px) {
  .config-shell { grid-template-columns: 240px minmax(0, 1fr); }
  .field-grid { grid-template-columns: 1fr; }
  .editor-head { align-items: flex-start; gap: 12px; }
  .head-actions { flex-wrap: wrap; justify-content: flex-end; }
}
</style>
