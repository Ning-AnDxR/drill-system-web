<template>
  <div class="pt-page" v-if="d">
    <!-- 统计 + 生成按钮 -->
    <div class="stat-strip">
      <div class="pt-card pt-corner acc-cyan stat-card">
        <i class="c1"></i><i class="c2"></i>
        <div>
          <div class="ps-label">预想故障总数</div>
          <div class="ps-num cyan">{{ d.total }}</div>
          <div class="ps-sub">覆盖 19 厂站 · 32 条线路 · 53 台主变</div>
        </div>
      </div>
      <div class="pt-card pt-corner acc-amber stat-card">
        <i class="c1"></i><i class="c2"></i>
        <div>
          <div class="ps-label">高风险故障</div>
          <div class="ps-num amber">{{ d.highCount }}</div>
          <div class="ps-sub">N-1 越限 · 需优先编制处置预案</div>
        </div>
      </div>
      <div class="pt-card pt-corner acc-green stat-card">
        <i class="c1"></i><i class="c2"></i>
        <div>
          <div class="ps-label">本月新增</div>
          <div class="ps-num green">42</div>
          <div class="ps-sub">{{ d.monthlyNewSub }}</div>
        </div>
      </div>
      <div class="pt-card pt-corner acc-cyan gen-btn-card">
        <i class="c1"></i><i class="c2"></i>
        <el-button class="gen-btn" @click="openWiz"><el-icon><MagicStick /></el-icon>&nbsp;新建预想故障</el-button>
      </div>
    </div>

    <!-- 从检修计划带入横幅（P4 发起生成预案入口） -->
    <div class="pt-card pt-corner from-bar" v-if="fromMnt">
      <i class="c1"></i><i class="c2"></i>
      <el-icon style="color:#ffd34a;flex:none"><Sort /></el-icon>
      <span class="from-txt">已从运行方式管理带入检修计划：<b class="mono">{{ fromMnt }}</b>（{{ fromMntName }}）</span>
      <span class="from-tip">预想故障由方式专责<b>根据检修单人工编制</b>：向导已打开、运行方式已按检修单自动锁定；若该检修单已有预想故障（已预选），可关闭向导直接点底部「生成处置预案」</span>
      <el-button size="small" style="margin-left:auto;flex:none" @click="fromMnt = ''">退出带入</el-button>
    </div>

    <!-- 主表格 -->
    <div class="pt-card pt-corner acc-blue pt-fill tbl-card">
      <i class="c1"></i><i class="c2"></i>
      <div class="tbl-head">
        <div class="pt-card-title">预想故障清单<em class="t-sub">人工编制台账（方式专责根据检修单/方式申报）· 系统 N-1 校核定级 · 高风险建议 48 小时内完成预案编制</em></div>
        <div class="tbl-filters">
          <el-select v-model="fType" size="small" style="width:118px" clearable placeholder="全部类型">
            <el-option v-for="t in TYPES" :key="t" :label="t" :value="t" />
          </el-select>
          <el-select v-model="fRisk" size="small" style="width:100px" clearable placeholder="全部风险">
            <el-option label="高风险" value="高" /><el-option label="中风险" value="中" /><el-option label="低风险" value="低" />
          </el-select>
        </div>
      </div>
      <div class="tbl-grow">
        <el-table :data="rows" size="small" height="100%" :row-class-name="rowCls" highlight-current-row
          @current-change="cur = $event">
          <el-table-column prop="id" label="故障编号" width="120">
            <template #default="s"><b class="mono cyan">{{ s.row.id }}</b></template>
          </el-table-column>
          <el-table-column label="故障类型" width="104" align="center">
            <template #default="s"><span class="ft-tag" :class="TYPE_CLS[s.row.type]">{{ s.row.type }}</span></template>
          </el-table-column>
          <el-table-column prop="loc" label="故障位置" min-width="240" />
          <el-table-column prop="mode" label="运行方式" min-width="132" />
          <el-table-column label="后果概述" min-width="215" show-overflow-tooltip>
            <template #default="s"><span :style="{ color: s.row.ovr ? '#ffc9d2' : 'var(--pt-text2)' }">{{ s.row.desc || 'N-1 校核通过，潮流转移可行' }}</span></template>
          </el-table-column>
          <el-table-column label="越限 / 失压" width="96" align="center">
            <template #default="s">
              <b :class="s.row.ovr ? 'ovr-num' : 'ok-num'">{{ s.row.ovr ? s.row.ovr + ' 项' : '—' }}</b>
            </template>
          </el-table-column>
          <el-table-column label="最大负载率" width="148" align="center">
            <template #default="s">
              <template v-if="s.row.lr === 0 && s.row.ovr">
                <b class="lost">失压</b>
              </template>
              <template v-else>
                <span class="lr-bar"><i :style="{ width: Math.min(100, s.row.lr) + '%', background: lrColor(s.row.lr), boxShadow: '0 0 6px ' + lrColor(s.row.lr) }"></i></span>
                <b class="mono" :style="{ color: lrColor(s.row.lr) }">{{ s.row.lr }}%</b>
              </template>
            </template>
          </el-table-column>
          <el-table-column label="风险等级" width="90" align="center">
            <template #default="s"><span class="ft-tag" :class="'rk-' + RK_CLS[s.row.rk]">{{ s.row.rk }}风险</span></template>
          </el-table-column>
        </el-table>
      </div>
    </div>

    <!-- 底部操作条 -->
    <div class="pt-card pt-corner acc-green bottom-bar">
      <i class="c1"></i><i class="c2"></i>
      <template v-if="cur">
        <el-icon style="color:#ffd34a"><WarningFilled /></el-icon>
        已选：<b class="sel-txt">{{ cur.id }} · {{ cur.type }} · {{ cur.loc }}</b>
        <span class="sel-mode">（{{ cur.mode }}）</span>
        <el-button size="small" type="primary" style="margin-left:auto;letter-spacing:2px" @click="genPlan">
          <el-icon><EditPen /></el-icon>&nbsp;生成处置预案
        </el-button>
      </template>
      <template v-else>
        <el-icon style="color:var(--pt-main)"><InfoFilled /></el-icon>
        <span class="sel-mode">点击选择一行预想故障，可将故障要素携带至"预案编制"页自动生成预案草稿</span>
      </template>
    </div>

    <!-- 新建向导 -->
    <el-dialog v-model="wiz" width="640px" title="新建预想故障向导（人工编制 · 系统 N-1 校核定级）" :close-on-click-modal="false">
      <el-steps :active="step" finish-status="success" simple style="margin-bottom:18px">
        <el-step title="① 故障要素（方式·类型）" /><el-step title="② 故障位置（图上点选）" />
      </el-steps>

      <div v-if="step === 0">
        <div v-if="wzLocked" class="lock-card">
          <div class="lock-title"><el-icon><Lock /></el-icon> <b>运行方式已按检修单锁定</b><span>（从运行方式管理带入，无需再选）</span></div>
          <div class="lock-mode">✔ {{ wzMode }} · 09-01 ~ 09-04</div>
          <div class="lock-tip">预想故障与生成的预案均挂在此方式断面下校核；如需为其他方式编制，请关闭向导从本页上方「新建预想故障」进入。</div>
        </div>
        <el-select v-else v-model="wzMode" size="small" style="width:100%;margin-bottom:10px">
          <el-option-group label="正常方式">
            <el-option label="正常方式（全网全保护全接线 · N-1 基准断面）" value="正常方式" />
          </el-option-group>
          <el-option-group label="检修方式 · OMS 检修计划">
            <el-option v-for="m in modeOptions" :key="m.value" :label="m.label" :value="m.value" />
          </el-option-group>
        </el-select>
        <div class="wz-types">
          <el-checkbox-group v-model="wzTypes">
            <el-checkbox v-for="t in TYPES" :key="t" :label="t">{{ t }}</el-checkbox>
          </el-checkbox-group>
          <div class="wz-tip">至少选择一类故障类型。<b>同一故障在不同方式下后果不同</b>：1114 漳大牵线故障在正常方式下仅失去备用通道；在 #2026-0901 检修方式下为单电源，跳闸即大草滩牵引变全停——依据检修单编制时须把检修方式单独作为一种组合校核。</div>
        </div>
      </div>

      <div v-if="step === 1">
        <div class="area-fig">
          <div class="area-cap">片区网架（{{ wzMode }}）<span>· 从网架与备自投关系推理 N-1 位置，<b>点击线路设置故障点</b></span></div>
          <svg viewBox="0 0 640 168" style="width:100%;max-height:130px">
            <g style="cursor:pointer" @click="pickLine('1116')">
              <path d="M 108 46 Q 250 40 420 84" fill="none" :stroke="isMntMode ? '#ffd34a' : '#00ff9d'" :stroke-width="isMntMode ? 1.8 : 2.4" :stroke-dasharray="isMntMode ? '5 4' : 'none'" />
              <text x="252" y="32" :fill="isMntMode ? '#ffe8a8' : '#9dffd8'" font-size="10" text-anchor="middle">1116 岷大牵线 · {{ isMntMode ? '停电检修' : '运行' }}</text>
              <rect v-if="isMntMode" x="226" y="42" width="52" height="13" rx="2" fill="rgba(255,211,74,.14)" stroke="#ffd34a" stroke-width=".9" />
              <text v-if="isMntMode" x="252" y="52" fill="#ffe8a8" font-size="8.5" text-anchor="middle" font-weight="bold">检修 09-01~04</text>
            </g>
            <g style="cursor:pointer" @click="pickLine('1114')">
              <path d="M 108 128 Q 250 136 420 100" fill="none" :stroke="figPick === '1114' ? '#ff4d5e' : (isMntMode ? '#00ff9d' : '#8fa8c9')"
                :stroke-width="figPick === '1114' ? 3 : (isMntMode ? 2.8 : 1.8)" :stroke-dasharray="isMntMode || figPick === '1114' ? 'none' : '5 4'"
                :style="'filter:' + (figPick === '1114' ? 'drop-shadow(0 0 5px #ff4d5e)' : (isMntMode ? 'drop-shadow(0 0 4px rgba(0,255,157,.6))' : 'none'))" />
              <text x="250" y="156" :fill="figPick === '1114' ? '#ff8ba0' : (isMntMode ? '#9dffd8' : '#8fa8c9')" font-size="10" text-anchor="middle" font-weight="bold">
                1114 漳大牵线 · {{ figPick === '1114' ? '✚ 已设为故障点' : (isMntMode ? '运行（单电源）' : '冷备用') }}</text>
              <circle v-if="isMntMode && figPick !== '1114'" cx="252" cy="120" r="4.5" fill="#ff4d5e" style="filter:drop-shadow(0 0 5px #ff4d5e)">
                <animate attributeName="opacity" values="1;.3;1" dur="1.6s" repeatCount="indefinite" />
              </circle>
              <text v-if="isMntMode && figPick !== '1114'" x="330" y="120" fill="#ff8ba0" font-size="9.5" text-anchor="middle" font-weight="bold">← N-1 推荐故障点（点击设置）</text>
            </g>
            <circle cx="96" cy="46" r="5" fill="#00d4ff" style="filter:drop-shadow(0 0 5px #00d4ff)" />
            <text x="96" y="30" fill="#dcecff" font-size="10.5" text-anchor="middle">岷县变</text>
            <circle cx="96" cy="128" r="5" fill="#2f80ff" style="filter:drop-shadow(0 0 5px #2f80ff)" />
            <text x="96" y="146" fill="#dcecff" font-size="10.5" text-anchor="middle">漳县变</text>
            <rect x="418" y="66" width="66" height="44" rx="5" fill="rgba(167,139,250,.12)" stroke="#a78bfa" stroke-width="1.3" />
            <text x="451" y="84" fill="#e3d9ff" font-size="10.5" text-anchor="middle" font-weight="bold">大草滩牵引变</text>
            <text x="451" y="98" fill="#a78bfa" font-size="8.5" text-anchor="middle">110kV · 铁路</text>
            <path d="M 484 88 L 560 88" stroke="#a78bfa" stroke-width="2.4" stroke-dasharray="2 5" />
            <text x="596" y="84" fill="#a78bfa" font-size="9.5" text-anchor="middle">27.5kV</text>
            <text x="552" y="104" fill="#8fa8c9" font-size="9" text-anchor="middle">接触网（铁路）</text>
            <rect x="470" y="128" width="150" height="16" rx="2" :fill="isMntMode ? 'rgba(255,77,94,.08)' : 'rgba(0,255,157,.08)'" :stroke="isMntMode ? 'rgba(255,77,94,.5)' : 'rgba(0,255,157,.5)'" stroke-width=".8" />
            <text x="545" y="139" :fill="isMntMode ? '#ff8ba0' : '#7dffc4'" font-size="9.5" text-anchor="middle">进线备自投 {{ isMntMode ? '✘ 退出（无备用对象）' : '✔ 投入（1116失却→切1114）' }}</text>
          </svg>
        </div>
        <div class="tree-tip">也可按 厂站 → 电压等级 → 设备 三级勾选（默认：漳县变 110kV 1114 漳大牵线）<span v-if="!isMainArea">（上图为大草滩牵引片区演示网架，其他片区请在下方设备树选择）</span></div>
        <div class="dev-tree">
          <el-tree :data="tree" show-checkbox node-key="k" :default-checked-keys="['s07-110-line-l31']"
            :props="{ children: 'children', label: 'label' }" default-expand-all ref="tree" />
        </div>
      </div>

      <div v-if="step === 2" class="prog-view">
        <el-progress type="circle" :percentage="prog" :status="prog >= 100 ? 'success' : undefined"
          :stroke-width="10" :width="150" :color="prog >= 100 ? '#00ff9d' : '#00d4ff'" />
        <div class="prog-txt">{{ prog < 40 ? '组合故障要素…' : (prog < 75 ? 'N-1 潮流扫描中…' : (prog < 100 ? '风险定级…' : '扫描完成')) }}</div>
      </div>

      <template #footer v-if="step < 2">
        <el-button size="small" v-if="step > 0" @click="step--">上一步</el-button>
        <el-button size="small" v-if="step === 0" type="primary" :disabled="!wzTypes.length" @click="step = 1">下一步</el-button>
        <el-button size="small" v-if="step === 1" type="primary" @click="run"><el-icon><Cpu /></el-icon>&nbsp;开始生成</el-button>
      </template>
      <template #footer v-else>
        <el-button size="small" @click="closeWiz">关 闭</el-button>
        <el-button size="small" type="primary" @click="closeWiz">查看结果</el-button>
      </template>
    </el-dialog>
  </div>

  <div v-else class="pt-page"><div class="pt-card pt-fill load-fill"><span class="load-txt">{{ failed ? '数据加载失败' : '数据加载中…' }}</span></div></div>
</template>

<!-- P7 预想故障集（原型 fault-set.html 移植；向导方式下拉去保电组） -->
<script setup>
import { Cpu, EditPen, InfoFilled, Lock, MagicStick, Sort, WarningFilled } from '@element-plus/icons-vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { computed, nextTick, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { createFaults, faultSetSummary } from '../../api/plan'

const route = useRoute()
const router = useRouter()

const TYPES = ['线路故障跳闸', '线路短路', '变压器跳闸', '母线失压', '接地故障', '设备过载']
const TYPE_CLS = { 线路故障跳闸: 'ft-line', 线路短路: 'ft-line', 变压器跳闸: 'ft-tr', 母线失压: 'ft-bus', 接地故障: 'ft-line', 设备过载: 'ft-ovr' }
const RK_CLS = { 高: 'high', 中: 'mid', 低: 'low' }

const d = ref(null)
const failed = ref(false)
const faults = ref([])
const fType = ref('')
const fRisk = ref('')
const cur = ref(null)
const wiz = ref(false)
const step = ref(0)
const prog = ref(0)
const wzTypes = ref(['线路故障跳闸'])
const wzMode = ref('正常方式')
const wzLocked = ref(false)
const tree = ref([])
const treeRef = ref(null)
const fromMnt = ref('')
const fromMntName = ref('')
const figPick = ref('')

const modeOptions = [
  { label: '#2026-0901 1116 岷大牵线停电检修（09-01 ~ 09-04）', value: '#2026-0901 1116 岷大牵线检修' },
  { label: '#2026-0857 陇西变 #2 主变检修（09-02 ~ 09-05）', value: '#2026-0857 主变检修' },
  { label: '#2026-0862 110kV 陇通Ⅱ回线路检修（09-10 ~ 09-11）', value: '#2026-0862 Ⅱ回检修' },
  { label: '#2026-0849 35kV 渭源～莲麓线检修（08-30 ~ 09-01 · 计划变更）', value: '#2026-0849 渭莲线检修' }
]

const rows = computed(() => faults.value.filter(f => (!fType.value || f.type === fType.value) && (!fRisk.value || f.rk === fRisk.value)))
const isMntMode = computed(() => wzMode.value.indexOf('#2026-0901') >= 0)
const isMainArea = computed(() => wzMode.value === '正常方式' || isMntMode.value)

const lrColor = v => (v >= 100 ? '#ff4d5e' : (v >= 90 ? '#ffd34a' : (v >= 80 ? '#ffb84d' : '#00ff9d')))
const rowCls = o => (o.row.rk === '高' ? 'row-high' : '')

onMounted(async () => {
  try {
    d.value = await faultSetSummary()
    faults.value = d.value.faults
    buildTree(d.value.stations, d.value.lines)
  } catch (e) {
    failed.value = true
    return
  }
  /* P4 检修计划带入：人工编制——自动开向导并预填/锁定方式；dev=红点直达 */
  const tk = route.query.ticket
  if (route.query.from === 'mnt' && tk) {
    fromMnt.value = tk
    fromMntName.value = tk === '#2026-0901' ? '1116 岷大牵线停电检修 09-01~09-04 · 检修期间 1114 漳大牵线单电源供大草滩牵引变' : '检修计划'
    const hit = faults.value.filter(f => f.mode.indexOf(tk) >= 0)[0]
    cur.value = hit || faults.value[0]
    wzMode.value = tk === '#2026-0901' ? '#2026-0901 1116 岷大牵线检修' : wzMode.value
    wzLocked.value = tk === '#2026-0901'
    wzTypes.value = ['线路故障跳闸']
    const dv = route.query.dev
    if (dv === '1114' || dv === '1116') {
      ElMessageBox.confirm(
        '<div style="text-align:left;line-height:2">' +
        '<b>故障类型：</b>线路故障跳闸<br>' +
        '<b>故障位置：</b>110kV ' + (dv === '1114' ? '1114 漳大牵线（漳县变～大草滩牵引变）' : '1116 岷大牵线（岷县变～大草滩牵引变）') + '<br>' +
        '<b>运行方式：</b>' + wzMode.value + '（已按检修单锁定）<br>' +
        '<span style="color:#8fa8c9;font-size:12px">创建后系统自动 N-1 校核定级，并携带要素进入预案编制。</span></div>',
        '从方式风险一键创建预想故障',
        { confirmButtonText: '一键创建 · 进入编制', cancelButtonText: '手工走向导', type: 'info', dangerouslyUseHTMLString: true }
      ).then(() => {
        ElMessage.success('预想故障 ' + cur.value.id + ' 已创建 · N-1 校核定级（高风险）· 携带要素进入预案编制…')
        setTimeout(genPlan, 700)
      }).catch(() => {
        nextTick(() => { wiz.value = true; step.value = 1; prog.value = 0; pickLine(dv) })
      })
    } else {
      nextTick(() => { wiz.value = true; step.value = 0; prog.value = 0 })
    }
  }
})

function pickLine(code) {
  figPick.value = code
  const key = code === '1114' ? 's07-110-line-l31' : 's04-110-line-l32'
  const apply = () => { if (treeRef.value) treeRef.value.setChecked(key, true) }
  treeRef.value ? apply() : nextTick(apply)
  ElMessage.success('已设置故障点：110kV ' + (code === '1114' ? '1114 漳大牵线（漳县变～大草滩牵引变）' : '1116 岷大牵线（岷县变～大草滩牵引变）'))
}

function buildTree(stations, lines) {
  const byS = {}
  const st = {}
  stations.forEach(s => {
    st[s.id] = s
    const key = s.id + '-' + s.voltage
    ;(byS[s.name] = byS[s.name] || []).push({
      label: s.voltage + 'kV 设备',
      k: key,
      children: [
        { label: s.voltage + 'kV 母线', k: key + '-bus' },
        { label: '#1 主变 / #2 主变', k: key + '-tr' }
      ]
    })
  })
  lines.forEach(l => {
    const f = st[l.from]
    const t = st[l.to]
    if (!f || !t) return
    const grp = (byS[f.name] || []).filter(g => g.k === f.id + '-' + l.voltage)[0]
    if (grp) grp.children.push({ label: l.name, k: f.id + '-' + l.voltage + '-line-' + l.id })
  })
  tree.value = stations.map(s => ({ label: s.name + '（' + s.voltage + 'kV）', k: s.id, children: byS[s.name] || [] }))
}

function openWiz() {
  wzLocked.value = false
  wzMode.value = '正常方式'
  wiz.value = true
  step.value = 0
  prog.value = 0
}

function closeWiz() {
  wiz.value = false
  step.value = 0
  prog.value = 0
}

function run() {
  step.value = 2
  prog.value = 0
  const t = setInterval(() => {
    prog.value += 7 + Math.round(Math.random() * 8)
    if (prog.value >= 100) {
      prog.value = 100
      clearInterval(t)
      const ns = [
        { type: wzTypes.value[0] || '线路故障跳闸', loc: '110kV 1114 漳大牵线（新生成·扫描项 1）', mode: wzMode.value, ovr: 1, lr: 93, rk: '中', desc: 'N-1 扫描新发现 · 潮流转移可行' },
        { type: wzTypes.value[0] || '线路故障跳闸', loc: '110kV 漳县变—岷县变线（新生成·扫描项 2）', mode: wzMode.value, ovr: 0, lr: 71, rk: '低', desc: 'N-1 校核通过' },
        { type: wzTypes.value[1] || '母线失压', loc: '漳县变 110kV Ⅱ段母线（新生成·扫描项 3）', mode: wzMode.value, ovr: 2, lr: 104, rk: '高', desc: '越限 2 项 · 需限负荷' }
      ]
      createFaults(ns).then(created => {
        faults.value = created.concat(faults.value)
        ElMessage.success('预想故障编制完成：N-1 校核通过并定级入库（新增 ' + created.length + ' 条，其中高风险 1 条），可直接选行生成处置预案')
      }).catch(() => {})
    }
  }, 160)
}

function genPlan() {
  router.push({ path: '/plan-edit', query: { fault: cur.value.id + '|' + cur.value.type + '|' + cur.value.loc + '|' + cur.value.mode } })
}
</script>

<style scoped>
.mono { font-family: Consolas, monospace; }
.mono.cyan { color: #7fe0ff; }
.ps-num.cyan { color: #00d4ff; text-shadow: 0 0 12px #00d4ff; }
.ps-num.amber { color: #ffd34a; text-shadow: 0 0 12px #ffd34a; }
.ps-num.green { color: #00ff9d; text-shadow: 0 0 12px #00ff9d; }
.tbl-grow { flex: 1 1 0; min-height: 0; }
.load-fill { align-items: center; justify-content: center; }
.load-txt { color: var(--pt-text2); letter-spacing: 2px; }

.stat-strip { flex: 0 0 96px; display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; }
.stat-card { display: flex; align-items: center; gap: 16px; padding: 0 18px; }
.ps-num { font-size: 29px; font-weight: bold; line-height: 1; font-family: Consolas, monospace; }
.ps-label { font-size: 12px; color: var(--pt-text2); letter-spacing: 2px; margin-bottom: 5px; }
.ps-sub { font-size: 11px; color: var(--pt-text2); margin-top: 4px; }
.gen-btn-card { display: flex; align-items: center; justify-content: center; }
.gen-btn { width: 86%; height: 52px; font-size: 15px; letter-spacing: 3px; font-weight: bold; white-space: nowrap; background: linear-gradient(90deg, #0079c4, #00d4ff); border: none; color: #04101f; box-shadow: 0 0 20px rgba(0, 212, 255, .45); transition: all .25s; }
.gen-btn:hover { box-shadow: 0 0 34px rgba(0, 212, 255, .85); transform: translateY(-1px); color: #04101f; }

.from-bar { flex: none; padding: 8px 16px; display: flex; align-items: center; gap: 10px; font-size: 12.5px; border-color: rgba(255, 211, 74, .45); }
.from-txt { color: #ffe8a8; }
.from-txt b { font-family: Consolas, monospace; }
.from-tip { color: var(--pt-text2); }
.from-tip b { color: #ffe8a8; font-weight: normal; }

.tbl-card { display: flex; flex-direction: column; }
.tbl-head { display: flex; align-items: center; gap: 10px; margin-bottom: 10px; flex-wrap: wrap; }
.tbl-head .pt-card-title { margin: 0; }
.t-sub { font-size: 11px; color: var(--pt-text2); font-weight: normal; letter-spacing: 0; margin-left: 8px; font-style: normal; }
.tbl-filters { margin-left: auto; display: flex; align-items: center; gap: 10px; }

.ft-tag { font-size: 11px; padding: 1px 8px; border-radius: 3px; white-space: nowrap; }
.ft-line { background: rgba(0, 212, 255, .13); color: #7fe0ff; border: 1px solid rgba(0, 212, 255, .4); }
.ft-tr { background: rgba(255, 211, 74, .12); color: #ffe8a8; border: 1px solid rgba(255, 211, 74, .4); }
.ft-bus { background: rgba(167, 139, 250, .14); color: #d9ccff; border: 1px solid rgba(167, 139, 250, .4); }
.ft-ovr { background: rgba(255, 120, 80, .12); color: #ffab8f; border: 1px solid rgba(255, 120, 80, .4); }
.rk-high { background: rgba(255, 77, 94, .16); color: #ff8ba0; border: 1px solid rgba(255, 77, 94, .5); font-weight: bold; }
.rk-mid { background: rgba(255, 211, 74, .12); color: #ffe8a8; border: 1px solid rgba(255, 211, 74, .4); }
.rk-low { background: rgba(143, 168, 201, .1); color: #a9bdd6; border: 1px solid rgba(143, 168, 201, .35); }
:deep(.row-high td) { background: rgba(255, 77, 94, .07) !important; }
.ovr-num { color: #ff8ba0; font-family: Consolas, monospace; }
.ok-num { color: #7dffc4; font-family: Consolas, monospace; font-weight: normal; }
.lost { color: #ff4d5e; font-family: Consolas, monospace; }
.lr-bar { display: inline-block; width: 64px; height: 5px; border-radius: 3px; background: rgba(143, 168, 201, .15); vertical-align: middle; margin-right: 6px; overflow: hidden; }
.lr-bar i { display: block; height: 100%; border-radius: 3px; }

.bottom-bar { flex: 0 0 50px; display: flex; align-items: center; gap: 14px; padding: 0 16px; font-size: 12.5px; }
.sel-txt { color: #eaf6ff; }
.sel-mode { color: var(--pt-text2); }

.lock-card { border: 1px solid rgba(0, 255, 157, .35); background: rgba(0, 255, 157, .05); border-radius: 5px; padding: 10px 12px; margin-bottom: 10px; }
.lock-title { font-size: 12.5px; color: #7dffc4; display: flex; align-items: center; gap: 5px; }
.lock-title span { color: var(--pt-text2); font-weight: normal; }
.lock-mode { font-size: 12px; color: #eaf6ff; margin-top: 6px; font-family: Consolas, monospace; }
.lock-tip { font-size: 11px; color: var(--pt-text2); margin-top: 5px; }
.wz-types :deep(.el-checkbox) { display: block; margin: 0 0 8px 0; }
.wz-tip { font-size: 11px; color: var(--pt-text2); margin-top: 6px; line-height: 1.8; }
.wz-tip b { color: #ffe8a8; font-weight: normal; }

.area-fig { border: 1px solid rgba(0, 212, 255, .22); border-radius: 4px; background: rgba(0, 212, 255, .04); padding: 4px 8px; margin-bottom: 8px; }
.area-cap { font-size: 11.5px; color: #7fe0ff; letter-spacing: 1px; }
.area-cap span { color: var(--pt-text2); font-weight: normal; letter-spacing: 0; }
.area-cap b { color: #ffe8a8; font-weight: normal; }
.tree-tip { font-size: 12px; color: var(--pt-text2); margin-bottom: 8px; }
.dev-tree { max-height: 300px; overflow: auto; border: 1px solid rgba(0, 212, 255, .2); border-radius: 4px; padding: 8px; background: rgba(6, 16, 38, .4); }
.prog-view { text-align: center; padding: 20px 0; }
.prog-txt { margin-top: 14px; font-size: 13px; color: #dcecff; }
</style>
