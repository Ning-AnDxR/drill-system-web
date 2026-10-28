<template>
  <div class="lg-page">
    <!-- 左栏 品牌区 -->
    <div class="lg-brand">
      <canvas ref="cv" class="lg-canvas"></canvas>
      <div class="lg-brand-content">
        <div class="lg-logo-row">
          <svg class="lg-logo" viewBox="0 0 64 64" aria-hidden="true">
            <circle cx="32" cy="32" r="29" fill="none" stroke="#ffd34a" stroke-width="2.5" opacity=".85" />
            <circle cx="32" cy="32" r="23" fill="none" stroke="#ffd34a" stroke-width="1" opacity=".35" />
            <path d="M36 12 L22 36 L30 36 L27 52 L42 28 L33.5 28 Z" fill="none" stroke="#00d4ff"
              stroke-width="2.5" stroke-linejoin="round" />
          </svg>
          <span class="lg-org">国网定西供电公司 · 调度中心</span>
        </div>
        <h1 class="lg-title">电网调度事故预案<br>辅助编制与验证系统</h1>
        <p class="lg-slogan">数字化推演 · 让每一步处置都有据可依</p>
        <div class="lg-feats">
          <div class="lg-feat" v-for="f in feats" :key="f.t">
            <el-icon :size="22"><component :is="f.icon" /></el-icon>
            <div>
              <em>{{ f.t }}</em>
              <span>{{ f.d }}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
    <!-- 右栏 登录面板 -->
    <div class="lg-panel">
      <div class="lg-panel-box">
        <div class="lg-welcome">
          <svg class="lg-logo-sm" viewBox="0 0 64 64" aria-hidden="true">
            <circle cx="32" cy="32" r="29" fill="none" stroke="#ffd34a" stroke-width="2.5" opacity=".85" />
            <path d="M36 12 L22 36 L30 36 L27 52 L42 28 L33.5 28 Z" fill="none" stroke="#00d4ff"
              stroke-width="2.5" stroke-linejoin="round" />
          </svg>
          <div class="lg-welcome-txt">
            <em>欢迎使用</em>
            <span>事故预案辅助编制与验证系统</span>
          </div>
        </div>
        <div class="lg-panel-head">
          <span class="lg-bar"></span>
          <h3>用户登录</h3>
          <span class="lg-bar"></span>
        </div>
        <el-form :model="form" @keyup.enter="submit">
          <el-form-item>
            <el-input v-model="form.username" placeholder="请输入用户名" prefix-icon="User" size="large" />
          </el-form-item>
          <el-form-item>
            <el-input v-model="form.password" type="password" placeholder="请输入密码" prefix-icon="Lock"
              size="large" show-password />
          </el-form-item>
          <el-button class="lg-btn" size="large" :loading="loading" @click="submit">登 录</el-button>
        </el-form>
      </div>
      <div class="lg-foot">© 国网定西供电公司 · 调度中心&nbsp;&nbsp;|&nbsp;&nbsp;V1.0</div>
    </div>
  </div>
</template>

<script setup>
import { reactive, ref, onMounted, onBeforeUnmount } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { EditPen, DataAnalysis, VideoPlay } from '@element-plus/icons-vue'
import { useUserStore } from '../../stores/user'

const router = useRouter()
const store = useUserStore()
const loading = ref(false)
const form = reactive({ username: '', password: '' })
const feats = [
  { icon: EditPen, t: '预案编制', d: '模板化章节成稿' },
  { icon: DataAnalysis, t: '仿真验证', d: '潮流校核与报告' },
  { icon: VideoPlay, t: '演练推演', d: '全流程处置复盘' }
]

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

/* ---- 品牌区 canvas：节点网络 + 呼吸发光 + 电流脉冲 ---- */
const cv = ref(null)
let raf = 0, ctx = null, W = 0, H = 0, nodes = [], pulses = []

function resize() {
  const dpr = window.devicePixelRatio || 1
  const box = cv.value.parentElement.getBoundingClientRect()
  W = box.width; H = box.height
  cv.value.width = W * dpr; cv.value.height = H * dpr
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  const n = Math.min(46, Math.round(W * H / 26000))
  nodes = []
  for (let i = 0; i < n; i++) nodes.push({
    x: Math.random() * W, y: Math.random() * H,
    vx: (Math.random() - .5) * .3, vy: (Math.random() - .5) * .3,
    ph: Math.random() * Math.PI * 2, sp: .008 + Math.random() * .014
  })
  pulses = []
}

function edges() {
  const R = 190, R2 = R * R, list = []
  for (let i = 0; i < nodes.length; i++)
    for (let j = i + 1; j < nodes.length; j++) {
      const a = nodes[i], b = nodes[j], dx = a.x - b.x, dy = a.y - b.y
      if (dx * dx + dy * dy < R2) list.push([i, j])
    }
  return list
}

function step() {
  ctx.clearRect(0, 0, W, H)
  for (const p of nodes) {
    p.x += p.vx; p.y += p.vy; p.ph += p.sp
    if (p.x < 0 || p.x > W) p.vx *= -1
    if (p.y < 0 || p.y > H) p.vy *= -1
  }
  const es = edges()
  ctx.lineWidth = 1
  for (const [i, j] of es) {
    const a = nodes[i], b = nodes[j]
    ctx.strokeStyle = 'rgba(0,212,255,.16)'
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke()
  }
  /* 电流脉冲：随机在线上生成光点沿线流动 */
  if (es.length && pulses.length < 10 && Math.random() < .06) {
    pulses.push({ e: es[Math.floor(Math.random() * es.length)], t: 0, v: .006 + Math.random() * .01 })
  }
  ctx.lineCap = 'round'
  for (let k = pulses.length - 1; k >= 0; k--) {
    const u = pulses[k]; u.t += u.v
    if (u.t > 1.15) { pulses.splice(k, 1); continue }
    const a = nodes[u.e[0]], b = nodes[u.e[1]]
    const t0 = Math.max(0, u.t - .18), t1 = Math.min(1, u.t)
    if (t1 <= t0) continue
    const x0 = a.x + (b.x - a.x) * t0, y0 = a.y + (b.y - a.y) * t0
    const x1 = a.x + (b.x - a.x) * t1, y1 = a.y + (b.y - a.y) * t1
    const g = ctx.createLinearGradient(x0, y0, x1, y1)
    g.addColorStop(0, 'rgba(0,212,255,0)')
    g.addColorStop(1, 'rgba(120,240,255,.95)')
    ctx.strokeStyle = g; ctx.lineWidth = 2.2
    ctx.shadowColor = '#00d4ff'; ctx.shadowBlur = 9
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke()
    ctx.shadowBlur = 0
  }
  /* 节点：呼吸发光 */
  for (const p of nodes) {
    const glow = .5 + .5 * Math.sin(p.ph)
    ctx.beginPath(); ctx.arc(p.x, p.y, 1.4 + glow * 1.2, 0, Math.PI * 2)
    ctx.fillStyle = 'rgba(0,212,255,' + (.35 + glow * .5) + ')'
    ctx.shadowColor = '#00d4ff'; ctx.shadowBlur = 4 + glow * 8
    ctx.fill(); ctx.shadowBlur = 0
  }
  raf = requestAnimationFrame(step)
}

onMounted(() => { ctx = cv.value.getContext('2d'); resize(); step(); window.addEventListener('resize', resize) })
onBeforeUnmount(() => { cancelAnimationFrame(raf); window.removeEventListener('resize', resize) })
</script>

<style scoped>
.lg-page { height: 100%; display: flex; }

/* ---- 左栏 品牌区 ---- */
.lg-brand { flex: 3; position: relative; overflow: hidden;
  background: radial-gradient(1100px 700px at 30% 35%, rgba(0, 110, 190, .30), transparent 60%),
              linear-gradient(160deg, #060d1f, #0a1c3d); }
.lg-canvas { position: absolute; inset: 0; }
.lg-brand-content { position: relative; z-index: 1; height: 100%; display: flex;
  flex-direction: column; justify-content: center; padding: 0 7%; }

.lg-logo-row { display: flex; align-items: center; gap: 14px; margin-bottom: 34px; }
.lg-logo { width: 52px; height: 52px; flex: none; filter: drop-shadow(0 0 8px rgba(0, 212, 255, .45)); }
.lg-org { font-size: 15px; letter-spacing: 4px; color: var(--pt-text2); }

.lg-title { margin: 0 0 18px; font-size: clamp(28px, 2.6vw, 42px); line-height: 1.45;
  font-weight: 700; color: var(--pt-text); letter-spacing: 3px;
  text-shadow: 0 0 24px rgba(0, 212, 255, .35); }
.lg-slogan { margin: 0 0 46px; font-size: 15px; letter-spacing: 2px; color: #b8cfe8; }
.lg-slogan::before { content: ''; display: inline-block; width: 34px; height: 1px;
  background: linear-gradient(90deg, var(--pt-main), transparent); margin-right: 12px; vertical-align: middle; }

.lg-feats { display: flex; gap: 14px; }
.lg-feat { flex: 1; display: flex; align-items: center; gap: 10px; padding: 14px 14px;
  background: var(--pt-card); border: 1px solid var(--pt-border); border-radius: 8px;
  backdrop-filter: blur(4px); color: var(--pt-main); }
.lg-feat em { display: block; font-style: normal; font-size: 14px; color: var(--pt-text); }
.lg-feat span { display: block; font-size: 12px; color: #a8c1dd; margin-top: 2px; }

/* ---- 右栏 登录面板 ---- */
.lg-panel { flex: 2; display: flex; flex-direction: column; align-items: center;
  justify-content: center; position: relative; overflow: hidden;
  background: radial-gradient(820px 560px at 88% 10%, rgba(0, 140, 255, .20), transparent 62%),
              linear-gradient(200deg, #10264e, #0b1d40);
  border-left: 1px solid var(--pt-border); }
.lg-panel::before, .lg-panel::after { content: ''; position: absolute; width: 170px; height: 170px;
  pointer-events: none; opacity: .7; }
.lg-panel::before { top: 28px; right: 28px; border-top: 1px solid var(--pt-main);
  border-right: 1px solid var(--pt-main); }
.lg-panel::after { bottom: 54px; left: 28px; border-bottom: 1px solid var(--pt-main);
  border-left: 1px solid var(--pt-main); }
.lg-panel-box { width: min(384px, 80%); position: relative; z-index: 1; }

.lg-welcome { display: flex; align-items: center; gap: 14px; margin-bottom: 34px; }
.lg-logo-sm { width: 50px; height: 50px; flex: none;
  filter: drop-shadow(0 0 9px rgba(0, 212, 255, .5)); }
.lg-welcome-txt em { display: block; font-style: normal; font-size: 21px; font-weight: 600;
  color: var(--pt-text); letter-spacing: 4px; }
.lg-welcome-txt span { display: block; font-size: 12px; color: #a8c1dd; letter-spacing: 1px; margin-top: 4px; }
.lg-panel :deep(.el-form-item) { margin-bottom: 22px; }
.lg-panel-head { display: flex; align-items: center; gap: 16px; margin-bottom: 42px; }
.lg-panel-head h3 { margin: 0; font-size: 24px; letter-spacing: 10px; color: var(--pt-text);
  font-weight: 700; text-shadow: 0 0 18px rgba(0, 212, 255, .4); }
.lg-bar { flex: 1; height: 1px; background: linear-gradient(90deg, transparent, var(--pt-border)); }
.lg-panel-head .lg-bar:last-child { background: linear-gradient(90deg, var(--pt-border), transparent); }

.lg-panel :deep(.el-input__wrapper) { background: rgba(10, 24, 52, .72); }
.lg-panel :deep(.el-input__wrapper.is-focus) { box-shadow: 0 0 0 1px var(--pt-main) inset,
  0 0 14px rgba(0, 212, 255, .35); }
/* Chrome 密码自动填充会强制白底，用内阴影盖掉 */
.lg-panel :deep(.el-input__inner:-webkit-autofill) {
  -webkit-text-fill-color: var(--pt-text);
  -webkit-box-shadow: 0 0 0 1000px #0a1830 inset;
  caret-color: var(--pt-text);
}

.lg-btn { width: 100%; margin-top: 8px; height: 48px; font-weight: 700; letter-spacing: 10px;
  font-size: 17px; border: none; color: #06122a;
  background: linear-gradient(90deg, #00d4ff, #2f80ff);
  box-shadow: 0 0 24px rgba(0, 212, 255, .4); }
.lg-btn:hover, .lg-btn:focus { color: #03102a;
  background: linear-gradient(90deg, #3ce2ff, #4f95ff);
  box-shadow: 0 0 32px rgba(0, 212, 255, .6); }

.lg-foot { position: absolute; bottom: 22px; font-size: 12px; letter-spacing: 1px;
  color: var(--pt-text2); opacity: .8; }

/* ---- 窄屏兜底 ---- */
@media (max-width: 900px) {
  .lg-brand { display: none; }
  .lg-panel { flex: 1; border-left: none; }
}
</style>
