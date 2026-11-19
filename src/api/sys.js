import request from './request'

export const pageUsers = params => request.get('/sys/users', { params })
export const createUser = data => request.post('/sys/users', data)
export const updateUser = (id, data) => request.put(`/sys/users/${id}`, data)
export const resetPwd = (id, password) => request.put(`/sys/users/${id}/password`, { password })
export const changeStatus = (id, status) => request.put(`/sys/users/${id}/status`, { status })

export const pageRoles = params => request.get('/sys/roles', { params })
export const createRole = data => request.post('/sys/roles', data)
export const updateRole = (id, data) => request.put(`/sys/roles/${id}`, data)
export const roleMenuIds = id => request.get(`/sys/roles/${id}/menuIds`)
export const assignRoleMenus = (id, data) => request.put(`/sys/roles/${id}/menus`, data)

export const orgTree = () => request.get('/sys/orgs/tree')
export const createOrg = data => request.post('/sys/orgs', data)
export const updateOrg = (id, data) => request.put(`/sys/orgs/${id}`, data)
export const deleteOrg = id => request.delete(`/sys/orgs/${id}`)

export const menuTree = () => request.get('/sys/menus/tree')
export const createMenu = data => request.post('/sys/menus', data)
export const updateMenu = (id, data) => request.put(`/sys/menus/${id}`, data)

export const dictTypes = params => request.get('/sys/dicts/types', { params })
export const createDictType = data => request.post('/sys/dicts/types', data)
export const updateDictType = (id, data) => request.put(`/sys/dicts/types/${id}`, data)
export const dictData = dictType => request.get('/sys/dicts/data', { params: { dictType } })
export const createDictData = data => request.post('/sys/dicts/data', data)
export const updateDictData = (id, data) => request.put(`/sys/dicts/data/${id}`, data)

export const jobList = () => request.get('/sys/jobs')
export const jobChangeStatus = (id, status) => request.put(`/sys/jobs/${id}/status`, { status })
export const jobRun = id => request.post(`/sys/jobs/${id}/run`)
export const jobLogs = (id, params) => request.get(`/sys/jobs/${id}/logs`, { params })

export const planConfigOptions = () => request.get('/sys/plan-configs/options')
export const planConfigFaults = params => request.get('/sys/plan-configs/faults', { params })
export const createPlanConfigFault = data => request.post('/sys/plan-configs/faults', data)
export const updatePlanConfigFault = (id, data) => request.put(`/sys/plan-configs/faults/${id}`, data)
export const publishPlanConfigFault = id => request.post(`/sys/plan-configs/faults/${id}/publish`)
export const deletePlanConfigFault = id => request.delete(`/sys/plan-configs/faults/${id}`)
export const planConfigBlocks = params => request.get('/sys/plan-configs/blocks', { params })
export const createPlanConfigBlock = data => request.post('/sys/plan-configs/blocks', data)
export const updatePlanConfigBlock = (id, data) => request.put(`/sys/plan-configs/blocks/${id}`, data)
export const deletePlanConfigBlock = id => request.delete(`/sys/plan-configs/blocks/${id}`)

