<template>
  <div class="placeholder">
    <el-empty :description="title + ' — Phase 2/3 实现'" />
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { useRoute } from 'vue-router'

const route = useRoute()
const menuMap = {
  '/topology': '全网拓扑', '/station': '厂站接线图', '/mode': '运行方式',
  '/protect': '保护信息', '/model-check': '模型校核', '/fault-set': '预想故障集',
  '/plan-edit': '预案编制', '/plan-verify': '仿真校核与推演', '/report': '校核报告',
  '/plan-manage': '预案台账', '/system/user': '用户管理', '/system/role': '角色管理',
  '/system/org': '组织机构', '/system/menu': '菜单管理', '/system/dict': '字典管理',
  '/system/job': '定时任务'
}
const title = computed(() => menuMap[route.path] || '页面')
</script>

<style scoped>
.placeholder { height: 100%; display: flex; align-items: center; justify-content: center; }
</style>
