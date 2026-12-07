const layoutPositionCache = new Map()
const MAX_CACHE_SIZE = 12

export function getCachedTopologyLayout(key) {
  return layoutPositionCache.get(key) || null
}

export function setCachedTopologyLayout(key, positions) {
  layoutPositionCache.set(key, positions)
  if (layoutPositionCache.size > MAX_CACHE_SIZE) {
    const oldestKey = layoutPositionCache.keys().next().value
    layoutPositionCache.delete(oldestKey)
  }
}

export function clearTopologyLayoutCache() {
  layoutPositionCache.clear()
}
