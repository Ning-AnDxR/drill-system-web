<template>
  <div class="pt-page" v-if="d">
    <div class="mode-wrap">

      <!-- 页首：正常方式基准条（只读参照 · 非并列工作视图） -->
      <div class="pt-card pt-corner base-bar">
        <i class="c1"></i><i class="c2"></i>
        <span class="base-name">● 当前执行基准：正常方式</span>
        <span class="base-sub">{{ d.base.desc }}</span>
        <span class="base-sub">接线原则 <b>{{ d.base.principleCount }}</b> 项</span>
        <span class="base-sub">叠加检修 <b class="b-amber">{{ d.base.mntCount }}</b></span>
        <span class="base-sub base-right">检修方式的差异清单相对该基准生成</span>
        <el-button size="small" @click="selView('normal')"><el-icon><View /></el-icon>&nbsp;查看基准接线原则</el-button>
      </div>

      <!-- 检修方式工作视图卡（9-04 决议：只做检修驱动，无保电） -->
      <div class="mode-tabs">
        <div class="pt-card pt-corner mode-card acc-amber" :class="{ active: sel === 'mnt' }" @click="selView('mnt')">
          <i class="c1"></i><i class="c2"></i>
          <div class="mc-bar"></div>
          <div class="mc-body">
            <div class="mc-head">
              <span class="mc-name">检修方式</span><span class="mc-sub">OMS 检修计划驱动 · 一次性</span>
              <span class="mc-tag tag-plan">{{ d.mnt.length }} 项安排</span>
            </div>
            <div class="mc-kvs">
              <span>待执行<b>{{ d.mnt.length }}</b></span>
              <span>未编预案<b class="mc-red">{{ mntNoPlan }}</b></span>
              <span>计划变更<b class="mc-red">{{ mntChanged }}</b></span>
              <span>最近开工<b>{{ d.base.nearestStart }}</b></span>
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
        <span class="todo-right">同一故障在不同方式下后果不同，预案按方式成套编制</span>
      </div>

      <!-- 正常方式（固定基准） -->
      <template v-if="sel === 'normal'">
        <div class="view-note">全网<b>全保护、全接线</b>运行，无检修、无限电。正常方式为<b>预案编制与仿真校核的固定基准</b>：检修安排叠加于正常方式之上，检修窗口结束后<b>自动恢复</b>，不单独做"启用 / 停用"切换。
          <el-button size="small" style="margin-left:10px" @click="selView('mnt')"><el-icon><Back /></el-icon>&nbsp;返回检修工作视图</el-button>
        </div>
        <div class="norm-grid">
          <div class="pt-card pt-corner acc-green ledger-card pt-fill">
            <i class="c1"></i><i class="c2"></i>
            <div class="pt-card-title nb">正常方式 · 全网接线与断面安排（基准）</div>
            <div class="tbl-grow">
              <el-table :data="d.normalArrange" size="small" height="100%">
                <el-table-column prop="dev" label="设备 / 断面" min-width="240" />
                <el-table-column prop="how" label="正常方式安排" min-width="150">
                  <template #default="s"><span class="op-tag op-Run">{{ s.row.how }}</span></template>
                </el-table-column>
                <el-table-column prop="why" label="说明" min-width="200" />
              </el-table>
            </div>
          </div>
          <div class="pt-card pt-corner acc-cyan pt-fill norm-side">
            <i class="c1"></i><i class="c2"></i>
            <div class="pt-card-title nb">基准用途与当前叠加</div>
            <div class="norm-bullet"><div><b>预案编制默认场景</b>：新建预案默认按正常方式给出系统运行方式章；挂检修计划时自动替换为"检修期间运行方式调整"。</div></div>
            <div class="norm-bullet"><div><b>仿真校核基准方式</b>：潮流、N-1、越限校核以正常方式为基线，检修方式叠加差异清单计算。</div></div>
            <div class="norm-bullet"><div><b>差异比对基线</b>：检修方式的"方式安排差异清单"均相对本基准生成。</div></div>
            <div class="norm-bullet last"><div>当前叠加：<span class="norm-link" @click="selView('mnt')">检修安排 {{ d.mnt.length }} 项（均未开工）</span>，正常方式仍在执行中。</div></div>
          </div>
        </div>
      </template>

      <!-- 检修方式（OMS 检修计划台账） -->
      <template v-if="sel === 'mnt'">
        <div class="view-note">检修方式由 <b>OMS 检修计划驱动、一次性存续</b>：计划创建 / 变更后，系统自动提醒<b>编制或重新校核</b>关联预案（见首页失效预警）；检修窗口结束后自动恢复正常方式，关联预案随窗口到期归档。</div>
        <div class="mode-body">
          <div class="pt-card pt-corner acc-amber ledger-card pt-fill">
            <i class="c1"></i><i class="c2"></i>
            <div class="pt-card-title nb">OMS 检修计划台账（点击行查看方式安排）</div>
            <div class="tbl-grow">
              <el-table ref="mntTbl" :data="d.mnt" size="small" height="100%" highlight-current-row
                @current-change="r => { if (r) selMnt = r.ticket }">
                <el-table-column prop="ticket" label="检修票号" width="120">
                  <template #default="s"><span class="mono amber">{{ s.row.ticket }}</span></template>
                </el-table-column>
                <el-table-column prop="scope" label="停电范围" min-width="180" />
                <el-table-column prop="project" label="检修项目" min-width="190" show-overflow-tooltip />
                <el-table-column prop="time" label="计划时间" width="185">
                  <template #default="s"><span class="mono">{{ s.row.time }}</span></template>
                </el-table-column>
                <el-table-column prop="unit" label="检修单位" width="100" />
                <el-table-column label="关联预案" width="86" align="center">
                  <template #default="s">
                    <b v-if="s.row.plans.length" class="mono cyan">{{ s.row.plans.length }} 份</b>
                    <b v-else class="st st-none">未编</b>
                  </template>
                </el-table-column>
                <el-table-column label="状态" width="126" align="center">
                  <template #default="s"><span class="st" :class="s.row.stCls">{{ s.row.status }}</span></template>
                </el-table-column>
              </el-table>
            </div>
          </div>
          <div class="pt-card pt-corner acc-blue pt-fill det-card" v-if="curMnt">
            <i class="c1"></i><i class="c2"></i>
            <div class="det-head">
              <span class="det-no">{{ curMnt.ticket }}</span>
              <span class="det-title">{{ curMnt.projectShort }}</span>
              <span class="st" :class="curMnt.stCls" style="margin-left:auto">{{ curMnt.status }}</span>
            </div>
            <div class="det-kvs">
              <span>停电范围</span><b>{{ curMnt.scope }}</b>
              <span>计划时间</span><b>{{ curMnt.timeFull }}</b>
              <span>检修单位</span><b>{{ curMnt.unit }} · 负责人 {{ curMnt.leader }}</b>
              <span v-if="curMnt.change">计划变更</span><b class="b-amber">{{ curMnt.change }}</b>
            </div>
            <!-- 检修单网架推演图（#2026-0901 专属） -->
            <div v-if="curMnt.fig === 'dcT'" class="fig-box">
              <div class="fig-cap">检修单网架推演<span>（从网架与备自投关系推出 N-1 风险点 → 预想故障设置依据）</span></div>
              <div class="fig-zoom" @click="onFigZoomClick($event)" title="点击放大查看">
                <div v-html="dcFig"></div>
                <div class="fig-hint"><el-icon><ZoomIn /></el-icon> 点击放大</div>
              </div>
            </div>
            <div class="det-sec">检修期间方式安排差异（相对正常方式）</div>
            <el-table :data="curMnt.devices" size="small" height="138" style="margin-bottom:8px">
              <el-table-column prop="dev" label="设备 / 间隔" min-width="185" show-overflow-tooltip />
              <el-table-column prop="op" label="操作" width="76">
                <template #default="s"><span class="op-tag" :class="opCls(s.row.op)">{{ s.row.op }}</span></template>
              </el-table-column>
              <el-table-column prop="why" label="原因" min-width="130" show-overflow-tooltip />
            </el-table>
            <div class="det-sec">关联预案（{{ curMnt.plans.length }}）</div>
            <div class="no-plan-tip" v-if="!curMnt.plans.length">
              该检修计划已批准但<b>尚未编制预案</b>——检修期间 N-1 风险无处置方案，请尽快发起编制。
            </div>
            <div class="pt-scroll plan-scroll">
              <div class="plan-item" v-for="p in curMnt.plans" :key="p.name" @click="goPlan(p)">
                <el-icon style="color:var(--pt-main)"><Document /></el-icon>
                <span class="p-name">{{ p.name }}</span>
                <span class="p-act" :class="p.act === '已发布' ? 'act-ok' : (p.act === '编制中' ? 'act-draft' : 'act-upd')">{{ p.act }}</span>
              </div>
            </div>
            <div class="det-foot">
              <el-button v-if="!curMnt.plans.length" size="small" type="primary" @click="genPlan(curMnt)">
                <el-icon><EditPen /></el-icon>&nbsp;① 选定预想故障 · 生成预案
              </el-button>
              <el-button v-else size="small" type="primary" plain @click="genPlan(curMnt)">
                <el-icon><EditPen /></el-icon>&nbsp;① 选定预想故障 · 生成/修订预案
              </el-button>
              <el-button size="small" plain @click="simPlan(curMnt)">
                <el-icon><DataAnalysis /></el-icon>&nbsp;② 按检修方式仿真校核
              </el-button>
            </div>
          </div>
        </div>
      </template>
    </div>

    <!-- 网架推演放大弹窗 -->
    <el-dialog v-model="figBig" v-if="figBig" width="58%" top="11vh"
      title="检修单网架推演 · 放大视图（#2026-0901 1116 岷大牵线停电检修）">
      <div class="fig-big-note">
        上：<b class="ok">正常方式</b>（1116 运行 · 1114 冷备用 · 备自投投入）→ 下：<b class="warn">检修期间方式</b>（1116 停电检修 · 1114 单电源运行 · 备自投退出）。
        红色闪烁点为<b class="fault">方式风险位置</b>：单电源期间 1114 故障将导致大草滩牵引变全停（减供 48MW · 铁路中断）——此时<b class="warn">尚未设置预想故障</b>，编制预想故障时应对该位置设防（在预想故障集向导中点击设置）。
      </div>
      <div v-html="dcFigBig" @click="onFigZoomClick($event)" class="fig-big-svg"></div>
    </el-dialog>
  </div>

  <div v-else class="pt-page"><div class="pt-card pt-fill load-fill"><span class="load-txt">{{ failed ? '数据加载失败' : '数据加载中…' }}</span></div></div>
</template>

<!-- P4 运行方式（原型 mode.html 移植；9-04 决议：正常基准+检修台账，无保电） -->
<script setup>
import { Back, Bell, DataAnalysis, Document, EditPen, RefreshLeft, View, WarningFilled, ZoomIn } from '@element-plus/icons-vue'
import { ElMessage } from 'element-plus'
import { computed, nextTick, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { modeSummary } from '../../api/plan'

const route = useRoute()
const router = useRouter()

const d = ref(null)
const failed = ref(false)
const sel = ref('mnt')
const selMnt = ref('#2026-0901')
const figBig = ref(false)
const mntTbl = ref(null)

const curMnt = computed(() => (d.value ? d.value.mnt.filter(m => m.ticket === selMnt.value)[0] : null))
const mntNoPlan = computed(() => (d.value ? d.value.mnt.filter(m => m.status === '未编预案').length : 0))
const mntChanged = computed(() => (d.value ? d.value.mnt.filter(m => m.status.indexOf('计划变更') === 0).length : 0))

onMounted(async () => {
  const q = route.query.view
  if (q === 'normal') sel.value = 'normal'
  try {
    d.value = await modeSummary()
    nextTick(syncRow)
  } catch (e) {
    failed.value = true
  }
})

function selView(v) {
  sel.value = v
  nextTick(syncRow)
}

function syncRow() {
  if (sel.value === 'mnt' && mntTbl.value && d.value) {
    mntTbl.value.setCurrentRow(d.value.mnt.filter(m => m.ticket === selMnt.value)[0] || null)
  }
}

const OP_CLS = { 停役: 'op-stop', 退出: 'op-stop', 转供: 'op-move', 方式调整: 'op-move', 合环: 'op-Run', 热备: 'op-move', 保电锁定: 'op-lock', '—': 'op-Run' }
const opCls = op => OP_CLS[op] || 'op-Run'

function jumpTodo(t) {
  const ticket = t.txt.split(' ')[0]
  sel.value = 'mnt'
  selMnt.value = ticket
  nextTick(syncRow)
}

function goPlan(p) {
  if (p.no) {
    router.push({ path: '/plan-verify', query: { plan: p.no, autorun: '1' } })
    return
  }
  ElMessage.info('演示环境：跳转预案「' + p.name + '」')
}

function onFigZoomClick(e) {
  const t = e.target.closest && e.target.closest('[data-act="setFault"]')
  if (t) {
    figBig.value = false
    ElMessage.success('已从风险位置（1114 漳大牵线）发起预想故障编制，正在打开向导并预填位置…')
    setTimeout(() => {
      router.push({ path: '/fault-set', query: { from: 'mnt', ticket: '#2026-0901', dev: '1114' } })
    }, 800)
    return
  }
  figBig.value = true
}

function genPlan(row) {
  ElMessage.success('已带入 ' + row.ticket + ' 检修单要素，正在进入预想故障集——根据检修单编制关联预想故障…')
  setTimeout(() => {
    router.push({ path: '/fault-set', query: { from: 'mnt', ticket: row.ticket } })
  }, 900)
}

function simPlan(row) {
  const p = row.plans[0]
  if (p && p.no) {
    router.push({ path: '/plan-verify', query: { plan: p.no, autorun: '1' } })
  } else {
    ElMessage.info('演示环境：暂无关联预案，请先发起编制')
  }
}

/* 检修单网架推演图（内联 SVG → 放大图同源），红点 data-act=setFault 可点 */
const dcFig = computed(() => [
  '<svg viewBox="0 0 830 208" style="width:100%;max-height:150px">',
  '<text x="208" y="15" fill="#7dffc4" font-size="11.5" text-anchor="middle" font-weight="bold">正常方式（当前）</text>',
  '<path d="M 88 66 Q 150 60 300 96" fill="none" stroke="#00ff9d" stroke-width="2.2"/>',
  '<text x="185" y="52" fill="#9dffd8" font-size="9.5" text-anchor="middle">1116 岷大牵线 · 运行</text>',
  '<path d="M 88 148 Q 150 156 300 122" fill="none" stroke="#8fa8c9" stroke-width="1.8" stroke-dasharray="5 4"/>',
  '<text x="182" y="172" fill="#8fa8c9" font-size="9.5" text-anchor="middle">1114 漳大牵线 · 冷备用</text>',
  '<circle cx="78" cy="66" r="4.5" fill="#00d4ff"/><text x="78" y="52" fill="#dcecff" font-size="10" text-anchor="middle">岷县变</text>',
  '<circle cx="78" cy="148" r="4.5" fill="#2f80ff"/><text x="78" y="166" fill="#dcecff" font-size="10" text-anchor="middle">漳县变</text>',
  '<rect x="298" y="82" width="52" height="40" rx="4" fill="none" stroke="#a78bfa" stroke-width="1.2"/>',
  '<text x="324" y="100" fill="#e3d9ff" font-size="9.5" text-anchor="middle" font-weight="bold">大草滩</text>',
  '<text x="324" y="113" fill="#a78bfa" font-size="8.5" text-anchor="middle">牵引变</text>',
  '<rect x="128" y="182" width="160" height="16" rx="2" fill="rgba(0,255,157,.08)" stroke="rgba(0,255,157,.5)" stroke-width="0.8"/>',
  '<text x="208" y="193" fill="#7dffc4" font-size="9.5" text-anchor="middle">备自投 ✔ 投入（1116失却→切1114）</text>',
  '<defs><marker id="arrm" markerWidth="7" markerHeight="7" refX="5" refY="3" orient="auto"><path d="M0,0 L6,3 L0,6 Z" fill="#ffd34a"/></marker></defs>',
  '<defs><marker id="arml" markerWidth="7" markerHeight="7" refX="5" refY="3" orient="auto"><path d="M0,0 L6,3 L0,6 Z" fill="#7fe0ff"/></marker></defs>',
  '<path d="M 378 108 L 428 108" stroke="#ffd34a" stroke-width="2.2" marker-end="url(#arrm)"/>',
  '<path d="M 140 86 Q 108 115 140 148" fill="none" stroke="#7fe0ff" stroke-width="1.6" stroke-dasharray="4 3" marker-end="url(#arml)"/>',
  '<text x="62" y="120" fill="#7fe0ff" font-size="9" text-anchor="middle">备自投联动</text>',
  '<text x="403" y="98" fill="#ffd34a" font-size="9" text-anchor="middle">检修叠加</text>',
  '<text x="628" y="15" fill="#ffd34a" font-size="11.5" text-anchor="middle" font-weight="bold">检修期间方式（09-01 ~ 09-04）</text>',
  '<path d="M 508 66 Q 570 60 720 96" fill="none" stroke="#ffd34a" stroke-width="1.8" stroke-dasharray="5 4"/>',
  '<text x="615" y="52" fill="#ffe8a8" font-size="9.5" text-anchor="middle">1116 · 停电检修</text>',
  '<rect x="588" y="24" width="54" height="14" rx="2" fill="rgba(255,211,74,.14)" stroke="#ffd34a" stroke-width="0.9"/>',
  '<text x="615" y="34" fill="#ffe8a8" font-size="8.5" text-anchor="middle" font-weight="bold">检修 09-01~04</text>',
  '<path d="M 508 148 Q 570 156 720 122" fill="none" stroke="#00ff9d" stroke-width="2.6" style="filter:drop-shadow(0 0 4px rgba(0,255,157,.6))"/>',
  '<text x="600" y="176" fill="#9dffd8" font-size="9.5" text-anchor="middle" font-weight="bold">1114 · 运行（单电源供大草滩）</text>',
  '<circle cx="498" cy="66" r="4.5" fill="#00d4ff"/><text x="498" y="52" fill="#dcecff" font-size="10" text-anchor="middle">岷县变</text>',
  '<circle cx="498" cy="148" r="4.5" fill="#2f80ff"/><text x="498" y="166" fill="#dcecff" font-size="10" text-anchor="middle">漳县变</text>',
  '<rect x="718" y="82" width="52" height="40" rx="4" fill="none" stroke="#a78bfa" stroke-width="1.2"/>',
  '<text x="744" y="100" fill="#e3d9ff" font-size="9.5" text-anchor="middle" font-weight="bold">大草滩</text>',
  '<text x="744" y="113" fill="#a78bfa" font-size="8.5" text-anchor="middle">牵引变</text>',
  '<rect x="540" y="182" width="176" height="16" rx="2" fill="rgba(255,77,94,.08)" stroke="rgba(255,77,94,.5)" stroke-width="0.8"/>',
  '<text x="628" y="193" fill="#ff8ba0" font-size="9.5" text-anchor="middle">备自投 ✘ 退出（1116停役 · 无备用对象）</text>',
  '<g data-act="setFault" style="cursor:pointer"><title>点击从该风险位置发起预想故障编制</title>',
  '<circle cx="600" cy="137" r="5" fill="#ff4d5e" style="filter:drop-shadow(0 0 6px #ff4d5e)">',
  '<animate attributeName="opacity" values="1;.3;1" dur="1.6s" repeatCount="indefinite"/>',
  '</circle>',
  '<text x="628" y="141" fill="#ff8ba0" font-size="9.5" text-anchor="middle" font-weight="bold">⚠ N-1 方式风险：1114 故障 → 大草滩全停（可点击发起编制）</text></g>',
  '</svg>'
].join(''))

const dcFigBig = computed(() => [
  '<svg viewBox="0 0 940 596" style="width:100%;max-height:52vh">',
  '<text x="470" y="26" fill="#7dffc4" font-size="16" text-anchor="middle" font-weight="bold">正常方式（当前 · 固定基准）</text>',
  '<path d="M 180 90 Q 400 72 636 112" fill="none" stroke="#00ff9d" stroke-width="3.2"/>',
  '<text x="400" y="62" fill="#9dffd8" font-size="13.5" text-anchor="middle">1116 岷大牵线 · 运行</text>',
  '<path d="M 180 182 Q 400 200 636 142" fill="none" stroke="#8fa8c9" stroke-width="2.4" stroke-dasharray="7 5"/>',
  '<text x="390" y="228" fill="#8fa8c9" font-size="13.5" text-anchor="middle">1114 漳大牵线 · 冷备用</text>',
  '<circle cx="170" cy="90" r="7" fill="#00d4ff" style="filter:drop-shadow(0 0 6px #00d4ff)"/>',
  '<text x="170" y="70" fill="#dcecff" font-size="15" text-anchor="middle" font-weight="bold">岷县变</text>',
  '<circle cx="170" cy="182" r="7" fill="#2f80ff" style="filter:drop-shadow(0 0 6px #2f80ff)"/>',
  '<text x="170" y="208" fill="#dcecff" font-size="15" text-anchor="middle" font-weight="bold">漳县变</text>',
  '<rect x="636" y="98" width="134" height="58" rx="6" fill="rgba(167,139,250,.12)" stroke="#a78bfa" stroke-width="1.4"/>',
  '<text x="703" y="122" fill="#e3d9ff" font-size="14.5" text-anchor="middle" font-weight="bold">大草滩牵引变</text>',
  '<text x="703" y="142" fill="#a78bfa" font-size="11.5" text-anchor="middle">110kV · 铁路资产</text>',
  '<path d="M 770 127 L 884 127" stroke="#a78bfa" stroke-width="3" stroke-dasharray="2 6"/>',
  '<text x="884" y="110" fill="#a78bfa" font-size="11" text-anchor="middle">27.5kV 接触网</text>',
  '<rect x="560" y="192" width="330" height="27" rx="3" fill="rgba(0,255,157,.08)" stroke="rgba(0,255,157,.5)"/>',
  '<text x="725" y="210" fill="#7dffc4" font-size="12.5" text-anchor="middle">进线备自投 ✔ 投入（1116 失却 → 自动切 1114）</text>',
  '<defs><marker id="arrl2" markerWidth="8" markerHeight="8" refX="5" refY="3.5" orient="auto"><path d="M0,0 L7,3.5 L0,7 Z" fill="#7fe0ff"/></marker></defs>',
  '<path d="M 150 98 Q 112 136 150 176" fill="none" stroke="#7fe0ff" stroke-width="2" stroke-dasharray="5 4" marker-end="url(#arrl2)"/>',
  '<text x="58" y="140" fill="#7fe0ff" font-size="12" text-anchor="middle">备自投联动</text>',
  '<defs><marker id="arrb" markerWidth="9" markerHeight="9" refX="6" refY="4" orient="auto"><path d="M0,0 L8,4 L0,8 Z" fill="#ffd34a"/></marker></defs>',
  '<path d="M 470 246 L 470 288" stroke="#ffd34a" stroke-width="3" marker-end="url(#arrb)"/>',
  '<text x="600" y="272" fill="#ffd34a" font-size="13.5" text-anchor="middle" font-weight="bold">检修方式叠加（09-01 ~ 09-04）</text>',
  '<text x="470" y="330" fill="#ffd34a" font-size="16" text-anchor="middle" font-weight="bold">检修期间方式（9月1日 ~ 9月4日）</text>',
  '<rect x="620" y="342" width="290" height="25" rx="3" fill="rgba(255,77,94,.08)" stroke="rgba(255,77,94,.5)"/>',
  '<text x="765" y="359" fill="#ff8ba0" font-size="12" text-anchor="middle">备自投 ✘ 退出（1116 停役 · 无备用对象）</text>',
  '<path d="M 180 408 Q 400 390 636 428" fill="none" stroke="#ffd34a" stroke-width="2.6" stroke-dasharray="7 5"/>',
  '<text x="380" y="380" fill="#ffe8a8" font-size="13.5" text-anchor="middle">1116 岷大牵线 · 停电检修</text>',
  '<rect x="500" y="388" width="120" height="21" rx="2" fill="rgba(255,211,74,.14)" stroke="#ffd34a" stroke-width="1"/>',
  '<text x="560" y="403" fill="#ffe8a8" font-size="11.5" text-anchor="middle" font-weight="bold">检修 09-01~04</text>',
  '<path d="M 180 500 Q 400 516 636 458" fill="none" stroke="#00ff9d" stroke-width="4" style="filter:drop-shadow(0 0 5px rgba(0,255,157,.6))"/>',
  '<text x="390" y="532" fill="#9dffd8" font-size="13.5" text-anchor="middle" font-weight="bold">1114 漳大牵线 · 运行（单电源供大草滩）</text>',
  '<circle cx="170" cy="408" r="7" fill="#00d4ff" style="filter:drop-shadow(0 0 6px #00d4ff)"/>',
  '<text x="170" y="388" fill="#dcecff" font-size="15" text-anchor="middle" font-weight="bold">岷县变</text>',
  '<circle cx="170" cy="500" r="7" fill="#2f80ff" style="filter:drop-shadow(0 0 6px #2f80ff)"/>',
  '<text x="170" y="522" fill="#dcecff" font-size="15" text-anchor="middle" font-weight="bold">漳县变</text>',
  '<rect x="636" y="414" width="134" height="58" rx="6" fill="rgba(167,139,250,.12)" stroke="#a78bfa" stroke-width="1.4"/>',
  '<text x="703" y="438" fill="#e3d9ff" font-size="14.5" text-anchor="middle" font-weight="bold">大草滩牵引变</text>',
  '<text x="703" y="458" fill="#a78bfa" font-size="11.5" text-anchor="middle">110kV · 铁路资产</text>',
  '<path d="M 770 443 L 884 443" stroke="#a78bfa" stroke-width="3" stroke-dasharray="2 6"/>',
  '<text x="884" y="426" fill="#a78bfa" font-size="11" text-anchor="middle">27.5kV 接触网</text>',
  '<g data-act="setFault" style="cursor:pointer"><title>点击从该风险位置发起预想故障编制</title>',
  '<circle cx="500" cy="508" r="8" fill="#ff4d5e" style="filter:drop-shadow(0 0 7px #ff4d5e)">',
  '<animate attributeName="opacity" values="1;.25;1" dur="1.6s" repeatCount="indefinite"/>',
  '</circle>',
  '<rect x="112" y="534" width="716" height="56" rx="3" fill="rgba(255,77,94,.06)" stroke="rgba(255,77,94,.45)"/>',
  '<text x="470" y="552" fill="#7fe0ff" font-size="12.5" text-anchor="middle" font-weight="bold">补位通道：1114 漳大牵线（冷备 → 运行）· 无电网侧转供通道 —— 兜底仅铁路 27.5kV 接触网倒负荷（兰铁电调执行）</text>',
  '<text x="470" y="578" fill="#ff8ba0" font-size="12.5" text-anchor="middle" font-weight="bold">⚠ 方式风险：1114 故障 → 大草滩全停（减供 48MW · 铁路中断）—— 尚未设置预想故障，点击红点可从该位置发起编制</text></g>',
  '</svg>'
].join(''))
</script>

<style scoped>
.mode-wrap { flex: 1 1 0; min-height: 0; display: flex; flex-direction: column; gap: 12px; }
.mono { font-family: Consolas, monospace; }
.mono.amber { color: #ffe8a8; }
.mono.cyan { color: #7fe0ff; }
.b-amber { color: #ffe8a8; font-weight: normal; }
.tbl-grow { flex: 1 1 0; min-height: 0; }
.nb { margin-bottom: 8px; }

/* 基准条 */
.base-bar { flex: none; padding: 7px 16px; display: flex; align-items: center; gap: 14px; font-size: 12px; border-color: rgba(0, 255, 157, .4); }
.base-name { color: #7dffc4; font-weight: bold; letter-spacing: 1px; white-space: nowrap; }
.base-sub { color: var(--pt-text2); white-space: nowrap; }
.base-sub b { color: #dcecff; font-weight: normal; }
.base-right { margin-left: auto; flex: none; }

/* 检修方式卡 */
.mode-tabs { flex: 0 0 82px; display: grid; grid-template-columns: 1fr; gap: 12px; }
.mode-card { display: flex; align-items: stretch; cursor: pointer; transition: all .25s; position: relative; padding: 0; }
.mode-card:hover { transform: translateY(-2px); }
.mode-card.active { border-color: #ffd34a; box-shadow: 0 0 22px rgba(255, 211, 74, .35), inset 0 0 18px rgba(255, 211, 74, .06); }
.mc-bar { width: 6px; border-radius: 3px; flex: 0 0 6px; margin: 12px 0 12px 12px; background: linear-gradient(180deg, #ffd34a, transparent); box-shadow: 0 0 10px #ffd34a; }
.mc-body { flex: 1; padding: 10px 14px 8px; min-width: 0; display: flex; flex-direction: column; gap: 6px; }
.mc-head { display: flex; align-items: center; gap: 8px; }
.mc-name { font-size: 15px; font-weight: bold; color: #eaf6ff; letter-spacing: 1px; white-space: nowrap; }
.mc-sub { font-size: 10.5px; color: var(--pt-text2); letter-spacing: 1px; white-space: nowrap; }
.mc-tag { font-size: 10px; padding: 2px 8px; border-radius: 3px; letter-spacing: 1px; white-space: nowrap; margin-left: auto; }
.tag-plan { background: rgba(0, 212, 255, .13); color: #7fe0ff; border: 1px solid rgba(0, 212, 255, .45); }
.mc-kvs { display: flex; gap: 16px; font-size: 12px; color: var(--pt-text2); white-space: nowrap; overflow: hidden; }
.mc-kvs b { color: #dcecff; font-weight: normal; font-family: Consolas, monospace; margin-left: 5px; }
.mc-kvs b.mc-red { color: #ff8ba0; font-weight: bold; }

/* 视图说明 / 待办 */
.view-note { flex: 0 0 auto; font-size: 12.5px; color: var(--pt-text2); line-height: 1.8; border-left: 3px solid var(--pt-main); background: rgba(0, 212, 255, .04); border-radius: 0 4px 4px 0; padding: 7px 12px; }
.view-note b { color: #dcecff; font-weight: normal; }
.todo-bar { display: flex; align-items: center; gap: 14px; padding: 6px 16px; font-size: 12px; flex: none; border: 1px solid rgba(255, 211, 74, .35); background: rgba(255, 211, 74, .05); border-radius: 4px; }
.todo-bar > b { color: #ffe8a8; letter-spacing: 2px; flex: none; }
.todo-item { color: #ffdf7e; cursor: pointer; border-bottom: 1px dashed rgba(255, 211, 74, .55); white-space: nowrap; display: inline-flex; align-items: center; gap: 3px; }
.todo-item:hover { color: #fff; }
.todo-right { margin-left: auto; color: var(--pt-text2); flex: none; }

/* 主体两栏 */
.mode-body { flex: 1 1 0; min-height: 0; display: grid; grid-template-columns: 1fr 442px; gap: 12px; }
.ledger-card { padding: 10px 12px; }
.ledger-card :deep(.el-table) { font-size: 12px; }
.det-card { padding: 12px 14px; }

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
.det-head { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.det-no { font-family: Consolas, monospace; font-size: 13px; letter-spacing: 1px; color: #ffe8a8; }
.det-title { font-size: 15px; font-weight: bold; color: #eaf6ff; letter-spacing: 1px; }
.det-kvs { display: grid; grid-template-columns: auto 1fr; gap: 4px 10px; font-size: 12px; color: var(--pt-text2); margin: 9px 0; padding: 8px 10px; background: rgba(0, 212, 255, .04); border-radius: 4px; }
.det-kvs b { color: #dcecff; font-weight: normal; }
.det-sec { font-size: 12.5px; color: #7fe0ff; letter-spacing: 2px; margin: 2px 0 6px; display: flex; align-items: center; gap: 6px; }
.det-sec::before { content: ""; width: 3px; height: 12px; background: var(--pt-main); border-radius: 2px; box-shadow: 0 0 8px var(--pt-main); }

/* 推演图 */
.fig-box { margin: 8px 0 4px; border: 1px solid rgba(0, 212, 255, .22); border-radius: 4px; background: rgba(0, 212, 255, .04); padding: 5px 8px 2px; }
.fig-cap { font-size: 11.5px; color: #7fe0ff; letter-spacing: 1px; }
.fig-cap span { color: var(--pt-text2); letter-spacing: 0; font-weight: normal; }
.fig-zoom { cursor: zoom-in; border-radius: 4px; transition: background .2s; }
.fig-zoom:hover { background: rgba(0, 212, 255, .07); }
.fig-hint { text-align: right; font-size: 10.5px; color: #7fe0ff; margin: -2px 2px 0; display: flex; justify-content: flex-end; align-items: center; gap: 3px; }
.fig-big-note { font-size: 12px; color: var(--pt-text2); margin-bottom: 10px; line-height: 1.8; }
.fig-big-note b { font-weight: normal; }
.fig-big-note b.ok { color: #7dffc4; }
.fig-big-note b.warn { color: #ffe8a8; }
.fig-big-note b.fault { color: #ff8ba0; }
.fig-big-svg { width: 100%; max-height: 70vh; margin: 0 auto; }

/* 关联预案 */
.plan-item { display: flex; align-items: center; gap: 8px; padding: 7px 8px; border: 1px solid rgba(0, 212, 255, .15); border-radius: 4px; margin-bottom: 6px; cursor: pointer; transition: all .2s; font-size: 12.5px; background: rgba(0, 212, 255, .03); }
.plan-item:hover { border-color: rgba(0, 212, 255, .5); box-shadow: 0 0 12px rgba(0, 212, 255, .2); }
.plan-item .p-name { flex: 1; color: #dcecff; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.p-act { font-size: 10.5px; padding: 1px 7px; border-radius: 3px; white-space: nowrap; }
.act-upd { background: rgba(255, 211, 74, .13); color: #ffe8a8; border: 1px solid rgba(255, 211, 74, .4); }
.act-ok { background: rgba(0, 255, 157, .1); color: #7dffc4; border: 1px solid rgba(0, 255, 157, .4); }
.act-draft { background: rgba(0, 212, 255, .12); color: #7fe0ff; border: 1px solid rgba(0, 212, 255, .4); }
.no-plan-tip { font-size: 12.5px; color: #ff8ba0; line-height: 1.9; padding: 9px 10px; border: 1px dashed rgba(255, 77, 94, .45); border-radius: 4px; background: rgba(255, 77, 94, .05); margin-bottom: 6px; }
.no-plan-tip b { font-weight: bold; }
.plan-scroll { max-height: 72px; }
.det-foot { margin-top: auto; padding-top: 8px; display: flex; gap: 8px; }

/* 正常方式视图 */
.norm-grid { flex: 1 1 0; min-height: 0; display: grid; grid-template-columns: 1fr 380px; gap: 12px; }
.norm-side { padding: 12px 14px; }
.norm-bullet { display: flex; gap: 9px; align-items: flex-start; font-size: 12.5px; color: var(--pt-text2); line-height: 1.8; padding: 8px 10px; border: 1px solid rgba(0, 255, 157, .12); border-radius: 4px; background: rgba(0, 255, 157, .03); margin-bottom: 8px; }
.norm-bullet::before { content: "◆"; color: #00ff9d; font-size: 10px; margin-top: 4px; }
.norm-bullet b { color: #dcecff; font-weight: normal; }
.norm-bullet.last { margin-bottom: 0; }
.norm-link { color: #7fe0ff; cursor: pointer; border-bottom: 1px dashed rgba(0, 212, 255, .5); }
.norm-link:hover { color: #a7e9ff; }
.load-fill { align-items: center; justify-content: center; }
.load-txt { color: var(--pt-text2); letter-spacing: 2px; }
</style>
