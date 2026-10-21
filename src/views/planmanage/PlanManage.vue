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
      <el-select v-model="fType" size="small" style="width:130px" clearable placeholder="全部类型">
        <el-option v-for="t in TYPES" :key="t" :label="t" :value="t" />
      </el-select>
      <span class="f-label">状态</span>
      <el-select v-model="fStatus" size="small" style="width:110px" clearable placeholder="全部状态">
        <el-option v-for="t in STATUS" :key="t" :label="t" :value="t" />
      </el-select>
      <el-input v-model="kw" size="small" placeholder="检索预案名称" style="width:210px" clearable />
      <span class="cnt">共 <b>{{ rows.length }}</b> 份</span>
    </div>

    <!-- 主表 -->
    <div class="pt-card pt-corner acc-cyan pt-fill main-table">
      <i class="c1"></i><i class="c2"></i>
      <div class="pt-card-title">预案全流程台账<em class="t-sub">编制 → 审批 → 发布 → 归档 · 一次审批（方式专责互审，编制人≠审批人）· 审核意见全程留痕</em></div>
      <div class="tbl-grow">
        <el-table :data="rows" size="small" height="100%">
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
          <el-table-column label="验证" width="180" align="center">
            <template #default="s">
              <el-button size="small" plain @click="toVerify(s.row)">校核</el-button>
              <el-button size="small" plain @click="toDrill(s.row)">演练</el-button>
            </template>
          </el-table-column>
          <el-table-column label="记录" width="86" align="center">
            <template #default="s">
              <el-button size="small" plain @click="showTrace(s.row)">记录</el-button>
            </template>
          </el-table-column>
          <el-table-column label="操作" width="300" align="left">
            <template #default="s">
              <el-button v-if="s.row.status === '编制中'" size="small" type="primary" plain @click="toEdit(s.row)">继续编制</el-button>
              <el-button v-if="s.row.status === '待审批'" size="small" type="primary" plain @click="audit(s.row)">审批</el-button>
              <el-button size="small" plain v-if="s.row.diff" @click="dlgDiff = true">版本对比</el-button>
              <el-button size="small" plain @click="exportWord(s.row)">导出Word</el-button>
            </template>
          </el-table-column>
        </el-table>
      </div>
    </div>

    <!-- 审批弹窗（一次审批：通过即发布） -->
    <el-dialog v-model="dlgAudit" width="470px" :title="'预案审批 — ' + (auditRow ? auditRow.name : '')" v-if="dlgAudit">
      <template v-if="auditRow">
        <div class="aud-name">{{ auditRow.name }} V{{ auditRow.ver }}</div>
        <div class="aud-meta">编制人：{{ auditRow.owner || '张工' }} · 审批人：李工（方式专责 · 互审）</div>
        <div class="aud-meta aud-warn" v-if="auditRow.owner && auditRow.owner.indexOf('李工') === 0">⚠ 编制人与审批人不得为同一人，请更换审批人</div>
        <div class="aud-conc">校验结论：{{ auditRow.fail ? '仿真校核未通过（不可审批通过）' : (auditRow.id === 'YJ-2026-0131' ? '有条件通过（RPT-2026-089）' : '仿真校核通过') }}</div>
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

    <!-- 版本对比 -->
    <el-dialog v-model="dlgDiff" width="860px" title="版本对比 · 处置步骤结构化差异">
      <div class="diff-cols">
        <div class="diff-card">
          <h5>{{ d.diff.v1Title }}</h5>
          <div v-for="x in d.diff.v1" :key="x.k" class="dstep" :class="'d-' + x.s">{{ x.t }}</div>
        </div>
        <div class="diff-card">
          <h5>{{ d.diff.v2Title }}</h5>
          <div v-for="x in d.diff.v2" :key="x.k" class="dstep" :class="'d-' + x.s">{{ x.t }}</div>
        </div>
      </div>
      <div class="diff-legend">
        <span><i class="dstep d-add legend-chip">新增</i></span>
        <span><i class="dstep d-mod legend-chip">修改</i></span>
        <span><i class="dstep d-del legend-chip">删除</i></span>
        <span class="legend-right">对比基准：处置步骤章节 · 差异由系统自动识别</span>
      </div>
    </el-dialog>
  </div>

  <div v-else class="pt-page"><div class="pt-card pt-fill load-fill"><span class="load-txt">{{ failed ? '数据加载失败' : '数据加载中…' }}</span></div></div>
</template>

<!-- P12 预案管理（原型 plan-manage.html 移植；9-04 决议：一次审批流、删存量导入、仅预案导出 Word） -->
<script setup>
import { ElMessage } from 'element-plus'
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { auditPlan, downloadBlob, exportPlanWord, planManageSummary } from '../../api/plan'

const router = useRouter()

const TYPES = ['日常故障', '检修', '典型事故处置']
const STATUS = ['编制中', '待审批', '已发布', '已归档']
const ST_CLS = { 编制中: 'edit', 待审批: 'first', 已发布: 'pub', 已归档: 'arch' }

const d = ref(null)
const failed = ref(false)
const fType = ref('')
const fStatus = ref('')
const kw = ref('')
const dlgAudit = ref(false)
const auditRow = ref(null)
const auditPass = ref(true)
const auditNote = ref('')
const dlgTrace = ref(false)
const traceRow = ref(null)
const dlgDiff = ref(false)

const rows = computed(() => (d.value ? d.value.plans.filter(p =>
  (!fType.value || p.type === fType.value) &&
  (!fStatus.value || p.status === fStatus.value) &&
  (!kw.value.trim() || p.name.indexOf(kw.value.trim()) !== -1)) : []))

onMounted(async () => {
  try {
    d.value = await planManageSummary()
  } catch (e) {
    failed.value = true
  }
})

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
    router.push({ path: '/plan-edit', query: { fault: 'F-2026-0131|线路故障跳闸|110kV 1114 漳大牵线（漳县变～大草滩牵引变）|#2026-0901 1116 岷大牵线检修' } })
  }, 700)
}

function exportWord(row) {
  exportPlanWord(row.id).then(resp => {
    downloadBlob(resp, row.name.replaceAll(/[\\/:*?"<>|]/g, '') + '.docx')
    ElMessage.success('《' + row.name + '》V' + row.ver + ' 已导出 Word')
  }).catch(() => {})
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
.cnt { margin-left: auto; font-size: 12px; color: var(--pt-text2); }
.cnt b { color: #eaf6ff; font-family: Consolas; font-size: 14px; }

.main-table { display: flex; flex-direction: column; }
.main-table :deep(.el-table) { font-size: 12px; }
.t-sub { font-size: 11px; color: var(--pt-text2); font-weight: normal; margin-left: 8px; font-style: normal; }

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
.aud-warn { color: #ffd34a; }
.aud-conc { font-size: 11.5px; color: var(--pt-text2); margin-bottom: 14px; }
.tl-item { font-size: 12.5px; }
.tl-item b { color: #eaf6ff; font-weight: normal; }
.tl-note { color: var(--pt-text2); }

.diff-cols { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.diff-card { border: 1px solid rgba(0, 212, 255, .25); border-radius: 6px; padding: 10px 12px; background: rgba(6, 16, 38, .5); }
.diff-card h5 { margin: 0 0 8px; font-size: 12.5px; color: #7fe0ff; letter-spacing: 1px; font-weight: bold; }
.dstep { font-size: 11.5px; padding: 5px 8px; border-radius: 3px; margin-bottom: 4px; border: 1px solid transparent; line-height: 1.6; }
.d-add { background: rgba(0, 212, 255, .1); border-color: rgba(0, 212, 255, .45); color: #9fecff; }
.d-del { background: rgba(255, 77, 94, .06); border-color: rgba(255, 77, 94, .25); color: #8fa8c9; text-decoration: line-through; }
.d-mod { background: rgba(255, 211, 74, .1); border-color: rgba(255, 211, 74, .4); color: #ffe8a8; }
.d-same { color: #a9c6e8; }
.diff-legend { display: flex; gap: 14px; font-size: 11px; color: var(--pt-text2); margin-top: 10px; align-items: center; }
.legend-chip { padding: 1px 8px; font-style: normal; }
.legend-right { margin-left: auto; }
</style>
