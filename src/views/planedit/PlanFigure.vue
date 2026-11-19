<template>
  <svg viewBox="0 0 960 400" class="plan-figure" role="img" aria-label="当前事故预案网架结构示意图">
    <defs>
      <filter id="maintenance-glow" x="-20%" y="-50%" width="140%" height="200%">
        <feGaussianBlur stdDeviation="2.4" result="blur" />
        <feMerge><feMergeNode in="blur" /><feMergeNode in="SourceGraphic" /></feMerge>
      </filter>
      <filter id="fault-glow" x="-20%" y="-50%" width="140%" height="200%">
        <feGaussianBlur stdDeviation="2.2" result="blur" />
        <feMerge><feMergeNode in="blur" /><feMergeNode in="SourceGraphic" /></feMerge>
      </filter>
      <pattern id="topology-grid" width="40" height="40" patternUnits="userSpaceOnUse">
        <path
          d="M 40 0 H 0 V 40"
          fill="none"
          :stroke="dark ? 'rgba(0,212,255,.06)' : 'rgba(70,100,125,.06)'"
          stroke-width="1"
        />
      </pattern>
      <radialGradient id="topology-halo">
        <stop offset="0" :stop-color="dark ? '#17456d' : '#dbefff'" stop-opacity=".34" />
        <stop offset="1" :stop-color="dark ? '#071426' : '#ffffff'" stop-opacity="0" />
      </radialGradient>
    </defs>

    <rect width="960" height="400" fill="url(#topology-grid)" />
    <ellipse cx="480" cy="190" rx="270" ry="142" fill="url(#topology-halo)" />
    <ellipse
      cx="480"
      cy="190"
      rx="170"
      ry="92"
      fill="none"
      :stroke="dark ? 'rgba(0,212,255,.08)' : 'rgba(55,105,145,.1)'"
      stroke-width="1"
      stroke-dasharray="3 8"
    />

    <g v-for="edge in positionedEdges" :key="edge.key">
      <path
        :d="edge.path"
        fill="none"
        :stroke="edgeColor(edge.style)"
        :stroke-width="edgeWidth(edge.style)"
        :stroke-dasharray="edgeDash(edge.style)"
        stroke-linecap="round"
        :filter="edge.style === 'maintenance' ? 'url(#maintenance-glow)' : (edge.style === 'fault' ? 'url(#fault-glow)' : undefined)"
      />
      <text
        v-if="edge.label"
        :x="edge.labelX"
        :y="edge.labelY"
        :text-anchor="edge.labelAnchor"
        :fill="edgeColor(edge.style)"
        font-size="13"
        font-weight="700"
        font-family="Microsoft YaHei, SimHei, sans-serif"
      >{{ edge.label }}</text>
    </g>

    <g v-for="node in positionedNodes" :key="node.id">
      <template v-if="node.style === 'station'">
        <circle :cx="node.px" :cy="node.py" r="52" :fill="node.accent" opacity=".08" />
        <circle :cx="node.px" :cy="node.py" r="34" :fill="node.accent" opacity=".16" />
        <circle :cx="node.px" :cy="node.py" r="10" :fill="node.accent" :filter="dark ? 'url(#maintenance-glow)' : undefined" />
        <text
          :x="node.px"
          :y="node.stationLabelY"
          text-anchor="middle"
          :fill="nodeTextColor"
          font-size="15"
          font-weight="700"
          font-family="Microsoft YaHei, SimHei, sans-serif"
        >{{ node.label }}</text>
      </template>

      <template v-else-if="node.style === 'load'">
        <rect
          :x="node.px - node.cardWidth / 2"
          :y="node.py - node.cardHeight / 2"
          :width="node.cardWidth"
          :height="node.cardHeight"
          rx="12"
          :fill="dark ? 'rgba(9,25,48,.96)' : '#ffffff'"
          :stroke="node.accent"
          stroke-width="1.8"
          :stroke-opacity="dark ? .9 : .82"
          :filter="dark ? 'url(#maintenance-glow)' : undefined"
        />
        <line
          :x1="node.px - node.cardWidth / 2 + 18"
          :x2="node.px + node.cardWidth / 2 - 18"
          :y1="node.py - node.cardHeight / 2 + 1"
          :y2="node.py - node.cardHeight / 2 + 1"
          :stroke="node.accent"
          stroke-width="2"
          stroke-opacity=".75"
        />
        <text
          :x="node.px"
          :y="node.py + (node.subLabels?.length ? -10 : 8)"
          text-anchor="middle"
          :fill="nodeTextColor"
          font-size="24"
          font-weight="700"
          font-family="Microsoft YaHei, SimHei, sans-serif"
        >{{ node.label }}</text>
        <text
          v-for="(sub, index) in node.subLabels || []"
          :key="sub"
          :x="node.px"
          :y="node.py + 20 + index * 22"
          text-anchor="middle"
          :fill="dark ? '#b8aee9' : '#6b5b8d'"
          font-size="15"
          font-family="Microsoft YaHei, SimSun, sans-serif"
        >{{ sub }}</text>
      </template>

      <template v-else-if="node.style === 'bus'">
        <rect
          :x="node.px - 108"
          :y="node.py - 11"
          width="216"
          height="22"
          rx="8"
          :fill="node.accent"
          opacity=".09"
        />
        <rect
          :x="node.px - 105"
          :y="node.py - 4"
          width="210"
          height="8"
          rx="4"
          :fill="node.accent"
        />
        <text
          :x="node.px"
          :y="node.py - 22"
          text-anchor="middle"
          :fill="nodeTextColor"
          font-size="20"
          font-weight="700"
          font-family="Microsoft YaHei, SimHei, sans-serif"
        >{{ node.label }}</text>
        <text
          v-for="(sub, index) in node.subLabels || []"
          :key="sub"
          :x="node.px"
          :y="node.py + 30 + index * 18"
          text-anchor="middle"
          :fill="dark ? '#b8aee9' : '#6b5b8d'"
          font-size="12"
          font-family="Microsoft YaHei, SimSun, sans-serif"
        >{{ sub }}</text>
      </template>

      <template v-else-if="node.style === 'transformer'">
        <circle
          :cx="node.px - 15"
          :cy="node.py"
          r="18"
          :fill="dark ? '#17132e' : '#fff'"
          :stroke="node.accent"
          stroke-width="3"
        />
        <circle
          :cx="node.px + 15"
          :cy="node.py"
          r="18"
          :fill="dark ? '#17132e' : '#fff'"
          :stroke="node.accent"
          stroke-width="3"
        />
        <text
          :x="node.px"
          :y="node.py + 44"
          text-anchor="middle"
          :fill="nodeTextColor"
          font-size="17"
          font-weight="700"
          font-family="Microsoft YaHei, SimHei, sans-serif"
        >{{ node.label }}</text>
        <text
          v-for="(sub, index) in node.subLabels || []"
          :key="sub"
          :x="node.px"
          :y="node.py + 64 + index * 18"
          text-anchor="middle"
          :fill="dark ? '#b8aee9' : '#6b5b8d'"
          font-size="12"
          font-family="Microsoft YaHei, SimSun, sans-serif"
        >{{ sub }}</text>
      </template>

      <template v-else-if="node.style === 'rail'">
        <circle :cx="node.px" :cy="node.py" r="7" :fill="node.accent" opacity=".9" />
        <text
          :x="node.px"
          :y="node.py - 17"
          text-anchor="middle"
          :fill="nodeTextColor"
          font-size="15"
          font-weight="700"
          font-family="Microsoft YaHei, SimHei, sans-serif"
        >{{ node.label }}</text>
        <text
          v-for="sub in node.subLabels || []"
          :key="sub"
          :x="node.px"
          :y="node.py + 27"
          text-anchor="middle"
          :fill="dark ? '#b8aee9' : '#6b5b8d'"
          font-size="12"
          font-family="Microsoft YaHei, SimSun, sans-serif"
        >{{ sub }}</text>
      </template>

      <template v-else-if="node.style === 'ground'">
        <line :x1="node.px" :y1="node.py - 7" :x2="node.px" :y2="node.py + 7" :stroke="node.accent" stroke-width="3" />
        <line :x1="node.px - 12" :y1="node.py + 7" :x2="node.px + 12" :y2="node.py + 7" :stroke="node.accent" stroke-width="3" />
        <line :x1="node.px - 7" :y1="node.py + 13" :x2="node.px + 7" :y2="node.py + 13" :stroke="node.accent" stroke-width="3" />
        <line :x1="node.px - 3" :y1="node.py + 19" :x2="node.px + 3" :y2="node.py + 19" :stroke="node.accent" stroke-width="3" />
        <text
          :x="node.px"
          :y="node.py - 18"
          text-anchor="middle"
          :fill="nodeTextColor"
          font-size="15"
          font-weight="700"
          font-family="Microsoft YaHei, SimHei, sans-serif"
        >{{ node.label }}</text>
      </template>

      <template v-else-if="node.style === 'junction'">
        <circle :cx="node.px" :cy="node.py" r="9" :fill="dark ? '#17132e' : '#fff'" :stroke="node.accent" stroke-width="2.5" />
        <text
          :x="node.px"
          :y="node.py + 34"
          text-anchor="middle"
          :fill="nodeTextColor"
          font-size="16"
          font-weight="700"
          font-family="Microsoft YaHei, SimHei, sans-serif"
        >{{ node.label }}</text>
        <text
          v-for="(sub, index) in node.subLabels || []"
          :key="sub"
          :x="node.px"
          :y="node.py + 54 + index * 18"
          text-anchor="middle"
          :fill="dark ? '#b8aee9' : '#6b5b8d'"
          font-size="12"
          font-family="Microsoft YaHei, SimSun, sans-serif"
        >{{ sub }}</text>
      </template>

      <template v-else>
        <circle :cx="node.px" :cy="node.py" r="26" :fill="node.accent || '#19d7ff'" opacity=".14" />
        <circle :cx="node.px" :cy="node.py" r="8" :fill="node.accent || '#19d7ff'" />
        <text
          :x="node.px"
          :y="node.py + 42"
          text-anchor="middle"
          :fill="nodeTextColor"
          font-size="14"
          font-weight="600"
          font-family="Microsoft YaHei, SimHei, sans-serif"
        >{{ node.label }}</text>
      </template>
    </g>

    <text
      v-if="figure.legend"
      x="480"
      y="384"
      text-anchor="middle"
      :fill="dark ? '#91a7c3' : '#707070'"
      font-size="12"
      font-family="Microsoft YaHei, SimSun, sans-serif"
    >图例：{{ figure.legend }}</text>
  </svg>
</template>

<script setup>
import { computed } from 'vue'

const props = defineProps({
  figure: { type: Object, default: () => ({ nodes: [], edges: [] }) },
  dark: { type: Boolean, default: false }
})

const positionedNodes = computed(() => {
  const nodes = (props.figure?.nodes || []).map(node => {
    const subCount = Math.max(1, (node.subLabels || []).length)
    const x = Number(node.x || 0)
    const y = Number(node.y || 0)
    const px = 80 + x * 800
    const py = 32 + y * 304
    return {
      ...node,
      px,
      py,
      cardWidth: 272,
      cardHeight: 76 + subCount * 24
    }
  })

  const focus = nodes.find(node => node.style === 'load')
  if (focus) {
    const safeX = focus.cardWidth / 2 + 64
    const safeY = focus.cardHeight / 2 + 64
    nodes.forEach(node => {
      if (node.style !== 'station') return
      const dx = node.px - focus.px
      const dy = node.py - focus.py
      if (Math.abs(dx) >= safeX || Math.abs(dy) >= safeY) return
      const pushX = safeX - Math.abs(dx)
      const pushY = safeY - Math.abs(dy)
      if (pushY <= pushX) {
        node.py += dy <= 0 ? -pushY : pushY
      } else {
        node.px += dx <= 0 ? -pushX : pushX
      }
    })
  }

  nodes.forEach(node => {
    if (node.style !== 'station') return
    const above = Number(node.y || 0) < .4 && Math.abs(Number(node.x || 0) - .5) < .2
    node.stationLabelY = node.py + (above ? -34 : 54)
  })
  return nodes
})

const nodeMap = computed(() => {
  const map = {}
  positionedNodes.value.forEach(node => { map[node.id] = node })
  return map
})

const positionedEdges = computed(() => {
  return (props.figure?.edges || []).map((edge, index) => {
    const from = nodeMap.value[edge.from] || { px: 0, py: 0 }
    const to = nodeMap.value[edge.to] || { px: 0, py: 0 }
    const lane = Number(edge.lane || 0)
    const start = clipToNode(from, to)
    const end = clipToNode(to, from)
    const midX = (start.x + end.x) / 2
    const midY = (start.y + end.y) / 2
    const dx = end.x - start.x
    const dy = end.y - start.y
    const distance = Math.max(1, Math.hypot(dx, dy))
    const baseBend = edge.style === 'fault' ? 20
      : edge.style === 'maintenance' ? 16
        : edge.style === 'overload' ? 16 : 10
    const direction = lane < 0 ? -1 : 1
    const bend = baseBend + Math.abs(lane) * 9
    const normalX = -dy / distance
    const normalY = dx / distance
    const controlX = midX + normalX * bend * direction
    const controlY = midY + normalY * bend * direction
    const curveX = (start.x + controlX * 2 + end.x) / 4
    const curveY = (start.y + controlY * 2 + end.y) / 4
    const horizontal = Math.abs(dx) >= Math.abs(dy) * 1.1
    const labelX = horizontal
      ? to.px + (dx >= 0 ? 52 : -52)
      : curveX - 14
    const labelY = horizontal ? to.py - 18 : curveY + 4
    return {
      ...edge,
      key: `${edge.from}-${edge.to}-${index}`,
      path: `M ${start.x} ${start.y} Q ${controlX} ${controlY} ${end.x} ${end.y}`,
      labelX,
      labelY,
      labelAnchor: horizontal ? (dx >= 0 ? 'start' : 'end') : 'end'
    }
  })
})

const nodeTextColor = computed(() => props.dark ? '#f3f0ff' : '#181818')

function edgeColor(style) {
  if (style === 'fault') return props.dark ? '#ff4d5e' : '#c4001c'
  if (style === 'maintenance') return props.dark ? '#ffd34a' : '#b07000'
  if (style === 'overload') return props.dark ? '#ffd34a' : '#a87800'
  if (style === 'deenergized') return props.dark ? '#8791a5' : '#7a7a7a'
  if (style === 'rail') return props.dark ? '#9d7cff' : '#6e54a3'
  if (style === 'source') return props.dark ? '#cfe4ff' : '#181818'
  return props.dark ? '#b9d3e8' : '#181818'
}

function edgeWidth(style) {
  if (style === 'fault') return 3.6
  if (style === 'maintenance') return 3.2
  if (style === 'overload') return 3.8
  if (style === 'rail') return 4.2
  if (style === 'source') return 4.4
  return 2
}

function edgeDash(style) {
  if (style === 'maintenance') return '10 7'
  if (style === 'rail') return '2 6'
  if (style === 'deenergized') return '8 6'
  return undefined
}

function clipToNode(node, target) {
  const dx = target.px - node.px
  const dy = target.py - node.py
  if (Math.abs(dx) < 0.001 && Math.abs(dy) < 0.001) return { x: node.px, y: node.py }

  let halfWidth = 8
  let halfHeight = 8
  if (node.style === 'load') {
    halfWidth = node.cardWidth / 2
    halfHeight = node.cardHeight / 2
  } else if (node.style === 'bus') {
    halfWidth = 108
    halfHeight = 9
  } else if (node.style === 'transformer') {
    halfWidth = 37
    halfHeight = 20
  } else if (node.style === 'station') {
    halfWidth = 12
    halfHeight = 12
  } else if (node.style === 'ground') {
    halfWidth = 10
    halfHeight = 8
  }

  const scaleX = Math.abs(dx) < 0.001 ? Number.MAX_VALUE : halfWidth / Math.abs(dx)
  const scaleY = Math.abs(dy) < 0.001 ? Number.MAX_VALUE : halfHeight / Math.abs(dy)
  const scale = Math.min(scaleX, scaleY)
  return { x: node.px + dx * scale, y: node.py + dy * scale }
}
</script>

<style scoped>
.plan-figure {
  display: block;
  width: 100%;
  max-height: 420px;
}
</style>
