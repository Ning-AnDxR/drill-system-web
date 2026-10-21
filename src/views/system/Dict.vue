<template>
  <div class="pt-page">
    <div class="dict-grid">
      <div class="pt-card pt-fill">
        <div class="pt-card-title">字典类型</div>
        <div class="toolbar">
          <el-button type="success" @click="openTypeCreate">新增类型</el-button>
        </div>
        <div class="tbl-grow">
          <el-table :data="types" border highlight-current-row height="100%" style="width:100%"
            @current-change="onSelectType">
            <el-table-column prop="dictType" label="类型标识" width="140" />
            <el-table-column prop="dictName" label="类型名称" min-width="110" />
            <el-table-column label="操作" width="70">
              <template #default="{ row }">
                <el-button link type="primary" @click="openTypeEdit(row)">编辑</el-button>
              </template>
            </el-table-column>
          </el-table>
        </div>
      </div>

      <div class="pt-card pt-fill">
        <div class="pt-card-title">字典数据{{ curType ? ' — ' + curType.dictName : '' }}</div>
        <div class="toolbar">
          <el-button type="success" :disabled="!curType" @click="openDataCreate">新增数据</el-button>
          <span class="tip">{{ curType ? 'dictType: ' + curType.dictType : '请先在左侧选择字典类型' }}</span>
        </div>
        <div class="tbl-grow">
          <el-table :data="datas" border stripe v-loading="dataLoading" height="100%" style="width:100%">
            <el-table-column prop="dictLabel" label="标签" min-width="140" />
            <el-table-column prop="dictValue" label="键值" min-width="120" />
            <el-table-column prop="sort" label="排序" width="70" />
            <el-table-column label="操作" width="90">
              <template #default="{ row }">
                <el-button link type="primary" @click="openDataEdit(row)">编辑</el-button>
              </template>
            </el-table-column>
          </el-table>
        </div>
      </div>
    </div>

    <el-dialog v-model="typeDlg" :title="typeForm.id ? '编辑类型' : '新增类型'" width="460px">
      <el-form :model="typeForm" label-width="80px">
        <el-form-item label="类型标识" required>
          <el-input v-model="typeForm.dictType" :disabled="!!typeForm.id" placeholder="如：plan_status" />
        </el-form-item>
        <el-form-item label="类型名称" required>
          <el-input v-model="typeForm.dictName" />
        </el-form-item>
        <el-form-item label="备注">
          <el-input v-model="typeForm.remark" type="textarea" :rows="2" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="typeDlg = false">取消</el-button>
        <el-button type="primary" @click="saveType">保存</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="dataDlg" :title="dataForm.id ? '编辑数据' : '新增数据'" width="460px">
      <el-form :model="dataForm" label-width="80px">
        <el-form-item label="标签" required>
          <el-input v-model="dataForm.dictLabel" />
        </el-form-item>
        <el-form-item label="键值" required>
          <el-input v-model="dataForm.dictValue" />
        </el-form-item>
        <el-form-item label="排序">
          <el-input-number v-model="dataForm.sort" :min="0" :max="999" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="dataDlg = false">取消</el-button>
        <el-button type="primary" @click="saveData">保存</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { onMounted, reactive, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { dictTypes, createDictType, updateDictType, dictData, createDictData, updateDictData } from '../../api/sys'

const types = ref([])
const curType = ref(null)
const datas = ref([])
const dataLoading = ref(false)
const typeDlg = ref(false)
const typeForm = reactive({ id: null, dictType: '', dictName: '', remark: '' })
const dataDlg = ref(false)
const dataForm = reactive({ id: null, dictType: '', dictLabel: '', dictValue: '', sort: 0 })

async function loadTypes() {
  const page = await dictTypes({ pageNum: 1, pageSize: 100 })
  types.value = page.list
  if (!curType.value && page.list.length) {
    curType.value = page.list[0]
    loadData()
  }
}

function onSelectType(row) {
  if (row) {
    curType.value = row
    loadData()
  }
}

async function loadData() {
  if (!curType.value) return
  dataLoading.value = true
  try {
    datas.value = await dictData(curType.value.dictType)
  } finally {
    dataLoading.value = false
  }
}

function openTypeCreate() {
  Object.assign(typeForm, { id: null, dictType: '', dictName: '', remark: '' })
  typeDlg.value = true
}

function openTypeEdit(row) {
  Object.assign(typeForm, { id: row.id, dictType: row.dictType, dictName: row.dictName, remark: row.remark })
  typeDlg.value = true
}

async function saveType() {
  if (!typeForm.dictType || !typeForm.dictName) {
    ElMessage.warning('请填写类型标识与名称')
    return
  }
  if (typeForm.id) {
    await updateDictType(typeForm.id, typeForm)
  } else {
    await createDictType(typeForm)
  }
  ElMessage.success('保存成功')
  typeDlg.value = false
  loadTypes()
}

function openDataCreate() {
  Object.assign(dataForm, { id: null, dictType: curType.value.dictType, dictLabel: '', dictValue: '', sort: datas.value.length + 1 })
  dataDlg.value = true
}

function openDataEdit(row) {
  Object.assign(dataForm, { id: row.id, dictType: row.dictType, dictLabel: row.dictLabel, dictValue: row.dictValue, sort: row.sort })
  dataDlg.value = true
}

async function saveData() {
  if (!dataForm.dictLabel || !dataForm.dictValue) {
    ElMessage.warning('请填写标签与键值')
    return
  }
  if (dataForm.id) {
    await updateDictData(dataForm.id, dataForm)
  } else {
    await createDictData(dataForm)
  }
  ElMessage.success('保存成功')
  dataDlg.value = false
  loadData()
}

onMounted(loadTypes)
</script>

<style scoped>
.dict-grid { flex: 1 1 0; min-height: 0; display: grid; grid-template-columns: 360px 1fr; gap: 12px; }
.toolbar { display: flex; gap: 8px; align-items: center; margin-bottom: 12px; }
.toolbar .tip { font-size: 12px; color: var(--pt-text2); font-family: Consolas, monospace; }
.tbl-grow { flex: 1 1 0; min-height: 0; }
</style>
