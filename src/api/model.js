import request from './request'

// 模型类接口耗时较长（全量校核/拓扑构建分钟级），单独放宽超时
export const d5000Ping = () => request.get('/model/d5000-ping', { timeout: 60000 })
export const topologyBuild = () => request.post('/model/topology/build', null, { timeout: 600000 })
export const modelCheckRun = () => request.post('/model/check/run', null, { timeout: 600000 })
export const modelCheckResults = batchId =>
  request.get('/model/check/results', { params: batchId ? { batchId } : {}, timeout: 120000 })
