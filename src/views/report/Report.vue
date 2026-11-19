<template>
  <div class="pt-page" v-if="d">
    <div class="rpt-wrap">
      <div class="rpt">

        <!-- 报告头 -->
        <div class="pt-card pt-corner acc-amber rpt-head">
          <i class="c1"></i><i class="c2"></i>
          <div>
            <div class="rpt-no">报告编号 {{ d.rptNo }} · 密级：内部 · 随预案 V{{ d.plan.ver }} 版本归档</div>
            <div class="rpt-title">《{{ d.plan.name }}》V{{ d.plan.ver }} 仿真校验报告</div>
            <div class="rpt-no rpt-time">校验时间 2026-08-27 15:20 · 校核断面：{{ d.plan.mode }} · 引擎 pandapower（牛拉法）</div>
          </div>
          <div class="rpt-verdict" :class="d.verdict === 'pass' ? 'ok' : (d.verdict === 'fail' ? 'fail' : '')">{{ d.verdictText }}</div>
        </div>

        <!-- 汇总 -->
        <div class="sum-row">
          <div class="pt-card pt-corner sum-card" v-for="(s, i) in d.sums" :key="i" :class="s.cls" :style="{ '--accent': s.accent }">
            <i class="c1"></i><i class="c2"></i>
            <div>
              <div class="sr-label">{{ ['静态合规校验', '仿真步骤', '越限项'][i] }}</div>
              <div class="sr-num">{{ s.num }}</div>
              <div class="sr-sub">{{ s.sub }}</div>
            </div>
          </div>
        </div>

        <div class="rpt-scroll">
          <!-- 越限明细 -->
          <div class="pt-card pt-corner acc-blue ovr-card">
            <i class="c1"></i><i class="c2"></i>
            <div class="pt-card-title">越限明细</div>
            <el-table :data="d.overruns" size="small" border :empty-text="d.verdict === 'pass' ? '本预案校核无越限项' : '暂无数据'">
              <el-table-column prop="dev" label="设备名称" min-width="185" />
              <el-table-column prop="type" label="越限类型" width="110">
                <template #default="s"><span class="ovr-txt">{{ s.row.type }}</span></template>
              </el-table-column>
              <el-table-column prop="deg" label="越限程度" width="130">
                <template #default="s"><b class="ovr-txt mono">{{ s.row.deg }}</b></template>
              </el-table-column>
              <el-table-column prop="step" label="发生步骤" width="180" />
              <el-table-column prop="snap" label="电气量快照" min-width="190">
                <template #default="s"><span class="snap-txt mono">{{ s.row.snap }}</span></template>
              </el-table-column>
            </el-table>
          </div>

          <!-- 修订建议 -->
          <div class="quote" v-if="d.verdict !== 'pass'">{{ d.advice.head }}<b class="adv-hl">{{ d.advice.hl }}</b>{{ d.advice.tail }}</div>
          <div class="quote" v-else>预案校核全部通过（静态规则 6 项 · 仿真 6 步无越限），建议按流程提交审批发布；
            运行方式变化或相关设备参数变更时，系统将自动触发预案复校。<b class="adv-hl">校核结论：{{ d.verdictText }}</b>
          </div>

          <!-- 审核留痕 -->
          <div class="pt-card pt-corner acc-purple trace-card">
            <i class="c1"></i><i class="c2"></i>
            <div class="pt-card-title">审核留痕</div>
            <el-timeline style="padding:6px 8px 2px">
              <el-timeline-item v-for="t in d.trace" :key="t.t" :timestamp="t.t" placement="top" :color="t.c">
                <div class="tl-item"><b>{{ t.who }}</b> · {{ t.act }}<span v-if="t.note" class="tl-note"> — {{ t.note }}</span></div>
              </el-timeline-item>
            </el-timeline>
          </div>
        </div>

        <!-- 底部操作（9-04 决议：报告不出 Word） -->
        <div class="pt-card pt-corner acc-green rpt-foot">
          <i class="c1"></i><i class="c2"></i>
          报告随预案版本归档，可作为审批依据与演练复盘材料
          <div class="foot-btns">
            <el-button size="small" type="warning" @click="toEdit">退回修订</el-button>
            <el-button size="small" type="primary" :loading="submitting" :disabled="submitting" @click="toAudit">通过并送审批</el-button>
          </div>
        </div>
      </div>
    </div>
  </div>

  <div v-else class="pt-page"><div class="pt-card pt-fill load-fill"><span class="load-txt">{{ failed ? '数据加载失败' : '数据加载中…' }}</span></div></div>
</template>

<!-- P11 校验报告（原型 report.html 移植；?plan= 联动台账，报告不出 Word） -->
<script setup>
import { ElMessage } from 'element-plus'
import { onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { planReport, submitPlanForApproval } from '../../api/plan'

const route = useRoute()
const router = useRouter()

const d = ref(null)
const failed = ref(false)
const submitting = ref(false)

onMounted(async () => {
  try {
    d.value = await planReport(route.query.plan || '')
  } catch (e) {
    failed.value = true
  }
})

function toEdit() {
  ElMessage.info('转预案修订（携带越限定位）')
  setTimeout(() => router.push('/plan-edit'), 700)
}

async function toAudit() {
  if (submitting.value) return
  const plan = d.value?.plan?.id || route.query.plan || ''
  submitting.value = true
  try {
    if (d.value?.plan?.status === '编制中' && plan) {
      await submitPlanForApproval(plan)
      d.value.plan.status = '待审批'
    }
    ElMessage.success('已提交审批')
    router.push({
    path: '/plan-manage',
    query: { plan, action: 'audit' }
    })
  } catch (e) {
    ElMessage.error(e?.message || '提交审批失败')
  } finally {
    submitting.value = false
  }
}
</script>

<style scoped>
.mono { font-family: Consolas, monospace; }
.load-fill { align-items: center; justify-content: center; }
.load-txt { color: var(--pt-text2); letter-spacing: 2px; }

.rpt-wrap { flex: 1 1 0; min-height: 0; display: flex; justify-content: center; }
.rpt { width: 1150px; max-width: 100%; display: flex; flex-direction: column; min-height: 0; }
.rpt-scroll { flex: 1 1 0; min-height: 0; overflow-y: auto; padding-right: 6px; }

.rpt-head { display: flex; align-items: center; gap: 18px; padding: 16px 22px; }
.rpt-no { font-family: Consolas; font-size: 12px; color: var(--pt-text2); }
.rpt-title { font-size: 17px; font-weight: bold; color: #eaf6ff; letter-spacing: 1px; }
.rpt-time { margin-top: 6px; }
.rpt-verdict { margin-left: auto; font-size: 15px; font-weight: bold; letter-spacing: 3px; color: #ffe8a8; padding: 8px 22px; border: 1px solid rgba(255, 211, 74, .6); border-radius: 5px; background: rgba(255, 211, 74, .1); box-shadow: 0 0 20px rgba(255, 211, 74, .3), inset 0 0 14px rgba(255, 211, 74, .08); animation: vd-pulse 2.2s ease-in-out infinite; white-space: nowrap; }
.rpt-verdict.ok { color: #9dffd8; border-color: rgba(0, 255, 157, .6); background: rgba(0, 255, 157, .1); }
.rpt-verdict.fail { color: #ff8ba0; border-color: rgba(255, 77, 94, .6); background: rgba(255, 77, 94, .1); }
@keyframes vd-pulse { 0%, 100% { box-shadow: 0 0 14px rgba(255, 211, 74, .25); } 50% { box-shadow: 0 0 30px rgba(255, 211, 74, .55); } }

.sum-row { flex: 0 0 104px; display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin-bottom: 12px; }
.sum-card { display: flex; align-items: center; gap: 15px; padding: 0 18px; }
.sr-num { font-size: 27px; font-weight: bold; font-family: Consolas, monospace; color: var(--accent); text-shadow: 0 0 12px var(--accent); }
.sr-label { font-size: 12px; color: var(--pt-text2); letter-spacing: 2px; margin-bottom: 4px; }
.sr-sub { font-size: 11px; color: var(--pt-text2); margin-top: 3px; }

.ovr-card { margin-bottom: 12px; }
.ovr-card :deep(.el-table) { font-size: 12.5px; }
.ovr-txt { color: #ff8ba0; }
.snap-txt { color: #dcecff; }

.quote { position: relative; margin: 12px 0; padding: 13px 18px; border-radius: 0 6px 6px 0; background: linear-gradient(90deg, rgba(0, 212, 255, .08), rgba(0, 212, 255, .02)); border-left: 3px solid var(--pt-main); font-size: 13px; line-height: 2; color: #dcecff; box-shadow: inset 0 0 20px rgba(0, 212, 255, .04); }
.quote::before { content: "修 订 建 议"; position: absolute; right: 14px; top: 10px; font-size: 10.5px; color: var(--pt-main); letter-spacing: 3px; opacity: .8; }
.adv-hl { color: #7fe0ff; font-weight: normal; }

.trace-card { margin-bottom: 4px; }
.tl-item { font-size: 12.5px; }
.tl-item b { color: #eaf6ff; font-weight: normal; }
.tl-note { color: var(--pt-text2); }

.rpt-foot { flex: 0 0 54px; display: flex; align-items: center; gap: 12px; padding: 0 20px; font-size: 12px; color: var(--pt-text2); margin-top: 12px; }
.foot-btns { margin-left: auto; display: flex; gap: 10px; }
</style>
