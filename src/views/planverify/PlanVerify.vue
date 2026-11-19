<template>
  <div class="pt-page" v-if="d">
    <!-- 顶栏 -->
    <div class="pt-card pt-corner acc-cyan top-bar">
      <i class="c1"></i><i class="c2"></i>
      <el-icon style="font-size:18px;color:var(--pt-main)"><DataAnalysis /></el-icon>
      <div class="plan-select-shell"
        @pointerdown.capture="rememberPlanSelectOpen"
        @click.capture="closePlanSelectOnSurfaceClick">
        <el-select ref="planSelectRef" v-model="planNo" size="small" filterable style="width:380px"
          @visible-change="planSelectOpen = $event" @change="onPlanChange">
          <el-option v-for="p in d.plans" :key="p.no" :value="p.no" :label="p.name + ' ' + p.version">
            <div class="opt-row">
              <span class="opt-name">{{ p.name }} <b class="opt-ver">{{ p.version }}</b></span>
              <span class="opt-st" :style="stStyle(p)">{{ p.status }}</span>
            </div>
          </el-option>
        </el-select>
      </div>
      <el-radio-group v-model="view" size="small">
        <el-radio-button label="verify">校核视图</el-radio-button>
        <el-radio-button label="drill">推演视图</el-radio-button>
      </el-radio-group>
      <template v-if="view === 'verify'">
        <span class="vc-status" :class="phaseCls">
          {{ verifyStatusText }}</span>
        <span class="tb-chip" :class="verifyModeClass">{{ verifyModeLabel }}</span>
        <span class="tb-note">断面：{{ curPlan ? curPlan.mode : '未选择预案' }} · {{ verifyEngineLabel }}</span>
        <div class="tb-right">
          <el-button class="run-btn" size="small" :loading="phase === 1 || verifyLoading" :disabled="phase === 1 || verifyLoading || !curPlan" @click="run">
            {{ runButtonText }}
          </el-button>
        </div>
      </template>
      <template v-else>
        <span class="tb-chip" :class="{ demo: !sessionMode, error: sessError && !sess }">
          {{ sessionMode ? '服务端推演' : '仿真界面演示' }} · {{ steps.length }} 步
        </span>
        <span v-if="elapsed > 0" class="tb-chip ok">{{ elapsed }}s</span>
        <span class="tb-note">
          {{ sessionMode ? userLabel + ' · 逐步实算并保存快照' : '交互展示模式 · 不依赖仿真服务' }}
        </span>
        <div class="tb-right legend">
          带电<span class="lg ok">●</span>　失压<span class="lg dead">●</span>　故障<span class="lg fault">●</span>　检修<span class="lg warn">●</span>　热备<span class="lg off">●</span>
        </div>
      </template>
    </div>

    <!-- ================= 校核视图 ================= -->
    <template v-if="view === 'verify'">
      <div class="verify-row">
        <div class="vcol">
          <div class="pt-card pt-corner acc-blue pt-fill">
            <i class="c1"></i><i class="c2"></i>
            <div class="pt-card-title">静态合规校验<span class="t-sub">（调度安规 · 操作票规则）</span></div>
            <div class="pt-scroll pt-grow">
              <template v-if="phase === 2">
                <div v-for="(r, i) in res.rules.slice(0, staticN)" :key="r.name" class="rule-item fade-in" :class="{ warn: !r.ok }" :style="{ animationDelay: i * 0.12 + 's' }">
                  <el-icon class="rule-ico" :class="r.ok ? 'r-ok' : 'r-warn'"><component :is="r.ok ? CircleCheckFilled : WarningFilled" /></el-icon>
                  <span class="rule-name">{{ r.name }}</span>
                  <span class="rule-desc">{{ r.desc }}</span>
                </div>
              </template>
              <div v-else class="ph">
                等待开始校核<br>静态规则将逐条自动校验（断路器/刀闸操作顺序、断面核校等 {{ res.rules.length || 6 }} 条规则）
              </div>
            </div>
          </div>
          <div class="concl fade-in" v-if="phase === 2" :class="res.verdict === 'pass' ? 'concl-ok' : (res.verdict === 'fail' ? 'concl-fail' : '')">
            <el-icon :class="res.verdict === 'pass' ? 'r-ok' : 'r-warn'" style="font-size:22px"><component :is="res.verdict === 'pass' ? CircleCheckFilled : WarningFilled" /></el-icon>
            <b>{{ verdictText }}</b>
            <span>{{ res.concl }}</span>
          </div>
        </div>

        <div class="pt-card pt-corner acc-cyan pt-fill sim-table">
          <i class="c1"></i><i class="c2"></i>
          <div class="pt-card-title">逐步骤潮流仿真<span class="t-sub">（{{ res.sim.length }} 步 · 点击行首箭头展开电气量明细）</span></div>
          <template v-if="phase === 2">
            <el-table :data="res.sim.slice(0, simN)" size="small" height="100%" :row-class-name="rowCls" class="fade-in tbl-grow">
              <el-table-column type="expand">
                <template #default="s">
                  <div class="exp-box">
                    <div>
                      <h5>▍关键线路潮流</h5>
                      <table class="mini-t">
                        <tr><th>线路</th><th>MW</th><th>Mvar</th><th>负载率</th></tr>
                        <tr v-for="l in s.row.flows" :key="l.n">
                          <td>{{ l.n }}</td><td>{{ l.mw }}</td><td>{{ l.mvar }}</td>
                          <td :style="{ color: lrC(l.lr) }">{{ l.lr }}%</td>
                        </tr>
                      </table>
                    </div>
                    <div>
                      <h5>▍母线电压</h5>
                      <table class="mini-t">
                        <tr><th>母线</th><th>电压 pu</th><th>状态</th></tr>
                        <tr v-for="b in s.row.buses" :key="b.n">
                          <td>{{ b.n }}</td><td>{{ b.v }}</td>
                          <td :style="{ color: b.ok ? '#7dffc4' : '#ff8ba0' }">{{ b.ok ? '合格' : '越限' }}</td>
                        </tr>
                      </table>
                    </div>
                  </div>
                </template>
              </el-table-column>
              <el-table-column label="步骤" width="46" align="center">
                <template #default="s"><b class="step-no">{{ s.row.no }}</b></template>
              </el-table-column>
              <el-table-column prop="op" label="操作内容" min-width="215" />
              <el-table-column label="最大负载率设备" min-width="165">
                <template #default="s"><span :style="{ color: s.row.bad ? '#ff8ba0' : '#dcecff' }">{{ s.row.hot }}</span></template>
              </el-table-column>
              <el-table-column label="负载率" width="76" align="center">
                <template #default="s"><b class="mono" :style="{ color: lrC(s.row.lr) }">{{ s.row.lr }}%</b></template>
              </el-table-column>
              <el-table-column label="电压偏差" width="92" align="center">
                <template #default="s"><b class="mono" :style="{ color: s.row.bad ? '#ff8ba0' : '#7dffc4' }">{{ s.row.dv }}</b></template>
              </el-table-column>
              <el-table-column label="结果" width="70" align="center">
                <template #default="s">
                  <el-icon v-if="!s.row.bad" class="r-ok"><CircleCheckFilled /></el-icon>
                  <el-tooltip v-else :content="'发现 ' + issueCount(s.row) + ' 项越限'" placement="top">
                    <el-icon class="r-bad"><CircleCloseFilled /></el-icon>
                  </el-tooltip>
                </template>
              </el-table-column>
            </el-table>
          </template>
          <div v-else class="ph grow">
            逐步骤潮流仿真尚未开始<br>将按预案处置步骤逐步执行：潮流计算 → 负载率 / 电压越限检查 → 越限定位
          </div>
        </div>
      </div>

      <div class="pt-card pt-corner acc-green bottom-bar">
        <i class="c1"></i><i class="c2"></i>
        <template v-if="phase === 2">
          <el-icon style="color:#7dffc4"><PieChart /></el-icon>
          校核汇总：{{ summaryText }}
          <el-button size="small" type="primary" style="margin-left:auto;letter-spacing:2px" :disabled="!canGenerateReport"
            :title="canGenerateReport ? '' : '完成演示校核后可查看报告'"
            @click="toReport"><el-icon><Document /></el-icon>&nbsp;生成校验报告</el-button>
          <el-button size="small" style="letter-spacing:2px" @click="view = 'drill'"><el-icon><VideoPlay /></el-icon>&nbsp;进入推演视图</el-button>
        </template>
        <template v-else>
          <el-icon style="color:var(--pt-main)"><InfoFilled /></el-icon>
          <span>校核通过后可切换「推演视图」进行全流程演练；校核报告随版本归档</span>
        </template>
      </div>
    </template>

    <!-- ================= 推演视图 ================= -->
    <template v-else>
      <div class="main-row">
        <div class="pt-card pt-corner acc-blue pt-fill topo-card">
          <i class="c1"></i><i class="c2"></i>
          <div class="pt-card-title">定西电网 · {{ topoTitle }}<span v-if="sessionMode && sess && !replayOn" class="pv-live">pandapower 实算</span><span v-if="replayOn" class="pv-live" style="color:#9dffd8;border-color:rgba(0,255,157,.5);margin-left:6px">复 盘</span><em class="t-sub2">{{ step >= 0 ? snap.title : '等待演练开始' }}</em></div>
          <div class="topo-svg-box">
            <div class="alarm-banner" v-if="step >= 0 && snap.banner">{{ snap.banner }}</div>
            <div v-for="(f, fi) in step >= 0 ? (snap.floats || []) : []" :key="fi"
              class="flow-float" :class="f.cls" :style="{ left: f.left, top: f.top }">{{ f.text }}</div>

            <svg viewBox="0 0 900 470" preserveAspectRatio="xMidYMid meet">
              <g v-for="L in lines" :key="L.k" class="ln" :class="'st-' + lineState(L.k)">
                <path class="wire" :d="L.d" :stroke-width="L.w" />
                <text v-if="L.label" class="lname" :x="L.lx" :y="L.ly" text-anchor="middle">{{ L.label }}</text>
                <g v-if="lineState(L.k) === 'repair'" class="tag-repair">
                  <rect :x="L.mx - 16" :y="L.my - 22" width="32" height="16" rx="2" fill="rgba(255,211,74,.15)" stroke="#ffd34a" stroke-width="1.2" />
                  <text :x="L.mx" :y="L.my - 10" text-anchor="middle" font-size="10" fill="#ffe8a8" font-weight="bold">检修</text>
                </g>
                <text v-if="lineState(L.k) === 'energized' && flows[L.k]" :x="L.mx" :y="L.my + 14" text-anchor="middle" font-size="10.5" fill="#9dffd8" font-family="Consolas">{{ flows[L.k].mw + 'MW · ' + flows[L.k].lr + '%' }}</text>
              </g>
              <g v-for="N in nodes" :key="N.k" class="nd" :class="'st-' + nodeState(N.k)">
                <circle :cx="N.x" :cy="N.y" :r="N.r" fill="rgba(6,13,31,.85)" stroke-width="2.4" />
                <circle class="core" :cx="N.x" :cy="N.y" :r="N.r - 5" />
                <text class="nm" :x="N.x" :y="N.y + 4" text-anchor="middle">{{ N.name }}</text>
                <text class="vv" :x="N.x" :y="N.y + N.r + 14" text-anchor="middle">{{ N.v }}kV</text>
              </g>
            </svg>

            <div class="intro-mask" v-if="step < 0 && !(sessionMode && replayOn)">
              <el-icon style="font-size:44px;color:rgba(0,212,255,.55)"><VideoCamera /></el-icon>
              <div class="intro-t">{{ introTitle }}</div>
              <div class="intro-s">{{ sessionMode ? '服务端逐步实算 · 快照落库 · 支持历史复盘' : '本地演示快照 · 拓扑动态着色 · 不保存记录' }}</div>
              <button class="start-btn" @click="sessionMode && !replayOn ? startDrill() : next()" :disabled="sessBusy || !steps.length">
                {{ sessBusy ? '正在创建演练…' : startButtonText }}
              </button>
            </div>

            <div class="intro-mask sum-mask" v-if="showSum">
              <div class="sum-card">
                <div class="pt-card-title center">演 练 总 结</div>
                <div class="sum-row"><span>演练预案</span><b>{{ curPlan.name }} {{ curPlan.version }}</b></div>
                <div class="sum-row"><span>演练用时</span><b>{{ elapsed }} s</b></div>
                <div class="sum-row"><span>执行步骤</span><b>{{ (sessionMode && sess ? sess.path.length : steps.length) + ' / ' + steps.length }} 步</b></div>
                <div class="sum-row"><span>发现越限</span><b :style="{ color: sumView.ovr === '无越限' ? '#9dffd8' : '#ff8ba0' }">{{ sumView.ovr }}</b></div>
                <div class="sum-row"><span>处置正确性</span><b class="ok-b">{{ sumView.correct }}</b></div>
                <div class="sum-row"><span>演练结论</span><b :style="{ color: sumView.conclColor }">{{ sumView.concl }}</b></div>
                <div class="sum-btns">
                  <el-button size="small" style="flex:1" @click="showSum = false">回看推演</el-button>
                  <el-button size="small" type="warning" style="flex:1" @click="goRevise">转预案修订</el-button>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div class="right-col">
          <div class="pt-card pt-corner acc-cyan pt-fill steps-card">
            <i class="c1"></i><i class="c2"></i>
            <div class="pt-card-title">演练步骤（{{ steps.length }}）</div>
            <div class="pt-scroll pt-grow">
              <div v-for="(s, i) in steps" :key="i" class="dstep-item"
                :class="{ done: sess ? sess.snaps[i] && i !== step : i < step, cur: i === step, branch: s.br, lock: sessionMode && (!sess || !sess.snaps[i]) }"
                @click="onStepClick(i)">
                <span class="si-no" v-if="s.br">⑂</span>
                <span class="si-no" v-else>{{ i < step ? '✓' : i + 1 }}</span>
                <span class="si-tt">{{ s.title }}</span>
              </div>
            </div>
          </div>

          <div class="pt-card pt-corner acc-green ctrl-bar">
            <i class="c1"></i><i class="c2"></i>
            <el-button size="small" :disabled="step < 0 || sessBusy" @click="step--; showSum = false"><el-icon><Back /></el-icon>&nbsp;上一步</el-button>
            <el-button size="small" type="primary" :disabled="step >= steps.length - 1 || (sessionMode && (!sess || sess.finished)) || sessBusy" @click="next"><el-icon><Right /></el-icon>&nbsp;下一步</el-button>
            <el-button size="small" :type="playing ? 'warning' : 'success'" :disabled="sessBusy || (sessionMode && !sess)" @click="togglePlay">
              <el-icon><component :is="playing ? VideoPause : VideoPlay" /></el-icon>&nbsp;{{ playing ? '暂停' : '连续播放' }}
            </el-button>
            <el-button size="small" @click="resetDrill"><el-icon><RefreshLeft /></el-icon>&nbsp;重置</el-button>
            <template v-if="sessionMode">
              <el-select v-model="historySel" size="small" placeholder="复盘历史" style="width:170px"
                :disabled="!historyList.length || sessBusy" @change="onReplay">
                <el-option v-for="h in historyList" :key="h.id" :value="h.id" :label="h.label" />
              </el-select>
              <el-button v-if="replayOn" size="small" type="success" plain @click="exitReplay">退出复盘</el-button>
            </template>
            <el-radio-group v-model="speed" size="small" style="margin-left:auto">
              <el-radio-button label="0.5">0.5x</el-radio-button>
              <el-radio-button label="1">1x</el-radio-button>
              <el-radio-button label="2">2x</el-radio-button>
            </el-radio-group>
          </div>

          <div class="pt-card pt-corner acc-amber pt-fill desc-card">
            <i class="c1"></i><i class="c2"></i>
            <div class="pt-card-title nb">当前步骤说明</div>
            <div class="desc-body pt-scroll pt-grow">
              <template v-if="step >= 0"><b class="desc-no">{{ snap.no }} {{ snap.title }}</b><br>{{ snap.desc }}</template>
              <span v-else class="desc-tip">点击"{{ startButtonText }}"或任一步骤，推演拓扑将按快照着色切换，底部电气量同步刷新。</span>
            </div>
          </div>
        </div>
      </div>

      <div class="foot-row">
        <div class="pt-card pt-corner acc-cyan">
          <i class="c1"></i><i class="c2"></i>
          <div class="pt-card-title nb">关键线路潮流（快照）</div>
          <table class="mini-t">
            <tr><th>线路</th><th>MW</th><th>Mvar</th><th>负载率</th></tr>
            <tr v-for="fk in shownFlows" :key="fk">
              <td>{{ flowNames[fk] }}</td>
              <td><span class="num-flash" :key="'m' + step">{{ flows[fk] ? flows[fk].mw : '—' }}</span></td>
              <td><span class="num-flash" :key="'q' + step">{{ flows[fk] ? flows[fk].mvar : '—' }}</span></td>
              <td><span :key="'l' + step" class="num-flash" :class="{ 'blink-red': flows[fk] && flows[fk].lr > 100 }"
                   :style="{ color: lrC(flows[fk] ? flows[fk].lr : 0), fontWeight: 'bold' }">{{ flows[fk] ? flows[fk].lr + '%' : '—' }}</span></td>
            </tr>
          </table>
        </div>
        <div class="pt-card pt-corner acc-green">
          <i class="c1"></i><i class="c2"></i>
          <div class="pt-card-title nb">母线电压（快照）</div>
          <table class="mini-t">
            <tr><th>母线</th><th>电压 pu</th><th>限值</th><th>状态</th></tr>
            <tr v-for="vk in shownVolts" :key="vk">
              <td>{{ busNames[vk] }}</td>
              <td><span class="num-flash" :key="'v' + step" :style="{ color: volts[vk] && volts[vk] < 0.95 ? '#ffd34a' : '#dcecff', fontWeight: 'bold' }">{{ volts[vk] || '—' }}</span></td>
              <td>0.95 ~ 1.05</td>
              <td :style="{ color: volts[vk] ? (volts[vk] < 0.95 ? '#ffe8a8' : '#7dffc4') : 'var(--pt-text2)' }">{{ volts[vk] ? (volts[vk] < 0.95 ? '越下限' : '合格') : '—' }}</td>
            </tr>
          </table>
        </div>
      </div>
    </template>
  </div>

  <div v-else class="pt-page">
    <div class="pt-card pt-fill load-fill">
      <span class="load-txt">{{ failed ? '预案验证数据加载失败' : '数据加载中…' }}</span>
      <el-button v-if="failed" size="small" @click="loadSummary">重新加载</el-button>
    </div>
  </div>
</template>

<!-- P9 预案验证（原型 plan-verify.html 移植：校核+推演双视图同源数据；主线 YJ-2026-0131） -->
<script setup>
import { Back, CircleCheckFilled, CircleCloseFilled, DataAnalysis, Document, InfoFilled, PieChart, RefreshLeft, Right, VideoCamera, VideoPause, VideoPlay, WarningFilled } from '@element-plus/icons-vue'
import { ElMessage } from 'element-plus'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { planVerifySummary } from '../../api/plan'
import { drillStart, drillNext, drillFinish, drillHistory, drillReplay } from '../../api/drill'
import { useUserStore } from '../../stores/user'

const route = useRoute()
const router = useRouter()
const userStore = useUserStore()
const MAIN_PLAN = 'YJ-2026-0131'
// 验收版：仿真模块仅展示交互界面，不调用 18003，也不阻断编制流程。
const SIMULATION_UI_ONLY = true

/* ---------- 主线校核数据（静态平移原型 RULES/SIM） ---------- */
const RULES = [
  { name: '强送电前开关状态确认', ok: true, desc: '第2步已与变电监控班确认 1114 漳大牵线开关分闸，满足强送电前置条件' },
  { name: '通知顺序合规校验', ok: true, desc: '处置步骤顺序正确：通知铁路方与运检单位在前、汇报省调及公司部室在后，与预案 1~5 步一致' },
  { name: '备自投状态校验', ok: true, desc: '检修期间大草滩牵引变 110kV 进线备自投已退出，与方式单一致，无装置误动风险' },
  { name: '保护投退一致性校验', ok: true, desc: '1114 漳大牵线距离Ⅰ/Ⅱ段、零序保护投入状态与保护配置库一致（牵引线重合闸按规定退出）' },
  { name: '调度术语规范校验', ok: true, desc: '操作术语符合调度规范用语（令 / 通知 / 确认 / 汇报）' },
  { name: '铁路侧转供兜底措施校验', ok: false, desc: '警示：强送电不成功后仅依赖铁路 27.5kV 接触网倒负荷（兰铁电调执行，地调不可控），建议补充与铁路方的联动时限约定' }
]
const F = (n, mw, mvar, lr) => ({ n, mw, mvar, lr })
const B = (n, v, ok) => ({ n, v, ok })
const SIM = [
  { no: '①', op: '检修方式断面确认（1116 停运 · 1114 单供）', hot: '1114 漳大牵线', lr: 78, dv: '+0.008 pu', bad: false,
    flows: [F('1114 漳大牵线', 48, 10, 41), F('1116 岷大牵线（检修）', 0, 0, 0), F('漳县变—渭源 110kV 线', 18, 4, 17)],
    buses: [B('漳县变 110kV Ⅱ母', '1.003', true), B('大草滩牵引变 27.5kV 母线', '0.998', true)] },
  { no: '②', op: '1114 漳大牵线故障 · 距离Ⅰ段动作两侧跳闸', hot: '—（故障态·基准计算）', lr: 0, dv: '—', bad: false,
    flows: [F('1114 漳大牵线（故障）', 0, 0, 0), F('漳县变—渭源 110kV 线', 18, 4, 17)],
    buses: [B('漳县变 110kV Ⅱ母', '0.997', true), B('大草滩牵引变 27.5kV 母线', '0.612', false)] },
  { no: '③', op: '大草滩牵引变全停 · 27.5kV 接触网失压（减供 48MW）', hot: '大草滩牵引变 27.5kV 母线', lr: 0, dv: '-1.000 pu', bad: true,
    flows: [F('1114 漳大牵线（故障）', 0, 0, 0), F('漳县变—渭源 110kV 线', 18, 4, 17)],
    buses: [B('大草滩牵引变 27.5kV 母线', '0.000', false), B('漳县变 110kV Ⅱ母', '1.004', true)] },
  { no: '④', op: '通知兰铁电调/运检中心/现场检查（预案 1~5 步合规推演）', hot: '—（无电气操作）', lr: 0, dv: '—', bad: false,
    flows: [F('1114 漳大牵线（故障）', 0, 0, 0)],
    buses: [B('大草滩牵引变 27.5kV 母线', '0.000', false)] },
  { no: '⑤', op: '令变电监控班：1114 漳大牵线强送电一次（预案第 6 步）', hot: '1114 漳大牵线（强送）', lr: 41, dv: '+0.006 pu', bad: false,
    flows: [F('1114 漳大牵线（强送中）', 48, 10, 41), F('1116 岷大牵线（检修）', 0, 0, 0)],
    buses: [B('大草滩牵引变 27.5kV 母线', '0.971', true)] },
  { no: '⑥', op: '分支A：强送电成功 · 恢复大草滩牵引变供电', hot: '1114 漳大牵线', lr: 41, dv: '+0.005 pu', bad: false,
    flows: [F('1114 漳大牵线', 48, 10, 41), F('漳县变—渭源 110kV 线', 18, 4, 17)],
    buses: [B('大草滩牵引变 27.5kV 母线', '0.997', true), B('漳县变 110kV Ⅱ母', '1.002', true)] },
  { no: '⑦', op: '分支B：强送电不成功 · 全停持续（铁路中断风险）', hot: '大草滩牵引变 27.5kV 母线', lr: 0, dv: '-1.000 pu', bad: true,
    flows: [F('1114 漳大牵线（强送失败）', 0, 0, 0), F('漳县变—渭源 110kV 线', 18, 4, 17)],
    buses: [B('大草滩牵引变 27.5kV 母线', '0.000', false), B('漳县变 110kV Ⅱ母', '1.004', true)] },
  { no: '⑧', op: '通知兰铁电调：27.5kV 接触网倒负荷（铁路侧执行）', hot: '铁路接触网（邻段牵引变）', lr: 74, dv: '—', bad: false,
    flows: [F('铁路 27.5kV 接触网（倒负荷）', 48, 10, 74), F('1114 漳大牵线（待修）', 0, 0, 0)],
    buses: [B('邻段牵引变 27.5kV 母线', '0.984', true)] },
  { no: '⑨', op: '1116 竣工送电 · 恢复正常方式（1114 转冷备 · 备自投恢复投入）', hot: '1116 岷大牵线', lr: 41, dv: '+0.007 pu', bad: false,
    flows: [F('1116 岷大牵线', 48, 10, 41), F('1114 漳大牵线（冷备用）', 0, 0, 0)],
    buses: [B('大草滩牵引变 27.5kV 母线', '0.998', true), B('岷县变 110kV 母线', '1.005', true)] }
]

/* ---------- 推演图元与主线 9 步快照（静态平移） ---------- */
const NODES = [
  { k: 'dingxi', name: '岷县变', v: 330, x: 175, y: 132, r: 26 },
  { k: 'lintao', name: '定西变', v: 330, x: 150, y: 372, r: 24 },
  { k: 'weiyuan', name: '渭源变', v: 110, x: 415, y: 96, r: 20 },
  { k: 'longxi', name: '漳县变', v: 110, x: 400, y: 330, r: 24 },
  { k: 'tongwei', name: '大草滩', v: 110, x: 715, y: 230, r: 25 }
]
const LINES = [
  { k: 'dx_lx1', d: 'M 168 158 Q 138 250 154 348', w: 2.6, label: '330kV 定岷线', lx: 196, ly: 255, mx: 152, my: 252 },
  { k: 'lx_wy', d: 'M 400 306 L 412 118', w: 1.8, label: '110kV 漳渭线', lx: 452, ly: 212, mx: 406, my: 212 },
  { k: 'lt2', d: 'M 199 143 Q 470 128 690 218', w: 2.6, label: '1116 岷大牵线', lx: 430, ly: 118, mx: 430, my: 146 },
  { k: 'lt1', d: 'M 425 316 Q 580 310 686 248', w: 3, label: '1114 漳大牵线', lx: 575, ly: 306, mx: 560, my: 288 },
  { k: 'at', d: 'M 744 230 L 862 230', w: 2.4, label: '27.5kV 接触网（铁路）', lx: 803, ly: 210, mx: 803, my: 230 }
]
const FLOW_KEYS = ['lt1', 'lt2', 'at', 'lx_wy', 'dx_lx1']
const FLOW_NAMES = { lt1: '1114 漳大牵线（漳县→大草滩）', lt2: '1116 岷大牵线（岷县→大草滩）', at: '27.5kV 接触网（铁路侧）', lx_wy: '110kV 漳渭线', dx_lx1: '330kV 定岷线' }
const BUS_KEYS = ['tw110', 'tw35', 'lx110', 'my35']
const BUS_NAMES = { tw110: '大草滩牵引变 27.5kV 母线', tw35: '大草滩牵引变 110kV 进线', lx110: '漳县变 110kV Ⅱ母', my35: '岷县变 110kV 母线' }

const FL = (lt1, lt2, at, lxwy, dxlx1) => ({ lt1, lt2, at, lx_wy: lxwy, dx_lx1: dxlx1 })
const VT = (tw110, tw35, lx110, my35) => ({ tw110, tw35, lx110, my35 })
const MAIN_STEPS = [
  { no: '①', title: '检修方式确认（1116 停运 · 1114 单供）',
    desc: '#2026-0901 检修票执行：1116 岷大牵线停电检修（09-01~09-04），1114 漳大牵线冷备用转运行、单电源供大草滩牵引变（48MW · 负载率 41%），进线备自投退出。',
    nodes: {}, lines: { lt2: 'repair' },
    floats: [{ cls: 'ff-warn', text: '1116 岷大牵线停电检修 · 1114 漳大牵线单电源 · 备自投退出', left: '22%', top: '14%' }],
    flows: FL({ mw: 48, mvar: 10, lr: 41 }, { mw: 0, mvar: 0, lr: 0 }, { mw: 48, mvar: 10, lr: 74 }, { mw: 18, mvar: 4, lr: 17 }, { mw: 168, mvar: 40, lr: 46 }),
    volts: VT('0.998', '1.003', '1.003', '1.005') },
  { no: '②', title: '1114 漳大牵线故障 · 距离Ⅰ段动作两侧跳闸',
    desc: '110kV 1114 漳大牵线故障跳闸（预想故障 F-2026-0131），距离Ⅰ段保护动作、两侧断路器跳闸（牵引线重合闸按规定退出）。地调与变电监控班确认开关分闸（预案第 2 步）。',
    nodes: { tongwei: 'warn' }, lines: { lt2: 'repair', lt1: 'fault' },
    floats: [{ cls: 'ff-bad', text: '1114 漳大牵线故障跳闸 · 距离Ⅰ段动作 · 两侧分闸', left: '30%', top: '16%' }],
    flows: FL({ mw: 0, mvar: 0, lr: 0 }, { mw: 0, mvar: 0, lr: 0 }, { mw: 0, mvar: 0, lr: 0 }, { mw: 18, mvar: 4, lr: 17 }, { mw: 168, mvar: 40, lr: 46 }),
    volts: VT('0.612', '0.640', '0.997', '1.004') },
  { no: '③', title: '大草滩牵引变全停 · 27.5kV 接触网失压',
    desc: '1114 漳大牵线无法供电（检修期间无备用通道、备自投已退出），大草滩牵引变全停、27.5kV 接触网失压，减供负荷 48MW，铁路行车中断风险——事件等级六级电网事件。',
    nodes: { tongwei: 'dead' }, lines: { lt2: 'repair', lt1: 'outage', at: 'dead' },
    banner: '全停告警：大草滩牵引变全停 · 27.5kV 接触网失压 · 减供 48MW · 铁路行车中断风险',
    flows: FL({ mw: 0, mvar: 0, lr: 0 }, { mw: 0, mvar: 0, lr: 0 }, { mw: 0, mvar: 0, lr: 0 }, { mw: 18, mvar: 4, lr: 17 }, { mw: 168, mvar: 40, lr: 46 }),
    volts: VT('0.000', '0.000', '1.004', '1.004') },
  { no: '④', title: '通知联动（预案第 1~5 步）',
    desc: '地调立即通知兰铁电调、兰渝铁调、输电运检中心启动相关事故预案并汇报省调及公司相关部室（第1步）；通知兰铁电调兰渝铁调"1114 失压、准备强送"（第3步）；通知输电运检中心事故巡线（第4步）；通知岷县运维班现场检查漳县变 1114 间隔一、二次设备（第5步）。',
    nodes: { tongwei: 'dead' }, lines: { lt2: 'repair', lt1: 'outage', at: 'dead' },
    floats: [{ cls: 'ff-warn', text: '已通知：兰铁电调/兰渝铁调 · 输电运检中心（巡线）· 岷县运维班（现场检查）', left: '18%', top: '12%' }],
    flows: FL({ mw: 0, mvar: 0, lr: 0 }, { mw: 0, mvar: 0, lr: 0 }, { mw: 0, mvar: 0, lr: 0 }, { mw: 18, mvar: 4, lr: 17 }, { mw: 168, mvar: 40, lr: 46 }),
    volts: VT('0.000', '0.000', '1.004', '1.004') },
  { no: '⑤', title: '令变电监控班：1114 漳大牵线强送电一次（第 6 步）',
    desc: '地调令变电监控班对 110kV 漳县变 1114 漳大牵线强送电一次。强送结果为分支推演分叉点：第⑥步推演"强送成功"、第⑦步推演"强送不成功"，可分别点击查看两种结局。',
    nodes: { tongwei: 'dead' }, lines: { lt2: 'repair', lt1: 'fault', at: 'dead' },
    floats: [{ cls: 'ff-warn', text: '强送电执行中… → 下方第⑥/⑦步为分支推演（点击切换结局）', left: '24%', top: '10%' }],
    flows: FL({ mw: 0, mvar: 0, lr: 0 }, { mw: 0, mvar: 0, lr: 0 }, { mw: 0, mvar: 0, lr: 0 }, { mw: 18, mvar: 4, lr: 17 }, { mw: 168, mvar: 40, lr: 46 }),
    volts: VT('0.000', '0.000', '1.004', '1.004') },
  { no: '⑥', title: '分支A：强送电成功 · 恢复供电', br: true,
    desc: '强送电成功（预案第 7 步）：1114 漳大牵线恢复送电，大草滩牵引变恢复供电，27.5kV 接触网恢复带电。地调通知输电运检中心、兰铁电调兰渝铁调"强送电成功"，电网侧处置结束。',
    nodes: {}, lines: { lt2: 'repair', lt1: 'energized', at: 'energized' },
    floats: [{ cls: 'ff-ok', text: '强送电成功 · 大草滩牵引变恢复供电（48MW · 负载率 41%）', left: '28%', top: '14%' }],
    flows: FL({ mw: 48, mvar: 10, lr: 41 }, { mw: 0, mvar: 0, lr: 0 }, { mw: 48, mvar: 10, lr: 74 }, { mw: 18, mvar: 4, lr: 17 }, { mw: 168, mvar: 40, lr: 46 }),
    volts: VT('0.997', '1.002', '1.002', '1.005') },
  { no: '⑦', title: '分支B：强送电不成功 · 全停持续', br: true,
    desc: '强送电不成功（预案第 8 步，永久性故障再跳闸）：大草滩牵引变全停持续、27.5kV 接触网失压，减供 48MW。地调通知输电运检中心"强送不成功"，并通知兰铁电调兰渝铁调通过铁路 27.5kV 接触网将负荷倒至其他牵引变。',
    nodes: { tongwei: 'dead' }, lines: { lt2: 'repair', lt1: 'fault', at: 'dead' },
    banner: '全停持续：强送电不成功 · 大草滩牵引变全停 · 减供 48MW · 转铁路侧接触网倒负荷',
    flows: FL({ mw: 0, mvar: 0, lr: 0 }, { mw: 0, mvar: 0, lr: 0 }, { mw: 0, mvar: 0, lr: 0 }, { mw: 18, mvar: 4, lr: 17 }, { mw: 168, mvar: 40, lr: 46 }),
    volts: VT('0.000', '0.000', '1.004', '1.004') },
  { no: '⑧', title: '铁路侧倒负荷（分支B后续 · 第 8①步）',
    desc: '兰铁电调兰渝铁调执行：通过铁路 27.5kV 接触网（越区供电）将大草滩牵引变负荷倒至其他牵引变（邻段代供 48MW · 负载率 74%）。大草滩本站维持全停待修，铁路牵引供电由邻段牵引变承担。',
    nodes: { tongwei: 'dead' }, lines: { lt2: 'repair', lt1: 'outage', at: 'energized' },
    floats: [{ cls: 'ff-ok', text: '兰铁电调执行：27.5kV 接触网越区供电 · 负荷倒至邻段牵引变（铁路侧执行 · 地调不可控）', left: '12%', top: '8%' }],
    flows: FL({ mw: 0, mvar: 0, lr: 0 }, { mw: 0, mvar: 0, lr: 0 }, { mw: 48, mvar: 10, lr: 74 }, { mw: 18, mvar: 4, lr: 17 }, { mw: 168, mvar: 40, lr: 46 }),
    volts: VT('0.000', '0.000', '1.004', '1.004') },
  { no: '⑨', title: '恢复正常供电方式（第 9 步）',
    desc: '待 1114 漳大牵线消缺送电或 1116 岷大牵线竣工送电（9月4日后）后，恢复大草滩牵引变正常供电方式：1116 运行（48MW · 负载率 41%）、1114 转冷备用、110kV 进线备自投恢复投入。演练结束。',
    nodes: {}, lines: { lt2: 'energized', lt1: 'off', at: 'energized' },
    floats: [{ cls: 'ff-ok', text: '恢复正常方式：1116 运行 · 1114 冷备用 · 备自投恢复投入', left: '26%', top: '10%' }],
    flows: FL({ mw: 0, mvar: 0, lr: 0 }, { mw: 48, mvar: 10, lr: 41 }, { mw: 48, mvar: 10, lr: 74 }, { mw: 18, mvar: 4, lr: 17 }, { mw: 170, mvar: 41, lr: 46 }),
    volts: VT('0.998', '1.003', '1.003', '1.005') }
]

const V_TEXT = { cond: '有条件通过', pass: '全部通过', fail: '未通过' }

const d = ref(null)
const failed = ref(false)
const view = ref('verify')
const planNo = ref(MAIN_PLAN)
const planSelectRef = ref(null)
const planSelectOpen = ref(false)
const planSelectPressOpen = ref(false)
const phase = ref(0)
const staticN = ref(0)
const simN = ref(0)
const verifyMode = ref('demo')
const verifyLoading = ref(false)
const verifyError = ref('')
const step = ref(-1)
const showSum = ref(false)
const playing = ref(false)
const speed = ref('1')
const t0 = ref(0)
const elapsed = ref(0)
const touched = ref([])
let timer = null
let tick = null
let ruleTimer = null
let simTimer = null
let autoRunTimer = null
let disposed = false
let verifyRequestToken = 0
const memo = {}
const drillMemo = {}

/* ---------- 演练会话态（主线真算；非主线仍走本地 buildDrill） ---------- */
const realVerifyPlans = computed(() => d.value?.capabilities?.realVerifyPlans || [MAIN_PLAN])
const realDrillPlans = computed(() => d.value?.capabilities?.realDrillPlans || [MAIN_PLAN])
const requiresRealVerify = computed(() => !SIMULATION_UI_ONLY && realVerifyPlans.value.includes(planNo.value))
const sessionMode = computed(() => !SIMULATION_UI_ONLY && realDrillPlans.value.includes(planNo.value))
const sess = ref(null)          // { id, titles, snaps:{idx:snap}, path:[idx], finished, summary }
const sessBusy = ref(false)
const sessError = ref('')
const historyList = ref([])
const historySel = ref('')
const replayOn = ref(false)

const curPlan = computed(() => (d.value ? d.value.plans.filter(p => p.no === planNo.value)[0] || d.value.plans[0] : null))
const userLabel = computed(() => userStore.realName || userStore.username || '当前用户')

function shortDev(name) {
  return name.replace(/故障处置预案$/, '').replace(/处置预案$/, '').replace(/专项预案$/, '').replace(/预案$/, '')
}
function shortLbl(dev) {
  return dev.replace(/^[0-9]+kV\s*/, '').replace(/接地故障|跳闸|故障|处置|保电/g, '').replace(/\s+/g, '').slice(0, 8) || '故障设备'
}
function stationsIn(name) {
  const st = {}
  ;(d.value.stations || []).forEach(s => { st[s.id] = s })
  const ss = (d.value.stations || []).filter(s => {
    if (name.indexOf(s.name) !== -1) return true
    const base = s.name.replace(/变$/, '')
    return base.length >= 2 && name.indexOf(base) !== -1
  })
  if (ss.length === 1) {
    const one = ss[0]
    for (const l of d.value.lines || []) {
      const oid = l.from === one.id ? l.to : (l.to === one.id ? l.from : null)
      if (!oid) continue
      const o = st[oid]
      if (o) { ss.push(o) }
      break
    }
  }
  if (!ss.length && d.value.stations.length > 4) ss.push(d.value.stations[4])
  return ss
}

function buildResult(p) {
  if (p.no === 'YJ-2026-0131') {
    return { verdict: 'cond', rules: RULES, sim: SIM,
      concl: '仿真 9 步推演完成：分支A（强送成功）恢复供电无越限；分支B（第⑦步强送不成功）大草滩牵引变全停持续、减供 48MW，兜底措施依赖铁路侧接触网倒负荷（地调不可控），建议与兰铁电调明确联动时限并复核后发布' }
  }
  const fail = !!p.fail
  const dev = shortDev(p.name)
  const st = stationsIn(p.name)
  const hi = st[0].voltage === 35 ? '35kV' : '110kV'
  const b1 = st[0].name + ' ' + hi + ' Ⅰ母'
  const b2 = st[st.length - 1].name + ' 35kV Ⅰ母'
  const rules = [
    { name: '断路器与刀闸操作顺序', ok: true, desc: '全部操作符合"先断断路器、后拉刀闸"顺序约束' },
    { name: '转供前断面负载率核校', ok: !fail, desc: fail ? '警示：' + dev + ' 转供断面负载率 92%，备用裕度不足（8%）' : '转供断面最大负载率 82%，裕度充足' },
    { name: '检修挂牌位置校验', ok: true, desc: '挂牌位置与检修计划 / 操作票一致' },
    { name: '保护投退一致性校验', ok: true, desc: '处置步骤涉及保护投退与保护配置库一致' },
    { name: '调度术语规范校验', ok: true, desc: '操作术语符合调度规范用语（令 / 通知 / 确认 / 汇报）' },
    { name: '安规线路巡视要求校验', ok: !fail, desc: fail ? '警示：强送电前事故巡线步骤不完整（缺故障线路全线巡视）' : '强送电前事故巡线步骤完整' }
  ]
  const sim = [
    { no: '①', op: '正常运行监视（' + p.mode + '）', hot: dev, lr: 66, dv: '+0.009 pu', bad: false,
      flows: [F(dev, 41, 9, 66), F('定西—陇西 330kV Ⅰ线', 279, 59, 69)], buses: [B(b1, '1.003', true), B(b2, '0.997', true)] },
    { no: '②', op: dev + ' 故障·保护动作跳闸', hot: '—（故障态·基准计算）', lr: 0, dv: '—', bad: false,
      flows: [F(dev + '（故障）', 0, 0, 0), F('定西—陇西 330kV Ⅰ线', 281, 60, 70)], buses: [B(b1, '0.988', true), B(b2, '0.981', true)] },
    { no: '③', op: '拉开两侧刀闸·故障隔离', hot: '定西—陇西 330kV Ⅰ线', lr: 72, dv: '-0.012 pu', bad: false,
      flows: [F('定西—陇西 330kV Ⅰ线', 284, 61, 72), F(dev + '（隔离）', 0, 0, 0)], buses: [B(b1, '0.991', true), B(b2, '0.984', true)] },
    { no: '④', op: '负荷转供·' + st[st.length - 1].name + '片区倒由联络线供电', hot: dev, lr: fail ? 92 : 84, dv: fail ? '-0.031 pu' : '-0.018 pu', bad: false,
      flows: [F(dev, fail ? 21 : 19, 5, fail ? 92 : 84), F('定西—陇西 330kV Ⅰ线', 286, 62, 71)], buses: [B(b1, fail ? '0.964' : '0.992', true), B(b2, fail ? '0.961' : '0.989', true)] },
    { no: '⑤', op: fail ? '转供断面核校·越限' : '方式调整后潮流核校', hot: dev, lr: fail ? 112 : 81, dv: fail ? '-0.061 pu' : '-0.015 pu', bad: fail,
      flows: [F(dev, fail ? 24 : 17, fail ? 6 : 4, fail ? 112 : 81), F('定西—陇西 330kV Ⅰ线', 290, 64, 72)], buses: [B(b1, fail ? '0.937' : '0.994', !fail), B(b2, fail ? '0.944' : '0.991', !fail)] },
    { no: '⑥', op: '恢复正常方式·故障设备转检修', hot: '定西—陇西 330kV Ⅰ线', lr: 68, dv: '+0.007 pu', bad: false,
      flows: [F('定西—陇西 330kV Ⅰ线', 277, 59, 68), F(dev + '（检修）', 0, 0, 0)], buses: [B(b1, '1.001', true), B(b2, '0.995', true)] }
  ]
  return {
    verdict: fail ? 'fail' : 'pass', rules, sim,
    concl: fail
      ? '仿真 6 步中第⑤步越限 2 项（' + dev + ' 负载率 112% · ' + b2 + ' 电压 0.937pu），退回修订转供策略后重新校核'
      : '仿真 6 步全部通过：最大负载率 88%、最低母线电压 0.981pu，潮流全部收敛，建议提交审批发布'
  }
}

function buildDrill(p) {
  if (p.no === 'YJ-2026-0131') {
    return { steps: MAIN_STEPS, topoTitle: '大草滩牵引变供电片区态势推演',
      introTitle: '1116 岷大牵线检修期间 1114 漳大牵线故障跳闸 · 全流程演练推演',
      nodes: NODES, lines: LINES, flowNames: FLOW_NAMES, busNames: BUS_NAMES,
      sumInfo: { ovr: '第③/⑦步全停失压（减供 48MW）', correct: '通知 · 确认 · 强送步骤符合规程与预案 1~6 步', concl: '有条件通过：强送失败分支依赖铁路侧接触网倒负荷，建议与兰铁电调明确联动时限', conclColor: '#ffe8a8' } }
  }
  const fail = !!p.fail
  const dev = shortDev(p.name)
  const lbl = shortLbl(dev)
  const st = stationsIn(p.name)
  const st0 = st[0]
  const stL = st[st.length - 1]
  const banner = '越限告警：' + dev + '（转供断面）负载率 112% > 100% · ' + stL.name + ' 35kV 母线电压 0.937pu < 0.95'
  const steps = [
    { no: '①', title: '正常运行监视（' + p.mode + '）',
      desc: '电网按「' + p.mode + '」运行：' + lbl + ' 潮流 ' + (fail ? 41 : 38) + 'MW（负载率 ' + (fail ? 66 : 64) + '%），各母线电压合格，备用电源自动投入装置按要求投入。',
      nodes: {}, lines: {},
      floats: [{ cls: 'ff-bad', text: dev + ' 短路故障（预演注入）· 保护Ⅰ段动作', left: '31%', top: '18%' }],
      flows: FL({ mw: fail ? 41 : 38, mvar: 9, lr: fail ? 66 : 64 }, { mw: 38, mvar: 8, lr: 52 }, { mw: 0, mvar: 0, lr: 0 }, { mw: 0, mvar: 0, lr: 0 }, { mw: 279, mvar: 59, lr: 69 }),
      volts: VT('1.003', '0.997', '1.002', '0.996') },
    { no: '②', title: lbl + ' 故障 · 两侧跳闸',
      desc: dev + ' 发生故障，保护动作两侧断路器跳闸，' + stL.name + ' 片区负荷经备自投倒至联络线，' + stL.name + ' 母线电压短时跌落后恢复。',
      nodes: { tongwei: 'warn' }, lines: { lt1: 'fault' },
      floats: [{ cls: 'ff-warn', text: '两侧断路器跳闸 · 重合闸动作不成功', left: '38%', top: '14%' }],
      flows: FL({ mw: 0, mvar: 0, lr: 0 }, { mw: 46, mvar: 9, lr: 63 }, { mw: 0, mvar: 0, lr: 0 }, { mw: 0, mvar: 0, lr: 0 }, { mw: 281, mvar: 60, lr: 70 }),
      volts: VT('0.988', '0.981', '0.998', '0.984') },
    { no: '③', title: '故障隔离 · 挂检修牌',
      desc: '确认 ' + lbl + ' 两侧开关分闸后，拉开两侧线路刀闸，故障设备转检修态并挂"禁止合闸"警示牌，' + stL.name + ' 片区暂由联络线供电。',
      nodes: {}, lines: { lt1: 'repair' },
      floats: [{ cls: 'ff-warn', text: '故障设备转检修 · 挂"禁止合闸"警示牌', left: '36%', top: '12%' }],
      flows: FL({ mw: 0, mvar: 0, lr: 0 }, { mw: 46, mvar: 9, lr: 63 }, { mw: 0, mvar: 0, lr: 0 }, { mw: 0, mvar: 0, lr: 0 }, { mw: 284, mvar: 61, lr: 72 }),
      volts: VT('0.991', '0.984', '0.999', '0.988') },
    { no: '④', title: '负荷转供 · ' + stL.name + '片区倒由联络线供电',
      desc: '按预案执行负荷转供：合母联开关，' + stL.name + ' 片区负荷倒由联络线与转供线供电，转供断面负载率 ' + (fail ? '92%（裕度偏紧）' : '84%，裕度充足') + '。',
      nodes: {}, lines: { lt1: 'repair' },
      floats: [{ cls: 'ff-warn', text: '合母联 · ' + stL.name + '片区倒由联络线/转供线供电', left: '36%', top: '12%' }],
      flows: FL({ mw: 0, mvar: 0, lr: 0 }, { mw: 60, mvar: 13, lr: 70 }, { mw: fail ? 21 : 19, mvar: 5, lr: fail ? 92 : 84 }, { mw: 0, mvar: 0, lr: 0 }, { mw: 286, mvar: 62, lr: 71 }),
      volts: VT(fail ? '0.964' : '0.992', fail ? '0.961' : '0.989', '0.996', fail ? '0.958' : '0.986') },
    { no: '⑤', title: fail ? '转供断面核校 · 越限' : '方式调整后潮流核校',
      desc: fail
        ? '转供断面核校发现越限：转供线负载率升至 112%（>100%），' + stL.name + ' 35kV 母线电压降至 0.937pu（<0.95 越下限），触发越限告警——预案该步骤需修订。'
        : '方式调整后潮流核校：转供断面负载率 81%，各母线电压合格，潮流全部收敛，处置步骤有效。',
      nodes: fail ? { tongwei: 'warn' } : {}, lines: { lt1: 'repair' },
      floats: fail
        ? [{ cls: 'ff-bad', text: '转供断面越限：负载率 112% · 电压 0.937pu', left: '33%', top: '12%' }]
        : [{ cls: 'ff-ok', text: '方式调整完成 · 潮流电压核校合格', left: '33%', top: '12%' }],
      banner: fail ? banner : null,
      flows: FL({ mw: 0, mvar: 0, lr: 0 }, { mw: 64, mvar: 14, lr: 72 }, { mw: fail ? 24 : 17, mvar: fail ? 6 : 4, lr: fail ? 112 : 81 }, { mw: 0, mvar: 0, lr: 0 }, { mw: 290, mvar: 64, lr: 72 }),
      volts: VT(fail ? '0.937' : '0.994', fail ? '0.944' : '0.991', '0.997', fail ? '0.941' : '0.992') },
    { no: '⑥', title: '恢复正常方式 · 故障设备转检修',
      desc: '故障处置完毕，' + lbl + ' 转检修（等待消缺），' + stL.name + ' 片区恢复分列供电方式，全网潮流、电压恢复正常。',
      nodes: {}, lines: { lt1: 'repair' },
      floats: [{ cls: 'ff-ok', text: '处置完毕 · 恢复正常方式', left: '33%', top: '12%' }],
      flows: FL({ mw: 0, mvar: 0, lr: 0 }, { mw: 42, mvar: 9, lr: 58 }, { mw: 15, mvar: 3, lr: 74 }, { mw: 9, mvar: 2, lr: 41 }, { mw: 277, mvar: 59, lr: 68 }),
      volts: VT('0.996', '0.995', '1.000', '0.992') }
  ]
  return {
    steps, topoTitle: stL.name + '片区态势推演', introTitle: dev + ' · 全流程演练推演',
    nodes: NODES.map(n => {
      if (n.k === 'longxi') return { ...n, name: st0.name, v: st0.voltage }
      if (n.k === 'tongwei') return { ...n, name: stL.name, v: stL.voltage }
      return n
    }),
    lines: LINES.map(l => {
      if (l.k === 'lt1') return { ...l, label: lbl }
      if (l.k === 'lt2') return { ...l, label: '联络线' }
      if (l.k === 'at') return { ...l, label: '转供线' }
      if (l.k === 'lx_wy') return { ...l, label: '35kV 联络' }
      return l
    }),
    flowNames: { dx_lx1: FLOW_NAMES.dx_lx1, lt2: '联络线', at: '转供线', lt1: dev, lx_wy: '35kV 联络线' },
    busNames: { tw110: stL.name + ' ' + stL.voltage + 'kV 母线', tw35: stL.name + ' 35kV 母线', lx110: st0.name + ' ' + st0.voltage + 'kV Ⅰ母', my35: stL.name + '片区 35kV 末端母线' },
    sumInfo: fail
      ? { ovr: '1 步 2 项（转供线 112% · 0.937pu）', correct: '隔离 · 转供步骤执行规范（转供断面越限）', concl: '建议修订：转供策略改为分列供电并限负荷', conclColor: '#ff8ba0' }
      : { ovr: '无越限', correct: '隔离 · 转供步骤符合规程', concl: '步骤有效 · 建议按流程归档备查', conclColor: '#9dffd8' }
  }
}

const apiRes = ref(null)
const EMPTY_RESULT = { verdict: '', rules: [], sim: [], concl: '' }

const res = computed(() => {
  if (requiresRealVerify.value) {
    return apiRes.value && !apiRes.value.fallback ? apiRes.value : EMPTY_RESULT
  }
  if (!curPlan.value) return EMPTY_RESULT
  if (!memo[planNo.value]) memo[planNo.value] = buildResult(curPlan.value)
  return memo[planNo.value]
})

function friendlyError(error, fallback) {
  const message = String(error?.message || '')
  if (/Connection refused|I\/O error on POST|18003|仿真服务.*调用失败/i.test(message)) {
    return '仿真服务未连接，请启动仿真服务后重试'
  }
  if (/timeout|超时/i.test(message)) return '仿真计算超时，请稍后重试'
  return message && message.length <= 120 ? message : fallback
}

async function loadRun() {
  if (disposed) return false
  const token = ++verifyRequestToken
  clearRunTimers()
  apiRes.value = null
  verifyError.value = ''
  verifyLoading.value = false
  phase.value = 0
  staticN.value = 0
  simN.value = 0
  verifyMode.value = 'demo'
  return token > 0
}
const verdictText = computed(() => V_TEXT[res.value.verdict] || '待确认')
const verifyModeLabel = computed(() => '仿真界面演示')
const verifyModeClass = computed(() => 'demo')
const verifyEngineLabel = computed(() => '交互演示数据')
const verifyStatusText = computed(() => {
  if (phase.value === 0) return '待演示'
  if (phase.value === 1) return '校核计算中…'
  return '演示完成 · ' + verdictText.value
})
const phaseCls = computed(() => {
  if (phase.value !== 2) return phase.value === 0 ? 'vs-wait' : 'vs-run'
  return res.value.verdict === 'pass' ? 'vs-ok' : (res.value.verdict === 'fail' ? 'vs-fail' : 'vs-done')
})
const runButtonText = computed(() => {
  if (phase.value === 1) return '潮流计算中'
  return phase.value === 2 ? '重新演示' : '开始演示'
})
const canGenerateReport = computed(() => phase.value === 2)
const summaryText = computed(() => {
  const r = res.value
  const warn = r.rules.filter(x => !x.ok).length
  const bad = r.sim.filter(x => x.bad).length
  const issues = issueTotal(r)
  return '静态规则 ' + (r.rules.length - warn) + ' 通过' + (warn ? ' / ' + warn + ' 警示' : '') +
    ' · 仿真 ' + r.sim.length + ' 步' + (bad ? ' / 越限 ' + bad + ' 步 ' + issues + ' 项' : ' / 无越限') +
    (verifyMode.value === 'real' ? ' · pandapower 潮流计算完成' : ' · 交互演示结果')
})

function issueCount(row) {
  const flowIssues = (row?.flows || []).filter(item => Number(item.lr || 0) > 100).length
  const busIssues = (row?.buses || []).filter(item => !item.ok).length
  return flowIssues + busIssues
}

function issueTotal(result) {
  return (result?.sim || []).reduce((sum, row) => sum + issueCount(row), 0)
}

const cur = computed(() => {
  if (!curPlan.value) return null
  if (!drillMemo[planNo.value]) drillMemo[planNo.value] = buildDrill(curPlan.value)
  return drillMemo[planNo.value]
})
const steps = computed(() => sessionMode.value && sess.value
  ? sess.value.titles
  : (cur.value ? cur.value.steps : []))
const nodes = computed(() => (cur.value ? cur.value.nodes : []))
const lines = computed(() => (cur.value ? cur.value.lines : []))
const flowNames = computed(() => (cur.value ? cur.value.flowNames : {}))
const busNames = computed(() => (cur.value ? cur.value.busNames : {}))
const topoTitle = computed(() => (cur.value ? cur.value.topoTitle : ''))
const introTitle = computed(() => (cur.value ? cur.value.introTitle : ''))
const startButtonText = computed(() => sessionMode.value
  ? (sessError.value ? '重试创建演练' : '开始演练')
  : '开始演示推演')
const sumView = computed(() => {
  if (sessionMode.value) {
    if (sess.value && sess.value.summary) return sess.value.summary
    return cur.value.sumInfo
  }
  const s = cur.value.sumInfo
  const s6 = steps.value[6]
  if (planNo.value !== 'YJ-2026-0131' || !s6 || !s6.br) return s
  const failB = touched.value.indexOf(7) >= 0
  const okB = touched.value.indexOf(6) >= 0
  const path = failB && okB ? '双分支均已推演' : (failB ? '推演路径：分支B（强送不成功 → 铁路倒负荷）' : '推演路径：分支A（强送成功 → 恢复供电）')
  const tip = failB
    ? '强送失败分支兜底依赖铁路侧接触网倒负荷（地调不可控），建议修订：与兰铁电调明确联动时限并复核'
    : '强送成功分支处置有效；建议同步推演分支B完善兜底措施后复核'
  return { ...s, concl: path + ' — ' + tip }
})
const snap = computed(() => {
  if (sessionMode.value) {
    return (sess.value && sess.value.snaps[step.value]) || { nodes: {}, lines: {}, flows: {}, volts: {} }
  }
  return step.value >= 0 ? steps.value[step.value] : { nodes: {}, lines: {}, flows: {}, volts: {} }
})
const flows = computed(() => snap.value.flows || {})
const volts = computed(() => snap.value.volts || {})
const shownFlows = FLOW_KEYS
const shownVolts = BUS_KEYS

function onStepChange(v) {
  if (v >= 0 && touched.value.indexOf(v) < 0) touched.value.push(v)
  if (v === steps.value.length - 1 && playing.value) stopPlay()
  if (v === steps.value.length - 1 && !sessionMode.value) showSum.value = true
  if (v >= 0 && t0.value === 0) t0.value = Date.now()
  if (v >= 0) elapsed.value = Math.round((Date.now() - t0.value) / 1000)
}
watch(step, onStepChange)
watch(view, nextView => {
  if (nextView === 'verify') {
    stopPlay()
  } else if (phase.value === 1) {
    clearRunTimers()
    phase.value = 0
    staticN.value = 0
    simN.value = 0
  }
})

async function loadSummary() {
  failed.value = false
  try {
    d.value = await planVerifySummary()
  } catch (e) {
    failed.value = true
    return false
  }
  if (!d.value?.plans?.length) {
    failed.value = true
    return false
  }
  const want = route.query.plan
  if (want && d.value.plans.some(p => p.no === want)) planNo.value = want
  if (route.query.view === 'drill') view.value = 'drill'
  await loadRun()
  const s = parseInt(route.query.step, 10)
  if (!isNaN(s) && s >= 0 && s < steps.value.length) { step.value = s; showSum.value = false }
  if (route.query.autorun && (!requiresRealVerify.value || verifyMode.value === 'real')) {
    autoRunTimer = setTimeout(run, 600)
  }
  await loadHistory()
  return true
}

onMounted(() => {
  disposed = false
  loadSummary()
})

onBeforeUnmount(() => {
  disposed = true
  stopPlay()
  clearRunTimers()
})

const lrC = v => (v > 100 ? '#ff4d5e' : (v >= 90 ? '#ffd34a' : (v >= 80 ? '#ffb84d' : (v ? '#00ff9d' : '#5c7ba6'))))
function stStyle(p) {
  const c = { 已发布: '0,255,157', 待审批: '255,211,74', 编制中: '143,168,201', 已归档: '107,122,144' }[p.status] || '0,212,255'
  return 'color:rgba(' + c + ',.95);border:1px solid rgba(' + c + ',.5);background:rgba(' + c + ',.1)'
}
function onPlanChange() {
  clearRunTimers()
  phase.value = 0; staticN.value = 0; simN.value = 0
  historyList.value = []
  resetDrill()
  loadRun()
  if (sessionMode.value) loadHistory()
}

function rememberPlanSelectOpen() {
  planSelectPressOpen.value = planSelectOpen.value
}
function closePlanSelectOnSurfaceClick(event) {
  if (!planSelectPressOpen.value) return
  planSelectPressOpen.value = false
  event.preventDefault()
  event.stopPropagation()
  planSelectRef.value?.blur()
}
function rowCls(o) { return o.row.bad ? 'row-bad' : '' }

function clearRunTimers() {
  clearInterval(ruleTimer); clearInterval(simTimer); clearTimeout(autoRunTimer)
  ruleTimer = null; simTimer = null; autoRunTimer = null
}

async function run() {
  if (phase.value === 1 || !curPlan.value) return
  if (requiresRealVerify.value && verifyMode.value !== 'real') {
    const ready = await loadRun()
    if (!ready) {
      phase.value = 0
      return
    }
  }
  const result = res.value
  if (!result.rules.length && !result.sim.length) {
    ElMessage.error('当前预案没有可执行的校核数据')
    return
  }
  clearRunTimers()
  phase.value = 1; staticN.value = 0; simN.value = 0
  const runPlan = planNo.value
  let i = 0
  ruleTimer = setInterval(() => {
    if (disposed || planNo.value !== runPlan) {
      clearRunTimers()
      return
    }
    staticN.value = ++i
    if (i >= result.rules.length) {
      clearInterval(ruleTimer)
      ruleTimer = null
      let j = 0
      simTimer = setInterval(() => {
        if (disposed || planNo.value !== runPlan) {
          clearRunTimers()
          return
        }
        simN.value = ++j
        if (j >= result.sim.length) {
          clearInterval(simTimer)
          simTimer = null
          phase.value = 2
          const v = result.verdict
          const demo = !requiresRealVerify.value
          if (!demo) {
            const msg = v === 'cond' ? '校核完成：有条件通过 — 第③/⑦步失压风险项，详见结论'
              : (v === 'fail' ? '校核完成：未通过 — 仿真存在失压/越限项，已生成修订建议，详见结论'
                : '校核完成：全部通过 — 静态规则与仿真步骤均无异常')
            ElMessage({ type: v === 'pass' ? 'success' : (v === 'fail' ? 'error' : 'warning'), message: msg })
          }
        }
      }, 380)
    }
  }, 340)
}

function toReport() {
  if (!canGenerateReport.value) {
    ElMessage.warning(requiresRealVerify.value ? '实算结果不可用，暂不能生成正式校验报告' : '演示结果不能生成正式校验报告')
    return
  }
  router.push({ path: '/report', query: { plan: planNo.value } })
}
const nodeState = k => (snap.value.nodes[k] || 'normal')
const lineState = k => (snap.value.lines[k] || 'energized')
function next() {
  if (sessionMode.value) { nextSession(); return }
  if (step.value < steps.value.length - 1) {
    step.value++
    if (step.value === steps.value.length - 1) stopPlay()
  }
}
function togglePlay() { playing.value ? stopPlay() : startPlay() }
function startPlay() {
  if (sessBusy.value) return
  if (sessionMode.value && !sess.value) {
    ElMessage.info('请先开始演练')
    return
  }
  if (step.value >= steps.value.length - 1) step.value = -1
  playing.value = true
  showSum.value = false
  if (t0.value === 0) t0.value = Date.now()
  timer = setInterval(next, 2600 / speed.value)
  tick = setInterval(() => { elapsed.value = Math.round((Date.now() - t0.value) / 1000) }, 1000)
}
function stopPlay() {
  playing.value = false
  clearInterval(timer); clearInterval(tick)
  if (t0.value) elapsed.value = Math.round((Date.now() - t0.value) / 1000)
}
function resetDrill() {
  stopPlay()
  sess.value = null
  sessError.value = ''
  replayOn.value = false; historySel.value = ''
  step.value = -1; showSum.value = false; t0.value = 0; elapsed.value = 0; touched.value = []
}

/* ---------- 演练会话驱动（主线逐步真算） ---------- */
function applySnap(s) {
  if (!sess.value) return
  sess.value.snaps[s.idx] = s
  if (!sess.value.path.includes(s.idx)) sess.value.path.push(s.idx)
  step.value = s.idx
  if (s.idx === 8) finishSession()
}
async function startDrill() {
  if (sessBusy.value || sess.value) return
  sessBusy.value = true
  sessError.value = ''
  try {
    const r = await drillStart(planNo.value)
    if (!r || r.fallback) {
      sessError.value = r?.reason || '服务端推演会话暂不可用'
      ElMessage.warning(sessError.value)
      return
    }
    sess.value = { id: r.sessionId, titles: r.titles, snaps: {}, path: [], finished: false, summary: null }
    t0.value = Date.now()
    applySnap(r.snapshot)
  } catch (e) {
    sessError.value = friendlyError(e, '演练会话创建失败，请稍后重试')
  } finally {
    sessBusy.value = false
  }
}
async function nextSession(branch) {
  if (!sess.value || sessBusy.value || sess.value.finished) return
  if (step.value === 4 && !branch) {
    stopPlay()
    ElMessage.info('强送电为分支分叉点：请点击步骤 ⑥（成功）或 ⑦（不成功）选择结局')
    return
  }
  sessBusy.value = true
  try {
    const r = await drillNext(sess.value.id, branch || undefined)
    applySnap(r.snapshot)
  } catch (e) {
    stopPlay()
    sessError.value = friendlyError(e, '演练步骤推进失败')
    if (!e?.response) ElMessage.error(sessError.value)
  } finally {
    sessBusy.value = false
  }
}
async function finishSession() {
  if (!sess.value || sess.value.finished) return
  try {
    const r = await drillFinish(sess.value.id)
    sess.value.finished = true
    sess.value.summary = r.summary
    showSum.value = true
    loadHistory()
  } catch (e) {
    sessError.value = friendlyError(e, '结束演练失败')
    if (!e?.response) ElMessage.error(sessError.value)
  }
}
/* ---------- 历史复盘（只读回放，不重算） ---------- */
async function loadHistory() {
  if (!sessionMode.value) return
  try {
    const list = await drillHistory(planNo.value)
    historyList.value = (list || []).map(h => ({
      ...h,
      label: new Date(h.startTime).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
        + ' · ' + (h.operator || '') + ' · ' + (h.status === 'finished' ? (h.choice === 'ok' ? '分支A' : h.choice === 'fail' ? '分支B' : '完成') : '未完成')
    }))
  } catch (e) { historyList.value = [] }
}
async function onReplay(id) {
  if (!id) return
  try {
    const r = await drillReplay(id)
    const snaps = {}
    const path = []
    r.snapshots.forEach(s => { snaps[s.idx] = s; path.push(s.idx) })
    sess.value = { id: r.session.id, titles: r.titles, snaps, path, finished: true, summary: r.session.summary }
    replayOn.value = true
    step.value = path.length ? path[0] : -1
    showSum.value = false
    stopPlay()
    ElMessage.success('已载入历史演练快照（复盘模式 · 不重算）')
  } catch (e) {
    sessError.value = friendlyError(e, '载入历史会话失败')
    if (!e?.response) ElMessage.error(sessError.value)
    historySel.value = ''
  }
}
function exitReplay() {
  replayOn.value = false
  sess.value = null
  historySel.value = ''
  step.value = -1; showSum.value = false
}
function onStepClick(i) {
  if (!sessionMode.value) { step.value = i; showSum.value = false; return }
  if (!sess.value) {
    ElMessage.info('请先点击“开始演练”')
    return
  }
  if (sess.value.snaps[i]) { step.value = i; showSum.value = false; return }
  if (step.value === 4 && (i === 5 || i === 6)) { nextSession(i === 5 ? 'ok' : 'fail'); return }
  ElMessage.info('该步骤尚未生成，请按顺序继续推演')
}
function goRevise() {
  ElMessage.info('已记录演练结论，正在转入当前预案修订')
  router.push({ path: '/plan-edit', query: { plan: planNo.value } })
}
</script>

<style scoped src="./plan-verify.css" />
