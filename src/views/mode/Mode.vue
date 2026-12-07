<template>
  <div class="pt-page" v-if="d">
    <div class="mode-wrap">

      <!-- 页首：正常方式基准条 -->
      <div class="pt-card pt-corner base-bar">
        <i class="c1"></i><i class="c2"></i>
        <span class="base-name">● 当前执行基准：正常方式</span>
        <span class="base-sub">{{ d.base.desc }}</span>
        <span class="base-sub">叠加检修 <b class="b-amber">{{ d.base.mntCount }}</b></span>
      </div>

      <!-- 检修方式工作视图卡 -->
      <div class="mode-tabs">
        <div class="pt-card pt-corner mode-card acc-amber">
          <i class="c1"></i><i class="c2"></i>
          <div class="mc-bar"></div>
          <div class="mc-body">
            <div class="mc-head">
              <span class="mc-name">检修方式</span><span class="mc-sub">OMS 检修计划驱动</span>
              <span class="mc-tag tag-plan">{{ d.mnt.length }} 项安排</span>
            </div>
            <div class="mc-kvs">
              <span>待执行<b>{{ mntPending }}</b></span>
              <span>未编预案<b class="mc-red">{{ mntNoPlan }}</b></span>
              <span>计划变更<b class="mc-red">{{ mntChanged }}</b></span>
            </div>
          </div>
        </div>
      </div>

      <!-- 方式待办条 -->
      <div class="todo-bar" v-if="d.todos.length">
        <el-icon style="color:#ffd34a"><Bell /></el-icon><b>方式待办</b>
        <span class="todo-item" v-for="t in d.todos" :key="t.txt" @click="jumpTodo(t)">
          <el-icon><component :is="t.icon === 'refresh' ? RefreshLeft : WarningFilled" /></el-icon>{{ t.txt }}
        </span>
      </div>

      <!-- 检修方式（OMS 检修计划台账） -->
      <div class="mode-body">
          <div class="pt-card pt-corner acc-amber ledger-card pt-fill">
            <i class="c1"></i><i class="c2"></i>
            <div class="pt-card-title nb">OMS 检修计划台账（点击行查看方式安排）</div>
            <div class="tbl-grow">
              <el-table ref="mntTbl" :data="d.mnt" size="small" height="100%" highlight-current-row
                @current-change="r => { if (r) selMnt = r.ticket }">
                <el-table-column prop="ticket" label="检修票号" width="108">
                  <template #default="s"><span class="mono amber">{{ s.row.ticket }}</span></template>
                </el-table-column>
                <el-table-column prop="scope" label="停电范围" min-width="140" show-overflow-tooltip />
                <el-table-column prop="project" label="检修项目" min-width="150" show-overflow-tooltip />
                <el-table-column prop="time" label="计划时间" width="168">
                  <template #default="s"><span class="mono">{{ s.row.time }}</span></template>
                </el-table-column>
                <el-table-column label="关联预案" width="76" align="center">
                  <template #default="s">
                    <b v-if="s.row.plans.length" class="mono cyan">{{ s.row.plans.length }} 份</b>
                    <b v-else class="st st-none">未编</b>
                  </template>
                </el-table-column>
                <el-table-column label="状态" width="122" align="center">
                  <template #default="s"><span class="st" :class="s.row.stCls">{{ s.row.status }}</span></template>
                </el-table-column>
              </el-table>
            </div>
          </div>
          <div class="pt-card pt-corner acc-blue pt-fill det-card" v-if="curMnt">
            <i class="c1"></i><i class="c2"></i>
            <header class="det-head">
              <div class="det-head-copy">
                <span class="det-no">{{ curMnt.ticket }}</span>
                <h3 class="det-title">{{ curMnt.projectShort }}</h3>
              </div>
              <span class="st" :class="curMnt.stCls">{{ curMnt.status }}</span>
            </header>
            <div class="det-meta">
              <div class="det-scope">
                <span class="det-label">停电范围</span>
                <b :title="curMnt.scope">{{ curMnt.scope }}</b>
              </div>
              <div class="det-meta-row">
                <span class="det-label">计划时间</span>
                <b>{{ curMnt.timeFull }}</b>
              </div>
              <div class="det-meta-row">
                <span class="det-label">检修单位</span>
                <b>{{ curMnt.unit }}</b>
                <span class="det-owner">负责人 {{ curMnt.leader }}</span>
              </div>
              <div v-if="curMnt.change" class="det-meta-row det-change">
                <span class="det-label">计划变更</span>
                <b>{{ curMnt.change }}</b>
              </div>
            </div>

            <section class="det-section">
              <div class="det-sec">
                <span>检修方式调整</span>
                <small>{{ curMnt.devices.length }} 项</small>
              </div>
              <div class="change-list">
                <div v-for="(device, index) in curMnt.devices" :key="index" class="change-row">
                  <span class="op-tag" :class="opCls(device.op)">{{ device.op }}</span>
                  <div class="change-copy">
                    <b :title="device.dev">{{ device.dev }}</b>
                    <small :title="device.why">{{ device.why }}</small>
                  </div>
                </div>
              </div>
            </section>

            <section class="det-section plan-section">
              <div class="det-sec">
                <span>关联预案</span>
                <small>{{ curMnt.plans.length }} 份</small>
              </div>
              <div class="plan-empty" v-if="!curMnt.plans.length">
                <span class="plan-empty-dot"></span>
                <div>
                  <b>暂无关联预案</b>
                </div>
              </div>
              <div v-else class="pt-scroll plan-scroll">
                <div class="plan-item" v-for="p in curMnt.plans" :key="p.no || p.name">
                  <el-icon><Document /></el-icon>
                  <span class="p-name">{{ p.name }}</span>
                  <span class="p-act" :class="p.act === '已发布' ? 'act-ok' : (p.act === '编制中' ? 'act-draft' : 'act-upd')">{{ p.act }}</span>
                  <div class="plan-actions">
                    <el-button link size="small" @click="editPlan(p)">修订</el-button>
                    <el-button link size="small" @click="verifyPlan(p)">校核</el-button>
                  </div>
                </div>
              </div>
            </section>

            <footer class="det-foot">
              <el-button size="small" type="primary" @click="genPlan(curMnt)">
                <el-icon><EditPen /></el-icon>&nbsp;{{ curMnt.plans.length ? '新增故障预案' : '新建预案' }}
              </el-button>
              <el-button size="small" plain :disabled="!curMnt.plans.length" @click="simPlan(curMnt)">
                <el-icon><DataAnalysis /></el-icon>&nbsp;{{ curMnt.plans.length > 1 ? '选择预案校核' : '仿真校核' }}
              </el-button>
            </footer>
          </div>
      </div>
    </div>

  </div>

  <div v-else class="pt-page"><div class="pt-card pt-fill load-fill"><span class="load-txt">{{ failed ? '数据加载失败' : '数据加载中…' }}</span></div></div>
</template>

<!-- 运行方式：正常基准 + OMS 检修计划台账 -->
<script setup>
import { Bell, DataAnalysis, Document, EditPen, RefreshLeft, WarningFilled } from '@element-plus/icons-vue'
import { ElMessage } from 'element-plus'
import { computed, nextTick, onMounted, ref, shallowRef } from 'vue'
import { useRouter } from 'vue-router'
import { modeSummary } from '../../api/plan'

const router = useRouter()

const d = shallowRef(null)
const failed = ref(false)
const selMnt = ref('')
const mntTbl = ref(null)

const mntByTicket = computed(() => new Map(
  (d.value?.mnt || []).map(mnt => [mnt.ticket, mnt])
))
const mntSummary = computed(() => {
  const rows = d.value?.mnt || []
  let pending = 0
  let noPlan = 0
  let changed = 0
  rows.forEach((mnt) => {
    if (mnt.timePhase === 'FUTURE') pending += 1
    const status = String(mnt.status || '')
    if (status.includes('未编预案')) noPlan += 1
    if (status.includes('需重校')) changed += 1
  })
  return { pending, noPlan, changed }
})
const curMnt = computed(() => mntByTicket.value.get(selMnt.value) || null)
const mntPending = computed(() => mntSummary.value.pending)
const mntNoPlan = computed(() => mntSummary.value.noPlan)
const mntChanged = computed(() => mntSummary.value.changed)

onMounted(async () => {
  try {
    d.value = await modeSummary()
    selMnt.value = d.value.mnt[0]?.ticket || ''
    nextTick(syncRow)
  } catch (e) {
    failed.value = true
  }
})

function syncRow() {
  if (mntTbl.value && d.value) {
    mntTbl.value.setCurrentRow(mntByTicket.value.get(selMnt.value) || null)
  }
}

const OP_CLS = { 停役: 'op-stop', 退出: 'op-stop', 转供: 'op-move', 方式调整: 'op-move', 合环: 'op-Run', 热备: 'op-move', 保电锁定: 'op-lock', '—': 'op-Run' }
const opCls = op => OP_CLS[op] || 'op-Run'

function jumpTodo(t) {
  selMnt.value = t.ticket || String(t.txt || '').split(' ')[0]
  nextTick(syncRow)
}

function editPlan(p) {
  if (!p.no) {
    ElMessage.warning('该预案暂无可用编号，无法修订')
    return
  }
  router.push({ path: '/plan-edit', query: { plan: p.no } })
}

function verifyPlan(p) {
  if (p.no) {
    router.push({ path: '/plan-verify', query: { plan: p.no, autorun: '1' } })
    return
  }
  ElMessage.warning('该预案暂无可用编号，无法进入验证')
}

function genPlan(row) {
  router.push({ path: '/fault-set', query: { from: 'mnt', ticket: row.ticket } })
}

function simPlan(row) {
  if (row.plans.length > 1) {
    ElMessage.info('请在关联预案列表中点击具体预案的“校核”')
    return
  }
  const p = row.plans[0]
  if (p && p.no) {
    router.push({ path: '/plan-verify', query: { plan: p.no, autorun: '1' } })
  } else {
    ElMessage.warning('暂无关联预案，请先生成或关联预案')
  }
}

</script>

<style scoped>
.mode-wrap { flex: 1 1 0; min-height: 0; display: flex; flex-direction: column; gap: 10px; }
.mono { font-family: Consolas, monospace; }
.mono.amber { color: #ffe8a8; }
.mono.cyan { color: #7fe0ff; }
.b-amber { color: #ffe8a8; font-weight: normal; }
.tbl-grow { flex: 1 1 0; min-height: 0; }
.nb { margin-bottom: 8px; }

/* 基准条 */
.base-bar { flex: none; min-height: 38px; padding: 7px 16px; display: flex; flex-wrap: wrap; align-items: center; gap: 6px 14px; font-size: 12px; border-color: rgba(0, 255, 157, .4); }
.base-name { color: #7dffc4; font-weight: bold; letter-spacing: 1px; white-space: nowrap; }
.base-sub { color: var(--pt-text2); white-space: nowrap; }
.base-sub b { color: #dcecff; font-weight: normal; }
.base-right { margin-left: auto; flex: none; }

/* 检修方式卡 */
.mode-tabs { flex: 0 0 72px; display: grid; grid-template-columns: 1fr; gap: 10px; }
.mode-card { display: flex; align-items: stretch; position: relative; padding: 0; }
.mc-bar { width: 6px; border-radius: 3px; flex: 0 0 6px; margin: 12px 0 12px 12px; background: linear-gradient(180deg, #ffd34a, transparent); box-shadow: 0 0 10px #ffd34a; }
.mc-body { flex: 1; padding: 8px 14px 7px; min-width: 0; display: flex; flex-direction: column; gap: 6px; }
.mc-head { display: flex; align-items: center; gap: 8px; }
.mc-name { font-size: 15px; font-weight: bold; color: #eaf6ff; letter-spacing: 1px; white-space: nowrap; }
.mc-sub { font-size: 10.5px; color: var(--pt-text2); letter-spacing: 1px; white-space: nowrap; }
.mc-tag { font-size: 10px; padding: 2px 8px; border-radius: 3px; letter-spacing: 1px; white-space: nowrap; margin-left: auto; }
.tag-plan { background: rgba(0, 212, 255, .13); color: #7fe0ff; border: 1px solid rgba(0, 212, 255, .45); }
.mc-kvs { display: flex; gap: 16px; font-size: 12px; color: var(--pt-text2); white-space: nowrap; overflow: hidden; }
.mc-kvs b { color: #dcecff; font-weight: normal; font-family: Consolas, monospace; margin-left: 5px; }
.mc-kvs b.mc-red { color: #ff8ba0; font-weight: bold; }

/* 待办 */
.todo-bar { display: flex; align-items: center; gap: 10px; min-height: 34px; padding: 5px 14px; font-size: 12px; flex: none; overflow: hidden; border: 1px solid rgba(255, 211, 74, .35); background: rgba(255, 211, 74, .05); border-radius: 4px; }
.todo-bar > b { color: #ffe8a8; letter-spacing: 2px; flex: none; }
.todo-item { color: #ffdf7e; cursor: pointer; border-bottom: 1px dashed rgba(255, 211, 74, .55); white-space: nowrap; display: inline-flex; align-items: center; gap: 3px; flex: none; }
.todo-item:hover { color: #fff; }
.todo-right { margin-left: auto; color: var(--pt-text2); flex: none; white-space: nowrap; }

/* 主体两栏 */
.mode-body { flex: 1 1 0; min-height: 0; display: grid; grid-template-columns: minmax(0, 1fr) minmax(380px, 430px); gap: 10px; }
.ledger-card { padding: 10px 12px; min-width: 0; }
.ledger-card :deep(.el-table) { font-size: 12px; }
.det-card { padding: 14px 16px; min-width: 0; overflow: hidden; display: flex; flex-direction: column; }

/* 状态标签 */
.st { font-size: 11px; padding: 1px 8px; border-radius: 3px; white-space: nowrap; }
.st-ok { background: rgba(0, 212, 255, .13); color: #7fe0ff; border: 1px solid rgba(0, 212, 255, .45); }
.st-none { background: rgba(255, 77, 94, .15); color: #ff8ba0; border: 1px solid rgba(255, 77, 94, .5); animation: tag-red 1.6s ease-in-out infinite; }
@keyframes tag-red { 0%, 100% { box-shadow: 0 0 4px rgba(255, 77, 94, .25); } 50% { box-shadow: 0 0 14px rgba(255, 77, 94, .6); } }
.st-chg { background: rgba(255, 211, 74, .13); color: #ffe8a8; border: 1px solid rgba(255, 211, 74, .45); }
.op-tag { font-size: 11px; padding: 1px 8px; border-radius: 3px; }
.op-stop { background: rgba(255, 77, 94, .14); color: #ff8ba0; border: 1px solid rgba(255, 77, 94, .45); }
.op-move { background: rgba(255, 211, 74, .13); color: #ffe8a8; border: 1px solid rgba(255, 211, 74, .45); }
.op-Run { background: rgba(0, 255, 157, .12); color: #7dffc4; border: 1px solid rgba(0, 255, 157, .45); }
.op-lock { background: rgba(167, 139, 250, .14); color: #d9ccff; border: 1px solid rgba(167, 139, 250, .45); }

/* 详情 */
.det-head { display: flex; align-items: flex-start; gap: 12px; padding-bottom: 12px; border-bottom: 1px solid rgba(111, 158, 184, .12); }
.det-head-copy { flex: 1; min-width: 0; }
.det-no { display: block; color: #e5c675; font-family: Consolas, monospace; font-size: 11.5px; letter-spacing: .4px; }
.det-title { margin: 5px 0 0; color: #e4f1f7; font-size: 14px; font-weight: 600; line-height: 1.45; letter-spacing: 0; }
.det-head .st { flex: none; margin-top: 1px; }
.det-meta { padding: 11px 0 10px; }
.det-scope,
.det-meta-row { display: flex; align-items: baseline; gap: 8px; padding: 3px 0; font-size: 12px; line-height: 1.55; }
.det-label { flex: 0 0 54px; color: #688599; font-size: 10.5px; }
.det-scope b,
.det-meta-row b { min-width: 0; color: #c8dce7; font-weight: 400; }
.det-scope b { overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
.det-owner { margin-left: auto; color: #7f9bae; font-size: 10.5px; white-space: nowrap; }
.det-change b { color: #dfbf68; }
.det-section { padding-top: 11px; border-top: 1px solid rgba(111, 158, 184, .1); }
.plan-section { flex: 1 1 0; min-height: 0; display: flex; flex-direction: column; }
.det-sec { margin-bottom: 7px; display: flex; align-items: center; gap: 8px; color: #8ecad8; font-size: 12px; font-weight: 600; letter-spacing: 0; }
.det-sec small { margin-left: auto; color: #6d8799; font-size: 10.5px; font-weight: 400; }
.change-list { max-height: 190px; overflow: auto; }
.change-row { display: grid; grid-template-columns: auto minmax(0, 1fr); align-items: center; gap: 10px; padding: 7px 0; border-bottom: 1px solid rgba(111, 158, 184, .08); }
.change-row:last-child { border-bottom: 0; }
.change-copy { min-width: 0; }
.change-copy b,
.change-copy small { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.change-copy b { color: #c9dce7; font-size: 11.5px; font-weight: 500; }
.change-copy small { margin-top: 2px; color: #6e889a; font-size: 10.5px; }

/* 关联预案 */
.plan-item { display: flex; align-items: center; gap: 7px; padding: 8px 2px; border-bottom: 1px solid rgba(111, 158, 184, .08); transition: background .16s; font-size: 12px; }
.plan-item:last-child { border-bottom: 0; }
.plan-item:hover { background: rgba(70, 151, 177, .06); }
.plan-item .p-name { flex: 1; color: #dcecff; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.plan-actions { flex: none; display: flex; align-items: center; gap: 1px; }
.plan-actions :deep(.el-button.is-link) {
  height: 22px;
  padding: 0 4px;
  border: 0;
  background: transparent !important;
  box-shadow: none;
  color: #87a7b8;
  font-size: 10.5px;
  transition: color .16s, text-shadow .16s;
}
.plan-actions :deep(.el-button.is-link:hover),
.plan-actions :deep(.el-button.is-link:focus) {
  border: 0;
  background: transparent !important;
  box-shadow: none;
  color: #7fe0ff;
  text-shadow: 0 0 8px rgba(0, 212, 255, .38);
}
.plan-actions :deep(.el-button.is-link:focus-visible) {
  outline: 1px solid rgba(91, 193, 219, .55);
  outline-offset: 1px;
}
.p-act { font-size: 10.5px; padding: 1px 7px; border-radius: 3px; white-space: nowrap; }
.act-upd { background: rgba(255, 211, 74, .13); color: #ffe8a8; border: 1px solid rgba(255, 211, 74, .4); }
.act-ok { background: rgba(0, 255, 157, .1); color: #7dffc4; border: 1px solid rgba(0, 255, 157, .4); }
.act-draft { background: rgba(0, 212, 255, .12); color: #7fe0ff; border: 1px solid rgba(0, 212, 255, .4); }
.plan-empty { display: flex; align-items: center; gap: 10px; padding: 8px 0 4px; }
.plan-empty-dot { width: 7px; height: 7px; flex: none; border-radius: 50%; background: #d7b961; }
.plan-empty b,
.plan-empty small { display: block; }
.plan-empty b { color: #d8c27f; font-size: 11.5px; font-weight: 500; }
.plan-empty small { margin-top: 3px; color: #6f899a; font-size: 10.5px; }
.plan-scroll { max-height: 96px; }
.det-foot { margin-top: auto; padding-top: 10px; border-top: 1px solid rgba(111, 158, 184, .1); display: flex; flex-wrap: wrap; gap: 8px; }

.load-fill { align-items: center; justify-content: center; }
.load-txt { color: var(--pt-text2); letter-spacing: 2px; }

@media (max-width: 1180px) {
  .mode-body { grid-template-columns: 1fr; overflow: auto; }
  .det-card { min-height: 420px; }
  .todo-right { display: none; }
}
</style>


