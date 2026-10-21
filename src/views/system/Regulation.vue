<template>
  <div class="pt-page">
    <div class="pt-card pt-fill">
      <div class="pt-card-title">规程条款库<em class="t-sub">《国家电网有限公司安全事故调查规程》电网事件分级条款 · 预案风险分析定级对照</em></div>
      <div class="toolbar">
        <el-input v-model="kw" size="small" placeholder="条款号 / 类别 / 内容（如 4.2.6、减供负荷）" style="width:280px" clearable @keyup.enter="load" @clear="load" />
        <el-select v-model="level" size="small" style="width:150px" clearable placeholder="全部等级" @change="load">
          <el-option v-for="l in LEVELS" :key="l" :label="l" :value="l" />
        </el-select>
        <el-button type="primary" size="small" @click="load">查询</el-button>
        <el-button type="success" size="small" @click="openCreate">新增条款</el-button>
        <span class="cnt">共 {{ rows.length }} 条</span>
      </div>
      <div class="tbl-grow">
        <el-table :data="rows" size="small" border stripe v-loading="loading" height="100%">
          <el-table-column prop="clause" label="条款编号" width="110">
            <template #default="s"><b class="mono cyan">{{ s.row.clause }}</b></template>
          </el-table-column>
          <el-table-column prop="levelClause" label="事件章节" width="90" align="center">
            <template #default="s"><span class="mono">{{ s.row.levelClause }}</span></template>
          </el-table-column>
          <el-table-column label="事件等级" width="120" align="center">
            <template #default="s">
              <el-tag :type="LV_CLS[s.row.levelName] || 'info'">{{ s.row.levelName }}</el-tag>
            </template>
          </el-table-column>
          <el-table-column prop="category" label="类别" width="170" show-overflow-tooltip>
            <template #default="s">{{ s.row.category || '—' }}</template>
          </el-table-column>
          <el-table-column prop="content" label="条款内容" min-width="420" show-overflow-tooltip />
          <el-table-column label="操作" width="130" fixed="right">
            <template #default="s">
              <el-button link type="primary" @click="openEdit(s.row)">编辑</el-button>
              <el-button link type="danger" @click="doDelete(s.row)">删除</el-button>
            </template>
          </el-table-column>
        </el-table>
      </div>
    </div>

    <el-dialog v-model="dlg" :title="form.id ? '编辑条款 ' + form.clause : '新增条款'" width="560px">
      <el-form :model="form" label-width="90px">
        <el-form-item label="事件等级" required>
          <el-select v-model="form.levelName" style="width:100%" @change="onLevel">
            <el-option v-for="l in LEVELS" :key="l" :label="l" :value="l" />
          </el-select>
        </el-form-item>
        <el-form-item label="事件章节">
          <el-input v-model="form.levelClause" placeholder="如 4.2.6" />
        </el-form-item>
        <el-form-item label="条款编号" required>
          <el-input v-model="form.clause" placeholder="如 4.2.6.9" :disabled="!!form.id" />
        </el-form-item>
        <el-form-item label="类别">
          <el-input v-model="form.category" placeholder="如 二级重要用户供电全部中断（可空）" />
        </el-form-item>
        <el-form-item label="条款内容" required>
          <el-input v-model="form.content" type="textarea" :rows="4" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="dlg = false">取消</el-button>
        <el-button type="primary" @click="save">保存</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<!-- 规程条款维护（REGULATION_CLAUSE CRUD，风险分析定级对照库） -->
<script setup>
import { ElMessage, ElMessageBox } from 'element-plus'
import { onMounted, reactive, ref } from 'vue'
import request from '../../api/request'

const LEVELS = ['五级电网事件', '六级电网事件', '七级电网事件', '八级电网事件']
const LV_CLS = { 五级电网事件: 'danger', 六级电网事件: 'warning', 七级电网事件: '', 八级电网事件: 'info' }
const LV_CLAUSE = { 五级电网事件: '4.2.5', 六级电网事件: '4.2.6', 七级电网事件: '4.2.7', 八级电网事件: '4.2.8' }

const rows = ref([])
const loading = ref(false)
const kw = ref('')
const level = ref('')
const dlg = ref(false)
const form = reactive({ id: null, levelClause: '', levelName: '', clause: '', category: '', content: '' })

const listRegulations = params => request.get('/plan-edit/regulations', { params })

async function load() {
  loading.value = true
  try {
    let list = await listRegulations(kw.value.trim() || undefined)
    if (level.value) list = list.filter(c => c.levelName === level.value)
    rows.value = list
  } finally {
    loading.value = false
  }
}

function onLevel() {
  form.levelClause = LV_CLAUSE[form.levelName] || form.levelClause
}

function openCreate() {
  Object.assign(form, { id: null, levelClause: '4.2.6', levelName: '六级电网事件', clause: '', category: '', content: '' })
  dlg.value = true
}

function openEdit(row) {
  Object.assign(form, { id: row.id, levelClause: row.levelClause, levelName: row.levelName, clause: row.clause, category: row.category, content: row.content })
  dlg.value = true
}

async function save() {
  if (!form.clause.trim() || !form.content.trim()) {
    ElMessage.warning('请填写条款编号与内容')
    return
  }
  if (form.id) {
    await request.put(`/plan-edit/regulations/${form.id}`, form)
  } else {
    await request.post('/plan-edit/regulations', form)
  }
  ElMessage.success('已保存')
  dlg.value = false
  load()
}

function doDelete(row) {
  ElMessageBox.confirm(`确认删除条款 ${row.clause}（${row.levelName}）？P8 定级对照将同步移除该条。`, '删除确认', { type: 'warning' })
    .then(async () => {
      await request.delete(`/plan-edit/regulations/${row.id}`)
      ElMessage.success('已删除')
      load()
    }).catch(() => {})
}

onMounted(load)
</script>

<style scoped>
.mono { font-family: Consolas, monospace; }
.mono.cyan { color: #7fe0ff; }
.toolbar { display: flex; gap: 8px; align-items: center; margin-bottom: 12px; }
.cnt { margin-left: auto; font-size: 12px; color: var(--pt-text2); }
.tbl-grow { flex: 1 1 0; min-height: 0; }
.t-sub { font-size: 11px; color: var(--pt-text2); font-weight: normal; margin-left: 8px; font-style: normal; }
</style>
