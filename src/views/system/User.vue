<template>
  <div class="pt-page">
    <div class="pt-card pt-fill">
      <div class="pt-card-title">用户管理</div>
      <div class="toolbar">
        <el-input v-model="query.username" placeholder="用户名" clearable style="width:200px" @keyup.enter="load" />
        <el-button type="primary" @click="load">查询</el-button>
        <el-button type="success" @click="openCreate">新增用户</el-button>
      </div>

      <div class="tbl-grow">
        <el-table :data="rows" border stripe v-loading="loading" height="100%" style="width:100%">
        <el-table-column prop="username" label="用户名" width="140" />
        <el-table-column prop="realName" label="姓名" width="120" />
        <el-table-column label="所属机构" width="120">
          <template #default="{ row }">{{ orgName(row.orgId) }}</template>
        </el-table-column>
        <el-table-column label="角色" min-width="160">
          <template #default="{ row }">
            <el-tag v-for="rid in row.roleIds" :key="rid" size="small" style="margin-right:4px">
              {{ roleName(rid) }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="phone" label="联系电话" width="130" />
        <el-table-column label="状态" width="80">
          <template #default="{ row }">
            <el-tag :type="row.status === '1' ? 'success' : 'info'">{{ row.status === '1' ? '启用' : '停用' }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="230" fixed="right">
          <template #default="{ row }">
            <el-button link type="primary" @click="openEdit(row)">编辑</el-button>
            <el-button link type="warning" @click="doResetPwd(row)">重置密码</el-button>
            <el-button link :type="row.status === '1' ? 'danger' : 'success'" @click="doToggle(row)">
              {{ row.status === '1' ? '停用' : '启用' }}
            </el-button>
          </template>
        </el-table-column>
      </el-table>
      </div>

      <el-pagination style="margin-top:12px;justify-content:flex-end" layout="total, prev, pager, next"
        :total="total" :page-size="query.pageSize" :current-page="query.pageNum" @current-change="p => { query.pageNum = p; load() }" />
    </div>

    <el-dialog v-model="dlg" :title="form.id ? '编辑用户' : '新增用户'" width="480px">
      <el-form :model="form" label-width="80px">
        <el-form-item label="用户名" required>
          <el-input v-model="form.username" :disabled="!!form.id" />
        </el-form-item>
        <el-form-item label="姓名">
          <el-input v-model="form.realName" />
        </el-form-item>
        <el-form-item label="所属机构">
          <el-select v-model="form.orgId" style="width:100%">
            <el-option v-for="o in orgFlat" :key="o.id" :label="o.name" :value="o.id" />
          </el-select>
        </el-form-item>
        <el-form-item label="角色">
          <el-select v-model="form.roleIds" multiple style="width:100%">
            <el-option v-for="r in roles" :key="r.id" :label="r.roleName" :value="r.id" />
          </el-select>
        </el-form-item>
        <el-form-item label="联系电话">
          <el-input v-model="form.phone" />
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
import { pageUsers, createUser, updateUser, resetPwd, changeStatus, pageRoles, orgTree } from '../../api/sys'

const query = reactive({ pageNum: 1, pageSize: 10, username: '' })
const rows = ref([])
const total = ref(0)
const loading = ref(false)
const dlg = ref(false)
const form = reactive({ id: null, username: '', realName: '', orgId: null, phone: '', roleIds: [] })
const roles = ref([])
const orgFlat = ref([])

function flattenOrgs(nodes, acc) {
  nodes.forEach(n => {
    acc.push({ id: n.id, name: n.orgName })
    if (n.children) flattenOrgs(n.children, acc)
  })
  return acc
}

const orgName = id => (orgFlat.value.find(o => o.id === id) || {}).name || '-'
const roleName = id => {
  const r = roles.value.find(x => x.id === id)
  return r ? r.roleName : id
}

async function load() {
  loading.value = true
  try {
    const data = await pageUsers(query)
    rows.value = data.list
    total.value = data.total
  } finally {
    loading.value = false
  }
}

function openCreate() {
  Object.assign(form, { id: null, username: '', realName: '', orgId: null, phone: '', roleIds: [] })
  dlg.value = true
}

function openEdit(row) {
  Object.assign(form, { id: row.id, username: row.username, realName: row.realName, orgId: row.orgId, phone: row.phone, roleIds: [...row.roleIds] })
  dlg.value = true
}

async function save() {
  if (!form.username) {
    ElMessage.warning('请输入用户名')
    return
  }
  if (form.id) {
    await updateUser(form.id, form)
  } else {
    await createUser(form)
  }
  ElMessage.success('保存成功')
  dlg.value = false
  load()
}

function doResetPwd(row) {
  ElMessageBox.prompt('请输入新密码', '重置密码', { inputValue: 'Dx@123456' }).then(async ({ value }) => {
    await resetPwd(row.id, value)
    ElMessage.success('密码已重置')
  }).catch(() => {})
}

async function doToggle(row) {
  await changeStatus(row.id, row.status === '1' ? '0' : '1')
  ElMessage.success('状态已更新')
  load()
}

onMounted(async () => {
  const [rolePage, tree] = await Promise.all([pageRoles({ pageNum: 1, pageSize: 100 }), orgTree()])
  roles.value = rolePage.list
  orgFlat.value = flattenOrgs(tree, [])
  load()
})
</script>

<style scoped>
.toolbar { display: flex; gap: 8px; margin-bottom: 12px; }
.tbl-grow { flex: 1 1 0; min-height: 0; }
</style>
