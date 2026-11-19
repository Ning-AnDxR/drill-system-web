import axios from 'axios'
import { ElMessage } from 'element-plus'
import router from '../router'
import { useUserStore } from '../stores/user'

const request = axios.create({ baseURL: '/api', timeout: 15000 })

request.interceptors.request.use(config => {
  const store = useUserStore()
  if (store.token) {
    config.headers.Authorization = 'Bearer ' + store.token
  }
  return config
})

request.interceptors.response.use(resp => {
  /* 文件下载（blob）不走 R 响应包装，原样返回 */
  if (resp.config.responseType === 'blob') {
    return resp
  }
  const body = resp.data
  if (body.code === 200) {
    return body.data
  }
  if (body.code === 401) {
    const store = useUserStore()
    store.clear()
    router.push('/login')
  }
  ElMessage.error(body.msg || '请求失败')
  return Promise.reject(new Error(body.msg))
}, async err => {
  if (err.code === 'ECONNABORTED' || String(err.message || '').includes('timeout')) {
    ElMessage.error('请求超时，请稍后重试')
    return Promise.reject(err)
  }
  if (err.config && err.config.responseType === 'blob' && err.response && err.response.data instanceof Blob) {
    try {
      const text = await err.response.data.text()
      const body = JSON.parse(text)
      ElMessage.error(body.msg || '文件导出失败')
    } catch (e) {
      ElMessage.error(`文件导出失败${err.response.status ? '（' + err.response.status + '）' : ''}`)
    }
    return Promise.reject(err)
  }
  ElMessage.error(err.response && err.response.status ? `请求失败（${err.response.status}）` : '网络异常')
  return Promise.reject(err)
})

export default request
