<template>
  <div class="pt-page">
    <div class="pt-card pt-fill">
      <div class="pt-card-title">定时任务</div>
      <div class="toolbar">
        <el-button type="primary" @click="load">刷新</el-button>
        <span class="tip">统一调度框架：启停即时生效，执行日志落库可查（禁散落 @Scheduled）</span>
      </div>
      <div class="tbl-grow">
        <el-table :data="rows" border v-loading="loading" height="100%" style="width:100%">
          <el-table-column prop="jobName" label="任务名称" width="150" />
          <el-table-column prop="jobKey" label="任务标识" width="150" />
          <el-table-column prop="cronExpr" label="Cron 表达式" width="130" />
          <el-table-column label="状态" width="88">
            <template #default="{ row }">
              <el-tag :type="row.status === '1' ? 'success' : 'info'">{{ row.status === '1' ? '调度中' : '已停用' }}</el-tag>
            </template>
          </el-table-column>
          <el-table-column label="运行中" width="80">
            <template #default="{ row }">
              <span v-if="row.running" class="pt-pulse"></span>
              <span v-else style="color:var(--pt-text2)">—</span>
            </template>
          </el-table-column>
          <el-table-column label="上次执行" min-width="210">
            <template #default="{ row }">
              <template v-if="row.lastLog">
                <el-tag size="small" :type="row.lastLog.result === '1' ? 'success' : 'danger'" style="margin-right:6px">
                  {{ row.lastLog.result === '1' ? '成功' : '失败' }}
                </el-tag>{{ fmt(row.lastLog.startTime) }} · {{ row.lastLog.costMs }}ms
              </template>
              <span v-else style="color:var(--pt-text2)">未执行</span>
            </template>
          </el-table-column>
          <el-table-column label="下次触发" width="160">
            <template #default="{ row }">
              <span v-if="row.status === '1' && row.nextFireTime">{{ fmt(row.nextFireTime) }}</span>
              <span v-else style="color:var(--pt-text2)">—</span>
            </template>
          </el-table-column>
          <el-table-column prop="remark" label="备注" min-width="170" show-overflow-tooltip />
          <el-table-column label="操作" width="220" fixed="right">
            <template #default="{ row }">
              <el-button link :type="row.status === '1' ? 'danger' : 'success'" @click="doToggle(row)">
                {{ row.status === '1' ? '停用' : '启用' }}
              </el-button>
              <el-button link type="primary" :disabled="!row.registered" @click="doRun(row)">立即执行</el-button>
              <el-button link type="warning" @click="openLogs(row)">日志</el-button>
            </template>
          </el-table-column>
        </el-table>
      </div>
    </div>

    <el-dialog v-model="logDlg" :title="'执行日志 — ' + logJobName" width="860px" top="6vh">
      <el-table :data="logRows" border stripe v-loading="logLoading" size="small" style="width:100%">
        <el-table-column label="开始时间" width="165">
          <template #default="{ row }">{{ fmt(row.startTime) }}</template>
        </el-table-column>
        <el-table-column prop="costMs" label="耗时(ms)" width="85" />
        <el-table-column label="结果" width="72">
          <template #default="{ row }">
            <el-tag size="small" :type="row.result === '1' ? 'success' : 'danger'">{{ row.result === '1' ? '成功' : '失败' }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="message" label="说明" min-width="320" show-overflow-tooltip />
      </el-table>
      <el-pagination style="margin-top:10px;justify-content:flex-end" layout="total, prev, pager, next"
        :total="logTotal" :page-size="logQuery.pageSize" :current-page="logQuery.pageNum"
        @current-change="p => { logQuery.pageNum = p; loadLogs() }" />
    </el-dialog>
  </div>
</template>

<script setup>
import { onMounted, reactive, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { jobList, jobChangeStatus, jobRun, jobLogs } from '../../api/sys'

const rows = ref([])
const loading = ref(false)
const logDlg = ref(false)
const logJobName = ref('')
const logRows = ref([])
const logTotal = ref(0)
const logLoading = ref(false)
const logQuery = reactive({ id: null, pageNum: 1, pageSize: 10 })

const fmt = d => (d ? new Date(d).toLocaleString('zh-CN', { hour12: false }) : '-')

async function load() {
  loading.value = true
  try {
    rows.value = await jobList()
  } finally {
    loading.value = false
  }
}

async function doToggle(row) {
  await jobChangeStatus(row.id, row.status === '1' ? '0' : '1')
  ElMessage.success(row.status === '1' ? '已停用调度' : '已启用调度')
  load()
}

async function doRun(row) {
  await jobRun(row.id)
  ElMessage.success('已触发执行，稍后刷新查看结果')
  setTimeout(load, 1500)
}

async function openLogs(row) {
  Object.assign(logQuery, { id: row.id, pageNum: 1 })
  logJobName.value = row.jobName
  logDlg.value = true
  loadLogs()
}

async function loadLogs() {
  logLoading.value = true
  try {
    const data = await jobLogs(logQuery.id, { pageNum: logQuery.pageNum, pageSize: logQuery.pageSize })
    logRows.value = data.list
    logTotal.value = data.total
  } finally {
    logLoading.value = false
  }
}

onMounted(load)
</script>

<style scoped>
.toolbar { display: flex; gap: 8px; align-items: center; margin-bottom: 12px; }
.toolbar .tip { font-size: 12px; color: var(--pt-text2); }
.tbl-grow { flex: 1 1 0; min-height: 0; }
</style>
