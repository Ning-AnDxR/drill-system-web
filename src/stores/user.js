import { defineStore } from 'pinia'
import { login as loginApi } from '../api/auth'

export const useUserStore = defineStore('user', {
  state: () => ({
    token: localStorage.getItem('token') || '',
    id: Number(localStorage.getItem('uid')) || null,
    username: localStorage.getItem('username') || '',
    realName: localStorage.getItem('realName') || '',
    menus: JSON.parse(localStorage.getItem('menus') || '[]')
  }),
  actions: {
    async login(form) {
      const data = await loginApi(form)
      this.token = data.token
      this.id = data.id
      this.username = data.username
      this.realName = data.realName
      this.menus = data.menus
      localStorage.setItem('token', data.token)
      localStorage.setItem('uid', data.id)
      localStorage.setItem('username', data.username)
      localStorage.setItem('realName', data.realName)
      localStorage.setItem('menus', JSON.stringify(data.menus))
    },
    clear() {
      this.token = ''
      this.id = null
      this.username = ''
      this.realName = ''
      this.menus = []
      ;['token', 'uid', 'username', 'realName', 'menus'].forEach(k => localStorage.removeItem(k))
    }
  }
})
