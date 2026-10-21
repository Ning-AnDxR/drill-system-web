<template>
  <div class="pt-page">
    <div class="pt-card pt-fill">
      <div class="pt-card-title">组织机构</div>
      <div class="toolbar">
        <el-button type="success" @click="openCreate(0)">新增机构</el-button>
        <span class="tip">地调 / 县调两级结构，删除前须无下级机构与用户</span>
      </div>
      <div class="tbl-grow">
        <el-table :data="rows" row-key="id" :tree-props="{ children: 'children' }" default-expand-all
          border v-loading="loading" height="100%" style="width:100%">
          <el-table-column prop="orgName" label="机构名称" min-width="240" />
          <el-table-column label="机构类型" width="120">
            <template #default="{ row }">
              <el-tag :type="row.orgType === 1 ? '' : 'success'">{{ ORG_TYPES[row.orgType] || row.orgType }}</el-tag>
            </template>
          </el-table-column>
          <el-table-column prop="sort" label="排序" width="80" />
          <el-table-column label="状态" width="90">
            <template #default="{ row }">
              <el-tag :type="row.status === '1' ? 'success' : 'info'">{{ row.status === '1' ? '启用' : '停用' }}</el-tag>
            </template>
          </el-table-column>
          <el-table-column label="操作" width="200" fixed="right">
            <template #default="{ row }">
              <el-button link type="primary" @click="openCreate(row.id)">新增下级</el-button>
              <el-button link type="warning" @click="openEdit(row)">编辑</el-button>
              <el-button link type="danger" @click="doDelete(row)">删除</el-button>
            </template>
          </el-table-column>
        </el-table>
      </div>
    </div>

    <el-dialog v-model="dlg" :title="form.id ? '编辑机构' : '新增机构'" width="460px">
      <el-form :model="form" label-width="80px">
        <el-form-item label="上级机构">
          <el-select v-model="form.parentId" style="width:100%">
            <el-option label="顶级" :value="0" />
            <el-option v-for="o in orgFlat" :key="o.id" :label="o.name" :value="o.id" :disabled="o.id === form.id" />
          </el-select>
        </el-form-item>
        <el-form-item label="机构名称" required>
          <el-input v-model="form.orgName" />
        </el-form-item>
        <el-form-item label="机构类型">
          <el-select v-model="form.orgType" style="width:100%">
            <el-option v-for="(label, v) in ORG_TYPES" :key="v" :label="label" :value="Number(v)" />
          </el-select>
        </el-form-item>
        <el-form-item label="排序">
          <el-input-number v-model="form.sort" :min="0" :max="999" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="dlg = false">取消</el-button>
        <el-button type="primary" @click="save">保存</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { onMounted, reactive, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { orgTree, createOrg, updateOrg, deleteOrg } from '../../api/sys'

const ORG_TYPES = { 1: '地调', 2: '县调' }
const rows = ref([])
const orgFlat = ref([])
const loading = ref(false)
const dlg = ref(false)
const form = reactive({ id: null, parentId: 0, orgName: '', orgType: 2, sort: 0 })

function flatten(nodes, acc, dep) {
  nodes.forEach(n => {
    acc.push({ id: n.id, name: '　'.repeat(dep) + n.orgName })
    if (n.children) flatten(n.children, acc, dep + 1)
  })
  return acc
}

async function load() {
  loading.value = true
  try {
    rows.value = await orgTree()
    orgFlat.value = flatten(rows.value, [], 0)
  } finally {
    loading.value = false
  }
}

function openCreate(parentId) {
  Object.assign(form, { id: null, parentId, orgName: '', orgType: parentId === 0 ? 1 : 2, sort: 0 })
  dlg.value = true
}

function openEdit(row) {
  Object.assign(form, { id: row.id, parentId: row.parentId, orgName: row.orgName, orgType: row.orgType, sort: row.sort })
  dlg.value = true
}

async function save() {
  if (!form.orgName) {
    ElMessage.warning('请填写机构名称')
    return
  }
  if (form.id) {
    await updateOrg(form.id, form)
  } else {
    await createOrg(form)
  }
  ElMessage.success('保存成功')
  dlg.value = false
  load()
}

function doDelete(row) {
  if (row.children && row.children.length) {
    ElMessage.warning('存在下级机构，不可删除')
    return
  }
  ElMessageBox.confirm('确认删除机构「' + row.orgName + '」？', '删除确认', { type: 'warning' })
    .then(async () => {
      await deleteOrg(row.id)
      ElMessage.success('已删除')
      load()
    }).catch(() => {})
}

onMounted(load)
</script>

<style scoped>
.toolbar { display: flex; gap: 8px; align-items: center; margin-bottom: 12px; }
.toolbar .tip { font-size: 12px; color: var(--pt-text2); }
.tbl-grow { flex: 1 1 0; min-height: 0; }
</style>
