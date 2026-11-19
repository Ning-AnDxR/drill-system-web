<template>
  <div class="pt-page">
    <!-- 统计卡 -->
    <div class="stat-strip">
      <div class="pt-card pt-corner acc-cyan stat-card">
        <i class="c1"></i><i class="c2"></i>
        <div>
          <div class="ps-label">总套数</div>
          <div class="ps-num cyan">{{ pageTotal }}</div>
          <div class="ps-sub">{{ typeSub || '按类型分' }}</div>
        </div>
      </div>
      <div class="pt-card pt-corner acc-green stat-card">
        <i class="c1"></i><i class="c2"></i>
        <div>
          <div class="ps-label">投入率</div>
          <div class="ps-num green">{{ rate }}%</div>
          <div class="ps-sub">退出 {{ pageTotal - inService }} 套</div>
        </div>
      </div>
      <div class="pt-card pt-corner acc-amber stat-card cur" @click="filterTodo">
        <i class="c1"></i><i class="c2"></i>
        <div>
          <div class="ps-label">待校核</div>
          <div class="ps-num amber">{{ todoCheck }}</div>
          <div class="ps-sub">点击筛选待校核记录</div>
        </div>
      </div>
    </div>

    <!-- 筛选 -->
    <div class="pt-card pt-corner acc-blue filter-bar">
      <i class="c1"></i><i class="c2"></i>
      <span class="f-label">厂站</span>
      <el-select v-model="station" size="small" style="width:170px" clearable placeholder="全部厂站" @change="search">
        <el-option v-for="s in stations" :key="s" :label="s" :value="s" />
      </el-select>
      <span class="f-label">设备类型</span>
      <el-select v-model="devType" size="small" style="width:120px" clearable placeholder="全部类型" @change="search">
        <el-option v-for="t in DEV_TYPES" :key="t" :label="t" :value="t" />
      </el-select>
      <el-input v-model="kw" size="small" placeholder="设备 / 保护类型 / 厂站 检索" style="width:240px" clearable
        @keyup.enter="search" @clear="search" />
      <el-button size="small" @click="reset">重置</el-button>
      <span class="cnt">共 <b>{{ total }}</b> 条</span>
    </div>

    <!-- 台账主表 -->
    <div class="pt-card pt-corner acc-cyan pt-fill main-table">
      <i class="c1"></i><i class="c2"></i>
      <div class="pt-card-title">保护配置台账<em class="t-sub">继电保护定值 / 投退 / 校核全景 · 支持 Excel 模板批量导入维护</em></div>
      <div class="toolbar">
        <el-button type="primary" size="small" @click="openCreate">新增</el-button>
        <el-button size="small" @click="dlTemplate">下载模板</el-button>
        <el-upload :show-file-list="false" :http-request="doImport" accept=".xlsx" style="display:inline-block">
          <el-button size="small" type="success" :loading="importing">导入 Excel</el-button>
        </el-upload>
        <span class="tip">导入按「被保护设备 + 保护类型」upsert，已存在则覆盖更新</span>
      </div>
      <div class="tbl-grow">
        <el-table :data="rows" size="small" border stripe v-loading="loading" height="100%">
          <el-table-column label="被保护设备" min-width="190">
            <template #default="s">
              <div class="dev-cell"><b>{{ s.row.devName }}</b><span>{{ s.row.devType }}</span></div>
            </template>
          </el-table-column>
          <el-table-column prop="station" label="厂站" width="150" show-overflow-tooltip>
            <template #default="s">{{ s.row.station || '—' }}</template>
          </el-table-column>
          <el-table-column prop="protType" label="保护类型" width="150" show-overflow-tooltip />
          <el-table-column label="定值区" width="76" align="center">
            <template #default="s"><span class="mono">{{ fmtZone(s.row.zone) }}</span></template>
          </el-table-column>
          <el-table-column prop="actTime" label="动作时限" width="90" align="center">
            <template #default="s">{{ s.row.actTime || '—' }}</template>
          </el-table-column>
          <el-table-column label="投退状态" width="90" align="center">
            <template #default="s">
              <span :class="s.row.state === '1' ? 'state-on' : 'state-off'">● {{ s.row.state === '1' ? '投入' : '退出' }}</span>
            </template>
          </el-table-column>
          <el-table-column label="定值校核" width="95" align="center">
            <template #default="s">
              <el-tag size="small" :type="s.row.checkState === '0' ? 'warning' : 'success'">
                {{ s.row.checkState === '0' ? '待校核' : '已校核' }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column prop="lastCheck" label="最近校订" width="106" align="center">
            <template #default="s">{{ s.row.lastCheck || '—' }}</template>
          </el-table-column>
          <el-table-column label="操作" width="110" fixed="right">
            <template #default="s">
              <div class="protect-actions">
                <el-button link type="primary" @click="openEdit(s.row)">编辑</el-button>
                <el-popconfirm title="确认删除该保护记录？" @confirm="doDelete(s.row)">
                  <template #reference>
                    <el-button link type="danger">删除</el-button>
                  </template>
                </el-popconfirm>
              </div>
            </template>
          </el-table-column>
        </el-table>
      </div>
      <el-pagination style="margin-top:10px;justify-content:flex-end" layout="total, prev, pager, next"
        :total="total" :page-size="pageSize" :current-page="pageNum"
        @current-change="p => { pageNum = p; load() }" />
    </div>

    <el-dialog v-model="dlg" :title="form.id ? '编辑保护记录 · ' + form.devName : '新增保护记录'" width="560px">
      <el-form :model="form" label-width="90px">
        <el-form-item label="被保护设备" required>
          <el-input v-model="form.devName" placeholder="如 110kV 安定一线" />
        </el-form-item>
        <el-form-item label="设备类型" required>
          <el-select v-model="form.devType" style="width:100%">
            <el-option v-for="t in DEV_TYPES" :key="t" :label="t" :value="t" />
          </el-select>
        </el-form-item>
        <el-form-item label="厂站">
          <el-input v-model="form.station" placeholder="所属厂站名称" />
        </el-form-item>
        <el-form-item label="保护类型" required>
          <el-input v-model="form.protType" placeholder="如 光纤电流差动 / 距离Ⅰ段" />
        </el-form-item>
        <el-form-item label="定值区">
          <el-input v-model="form.zone" placeholder="如 1" />
        </el-form-item>
        <el-form-item label="动作时限">
          <el-input v-model="form.actTime" placeholder="如 0.5s / 30ms" />
        </el-form-item>
        <el-form-item label="投退状态">
          <el-radio-group v-model="form.state">
            <el-radio value="1">投入</el-radio>
            <el-radio value="0">退出</el-radio>
          </el-radio-group>
        </el-form-item>
        <el-form-item label="定值校核">
          <el-radio-group v-model="form.checkState">
            <el-radio value="1">已校核</el-radio>
            <el-radio value="0">待校核</el-radio>
          </el-radio-group>
        </el-form-item>
        <el-form-item label="最近校订">
          <el-date-picker v-model="form.lastCheck" type="date" value-format="YYYY-MM-DD" style="width:100%" />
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
  </div>
</template>

<!-- P5 保护配置台账（PROTECT_DEF CRUD + Excel 导入） -->
<script setup>
import { ElMessage } from 'element-plus'
import { computed, onMounted, reactive, ref } from 'vue'
import { downloadBlob } from '../../api/plan'
import { protectDelete, protectImport, protectPage, protectSave, protectTemplate } from '../../api/scene'

const DEV_TYPES = ['线路', '主变', '母线', '电容器']

const rows = ref([])
const loading = ref(false)
const total = ref(0)
const pageTotal = ref(0)
const inService = ref(0)
const todoCheck = ref(0)
const stations = ref([])
const typeSub = ref('')

const kw = ref('')
const devType = ref('')
const station = ref('')
const checkState = ref('')
const pageNum = ref(1)
const pageSize = 10

const dlg = ref(false)
const importing = ref(false)
const form = reactive({ id: null, devName: '', devType: '线路', station: '', protType: '', zone: '', actTime: '', state: '1', checkState: '1', lastCheck: '', remark: '' })

const rate = computed(() => (pageTotal.value ? Math.round((inService.value * 100) / pageTotal.value) : 0))

async function load() {
  loading.value = true
  try {
    const d = await protectPage({
      kw: kw.value.trim() || undefined,
      devType: devType.value || undefined,
      station: station.value || undefined,
      checkState: checkState.value || undefined,
      pageNum: pageNum.value,
      pageSize
    })
    rows.value = d.list
    total.value = d.total
    pageTotal.value = d.pageTotal
    inService.value = d.inService
    todoCheck.value = d.todoCheck
  } finally {
    loading.value = false
  }
}

/** 一次性拉全量，聚合厂站下拉与按类型分布（卡片 sub 用） */
async function loadMeta() {
  const d = await protectPage({ pageNum: 1, pageSize: 1000 })
  stations.value = [...new Set(d.list.map(r => r.station).filter(Boolean))].sort()
  const c = {}
  d.list.forEach(r => { if (r.devType) c[r.devType] = (c[r.devType] || 0) + 1 })
  typeSub.value = Object.keys(c).map(k => `${k} ${c[k]}`).join(' · ')
}

function search() {
  pageNum.value = 1
  load()
}

function reset() {
  kw.value = ''
  devType.value = ''
  station.value = ''
  checkState.value = ''
  search()
}

function filterTodo() {
  checkState.value = checkState.value === '0' ? '' : '0'
  search()
}

const fmtZone = v => (v === null || v === undefined || v === '' ? '—' : String(v).replace(/\.0$/, ''))

function openCreate() {
  Object.assign(form, { id: null, devName: '', devType: '线路', station: '', protType: '', zone: '', actTime: '', state: '1', checkState: '1', lastCheck: '', remark: '' })
  dlg.value = true
}

function openEdit(row) {
  Object.assign(form, { id: row.id, devName: row.devName, devType: row.devType, station: row.station, protType: row.protType, zone: fmtZone(row.zone) === '—' ? '' : String(row.zone).replace(/\.0$/, ''), actTime: row.actTime, state: row.state, checkState: row.checkState, lastCheck: row.lastCheck, remark: row.remark })
  dlg.value = true
}

async function save() {
  if (!form.devName.trim() || !form.protType.trim()) {
    ElMessage.warning('请填写被保护设备与保护类型')
    return
  }
  await protectSave(form)
  ElMessage.success('已保存')
  dlg.value = false
  load()
  loadMeta()
}

async function doDelete(row) {
  await protectDelete(row.id)
  ElMessage.success('已删除')
  load()
  loadMeta()
}

async function dlTemplate() {
  const resp = await protectTemplate()
  downloadBlob(resp, '保护台账导入模板.xlsx')
}

async function doImport(opt) {
  importing.value = true
  try {
    const d = await protectImport(opt.file)
    ElMessage.success(`导入 ${d.imported} 行 / 失败 ${d.failed} 行`)
    ;(d.errors || []).slice(0, 3).forEach(e => ElMessage.warning(`${e[0]}：${e[1]}`))
    load()
    loadMeta()
  } finally {
    importing.value = false
  }
}

onMounted(() => {
  load()
  loadMeta()
})
</script>

<style scoped>
.mono { font-family: Consolas, monospace; }
.tbl-grow { flex: 1 1 0; min-height: 0; }
.t-sub { font-size: 11px; color: var(--pt-text2); font-weight: normal; margin-left: 8px; font-style: normal; }

.stat-strip { flex: 0 0 96px; display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; }
.stat-card { display: flex; align-items: center; gap: 16px; padding: 0 18px; }
.stat-card.cur { cursor: pointer; transition: all .2s; }
.stat-card.cur:hover { transform: translateY(-2px); }
.ps-num { font-size: 29px; font-weight: bold; line-height: 1; font-family: Consolas, monospace; }
.ps-num.cyan { color: #00d4ff; text-shadow: 0 0 12px #00d4ff; }
.ps-num.green { color: #00ff9d; text-shadow: 0 0 12px #00ff9d; }
.ps-num.amber { color: #ffd34a; text-shadow: 0 0 12px #ffd34a; }
.ps-label { font-size: 12px; color: var(--pt-text2); letter-spacing: 2px; margin-bottom: 5px; }
.ps-sub { font-size: 11px; color: var(--pt-text2); margin-top: 4px; }

.filter-bar { flex: 0 0 50px; display: flex; align-items: center; gap: 13px; padding: 0 16px; }
.f-label { font-size: 12px; color: var(--pt-text2); white-space: nowrap; }
.cnt { margin-left: auto; font-size: 12px; color: var(--pt-text2); }
.cnt b { color: #eaf6ff; font-family: Consolas; font-size: 14px; }

.main-table { display: flex; flex-direction: column; }
.toolbar { display: flex; gap: 8px; align-items: center; margin-bottom: 12px; }
.toolbar .tip { font-size: 12px; color: var(--pt-text2); }

.dev-cell b { color: #eaf6ff; font-weight: normal; display: block; }
.dev-cell span { font-size: 11px; color: var(--pt-text2); }
.state-on { color: #00ff9d; }
.state-off { color: #8fa8c9; }
.protect-actions { display: inline-flex; align-items: center; gap: 14px; }
.protect-actions :deep(.el-button.is-link) {
  margin-left: 0 !important;
  padding: 0;
  border: 0 !important;
  background: transparent !important;
  box-shadow: none !important;
}
.protect-actions :deep(.el-button.is-link.el-button--primary) { color: #61d6ee !important; }
.protect-actions :deep(.el-button.is-link.el-button--danger) { color: #ef8e97 !important; }
.protect-actions :deep(.el-button.is-link:hover) { background: transparent !important; }
.protect-actions :deep(.el-button.is-link.el-button--primary:hover) { color: #a8efff !important; }
.protect-actions :deep(.el-button.is-link.el-button--danger:hover) { color: #ffc1c8 !important; }
</style>
