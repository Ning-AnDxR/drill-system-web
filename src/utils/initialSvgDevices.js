const SVG_NS = 'http://www.w3.org/2000/svg'
const XLINK_NS = 'http://www.w3.org/1999/xlink'
const adapters = new WeakMap()

function number(element, attribute) {
  return Number(element.getAttribute(attribute))
}

function setAttributes(element, attributes) {
  Object.entries(attributes).forEach(([name, value]) => element.setAttribute(name, String(value)))
}

/** 只接受列表中的原始字符串主键，图形简称、母线和接地刀不能成为状态修改入口。 */
export function initialSvgDevices(stageData, isInitStage) {
  if (!isInitStage) return []
  return ['breakers', 'disconnectors'].flatMap((group) => (stageData[group] || []).map((item) => ({
    key: `${group === 'breakers' ? 'breaker' : 'disconnector'}_${String(item.id).trim()}`,
    name: item.name || item.stationName || '未命名设备',
    point: item.point === 1 || item.point === '1' ? 1
      : item.point === 0 || item.point === '0' ? 0 : null,
  })).filter((item) => !/_(undefined|null)?$/.test(item.key)))
}

/**
 * 普通线路刀闸通过 use 引用分合符号。切换符号时同时换算 viewBox 的偏移和宽度，
 * 保持两端接线坐标不动；不替换整幅 SVG，避免连续点击时缩放、滚动位置被重置。
 */
function symbolDisconnector(group, use) {
  const svg = group.ownerSVGElement
  const href = use.getAttribute('href') || use.getAttributeNS(XLINK_NS, 'href') || ''
  const symbol = svg.querySelector(`[id="${href.slice(1)}"]`)
  if (!symbol) return null
  const box = symbol.getAttribute('viewBox').split(/[\s,]+/).map(Number)
  const scale = number(use, 'width') / box[2]
  const anchorX = number(use, 'x') - box[0] * scale
  let openHref = href.includes('open') ? href : '#symbol-disconnector-open-right'
  // 已合闸符号没有左右标记，从紧邻的外置标签恢复原绘制器的开口方向。
  if (!href.includes('open')) {
    let sibling = group.nextElementSibling
    for (let index = 0; sibling && index < 3; index += 1, sibling = sibling.nextElementSibling) {
      if (sibling.tagName.toLowerCase() === 'text') {
        if (number(sibling, 'x') < anchorX) openHref = '#symbol-disconnector-open-left'
        break
      }
    }
  }
  const variants = [openHref, '#symbol-disconnector-closed'].map((ref) => {
    const target = svg.querySelector(`[id="${ref.slice(1)}"]`)
    return target && { ref, box: target.getAttribute('viewBox').split(/[\s,]+/).map(Number) }
  })
  if (variants.some((variant) => !variant)) return null
  return {
    targets: [use],
    paint(closed) {
      const variant = variants[closed ? 1 : 0]
      setAttributes(use, { href: variant.ref, x: anchorX + variant.box[0] * scale, width: variant.box[2] * scale })
      if (use.hasAttributeNS(XLINK_NS, 'href')) use.setAttributeNS(XLINK_NS, 'xlink:href', variant.ref)
    },
  }
}

/**
 * 主变、T接和母联图的刀片由 line 绘制。以真实端子为锚点计算闭合位置，
 * 保存原来的断口偏移；原图为合闸时，按该类图元的既有方向展开刀片。
 */
function lineDisconnector(group, blade) {
  const terminals = Array.from(group.querySelectorAll('circle.terminal, circle.startup-svg-disconnector, circle.symbol'))
  if (terminals.length !== 2) return null
  const horizontal = number(terminals[0], 'cy') === number(terminals[1], 'cy')
  const original = Object.fromEntries(['x1', 'y1', 'x2', 'y2'].map((name) => [name, number(blade, name)]))
  const closed = { ...original }
  let open = { ...original }
  if (horizontal) {
    closed.y1 = closed.y2 = number(terminals[0], 'cy')
    if (original.y1 === original.y2) {
      open.y2 = closed.y2 - (blade.classList.contains('startup-svg-disconnector') ? 18 : 10)
    }
  } else {
    closed.x1 = closed.x2 = number(terminals[0], 'cx')
    if (original.x1 === original.x2) {
      open = { x1: closed.x1, y1: Math.max(closed.y1, closed.y2),
        x2: closed.x2 + 10, y2: Math.min(closed.y1, closed.y2) }
    }
  }
  return { targets: [blade], paint: (isClosed) => setAttributes(blade, isClosed ? closed : open) }
}

function createAdapter(group, type) {
  const use = group.querySelector('use')
  const href = use && (use.getAttribute('href') || use.getAttributeNS(XLINK_NS, 'href') || '')
  if (type === 'breaker') {
    const rectangle = group.querySelector('rect.breaker, rect.breaker-shell, rect.breaker-fill, rect.startup-svg-breaker, rect.startup-svg-busBreaker')
    if (!rectangle && !(href && href.includes('symbol-breaker-'))) return null
    const blade = group.querySelector('line.startup-svg-device')
    return {
      targets: [rectangle || use],
      paint(closed) {
        if (rectangle && rectangle.classList.contains('breaker-shell')) rectangle.classList.toggle('breaker-closed', closed)
        if (blade) {
          const y = number(rectangle, 'y') + number(rectangle, 'height') / 2
          setAttributes(blade, { y1: closed ? y : y + 10, y2: closed ? y : y - 10 })
        }
      },
    }
  }
  if (type !== 'disconnector') return null
  if (href && href.includes('symbol-disconnector-')) return symbolDisconnector(group, use)
  const contacts = Array.from(group.querySelectorAll('.handcart-contacts > g > path:last-child'))
  if (contacts.length === 2) {
    // 手车和断路器是两个业务设备，只改变两端插接触头，不覆盖中间的开关。
    return { targets: contacts, paint: (closed) => contacts.forEach((path) =>
      path.setAttribute('d', closed ? 'M25 0 H39' : 'M25 -6 V6')) }
  }
  const blade = group.querySelector('line.disconnector, line.startup-svg-disconnector, line.open, line.closed, line.symbol')
  return blade ? lineDisconnector(group, blade) : null
}

function setStateClasses(group, closed) {
  group.classList.toggle('status-closed', closed)
  group.classList.toggle('status-open', !closed)
  group.classList.toggle('state-closed', closed)
  group.classList.toggle('state-open', !closed)
  group.setAttribute('data-status', closed ? 'closed' : 'open')
  group.querySelectorAll('.startup-svg-open, .startup-svg-closed').forEach((element) => {
    element.classList.toggle('startup-svg-closed', closed)
    element.classList.toggle('startup-svg-open', !closed)
  })
  group.querySelectorAll('line.open, line.closed').forEach((element) => {
    element.classList.toggle('closed', closed)
    element.classList.toggle('open', !closed)
  })
}

/** 点击区仅包围设备本体。手车分别包围两端触头，避免透明区域盖住中间断路器。 */
function updateHitAreas(adapter, editable) {
  if (!adapter.hits) {
    adapter.hits = adapter.targets.map((target) => {
      const hit = target.ownerDocument.createElementNS(SVG_NS, 'rect')
      setAttributes(hit, { class: 'initial-svg-hit-area', fill: 'transparent', stroke: 'none' })
      target.parentNode.insertBefore(hit, target)
      return { hit, target }
    })
  }
  adapter.hits.forEach(({ hit, target }) => {
    const box = target.getBBox()
    const width = Math.max(24, box.width + 8)
    const height = Math.max(24, box.height + 8)
    setAttributes(hit, { x: box.x + box.width / 2 - width / 2, y: box.y + box.height / 2 - height / 2,
      width, height, 'pointer-events': editable ? 'all' : 'none' })
  })
}

/**
 * 由 Vue 的同一份初始状态驱动两处 SVG；只处理有精确主键匹配的设备。
 * 阶段图传入空列表后不会改动其图元、颜色或路径；未知旧图元保持只读。
 */
export function syncInitialSvgDevices(root, devices, editable, selectedKey = '') {
  if (!root) return
  const byKey = new Map(devices.map((device) => [device.key, device]))
  root.querySelectorAll('[data-device-key]').forEach((group) => {
    const key = group.getAttribute('data-device-key')
    const device = byKey.get(key)
    let adapter = adapters.get(group)
    if (!device) {
      if (adapter) {
        group.classList.remove('initial-svg-editable', 'device-locate-active')
        group.removeAttribute('tabindex')
        group.removeAttribute('role')
        group.removeAttribute('aria-label')
        group.removeAttribute('aria-pressed')
        adapter.hits?.forEach(({ hit }) => hit.setAttribute('pointer-events', 'none'))
      }
      return
    }
    if (!adapter) {
      adapter = createAdapter(group, key.startsWith('breaker_') ? 'breaker' : 'disconnector')
      if (!adapter) return
      adapters.set(group, adapter)
    }
    // 未知遥信不绘制为确定的分/合状态，也不提供点击切换，须先在列表明确初态。
    if (device.point === null) {
      group.setAttribute('data-status', 'unknown')
      group.classList.add('initial-svg-unknown')
      group.classList.remove('initial-svg-editable', 'status-closed', 'status-open', 'state-closed', 'state-open')
      group.removeAttribute('tabindex')
      group.removeAttribute('role')
      group.removeAttribute('aria-pressed')
      group.setAttribute('aria-label', `${device.name}：状态未知`)
      adapter.hits?.forEach(({ hit }) => hit.setAttribute('pointer-events', 'none'))
      let title = group.querySelector('title')
      if (!title) {
        title = group.ownerDocument.createElementNS(SVG_NS, 'title')
        group.insertBefore(title, group.firstChild)
      }
      title.textContent = `${device.name}：状态未知`
      return
    }
    group.classList.remove('initial-svg-unknown')
    const closed = device.point === 1
    adapter.paint(closed)
    setStateClasses(group, closed)
    group.classList.toggle('initial-svg-editable', editable)
    group.classList.toggle('device-locate-active', key === selectedKey)
    const label = `${device.name}：${closed ? '合闸' : '分闸'}${editable ? `，点击${closed ? '分闸' : '合闸'}` : ''}`
    let title = group.querySelector('title')
    if (!title) {
      title = group.ownerDocument.createElementNS(SVG_NS, 'title')
      group.prepend(title)
    }
    title.textContent = label
    if (editable) {
      setAttributes(group, { tabindex: 0, role: 'button', 'aria-label': label, 'aria-pressed': String(closed) })
    } else {
      for (const name of ['tabindex', 'role', 'aria-label', 'aria-pressed']) group.removeAttribute(name)
    }
    if (editable || adapter.hits) updateHitAreas(adapter, editable)
  })
}

export function clickedInitialSvgDevice(root, event) {
  const target = event.target && event.target.closest && event.target.closest('[data-device-key].initial-svg-editable')
  return target && root.contains(target) ? target.getAttribute('data-device-key') : ''
}
