import request from './request'

export const protectPage = params => request.get('/protect/records', { params })
export const protectSave = data => (data.id ? request.put('/protect/records', data) : request.post('/protect/records', data))
export const protectDelete = id => request.delete(`/protect/records/${id}`)
export const protectImport = file => {
  const fd = new FormData(); fd.append('file', file)
  return request.post('/protect/import', fd, { timeout: 120000 })
}
export const protectTemplate = () => request.get('/protect/template', { responseType: 'blob' })
// Task 5：厂站接线图（自动成图 + 厂站列表 + 遥信实时直读）
export const stationDiagram = stationId => request.get('/station/diagram', { params: { stationId } })
export const stationList = (kw, pageSize = 50) => request.get('/station/list', { params: kw ? { kw, pageSize } : { pageSize } })
export const realtimeStatus = stationId => request.get('/realtime/status', {
  params: { stationId },
  // ID 为 18 位长整型（> 2^53），直接 JSON.parse 会丢精度导致与 data-dev 匹配失败，先转字符串
  transformResponse: [data => (typeof data === 'string'
    ? JSON.parse(data.replace(/"ID":\s*(\d{15,})/g, '"ID":"$1"'))
    : data)]
})
// Task 7：P2 全网拓扑分层图（minVolt=330|110|35，非法值后端兜底 330）
export const topoGraph = minVolt => request.get('/topo/graph', { params: { minVolt }, timeout: 120000 })
