<template><canvas class="pt-bg" ref="cv"></canvas></template>
<script setup>
import { onMounted, onBeforeUnmount, ref } from 'vue'
const cv = ref(null)
let raf = 0, pts = [], W = 0, H = 0, ctx = null
function resize() {
  const dpr = window.devicePixelRatio || 1
  W = window.innerWidth; H = window.innerHeight
  cv.value.width = W * dpr; cv.value.height = H * dpr
  cv.value.style.width = W + 'px'; cv.value.style.height = H + 'px'
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  const n = Math.min(90, Math.round(W * H / 22000)); pts = []
  for (let i = 0; i < n; i++) pts.push({ x: Math.random()*W, y: Math.random()*H,
    vx: (Math.random()-.5)*.35, vy: (Math.random()-.5)*.35, r: Math.random()*1.6+.6 })
}
function step() {
  ctx.clearRect(0, 0, W, H)
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i]; p.x += p.vx; p.y += p.vy
    if (p.x < 0 || p.x > W) p.vx *= -1
    if (p.y < 0 || p.y > H) p.vy *= -1
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI*2)
    ctx.fillStyle = 'rgba(0,212,255,.55)'; ctx.shadowColor = '#00d4ff'; ctx.shadowBlur = 6
    ctx.fill(); ctx.shadowBlur = 0
    for (let j = i+1; j < pts.length; j++) {
      const q = pts[j], dx = p.x-q.x, dy = p.y-q.y, d2 = dx*dx+dy*dy
      if (d2 < 14400) {
        ctx.strokeStyle = 'rgba(0,212,255,' + ((1 - Math.sqrt(d2)/120)*.28) + ')'
        ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(p.x,p.y); ctx.lineTo(q.x,q.y); ctx.stroke()
      }
    }
  }
  raf = requestAnimationFrame(step)
}
onMounted(() => { ctx = cv.value.getContext('2d'); resize(); step(); window.addEventListener('resize', resize) })
onBeforeUnmount(() => { cancelAnimationFrame(raf); window.removeEventListener('resize', resize) })
</script>
