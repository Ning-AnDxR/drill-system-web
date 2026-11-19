import { createRouter, createWebHistory } from 'vue-router'
import { useUserStore } from '../stores/user'

const ph = () => import('../views/placeholder/Placeholder.vue')

const routes = [
  { path: '/login', component: () => import('../views/login/Login.vue') },
  {
    path: '/',
    component: () => import('../layout/Layout.vue'),
    redirect: '/home',
    children: [
      { path: 'home', component: () => import('../views/home/Home.vue') },
      { path: 'topology', component: () => import('../views/topology/Topology.vue') },
      {
        path: 'topology/station',
        component: () => import('../views/topology/StationTopology.vue'),
        meta: { title: '单站拓扑', parentTitle: '全网拓扑' }
      },
      { path: 'station', component: () => import('../views/station/Station.vue') },
      { path: 'mode', component: () => import('../views/mode/Mode.vue') },
      { path: 'protect', component: () => import('../views/protect/Protect.vue') },
      { path: 'model-check', component: () => import('../views/modelcheck/ModelCheck.vue') },
      { path: 'fault-set', component: () => import('../views/faultset/FaultSet.vue') },
      { path: 'plan-edit', component: () => import('../views/planedit/PlanEdit.vue') },
      { path: 'plan-verify', component: () => import('../views/planverify/PlanVerify.vue') },
      { path: 'report', component: () => import('../views/report/Report.vue') },
      { path: 'plan-manage', component: () => import('../views/planmanage/PlanManage.vue') },
      { path: 'system/user', component: () => import('../views/system/User.vue') },
      { path: 'system/role', component: () => import('../views/system/Role.vue') },
      { path: 'system/org', component: () => import('../views/system/Org.vue') },
      { path: 'system/menu', component: () => import('../views/system/Menu.vue') },
      { path: 'system/dict', component: () => import('../views/system/Dict.vue') },
      { path: 'system/job', component: () => import('../views/system/Job.vue') },
      { path: 'system/plan-config', component: () => import('../views/system/PlanConfig.vue') },
      { path: 'system/regulation', component: () => import('../views/system/Regulation.vue') }
    ]
  }
]

const router = createRouter({ history: createWebHistory(), routes })

const MENU_ROUTE_ALIASES = {
  '/topology/station': '/topology'
}

function flattenMenus(menus, acc) {
  menus.forEach(m => {
    if (m.path) acc.push(m.path)
    if (m.children) flattenMenus(m.children, acc)
  })
  return acc
}

router.beforeEach(to => {
  const store = useUserStore()
  if (to.path === '/login') {
    return store.token ? '/home' : true
  }
  if (!store.token) {
    return '/login'
  }
  const menuPath = MENU_ROUTE_ALIASES[to.path] || to.path
  if (to.path !== '/home' && !flattenMenus(store.menus, []).includes(menuPath)) {
    return '/home'
  }
  return true
})

export default router
