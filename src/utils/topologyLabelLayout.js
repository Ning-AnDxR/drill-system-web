const EPSILON = 1e-6
const PLACEMENT_ORDER = {
  right: ['right', 'top', 'bottom', 'left'],
  left: ['left', 'top', 'bottom', 'right'],
  top: ['top', 'right', 'left', 'bottom'],
  bottom: ['bottom', 'right', 'left', 'top'],
  center: ['center']
}

export function estimateLabelWidth(text, fontSize, maxWidth = 220) {
  const width = Array.from(String(text || '')).reduce((sum, character) => {
    if (/[\u3400-\u9fff]/u.test(character)) {
      return sum + 1
    }
    if (/[0-9A-Za-z]/u.test(character)) {
      return sum + 0.58
    }
    return sum + 0.5
  }, 0) * Number(fontSize || 0)
  return Math.min(Number(maxWidth) || 220, Math.max(width + 8, 18))
}

export function createLabelBox(item, placement) {
  const width = estimateLabelWidth(item.text, item.fontSize, item.maxWidth)
  const height = Math.max(Number(item.fontSize || 0) * 1.25, 12)
  const offset = Number(item.offset ?? 4)
  const x = Number(item.x) || 0
  const y = Number(item.y) || 0

  if (placement === 'left') {
    return { left: x - offset - width, right: x - offset, top: y - height / 2, bottom: y + height / 2 }
  }
  if (placement === 'top') {
    return { left: x - width / 2, right: x + width / 2, top: y - offset - height, bottom: y - offset }
  }
  if (placement === 'bottom') {
    return { left: x - width / 2, right: x + width / 2, top: y + offset, bottom: y + offset + height }
  }
  if (placement === 'center') {
    return { left: x - width / 2, right: x + width / 2, top: y - height / 2, bottom: y + height / 2 }
  }
  return { left: x + offset, right: x + offset + width, top: y - height / 2, bottom: y + height / 2 }
}

function intersectionArea(first, second, padding) {
  const left = Math.max(first.left - padding, second.left - padding)
  const right = Math.min(first.right + padding, second.right + padding)
  const top = Math.max(first.top - padding, second.top - padding)
  const bottom = Math.min(first.bottom + padding, second.bottom + padding)
  return Math.max(0, right - left) * Math.max(0, bottom - top)
}

function overflowArea(box, width, height) {
  if (!width || !height) {
    return 0
  }
  const visibleWidth = Math.max(0, Math.min(box.right, width) - Math.max(box.left, 0))
  const visibleHeight = Math.max(0, Math.min(box.bottom, height) - Math.max(box.top, 0))
  const boxArea = Math.max(0, box.right - box.left) * Math.max(0, box.bottom - box.top)
  return Math.max(0, boxArea - visibleWidth * visibleHeight)
}

function placementCandidates(preferredPlacement) {
  return PLACEMENT_ORDER[preferredPlacement] || PLACEMENT_ORDER.right
}

function pointInsideBox(point, box) {
  return point.x >= box.left
    && point.x <= box.right
    && point.y >= box.top
    && point.y <= box.bottom
}

function crossProduct(a, b, c) {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)
}

function segmentsIntersect(a, b, c, d) {
  const first = crossProduct(a, b, c)
  const second = crossProduct(a, b, d)
  const third = crossProduct(c, d, a)
  const fourth = crossProduct(c, d, b)
  return (
    ((first > EPSILON && second < -EPSILON)
      || (first < -EPSILON && second > EPSILON))
    && ((third > EPSILON && fourth < -EPSILON)
      || (third < -EPSILON && fourth > EPSILON))
  )
}

function segmentIntersectsBox(segment, box, padding) {
  const left = box.left - padding
  const right = box.right + padding
  const top = box.top - padding
  const bottom = box.bottom + padding
  const start = { x: Number(segment.a?.x) || 0, y: Number(segment.a?.y) || 0 }
  const end = { x: Number(segment.b?.x) || 0, y: Number(segment.b?.y) || 0 }
  if (
    (start.x >= left && start.x <= right && start.y >= top && start.y <= bottom)
    || (end.x >= left && end.x <= right && end.y >= top && end.y <= bottom)
  ) {
    return true
  }
  return segmentsIntersect(start, end, { x: left, y: top }, { x: right, y: top })
    || segmentsIntersect(start, end, { x: right, y: top }, { x: right, y: bottom })
    || segmentsIntersect(start, end, { x: right, y: bottom }, { x: left, y: bottom })
    || segmentsIntersect(start, end, { x: left, y: bottom }, { x: left, y: top })
}

/**
 * Resolve label visibility and placement in one deterministic pass.
 *
 * Higher `priority` wins. Every label tries its preferred side, then the other
 * three sides. Non-forced labels are hidden only when no collision-free side is
 * available. Forced labels always remain visible and use the least-overlapping
 * candidate when space is exhausted.
 */
export function planLabelCollisions(items, options = {}) {
  const width = Number(options.width) || 0
  const height = Number(options.height) || 0
  const padding = Math.max(0, Number(options.padding ?? 4))
  const obstaclePadding = Math.max(0, Number(options.obstaclePadding ?? 1))
  const obstacles = Array.isArray(options.obstacles) ? options.obstacles : []
  const edgeObstacles = Array.isArray(options.edgeObstacles)
    ? options.edgeObstacles
    : []
  const occupied = []
  const result = new Map()
  const sorted = [...(items || [])]
    .filter((item) => item?.id)
    .sort((first, second) => (
      (Number(second.priority) || 0) - (Number(first.priority) || 0)
      || String(first.id).localeCompare(String(second.id), 'zh-CN')
    ))

  sorted.forEach((item) => {
    const candidates = placementCandidates(item.preferredPlacement)
    let best = null
    let bestPenalty = Number.POSITIVE_INFINITY
    let bestLabelOverlap = 0
    let bestObstacleOverlap = 0
    let bestEdgeCrossings = 0
    let bestOverflow = Number.POSITIVE_INFINITY

    candidates.forEach((placement) => {
      const box = createLabelBox(item, placement)
      const labelOverlap = occupied.reduce(
        (sum, occupiedBox) => sum + intersectionArea(box, occupiedBox, padding),
        0
      )
      const obstacleOverlap = obstacles.reduce((sum, obstacle) => {
        if (obstacle.id === item.id) {
          return sum
        }
        return sum + intersectionArea(box, obstacle, obstaclePadding)
      }, 0)
      const edgeCrossings = edgeObstacles.reduce(
        (sum, segment) => {
          if (segment.source === item.id || segment.target === item.id) {
            return sum
          }
          return sum
            + (segmentIntersectsBox(segment, box, obstaclePadding) ? 1 : 0)
        },
        0
      )
      const penalty = labelOverlap * 10
        + obstacleOverlap * 4
        + edgeCrossings * 10000
      const overflow = overflowArea(box, width, height)
      if (
        penalty < bestPenalty - EPSILON
        || (
          Math.abs(penalty - bestPenalty) <= EPSILON
          && overflow < bestOverflow - EPSILON
        )
      ) {
        best = { placement, box }
        bestPenalty = penalty
        bestLabelOverlap = labelOverlap
        bestObstacleOverlap = obstacleOverlap
        bestEdgeCrossings = edgeCrossings
        bestOverflow = overflow
      }
    })

    const alwaysVisible = Boolean(item.alwaysVisible)
    const blocked = bestLabelOverlap > EPSILON
      || bestObstacleOverlap > EPSILON
      || bestEdgeCrossings > 0
    const visible = Boolean(best) && (alwaysVisible || !blocked)
    const placement = visible ? best.placement : item.preferredPlacement
    if (visible) {
      occupied.push(best.box)
    }
    result.set(item.id, {
      visible,
      placement,
      offsetX: placement === 'left' || placement === 'right'
        ? Number(item.offset ?? 4)
        : 0,
      offsetY: placement === 'top' || placement === 'bottom'
        ? Number(item.offset ?? 4)
        : 0,
      overlapArea: visible ? bestLabelOverlap : 0,
      obstacleOverlap: visible ? bestObstacleOverlap : 0,
      edgeCrossings: visible ? bestEdgeCrossings : 0
    })
  })

  return result
}
