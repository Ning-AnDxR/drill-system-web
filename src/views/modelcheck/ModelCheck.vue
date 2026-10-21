<template>
  <div class="pt-page">
    <div class="pt-card pt-fill">
      <div class="pt-card-title">模型校核<em class="t-sub">导入镜像 + 拓扑归并后的五规则体检 · 手动触发</em></div>
      <div class="toolbar">
        <el-select v-model="batch" size="small" style="width:200px" placeholder="校核批次" clearable @change="load">
          <el-option v-for="b in batches" :key="b" :label="'批次 ' + String(b).slice(-6)" :value="b" />
        </el-select>
        <el-button type="primary" size="small" :loading="running" @click="run">发起校核</el-button>
        <el-button size="small" @click="rebuildTopo" :loading="building">重建拓扑</el-button>
        <span class="cnt" v-if="curBatch">批次 {{ curBatch }} · 共 {{ list.length }} 项</span>
        <span class="cnt" v-else>尚未校核，点击「发起校核」</span>
      </div>

      <div class="stat-strip" v-if="byRule">
        <div v-for="r in RULES" :key="r.code" class="stat-chip" :class="{ zero: !byRule[r.code] }">
          <div class="s-num" :class="r.cls">{{ byRule[r.code] || 0 }}</div>
          <div class="s-label">{{ r.code }} {{ r.name }}</div>
        </div>
      </div>

      <div class="tbl-grow">
        <el-table :data="list" size="small" border stripe v-loading="loading" height="100%">
          <el-table-column prop="ruleCode" label="规则" width="80" align="center">
            <template #default="s"><b class="mono cyan">{{ s.row.ruleCode }}</b></template>
          </el-table-column>
          <el-table-column prop="ruleName" label="规则名称" width="120" align="center" />
          <el-table-column label="级别" width="90" align="center">
            <template #default="s">
              <el-tag :type="s.row.level === 'ERROR' ? 'danger' : 'warning'" size="small">
                {{ s.row.level === 'ERROR' ? '错误' : '警告' }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column prop="target" label="对象" min-width="220" show-overflow-tooltip>
            <template #default="s"><span class="mono">{{ s.row.target }}</span></template>
          </el-table-column>
          <el-table-column prop="message" label="说明" min-width="320" show-overflow-tooltip />
        </el-table>
      </div>
    </div>
  </div>
</template>

<script setup>
import { onMounted, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { modelCheckRun, modelCheckResults, topologyBuild } from '../../api/model'

const RULES = [
  { code: 'R01', name: '孤岛', cls: 'red' },
  { code: 'R02', name: '参数缺失', cls: 'red' },
  { code: 'R03', name: '关联缺失', cls: 'yellow' },
  { code: 'R04', name: '重复设备', cls: 'yellow' },
  { code: 'R05', name: '母线粒度', cls: 'red' }
]

const list = ref([])
const batches = ref([])
const batch = ref(null)
const curBatch = ref(null)
const byRule = ref(null)
const loading = ref(false)
const running = ref(false)
const building = ref(false)

async function load() {
  loading.value = true
  try {
    const d = await modelCheckResults(batch.value)
    batches.value = d.batches || []
    curBatch.value = d.batchId
    list.value = (d.list || []).map(r => ({
      ruleCode: r.RULE_CODE, ruleName: r.RULE_NAME, level: r.LEVEL,
      target: r.TARGET, message: r.MESSAGE
    }))
    const m = {}
    list.value.forEach(r => { m[r.ruleCode] = (m[r.ruleCode] || 0) + 1 })
    byRule.value = m
  } finally {
    loading.value = false
  }
}

async function run() {
  running.value = true
  try {
    const d = await modelCheckRun()
    ElMessage.success(`校核完成：${d.total} 项问题`)
    await load()
  } finally {
    running.value = false
  }
}

async function rebuildTopo() {
  building.value = true
  try {
    const d = await topologyBuild()
    ElMessage.success(`拓扑重建完成：节点 ${d.nodeCount} / 边 ${d.edgeCount}`)
  } finally {
    building.value = false
  }
}

onMounted(load)
</script>

<style scoped>
.stat-strip {
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  gap: 12px;
  margin-bottom: 12px;
}
.stat-chip {
  border: 1px solid rgba(64, 158, 255, 0.25);
  border-radius: 6px;
  padding: 10px 12px;
  background: rgba(10, 26, 56, 0.6);
}
.stat-chip.zero { opacity: 0.45; }
.s-num { font-size: 24px; font-weight: 700; font-family: 'DIN Alternate', 'Consolas', monospace; }
.s-num.red { color: #ff5757; }
.s-num.yellow { color: #ffc53d; }
.s-label { font-size: 12px; color: #8fb3d9; margin-top: 2px; }
.cnt { color: #8fb3d9; font-size: 12px; margin-left: 8px; }
</style>
