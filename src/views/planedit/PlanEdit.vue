<template>
  <div class="pt-page" v-if="d">
    <!-- 顶栏 -->
    <div class="pt-card pt-corner acc-cyan top-bar">
      <i class="c1"></i><i class="c2"></i>
      <div class="tb-main">
        <div class="tb-title-row">
          <span class="tb-name" :title="cover.title">{{ cover.title }}</span>
          <span class="tb-plan-no" v-if="planNo">{{ planNo }}</span>
        </div>
        <div class="tb-meta">
          <span class="tb-ready" :class="{ blocked: !canExport }" :title="exportStatusTitle">
            {{ canExport ? '可导出' : '待完善 ' + exportBlockers.length + ' 项' }}
          </span>
          <span class="tb-fault" v-if="faultCode" :title="d.faultIn">
            <el-icon><Link /></el-icon>{{ faultCode }}
            <a class="chg" @click="router.push('/fault-set')">更换</a>
          </span>
        </div>
      </div>
      <div class="tb-btns">
        <el-button class="top-icon-btn" size="small" circle title="预案预览" aria-label="预案预览" @click="preview = true">
          <el-icon><View /></el-icon>
        </el-button>
        <el-button class="top-icon-btn" size="small" circle title="送仿真自校" aria-label="送仿真自校" @click="selfCheck">
          <el-icon><DataAnalysis /></el-icon>
        </el-button>
        <el-button size="small" @click="saveDraft">保存草稿</el-button>
        <el-button size="small" :disabled="!canExport" @click="exportWord">导出 Word</el-button>
        <el-button size="small" type="primary" :loading="submitting" :disabled="submitting" @click="submit"><el-icon><Promotion /></el-icon>&nbsp;提交审批</el-button>
        <GooeyDeleteConfirm
          class="top-delete"
          :open="deleteOpen"
          :loading="deleting"
          :disabled="!planNo || deleting"
          trigger-title="删除当前预案"
          heading="删除当前预案"
          :message="deleteMessage"
          confirm-text="确认删除"
          cancel-text="返回编辑"
          @update:open="deleteOpen = $event"
          @confirm="deleteCurrentPlan"
        />
      </div>
    </div>

    <div class="edit-row">
      <!-- 左：章节导航 -->
      <div class="pt-card pt-corner acc-blue pt-fill ch-nav">
        <i class="c1"></i><i class="c2"></i>
        <div class="pt-card-title nav-title">预案章节</div>
        <div class="ch-list">
          <div class="ch-item" v-for="(c, i) in chapters" :key="c.k" :class="{ active: cur === c.k }" @click="cur = c.k">
            <span class="ch-idx">{{ (i + 1) < 10 ? '0' + (i + 1) : i + 1 }}</span>
            <span>{{ c.name }}</span>
            <span class="ch-dot" :class="'dot-' + c.state"></span>
          </div>
        </div>
        <div class="ch-foot">
          <div class="legend-line">
            <span><i class="ch-dot dot-auto"></i>自动生成</span>
            <span><i class="ch-dot dot-edit"></i>已编辑</span>
            <span><i class="ch-dot dot-reserve"></i>预留</span>
            <span><i class="ch-dot dot-todo"></i>待完善</span>
          </div>
          <el-progress :percentage="donePct" :stroke-width="10" color="#00d4ff" />
        </div>
      </div>

      <!-- 右：章节内容 -->
      <div class="pt-card pt-corner acc-cyan pt-fill ch-panel">
        <i class="c1"></i><i class="c2"></i>

        <template v-if="cur === 'cover'">
          <div class="pt-card-title">封面信息</div>
          <div class="ch-body">
            <div class="doc-box cover-box">
              <div class="cover-t">{{ cover.title }}</div>
              <div class="cover-s">国网定西供电公司电力调度中心 · {{ cover.month }}</div>
            </div>
            <div class="f-row"><span class="fl">预案名称</span><el-input v-model="cover.title" size="small" @input="markChapter('cover')" /></div>
            <div class="f-row"><span class="fl">编　制</span><el-input v-model="cover.author" size="small" @input="markChapter('cover')" /></div>
            <div class="f-row"><span class="fl">审　核</span><el-input v-model="cover.auditor" size="small" placeholder="审批通过后填写" @input="markChapter('cover')" /></div>
            <div class="f-row"><span class="fl">批　准</span><el-input v-model="cover.approver" size="small" placeholder="审批通过后填写" @input="markChapter('cover')" /></div>
            <div class="f-row"><span class="fl">编制单位</span><el-input v-model="cover.org" size="small" @input="markChapter('cover')" /></div>
            <div class="f-row"><span class="fl">编制日期</span><el-input v-model="cover.month" size="small" placeholder="2026年11月" @input="markChapter('cover')" /></div>
            <el-alert
              v-if="exportBlockers.length"
              type="warning"
              :closable="false"
              show-icon
              title="正式导出条件"
              style="margin-top:12px"
            >
              <div v-for="(b, i) in exportBlockers" :key="i">{{ i + 1 }}. {{ b }}</div>
            </el-alert>
          </div>
        </template>

        <template v-else-if="cur === 'risk'">
          <div class="pt-card-title">风险分析
            <el-button size="small" style="margin-left:12px" @click="rerollRisk"><el-icon><Refresh /></el-icon>&nbsp;重新生成</el-button>
            <el-button size="small" type="warning" plain @click="openReg"><el-icon><Search /></el-icon>&nbsp;对照规程条款</el-button>
          </div>
          <div class="ch-body">
            <div class="doc-box">{{ d.riskText }}</div>
            <div v-if="regQuoted" class="reg-quoted">已引用条款：{{ regQuoted }}</div>
            <div class="risk-chips">
              <div class="rc warn" v-if="riskFacts.eventLevel">
                <el-icon><Warning /></el-icon>事件等级<b>{{ riskFacts.eventLevel }}</b>
              </div>
              <div class="rc warn" v-if="riskFacts.lossMw > 0">
                减供负荷<b>{{ formatNumber(riskFacts.lossMw) }} MW</b>
                <span class="rc-sub">占 {{ formatPercent(riskFacts.lossRatio) }}</span>
              </div>
              <div class="rc" :class="{ warn: riskFacts.overLimitCount > 0 }">
                <el-icon><Warning v-if="riskFacts.overLimitCount > 0" /><CircleCheck v-else /></el-icon>
                越限 / 失压<b>{{ riskFacts.overLimitCount > 0 ? riskFacts.overLimitCount + ' 项' : '无' }}</b>
              </div>
              <div class="rc" :class="{ warn: riskFacts.maxLoadRate > 100 }">
                最大负载率<b>{{ riskFacts.maxLoadRate || 0 }}%</b>
              </div>
            </div>
          </div>
        </template>

        <template v-else-if="cur === 'work'">
          <div class="pt-card-title chapter-title">
            <span>二、工作内容及停电范围<em class="chapter-count">{{ works.length }} 项</em></span>
            <el-button size="small" plain :icon="Plus" @click="addWorkItem">添加检修项</el-button>
          </div>
          <div class="ch-body">
            <el-table :data="works" size="small" border class="work-table" empty-text="暂无检修项，可点击右上角添加">
              <el-table-column prop="no" label="序号" width="46" align="center" />
              <el-table-column label="变电站(线路)" width="150">
                <template #default="s"><el-input v-model="s.row.st" size="small" @input="markChapter('work')" /></template>
              </el-table-column>
              <el-table-column label="停电范围" min-width="200">
                <template #default="s"><el-input v-model="s.row.scope" type="textarea" :autosize="{ minRows: 2, maxRows: 4 }" size="small" @input="markChapter('work')" /></template>
              </el-table-column>
              <el-table-column label="检修、施工项目及内容" min-width="230">
                <template #default="s"><el-input v-model="s.row.item" type="textarea" :autosize="{ minRows: 2, maxRows: 5 }" size="small" @input="markChapter('work')" /></template>
              </el-table-column>
              <el-table-column label="停电时间" width="150">
                <template #default="s"><el-input v-model="s.row.time" type="textarea" :autosize="{ minRows: 2, maxRows: 3 }" size="small" @input="markChapter('work')" /></template>
              </el-table-column>
              <el-table-column label="负责单位" width="130">
                <template #default="s"><el-input v-model="s.row.unit" size="small" @input="markChapter('work')" /></template>
              </el-table-column>
              <el-table-column label="操作" width="54" align="center" fixed="right">
                <template #default="s">
                  <el-button
                    link
                    type="danger"
                    :icon="Delete"
                    title="移除检修项"
                    aria-label="移除检修项"
                    @click="removeWorkItem(s.$index)"
                  />
                </template>
              </el-table-column>
            </el-table>
          </div>
        </template>

        <template v-else-if="cur === 'net'">
          <div class="pt-card-title">一、网架结构示意图</div>
          <div class="ch-body">
            <div class="doc-box net-box">
              <PlanFigure :figure="d.figure || { nodes: [], edges: [] }" dark />
            </div>
            <div class="net-note">
              <el-icon style="vertical-align:-2px"><InfoFilled /></el-icon>
              <template v-if="d.figure?.source === 'MODEL_TOPO_MAPPED'">
                按全网拓扑生成 · 测试映射：{{ d.figure.mappingFrom }} → {{ d.figure.mappedStation }}；
              </template>
              <template v-else>
                当前为临时拓扑回退图；
              </template>
              可在
              <a class="chg" @click="router.push('/topology')">全网拓扑</a> / <a class="chg" @click="router.push('/station')">厂站接线图</a> 中查看详细模型。
            </div>
          </div>
        </template>

        <template v-else-if="cur === 'normal'">
          <div class="pt-card-title">三、系统正常运行方式</div>
          <div class="ch-body">
            <el-input type="textarea" :rows="6" v-model="normalText" @input="markChapter('normal')" />
          </div>
        </template>

        <template v-else-if="cur === 'load'">
          <div class="pt-card-title">四、近期负荷情况</div>
          <div v-if="d.loadDataSource === 'MODEL_LOAD'" class="load-snapshot">
            <span>数据源 <b>MODEL_LOAD</b></span>
            <span v-if="d.loadMappedStation">映射厂站 <b>{{ d.loadMappedStation }}</b></span>
            <span v-if="d.simulationSnapshotTime">快照 <b>{{ d.simulationSnapshotTime }}</b></span>
          </div>
          <div class="ch-body">
            <el-input type="textarea" :rows="4" v-model="loadText" @input="markChapter('load')" />
            <div class="kv-form">
              <div class="f-row"><span class="fl">{{ d.affectedObject || '受影响厂站' }}</span><b>{{ formatNumber(d.affectedLoadMw) }} MW</b></div>
              <div class="f-row"><span class="fl">定西电网总负荷</span><b>{{ formatNumber(d.totalLoadMw) }} MW</b></div>
              <div class="f-row"><span class="fl">失压负荷占比</span><b>{{ formatPercent(d.lossRatio) }}</b></div>
            </div>
          </div>
        </template>

        <template v-else-if="cur === 'adj'">
          <div class="pt-card-title">五、检修期间运行方式调整</div>
          <div class="ch-body">
            <el-input type="textarea" :rows="7" v-model="adjText" @input="markChapter('adj')" />
          </div>
        </template>

        <template v-else-if="cur === 'danger'">
          <div class="pt-card-title">六、危险点预控</div>
          <div class="ch-body">
            <div v-for="(dv, i) in dangers" :key="i" class="step-item danger-item">
              <el-input v-model="dv.dept" size="small" class="dept-input" @input="markChapter('danger')" />
              <el-input type="textarea" :rows="2" v-model="dv.text" class="step-txt" @input="markChapter('danger')" />
            </div>
            <div v-if="dangers.length !== 7" class="section-hint warn">
              正式模板需要 7 条危险点预控措施，当前 {{ dangers.length }} 条。
            </div>
          </div>
        </template>

        <template v-else-if="cur === 'steps'">
          <div class="pt-card-title">七、事故预案</div>
          <div class="ch-body">
            <div class="scn-title">{{ d.scenTitle }}</div>
            <div class="step-list">
              <div v-for="(s, i) in steps" :key="i" class="step-item" :class="{ branch: s.br }">
                <span class="step-no">{{ s.no }}</span>
                <span v-if="s.br" class="br-badge">分支</span>
                <el-input v-if="!s.br" v-model="s.role" size="small" class="role-input" @input="markChapter('steps')" />
                <div class="step-edit">
                  <el-input v-model="s.text" size="small" @input="markChapter('steps')" />
                  <div v-if="s.br" class="branch-children">
                    <el-input v-for="(child, ci) in s.children || []" :key="ci" v-model="s.children[ci]" size="small" @input="markChapter('steps')" />
                  </div>
                </div>
              </div>
            </div>
            <div v-if="steps.length !== 9" class="section-hint warn">
              正式模板需要 9 个主步骤，当前 {{ steps.length }} 个。
            </div>
          </div>
        </template>

        <template v-else-if="cur === 'transfer'">
          <div class="pt-card-title">八、配网转供方案</div>
          <div class="ch-body">
            <div class="transfer-reserve"><span>暂未配置配网转供方案</span></div>
          </div>
        </template>

      </div>
    </div>

    <!-- 对照《安全事故调查规程》条款 -->
    <el-dialog v-model="regDlg" width="720px" top="6vh" title="对照《国家电网有限公司安全事故调查规程》— 电网事件分级条款">
      <div class="reg-head">
        <el-input v-model="regKw" size="small" placeholder="搜索条款号 / 类别 / 内容（如：减供负荷、4.2.6）" style="width:320px" clearable @input="loadRegs" />
        <span class="reg-tip">勾选条款后点"插入所选条款"，将替换风险分析段中的引用句</span>
      </div>
      <div class="reg-list pt-scroll">
        <template v-for="g in regGroups" :key="g.name">
          <div class="reg-group">{{ g.name }}（{{ g.items.length }} 条）</div>
          <el-checkbox-group v-model="regChecked">
            <div v-for="c in g.items" :key="c.clause" class="reg-item">
              <el-checkbox :label="c.clause">
                <b class="reg-no">{{ c.clause }}</b>
                <span v-if="c.category" class="reg-cat">{{ c.category }}</span>
              </el-checkbox>
              <div class="reg-content">{{ c.content }}</div>
            </div>
          </el-checkbox-group>
        </template>
        <div v-if="!regGroups.length" class="reg-empty">未匹配到条款</div>
      </div>
      <template #footer>
        <el-button size="small" @click="regDlg = false">取 消</el-button>
        <el-button size="small" type="primary" :disabled="!regChecked.length" @click="insertRegs">插入所选条款（{{ regChecked.length }}）</el-button>
      </template>
    </el-dialog>

    <!-- 预案预览（Word 文档版式） -->
    <div class="pv-mask" v-if="preview">
      <div class="pv-top">
        <el-icon style="font-size:18px;color:#7dffc4"><Document /></el-icon>
        <span class="pv-t">预案预览</span>
        <span class="pv-sub">与"导出 Word"同版式 · 内容随编制实时更新</span>
        <el-button size="small" style="margin-left:auto" @click="preview = false">关闭预览</el-button>
      </div>
      <div class="pv-scroll">
        <div class="pv-paper cover">
          <div class="pv-doc-title">{{ cover.title }}</div>
          <div class="pv-cover-mid">
            <div class="pv-cover-row"><span class="k">批 准：</span><span class="v">{{ cover.approver || '　' }}</span></div>
            <div class="pv-cover-row"><span class="k">审 核：</span><span class="v">{{ cover.auditor || '　' }}</span></div>
            <div class="pv-cover-row"><span class="k">编 制：</span><span class="v">{{ cover.author || '　' }}</span></div>
          </div>
          <div class="pv-cover-foot">{{ cover.org }}<br>{{ cover.month }}</div>
        </div>

        <div class="pv-paper">
          <p class="pv-p">{{ d.riskText }}</p>
          <div class="pv-h">一、网架结构示意图</div>
          <div class="pv-net">
            <PlanFigure :figure="d.figure || { nodes: [], edges: [] }" />
          </div>
          <div class="pv-h">二、工作内容及停电范围</div>
          <table class="pv-tbl">
            <thead>
              <tr><th style="width:36px">序号</th><th style="width:100px">变电站(线路)</th><th>停电范围</th><th>检修、施工项目及内容</th><th style="width:120px">停电时间</th><th style="width:86px">负责单位</th></tr>
            </thead>
            <tbody>
              <tr v-for="w in works" :key="w.no">
                <td class="c">{{ w.no }}</td><td>{{ w.st }}</td><td>{{ w.scope }}</td><td>{{ w.item }}</td><td>{{ w.time }}</td><td>{{ w.unit }}</td>
              </tr>
            </tbody>
          </table>
          <div class="pv-h">三、系统正常运行方式</div>
          <p class="pv-p" v-for="(ln, i) in normalText.split('\n')" :key="'n' + i">{{ ln }}</p>
          <div class="pv-h">四、近期负荷情况</div>
          <p class="pv-p">{{ loadText }}</p>
          <div class="pv-h">五、检修期间运行方式调整</div>
          <p class="pv-p" v-for="(ln, i) in adjText.split('\n')" :key="'a' + i">{{ ln }}</p>
          <div class="pv-h">六、危险点预控</div>
          <p class="pv-p" v-for="(dv, i) in dangers" :key="'d' + i">{{ dv.dept }}{{ dv.text }}</p>
          <div class="pv-h">七、事故预案</div>
          <div class="pv-scen">{{ d.scenTitle }}</div>
          <template v-for="(s, i) in steps" :key="'s' + i">
            <p class="pv-p noind">{{ s.no }}{{ s.br ? '' : s.role }}{{ s.text }}</p>
            <p class="pv-p noind branch-preview" v-for="(child, ci) in s.children || []" :key="'c' + ci">{{ child }}</p>
          </template>
          <div class="pv-h">八、配网转供方案</div>
          <div class="pv-reserve"></div>
        </div>
      </div>
    </div>
  </div>

  <div v-else class="pt-page"><div class="pt-card pt-fill load-fill"><span class="load-txt">{{ failed ? '数据加载失败' : '数据加载中…' }}</span></div></div>
</template>

<!-- P8 预案编制（原型 plan-edit.html 移植；9-04 决议：强送失败分支一句转供、一次审批） -->
<script setup>
import { CircleCheck, DataAnalysis, Delete, Document, InfoFilled, Link, Plus, Promotion, Refresh, Search, View, Warning } from '@element-plus/icons-vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { computed, onMounted, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import GooeyDeleteConfirm from '../../components/GooeyDeleteConfirm.vue'
import PlanFigure from './PlanFigure.vue'
import { deletePlan, downloadBlob, exportPlanWord, listRegulations, planEditDraft, regeneratePlanDraft, savePlanDraft, submitPlanForApproval } from '../../api/plan'

const route = useRoute()
const router = useRouter()

const d = ref(null)
const failed = ref(false)
const cur = ref('risk')
const preview = ref(false)
const planNo = ref('')
const deleteOpen = ref(false)
const deleting = ref(false)
const submitting = ref(false)
const chapters = reactive([
  { k: 'cover', name: '封面信息', state: 'auto' },
  { k: 'risk', name: '风险分析', state: 'auto' },
  { k: 'net', name: '一、网架结构示意图', state: 'auto' },
  { k: 'work', name: '二、工作内容及停电范围', state: 'auto' },
  { k: 'normal', name: '三、系统正常运行方式', state: 'auto' },
  { k: 'load', name: '四、近期负荷情况', state: 'auto' },
  { k: 'adj', name: '五、检修期间运行方式调整', state: 'auto' },
  { k: 'danger', name: '六、危险点预控', state: 'auto' },
  { k: 'steps', name: '七、事故预案', state: 'auto' },
  { k: 'transfer', name: '八、配网转供方案', state: 'reserve' }
])
const cover = ref({})
const works = ref([])
const dangers = ref([])
const steps = ref([])
const normalText = ref('')
const loadText = ref('')
const adjText = ref('')

const donePct = computed(() => Math.round(chapters.filter(c => c.state !== 'todo').length / chapters.length * 100))
const riskFacts = computed(() => d.value?.riskFacts || {})
const exportBlockers = computed(() => {
  if (!d.value) return ['预案数据未加载']
  const blockers = [...(d.value.exportReadiness?.blockers || [])]
  if (d.value.templateAvailable === false) blockers.push(d.value.templateReason || '未配置正式模板')
  if (!cover.value?.title) blockers.push('预案名称为空')
  if (!normalText.value) blockers.push('正常运行方式为空')
  if (!loadText.value) blockers.push('近期负荷为空')
  if (!adjText.value) blockers.push('检修期间运行方式调整为空')
  if (!works.value.length) blockers.push('工作内容及停电范围为空')
  if ((dangers.value || []).length !== 7) blockers.push('危险点预控必须为 7 条')
  if ((steps.value || []).length !== 9) blockers.push('处置步骤必须为 9 个主步骤')
  if ((d.value.figure?.nodes || []).length === 0) blockers.push('网架结构示意图为空')
  const scanText = `${d.value.riskText || ''} ${d.value.faultObject || ''} ${d.value.scenTitle || ''}`
  if (/新生成|扫描项/.test(scanText)) blockers.push('正文仍含扫描临时名称')
  return [...new Set(blockers.filter(Boolean))]
})
const canExport = computed(() => exportBlockers.value.length === 0)
const faultCode = computed(() => String(d.value?.faultIn || '').trim().split(/\s+/)[0] || '')
const exportStatusTitle = computed(() => {
  const template = d.value?.templateName || '未配置正式模板'
  return canExport.value
    ? `${template}；正式导出条件已满足`
    : `${template}；${exportBlockers.value.join('；')}`
})
const deleteMessage = computed(() => {
  const title = cover.value.title || '当前预案'
  return `将删除 ${planNo.value || title}「${title}」及其审批留痕。`
})

onMounted(async () => {
  try {
    const data = await planEditDraft({
      fault: route.query.fault || '',
      plan: route.query.plan || ''
    })
    applyDraft(data)
  } catch (e) {
    failed.value = true
  }
})

function applyDraft(data) {
  d.value = data
  planNo.value = data.planNo || data.pno || route.query.plan || ''
  cover.value = data.cover || {}
  works.value = data.works || []
  dangers.value = data.dangers || []
  steps.value = data.steps || []
  normalText.value = data.normalText || ''
  loadText.value = data.loadText || ''
  adjText.value = data.adjText || ''
  applySectionState(data.sectionState)
}

function applySectionState(state) {
  if (!state) return
  chapters.forEach(ch => {
    if (state[ch.k]) ch.state = state[ch.k]
  })
}

function markChapter(key) {
  const chapter = chapters.find(item => item.k === key)
  if (chapter && chapter.state !== 'reserve') chapter.state = 'edit'
}

function addWorkItem() {
  works.value.push({
    no: works.value.length + 1,
    st: '110kV线路',
    scope: '',
    item: '',
    time: '',
    unit: '输电运检中心'
  })
  markChapter('work')
}

function removeWorkItem(index) {
  if (index < 0 || index >= works.value.length) return
  works.value.splice(index, 1)
  works.value.forEach((item, itemIndex) => { item.no = itemIndex + 1 })
  markChapter('work')
}

async function rerollRisk() {
  if (!planNo.value) return
  try {
    await ElMessageBox.confirm(
      '重新生成将按当前预想故障和 OMS 检修计划覆盖自动生成章节，人工修改的正文会被替换。确认继续？',
      '重新生成预案正文',
      { confirmButtonText: '重新生成', cancelButtonText: '取消', type: 'warning' }
    )
    const data = await regeneratePlanDraft(planNo.value)
    applyDraft(data)
    ElMessage.success('已按当前故障、检修计划、负荷和规程条款重新生成')
  } catch (e) {
    if (e !== 'cancel' && e !== 'close') ElMessage.error(e.message || '重新生成失败')
  }
}

/* ---- 对照规程条款（REGULATION_CLAUSE，用户整理版导入） ---- */
const regDlg = ref(false)
const regKw = ref('')
const regulations = ref([])
const regChecked = ref([])
const regQuoted = ref('')

const regGroups = computed(() => {
  const by = {}
  regulations.value.forEach(c => {
    ;(by[c.levelName || '其他'] = by[c.levelName || '其他'] || []).push(c)
  })
  return Object.keys(by).map(name => ({ name, items: by[name] }))
})

function openReg() {
  regDlg.value = true
  if (!regulations.value.length) loadRegs()
}

function loadRegs() {
  listRegulations(regKw.value.trim()).then(list => {
    regulations.value = list
  }).catch(() => {})
}

function insertRegs() {
  const sel = regulations.value.filter(c => regChecked.value.includes(c.clause))
  if (!sel.length) return
  const quote = '参照《国家电网有限公司安全事故调查规程》' +
    sel.map(s => '"' + s.clause + (s.category ? ' ' + s.category : '') + '"').join('') + '条款'
  const re = /参照《国家电网有限公司安全事故调查规程》[^；]*条款/
  if (re.test(d.value.riskText)) {
    d.value.riskText = d.value.riskText.replace(re, quote)
  } else {
    d.value.riskText = d.value.riskText.replace(/([；。])?$/, m => (m || '；') + quote + '，') + '存在相应等级电网事件风险'
  }
  regQuoted.value = sel.map(s => s.clause).join('、')
  chapters[1].state = 'edit'
  regDlg.value = false
  ElMessage.success('已插入 ' + sel.length + ' 条规程条款引用（保存草稿后落库）')
}

function saveDraft() {
  if (!planNo.value) {
    ElMessage.error('预案编号未加载，请重新进入编制页面')
    return Promise.reject(new Error('missing plan number'))
  }
  const content = {
    ...d.value,
    cover: { ...cover.value },
    works: works.value,
    normalText: normalText.value,
    loadText: loadText.value,
    adjText: adjText.value,
    dangers: dangers.value,
    steps: steps.value
  }
  d.value.riskText = content.riskText
  return savePlanDraft(planNo.value, content).then(r => {
    ElMessage.success('草稿已保存（' + r.ver + ' · ' + r.savedTime + '，落库）')
  }).catch(error => {
    ElMessage.error(error?.message || '草稿保存失败')
    error._handled = true
    throw error
  })
}

function exportWord() {
  if (!canExport.value) {
    ElMessage.error('正式导出条件未满足：' + exportBlockers.value.join('；'))
    return
  }
  if (!planNo.value) {
    ElMessage.error('预案编号未加载，请重新进入编制页面')
    return
  }
  exportPlanWord(planNo.value).then(resp => {
    downloadBlob(resp, (cover.value.title || '事故预案').replaceAll(/[\\/:*?"<>|]/g, '') + '.docx')
    ElMessage.success('已按现行模板格式导出 Word')
  }).catch(() => {})
}

function formatNumber(value) {
  const number = Number(value || 0)
  return Number.isInteger(number) ? String(number) : number.toFixed(2).replace(/\.?0+$/, '')
}

function formatPercent(value) {
  const number = Number(value || 0)
  return Number.isInteger(number) ? number + '%' : number.toFixed(2).replace(/\.?0+$/, '') + '%'
}

async function selfCheck() {
  try {
    await saveDraft()
    ElMessage.info('正在携带当前草稿进入仿真校核…')
    router.push({ path: '/plan-verify', query: { plan: planNo.value, autorun: '1' } })
  } catch (e) {}
}

async function submit() {
  if (submitting.value) return
  if (!canExport.value) {
    ElMessage.error('预案编制内容尚未完善：' + exportBlockers.value.join('；'))
    return
  }
  try {
    await ElMessageBox.confirm(
      '预案编制完成度 ' + donePct.value + '%。提交后预案进入待审批状态，由方式专责进行审批。确认提交？',
      '提交审批',
      { confirmButtonText: '提交送审', cancelButtonText: '继续编辑', type: 'info' }
    )
    submitting.value = true
    await saveDraft()
    const result = await submitPlanForApproval(planNo.value)
    ElMessage.success('已提交审批，当前状态：' + result.status)
    router.push({ path: '/plan-manage', query: { plan: planNo.value, action: 'audit' } })
  } catch (e) {
    if (e !== 'cancel' && e !== 'close' && !e?._handled) {
      ElMessage.error(e?.message || '提交审批失败')
    }
  } finally {
    submitting.value = false
  }
}

async function deleteCurrentPlan() {
  if (!planNo.value || deleting.value) return
  deleting.value = true
  try {
    await deletePlan(planNo.value)
    deleteOpen.value = false
    ElMessage.success('预案已删除')
    router.push({ path: '/plan-manage' })
  } catch (e) {
  } finally {
    deleting.value = false
  }
}
</script>

<style scoped>
.top-bar { flex: 0 0 58px; display: flex; align-items: center; gap: 14px; padding: 0 16px; }
.tb-main { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 4px; }
.tb-title-row, .tb-meta { display: flex; align-items: center; gap: 8px; min-width: 0; }
.tb-name { font-size: 15px; font-weight: bold; color: #eaf6ff; letter-spacing: .5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 610px; }
.tb-plan-no { font-size: 11px; color: #dcecff; padding: 2px 8px; border: 1px solid rgba(143,168,201,.35); border-radius: 3px; white-space: nowrap; }
.tb-ready { font-size: 10.5px; padding: 1px 7px; border-radius: 3px; background: rgba(0, 255, 157, .08); border: 1px solid rgba(0, 255, 157, .3); color: #7dffc4; white-space: nowrap; }
.tb-ready.blocked { background: rgba(255, 211, 74, .1); border-color: rgba(255, 211, 74, .42); color: #ffe8a8; }
.tb-fault { display: inline-flex; align-items: center; gap: 4px; font-size: 10.5px; color: #ffe8a8; white-space: nowrap; }
.chg { color: var(--pt-main); margin-left: 3px; border-bottom: 1px dashed rgba(0, 212, 255, .5); cursor: pointer; }
.tb-btns { margin-left: auto; display: flex; align-items: center; gap: 8px; flex: none; }
.top-icon-btn { width: 30px; height: 30px; padding: 0; }
.top-delete { margin-left: 1px; }
.edit-row { flex: 1 1 0; min-height: 0; display: grid; grid-template-columns: 280px 1fr; gap: 12px; }

.ch-nav { display: flex; flex-direction: column; min-height: 0; }
.nav-title { margin: 12px 12px 4px; }
.ch-list { flex: 1 1 0; overflow-y: auto; padding: 6px 8px; }
.ch-item { display: flex; align-items: center; gap: 8px; padding: 10px 10px; border-radius: 4px; cursor: pointer; font-size: 12.5px; color: var(--pt-text2); border: 1px solid transparent; transition: all .2s; margin-bottom: 3px; }
.ch-item:hover { color: #dcecff; background: rgba(0, 212, 255, .06); }
.ch-item.active { color: #7fe0ff; background: rgba(0, 212, 255, .12); border-color: rgba(0, 212, 255, .4); box-shadow: inset 2px 0 0 var(--pt-main), 0 0 12px rgba(0, 212, 255, .15); }
.ch-idx { font-family: Consolas; font-size: 11px; color: var(--pt-text2); flex: 0 0 20px; }
.ch-item.active .ch-idx { color: var(--pt-main); }
.ch-dot { margin-left: auto; width: 7px; height: 7px; border-radius: 50%; flex: 0 0 7px; display: inline-block; }
.dot-auto { background: #00ff9d; box-shadow: 0 0 7px #00ff9d; }
.dot-edit { background: #ffd34a; box-shadow: 0 0 7px #ffd34a; }
.dot-reserve { background: #65b6ff; box-shadow: 0 0 7px rgba(101, 182, 255, .8); }
.dot-todo { background: rgba(143, 168, 201, .4); }
.ch-foot { flex: 0 0 auto; padding: 10px 14px; border-top: 1px solid rgba(0, 212, 255, .15); }
.legend-line { display: flex; gap: 12px; font-size: 10.5px; color: var(--pt-text2); margin-bottom: 8px; align-items: center; }
.legend-line span { display: flex; align-items: center; }
.legend-line .ch-dot { margin: 0 4px 0 0; }

.ch-panel { display: flex; flex-direction: column; min-height: 0; }
.ch-body { flex: 1 1 0; overflow-y: auto; padding-right: 4px; }
.chapter-title { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.chapter-count { margin-left: 9px; color: #738fa4; font-size: 10.5px; font-style: normal; font-weight: normal; }
.doc-box { background: rgba(4, 11, 30, .5); border: 1px solid rgba(0, 212, 255, .2); border-radius: 6px; padding: 16px 20px; font-size: 13px; line-height: 2.05; color: #dcecff; text-align: justify; }
.cover-box { text-align: center; margin-bottom: 14px; }
.cover-t { font-size: 19px; font-weight: bold; color: #eaf6ff; letter-spacing: 2px; line-height: 1.8; }
.cover-s { font-size: 12px; color: var(--pt-text2); margin-top: 6px; }
.risk-chips { display: flex; gap: 10px; flex-wrap: wrap; margin-top: 12px; }
.rc { display: flex; align-items: center; gap: 6px; font-size: 11.5px; padding: 5px 12px; border-radius: 4px; background: rgba(9, 22, 48, .7); border: 1px solid rgba(0, 255, 157, .3); color: #dcecff; }
.rc b { color: #7dffc4; font-family: Consolas; }
.rc-sub { color: var(--pt-text2); }
.rc.warn { border-color: rgba(255, 77, 94, .4); }
.rc.warn b { color: #ff8ba0; }
.reg-quoted { font-size: 11.5px; color: #7dffc4; margin-top: 8px; }
.reg-head { display: flex; align-items: center; gap: 12px; margin-bottom: 10px; }
.reg-tip { font-size: 11.5px; color: var(--pt-text2); }
.reg-list { max-height: 56vh; overflow-y: auto; border: 1px solid rgba(0, 212, 255, .2); border-radius: 4px; padding: 8px 12px; background: rgba(6, 16, 38, .4); }
.reg-group { font-size: 12px; color: #7fe0ff; letter-spacing: 1px; margin: 8px 0 4px; border-bottom: 1px dashed rgba(0, 212, 255, .2); padding-bottom: 3px; }
.reg-item { padding: 4px 0 6px; border-bottom: 1px dashed rgba(0, 212, 255, .08); }
.reg-no { font-family: Consolas, monospace; color: #9fecff; margin-right: 8px; }
.reg-cat { font-size: 11.5px; color: var(--pt-text); }
.reg-content { font-size: 11px; color: var(--pt-text2); line-height: 1.7; margin: 2px 0 0 24px; }
.reg-empty { color: var(--pt-text2); text-align: center; padding: 24px 0; font-size: 12px; }
.net-box { text-align: center; padding: 8px; }
.net-note { font-size: 11px; color: var(--pt-text2); margin-top: 10px; }
.load-snapshot {
  display: flex;
  flex-wrap: wrap;
  gap: 5px 18px;
  padding: 0 2px 9px;
  color: #7896a8;
  font-size: 10.5px;
}
.load-snapshot b { color: #a8dcea; font-weight: 500; }
.transfer-reserve {
  min-height: 360px;
  display: grid;
  place-items: center;
  border: 1px dashed rgba(143, 168, 201, .22);
  border-radius: 6px;
  background: rgba(4, 11, 30, .2);
  color: #617b8f;
  font-size: 11.5px;
}
.section-hint { margin-top: 8px; font-size: 11px; color: var(--pt-text2); }
.section-hint.warn { color: #e3bd63; }
.work-table :deep(.el-textarea__inner),
.work-table :deep(.el-input__wrapper) {
  background: rgba(5, 17, 32, .46);
  box-shadow: 0 0 0 1px rgba(102, 151, 176, .16) inset;
}
.work-table :deep(.el-textarea__inner) { padding: 5px 8px; line-height: 1.65; }
.work-table :deep(.el-input__wrapper) { padding: 1px 8px; }
.work-table :deep(.el-input__inner),
.work-table :deep(.el-textarea__inner) { font-size: 11.5px; }
.work-table :deep(.el-table__cell) { padding: 6px 0; vertical-align: top; }
.work-table :deep(.el-button.is-link) { padding: 5px; }
.f-row { display: grid; grid-template-columns: 110px 1fr; gap: 10px; margin-bottom: 12px; font-size: 12.5px; align-items: center; }
.fl { color: var(--pt-text2); text-align: right; }
.kv-form b { color: #eaf6ff; font-weight: normal; font-family: Consolas, monospace; }
.step-list { margin-top: 6px; }

.step-item { display: flex; align-items: flex-start; gap: 8px; padding: 6px 8px; border-radius: 4px; margin-bottom: 4px; border: 1px solid rgba(0, 212, 255, .12); background: rgba(0, 212, 255, .03); transition: all .2s; }
.step-item:hover { border-color: rgba(0, 212, 255, .4); }
.step-no { font-family: Consolas; color: var(--pt-main); flex: 0 0 26px; font-size: 12.5px; padding-top: 5px; }
.step-role { font-size: 10.5px; padding: 1px 8px; border-radius: 3px; flex: 0 0 auto; margin-top: 3px; white-space: nowrap; background: rgba(0, 212, 255, .13); border: 1px solid rgba(0, 212, 255, .4); color: #7fe0ff; }
.step-txt { flex: 1; }
.role-input { width: 92px; flex: 0 0 92px; margin-top: 1px; }
.dept-input { width: 118px; flex: 0 0 118px; margin-top: 1px; }
.step-edit { flex: 1; min-width: 0; }
.branch-children { margin-top: 6px; display: grid; gap: 5px; padding-left: 20px; }
.step-item.branch { margin-left: 36px; border-color: rgba(255, 211, 74, .35); background: rgba(255, 211, 74, .04); }
.step-item.branch .step-role { background: rgba(255, 211, 74, .12); border-color: rgba(255, 211, 74, .4); color: #ffe8a8; }
.br-badge { font-size: 10px; color: #ffe8a8; border: 1px dashed rgba(255, 211, 74, .5); border-radius: 3px; padding: 1px 6px; margin-top: 3px; white-space: nowrap; }
.danger-item { align-items: flex-start; }
.scn-title { font-size: 13.5px; font-weight: bold; color: #eaf6ff; margin: 14px 0 8px; letter-spacing: 1px; }
.scn-title::before { content: ""; display: inline-block; width: 4px; height: 12px; background: var(--pt-main); margin-right: 8px; box-shadow: 0 0 8px var(--pt-main); }
.pv-mask { position: fixed; inset: 0; z-index: 1200; background: rgba(2, 8, 20, .82); backdrop-filter: blur(4px); display: flex; flex-direction: column; align-items: center; }
.pv-top { flex: 0 0 52px; width: 100%; display: flex; align-items: center; gap: 14px; padding: 0 22px; box-sizing: border-box; }
.pv-t { font-size: 14px; font-weight: bold; color: #eaf6ff; letter-spacing: 2px; }
.pv-sub { font-size: 11.5px; color: var(--pt-text2); }
.pv-scroll { flex: 1 1 0; min-height: 0; overflow-y: auto; padding: 10px 0 40px; width: 100%; }
.pv-paper { width: 820px; max-width: 94vw; margin: 0 auto 26px; background: #fff; color: #191919; box-shadow: 0 12px 46px rgba(0, 0, 0, .55); padding: 88px 96px; box-sizing: border-box; font-family: "FangSong", "仿宋", "FangSong_GB2312", "STFangsong", serif; }
.pv-paper.cover { min-height: 1020px; display: flex; flex-direction: column; }
.pv-org { text-align: center; font-size: 14px; letter-spacing: 3px; font-family: "SimSun", "宋体", serif; color: #333; }
.pv-redline { border-bottom: 2px solid #a00; width: 120px; margin: 10px auto 0; }
.pv-doc-title { font-family: "SimHei", "黑体", "Microsoft YaHei", sans-serif; font-size: 24px; font-weight: bold; text-align: center; line-height: 1.7; color: #000; margin: 70px 0 6px; }
.pv-doc-sub { font-size: 15px; text-align: center; letter-spacing: 2px; margin-bottom: 34px; font-family: "SimSun", "宋体", serif; }
.pv-cover-mid { flex: 1; display: flex; flex-direction: column; justify-content: center; gap: 26px; padding: 0 60px; }
.pv-cover-row { display: flex; align-items: flex-end; font-size: 16px; font-family: "KaiTi", "楷体", "SimSun", serif; }
.pv-cover-row .k { letter-spacing: 2em; flex: 0 0 auto; }
.pv-cover-row .v { flex: 1; text-align: left; padding: 0 10px 3px; font-family: "KaiTi", "楷体", serif; }
.pv-cover-foot { text-align: center; font-size: 15px; line-height: 1.8; font-family: "SimSun", "宋体", serif; letter-spacing: 1px; color: #333; }
.pv-h { font-family: "SimHei", "黑体", "Microsoft YaHei", sans-serif; font-size: 16.5px; font-weight: bold; margin: 26px 0 12px; color: #000; }
.pv-p { font-size: 15px; line-height: 2.05; text-indent: 2em; margin: 0 0 4px; text-align: justify; }
.pv-p.noind { text-indent: 0; }
.pv-p.branch-preview { margin-left: 2em; }
.pv-reserve { min-height: 260px; }
.pv-tbl { width: 100%; border-collapse: collapse; margin: 8px 0 14px; font-size: 13.5px; font-family: "SimSun", "宋体", serif; }
.pv-tbl th, .pv-tbl td { border: 1px solid #444; padding: 6px 8px; line-height: 1.7; vertical-align: top; text-align: left; }
.pv-tbl th { background: #f2f2f2; font-weight: bold; text-align: center; font-family: "SimHei", "黑体", sans-serif; }
.pv-tbl td.c { text-align: center; }
.pv-net { text-align: center; margin: 6px 0 12px; }
.pv-scen { font-family: "SimHei", "黑体", sans-serif; font-weight: bold; font-size: 15px; margin: 16px 0 8px; }
.load-fill { align-items: center; justify-content: center; }
.load-txt { color: var(--pt-text2); letter-spacing: 2px; }

@media (max-width: 1450px) {
  .tb-fault { display: none; }
  .tb-name { max-width: 400px; }
  .tb-btns { gap: 6px; }
  .tb-btns :deep(.el-button) { padding-left: 9px; padding-right: 9px; }
}

@media (max-width: 1280px) {
  .tb-name { max-width: 280px; }
  .tb-ready { display: none; }
}
</style>
