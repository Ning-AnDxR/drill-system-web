<template>
  <div class="pt-shell">
    <ParticleBg />
    <header class="pt-topbar">
      <div class="pt-brand"><span class="pt-brand-deco"></span>
        <div class="pt-brand-txt"><h1>事故预案辅助编制与验证系统</h1><em>国网定西供电公司 · 调度中心</em></div>
      </div>
      <nav class="pt-nav">
        <template v-for="m in menus" :key="m.id">
          <router-link v-if="m.path" class="pt-nav-link" :class="{active: isActive(m.path)}" :to="m.path">
            <el-icon v-if="m.icon"><component :is="iconComp(m.icon)" /></el-icon>{{ m.menuName }}
          </router-link>
          <div v-else class="pt-nav-item" :class="{active: groupActive(m)}">
            <span class="pt-nav-link"><span>{{ m.menuName }}</span><el-icon><ArrowDown /></el-icon></span>
            <div class="pt-nav-sub">
              <router-link v-for="c in m.children" :key="c.id" class="pt-sub-item"
                :class="{active: isActive(c.path), 'no-icon': !menuIcon(c)}" :to="c.path">
                <el-icon v-if="menuIcon(c)"><component :is="menuIcon(c)" /></el-icon><span>{{ menuLabel(c) }}</span>
              </router-link>
            </div>
          </div>
        </template>
      </nav>
      <div class="pt-right">
        <div class="pt-clock">{{ clock }}</div>
        <div class="pt-user"><el-icon><User /></el-icon>{{ store.realName || store.username }}
          <a class="pt-logout" @click="logout"><el-icon><SwitchButton /></el-icon>退出</a></div>
      </div>
    </header>
    <main class="pt-main">
      <div class="pt-crumb"><el-icon><Location /></el-icon>{{ crumb }}</div>
      <router-view />
    </main>
  </div>
</template>

<script setup>
import { ArrowDown, User, SwitchButton, Location } from '@element-plus/icons-vue'
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { useUserStore } from '../stores/user'
import ParticleBg from '../components/ParticleBg.vue'

const store = useUserStore()
const router = useRouter()
const route = useRoute()

const menus = computed(() => store.menus)

/* 菜单 ICON 字段 → @element-plus/icons-vue 组件。
   图标库拆成异步 chunk，避免它进入首屏关键路径。 */
const iconComponentCache = new Map()
const missingIcon = { name: 'MissingMenuIcon', render: () => null }
function iconComp(name) {
  if (!name) return null
  if (iconComponentCache.has(name)) return iconComponentCache.get(name)
  const component = defineAsyncComponent(async () => {
    const icons = await import('@element-plus/icons-vue')
    return icons[name] || missingIcon
  })
  iconComponentCache.set(name, component)
  return component
}

/* 实时时钟：YYYY-MM-DD HH:mm:ss 星期X */
const WEEK = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六']
const clock = ref('')
let timer = 0
function tick() {
  const d = new Date(), p = n => (n < 10 ? '0' + n : n)
  clock.value = d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) +
    ' ' + p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds()) + ' ' + WEEK[d.getDay()]
}
onMounted(() => { tick(); timer = setInterval(tick, 1000) })
onBeforeUnmount(() => clearInterval(timer))

/* 面包屑：顶级菜单名(+' / '+子名)，遍历含分组 */
const crumb = computed(() => {
  if (route.meta?.title) {
    return [route.meta.parentTitle, route.meta.title].filter(Boolean).join(' / ')
  }
  for (const m of store.menus) {
    if (m.path && isActive(m.path)) return m.menuName
    if (m.children) {
      for (const c of m.children) {
        if (isActive(c.path)) return m.menuName + ' / ' + menuLabel(c)
      }
    }
  }
  return ''
})

function isActive(p) {
  return route.path === p || route.path.startsWith(p + '/')
}
function menuLabel(menu) {
  return menu.path === '/system/plan-config' ? '预案配置' : menu.menuName
}
function menuIcon(menu) {
  return menu.path === '/system/plan-config' ? null : iconComp(menu.icon)
}
function groupActive(m) {
  return (m.children || []).some(c => isActive(c.path))
}
function logout() {
  store.clear()
  router.push('/login')
}
</script>


