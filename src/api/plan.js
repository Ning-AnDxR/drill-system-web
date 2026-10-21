import request from './request'

export const modeSummary = () => request.get('/mode/summary')
export const faultSetSummary = () => request.get('/fault-set/summary')
export const planManageSummary = () => request.get('/plan-manage/summary')
export const planReport = plan => request.get('/report', { params: { plan } })
export const planEditDraft = fault => request.get('/plan-edit/draft', { params: { fault } })
export const planVerifySummary = () => request.get('/plan-verify/summary')
export const verifyRun = plan => request.get('/plan-verify/run', { params: { plan } })
export const createFaults = faults => request.post('/fault-set/faults', { faults })
export const savePlanDraft = (pno, content) => request.put(`/plan-edit/draft/${pno}`, content)
export const auditPlan = (pno, data) => request.put(`/plan-manage/${pno}/audit`, data)
export const exportPlanWord = pno => request.get(`/plan-edit/word/${pno}`, { responseType: 'blob' })
export const listRegulations = kw => request.get('/plan-edit/regulations', { params: kw ? { kw } : {} })

export function downloadBlob(resp, name) {
  const url = URL.createObjectURL(resp.data)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}
