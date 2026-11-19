import request from './request'

export const modeSummary = () => request.get('/mode/summary')
export const faultSetSummary = () => request.get('/fault-set/summary')
export const planManageSummary = () => request.get('/plan-manage/summary')
export const planReport = plan => request.get('/report', { params: { plan } })
export const planEditDraft = params => request.get('/plan-edit/draft', {
  params: typeof params === 'string' ? { fault: params } : params,
  timeout: 30000
})
export const regeneratePlanDraft = pno => request.post(`/plan-edit/draft/${pno}/regenerate`, null, {
  timeout: 60000
})
export const submitPlanForApproval = pno => request.post(`/plan-edit/draft/${pno}/submit`, null, {
  timeout: 30000
})
export const planVerifySummary = () => request.get('/plan-verify/summary')
export const verifyRun = plan => request.get('/plan-verify/run', { params: { plan } })
export const createFaults = faults => request.post('/fault-set/faults', { faults })
export const deleteFault = fno => request.delete(`/fault-set/faults/${encodeURIComponent(fno)}`)
export const deleteFaults = ids => request.post('/fault-set/faults/batch-delete', { ids })
export const savePlanDraft = (pno, content) => request.put(`/plan-edit/draft/${pno}`, content, { timeout: 60000 })
export const auditPlan = (pno, data) => request.put(`/plan-manage/${pno}/audit`, data)
export const deletePlan = pno => request.delete(`/plan-manage/${encodeURIComponent(pno)}`)
export const deletePlanBatch = ids => request.post('/plan-manage/batch-delete', { ids })
export const exportPlanWord = pno => request.get(`/plan-edit/word/${pno}`, {
  responseType: 'blob',
  timeout: 60000
})
export const listRegulations = kw => request.get('/plan-edit/regulations', { params: kw ? { kw } : {} })

function planImportForm(files, metadata) {
  const form = new FormData()
  files.forEach(file => form.append('files', file))
  form.append('metadata', JSON.stringify(metadata || []))
  return form
}

export const previewPlanImport = (files, metadata) =>
  request.post('/plan-manage/import/preview', planImportForm(files, metadata), { timeout: 120000 })

export const importPlans = (files, metadata) =>
  request.post('/plan-manage/import', planImportForm(files, metadata), { timeout: 180000 })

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
