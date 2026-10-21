<template>
  <div class="pt-page">
    <div class="pt-card pt-fill">
      <div class="pt-card-title">菜单管理</div>
      <div class="toolbar">
        <el-button type="success" @click="openCreate(0, false)">新增菜单</el-button>
        <el-button type="success" plain @click="openCreate(0, true)">新增分组</el-button>
        <span class="tip">分组仅作导航归类（无路由路径），不参与权限绑定</span>
      </div>
      <div class="tbl-grow">
        <el-table :data="rows" row-key="id" :tree-props="{ children: 'children' }" default-expand-all
          border v-loading="loading" height="100%" style="width:100%">
          <el-table-column prop="menuName" label="菜单名称" min-width="220" />
          <el-table-column label="类型" width="90">
            <template #default="{ row }">
              <el-tag :type="row.path ? '' : 'warning'">{{ row.path ? '页面' : '分组' }}</el-tag>
            </template>
          </el-table-column>
          <el-table-column prop="path" label="路由路径" min-width="170" show-overflow-tooltip>
            <template #default="{ row }">{{ row.path || '—' }}</template>
          </el-table-column>
          <el-table-column prop="sort" label="排序" width="80" />
          <el-table-column label="操作" width="170" fixed="right">
            <template #default="{ row }">
              <el-button link type="primary" @click="openEdit(row)">编辑</el-button>
              <el-button link type="success" @click="openCreate(row.id, false)">新增子级</el-button>
            </template>
          </el-table-column>
        </el-table>
      </div>
    </div>

    <el-dialog v-model="dlg" :title="form.id ? '编辑菜单' : (form.isGroup ? '新增分组' : '新增菜单')" width="460px">
      <el-form :model="form" label-width="80px">
        <el-form-item label="上级">
          <el-select v-model="form.parentId" style="width:100%">
            <el-option label="顶级" :value="0" />
            <el-option v-for="m in menuFlat" :key="m.id" :label="m.name" :value="m.id" :disabled="m.id === form.id" />
          </el-select>
        </el-form-item>
        <el-form-item label="名称" required>
          <el-input v-model="form.menuName" />
        </el-form-item>
        <el-form-item label="路由路径">
          <el-input v-model="form.path" placeholder="分组留空，页面填如 /plan-manage" :disabled="form.isGroup" />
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
import { ElMessage } from 'element-plus'
import { menuTree, createMenu, updateMenu } from '../../api/sys'

const rows = ref([])
const menuFlat = ref([])
const loading = ref(false)
const dlg = ref(false)
const form = reactive({ id: null, parentId: 0, menuName: '', path: '', sort: 0, isGroup: false })

function flatten(nodes, acc, dep) {
  nodes.forEach(n => {
    acc.push({ id: n.id, name: '　'.repeat(dep) + n.menuName })
    if (n.children) flatten(n.children, acc, dep + 1)
  })
  return acc
}

async function load() {
  loading.value = true
  try {
    rows.value = await menuTree()
    menuFlat.value = flatten(rows.value, [], 0)
  } finally {
    loading.value = false
  }
}

function openCreate(parentId, isGroup) {
  Object.assign(form, { id: null, parentId, menuName: '', path: '', sort: 0, isGroup })
  dlg.value = true
}

function openEdit(row) {
  Object.assign(form, { id: row.id, parentId: row.parentId || 0, menuName: row.menuName, path: row.path || '', sort: row.sort || 0, isGroup: !row.path })
  dlg.value = true
}

async function save() {
  if (!form.menuName) {
    ElMessage.warning('请填写菜单名称')
    return
  }
  const body = { parentId: form.parentId, menuName: form.menuName, path: form.isGroup ? '' : form.path, sort: form.sort }
  if (form.id) {
    await updateMenu(form.id, body)
  } else {
    await createMenu(body)
  }
  ElMessage.success('保存成功，重新登录后生效')
  dlg.value = false
  load()
}

onMounted(load)
</script>

<style scoped>
.toolbar { display: flex; gap: 8px; align-items: center; margin-bottom: 12px; }
.toolbar .tip { font-size: 12px; color: var(--pt-text2); }
.tbl-grow { flex: 1 1 0; min-height: 0; }
</style>
