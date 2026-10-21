<template>
  <div class="pt-page">
    <div class="pt-card pt-fill">
      <div class="pt-card-title">角色管理</div>
      <div class="toolbar">
        <el-input v-model="query.roleName" placeholder="角色名称" clearable style="width:200px" @keyup.enter="load" />
        <el-button type="primary" @click="load">查询</el-button>
        <el-button type="success" @click="openCreate">新增角色</el-button>
      </div>
      <div class="tbl-grow">
        <el-table :data="rows" border stripe v-loading="loading" height="100%" style="width:100%">
          <el-table-column prop="roleCode" label="角色编码" width="150" />
          <el-table-column prop="roleName" label="角色名称" width="170" />
          <el-table-column prop="remark" label="备注" min-width="200" show-overflow-tooltip />
          <el-table-column label="状态" width="90">
            <template #default="{ row }">
              <el-tag :type="row.status === '1' ? 'success' : 'info'">{{ row.status === '1' ? '启用' : '停用' }}</el-tag>
            </template>
          </el-table-column>
          <el-table-column prop="createdTime" label="创建时间" width="170">
            <template #default="{ row }">{{ fmt(row.createdTime) }}</template>
          </el-table-column>
          <el-table-column label="操作" width="170" fixed="right">
            <template #default="{ row }">
              <el-button link type="primary" @click="openEdit(row)">编辑</el-button>
              <el-button link type="warning" @click="openAssign(row)">分配权限</el-button>
            </template>
          </el-table-column>
        </el-table>
      </div>
      <el-pagination style="margin-top:12px;justify-content:flex-end" layout="total, prev, pager, next"
        :total="total" :page-size="query.pageSize" :current-page="query.pageNum" @current-change="p => { query.pageNum = p; load() }" />
    </div>

    <el-dialog v-model="dlg" :title="form.id ? '编辑角色' : '新增角色'" width="460px">
      <el-form :model="form" label-width="80px">
        <el-form-item label="角色编码" required>
          <el-input v-model="form.roleCode" :disabled="!!form.id" placeholder="如：planner" />
        </el-form-item>
        <el-form-item label="角色名称" required>
          <el-input v-model="form.roleName" />
        </el-form-item>
        <el-form-item label="备注">
          <el-input v-model="form.remark" type="textarea" :rows="2" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="dlg = false">取消</el-button>
        <el-button type="primary" @click="save">保存</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="assignDlg" :title="'分配权限 — ' + (assignRole.roleName || '')" width="420px">
      <el-tree ref="menuTreeEl" :data="menus" node-key="id" show-checkbox default-expand-all
        :props="{ label: 'menuName', children: 'children' }" style="max-height:52vh;overflow:auto" />
      <template #footer>
        <el-button @click="assignDlg = false">取消</el-button>
        <el-button type="primary" @click="saveAssign">保存</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { nextTick, onMounted, reactive, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { pageRoles, createRole, updateRole, roleMenuIds, assignRoleMenus, menuTree } from '../../api/sys'

const query = reactive({ pageNum: 1, pageSize: 10, roleName: '' })
const rows = ref([])
const total = ref(0)
const loading = ref(false)
const dlg = ref(false)
const form = reactive({ id: null, roleCode: '', roleName: '', remark: '' })
const assignDlg = ref(false)
const assignRole = reactive({ id: null, roleName: '' })
const menus = ref([])
const menuTreeEl = ref(null)

const fmt = d => (d ? new Date(d).toLocaleString('zh-CN', { hour12: false }) : '-')

async function load() {
  loading.value = true
  try {
    const data = await pageRoles(query)
    rows.value = data.list
    total.value = data.total
  } finally {
    loading.value = false
  }
}

function openCreate() {
  Object.assign(form, { id: null, roleCode: '', roleName: '', remark: '' })
  dlg.value = true
}

function openEdit(row) {
  Object.assign(form, { id: row.id, roleCode: row.roleCode, roleName: row.roleName, remark: row.remark })
  dlg.value = true
}

async function save() {
  if (!form.roleCode || !form.roleName) {
    ElMessage.warning('请填写角色编码与名称')
    return
  }
  if (form.id) {
    await updateRole(form.id, form)
  } else {
    await createRole(form)
  }
  ElMessage.success('保存成功')
  dlg.value = false
  load()
}

async function openAssign(row) {
  Object.assign(assignRole, { id: row.id, roleName: row.roleName })
  assignDlg.value = true
  const [tree, ids] = await Promise.all([menuTree(), roleMenuIds(row.id)])
  menus.value = tree
  await nextTick()
  menuTreeEl.value.setCheckedKeys([])
  ids.forEach(id => {
    const node = menuTreeEl.value.getNode(id)
    if (node && node.isLeaf) menuTreeEl.value.setChecked(id, true, false)
  })
}

async function saveAssign() {
  const checked = menuTreeEl.value.getCheckedKeys()
  const half = menuTreeEl.value.getHalfCheckedKeys()
  await assignRoleMenus(assignRole.id, { menuIds: [...checked, ...half] })
  ElMessage.success('权限已更新')
  assignDlg.value = false
}

onMounted(load)
</script>

<style scoped>
.toolbar { display: flex; gap: 8px; margin-bottom: 12px; }
.tbl-grow { flex: 1 1 0; min-height: 0; }
</style>
