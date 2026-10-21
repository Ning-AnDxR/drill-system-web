import request from './request'

export const drillStart = planNo => request.post('/drill/sessions', { planNo })
export const drillNext = (id, branch) => request.post(`/drill/sessions/${id}/next`, branch ? { branch } : {})
export const drillFinish = id => request.post(`/drill/sessions/${id}/finish`)
export const drillHistory = planNo => request.get('/drill/sessions', { params: { planNo } })
export const drillReplay = id => request.get(`/drill/sessions/${id}`)
