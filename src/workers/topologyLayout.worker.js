import { computeTopologyLayout } from '../utils/topologyLayout.js'

self.addEventListener('message', (event) => {
  const { requestId, nodes, edges, options } = event.data || {}
  if (!requestId) {
    return
  }

  try {
    const positions = computeTopologyLayout(nodes, edges, options)
    self.postMessage({
      requestId,
      positions: [...positions.entries()]
    })
  } catch (error) {
    self.postMessage({
      requestId,
      error: error?.message || String(error)
    })
  }
})
