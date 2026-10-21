<template>
  <div class="login-bg">
    <el-card class="login-card">
      <h2>事故预案辅助编制与验证系统</h2>
      <em class="sub">国网定西供电公司 · 调度中心</em>
      <el-form :model="form" @keyup.enter="submit">
        <el-form-item>
          <el-input v-model="form.username" placeholder="用户名" prefix-icon="User" />
        </el-form-item>
        <el-form-item>
          <el-input v-model="form.password" type="password" placeholder="密码" prefix-icon="Lock" show-password />
        </el-form-item>
        <el-button type="primary" style="width:100%" :loading="loading" @click="submit">登 录</el-button>
      </el-form>
    </el-card>
  </div>
</template>

<script setup>
import { reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { useUserStore } from '../../stores/user'

const router = useRouter()
const store = useUserStore()
const loading = ref(false)
const form = reactive({ username: '', password: '' })

async function submit() {
  if (!form.username || !form.password) {
    ElMessage.warning('请输入用户名和密码')
    return
  }
  loading.value = true
  try {
    await store.login(form)
    router.push('/home')
  } finally {
    loading.value = false
  }
}
</script>

<style scoped>
.login-bg { height: 100%; display: flex; align-items: center; justify-content: center;
  background: linear-gradient(135deg, #0b2545 0%, #13315c 60%, #1d4e89 100%); }
.login-card { width: 380px; padding: 12px 8px; }
.login-card h2 { text-align: center; margin: 8px 0 24px; font-size: 20px; }
.login-card .sub { display: block; text-align: center; font-style: normal; font-size: 12px;
  color: #a9c6e8; letter-spacing: 4px; margin: -16px 0 20px; }
</style>
