const GRAPHIC_TAGS = [
  "circle",
  "ellipse",
  "line",
  "path",
  "polyline",
  "polygon",
  "rect",
  "text",
  "image",
  "use",
];

const COORD_ATTR_RE = /\b(x|x1|x2|y|y1|y2|cx|cy)=["']([-\d.]+)["']/gi;

/**
 * 根据 SVG 源码坐标扩大过小的 viewBox。
 * viewBox 外的图形在浏览器中不会渲染，必须在插入 DOM 前修正。
 */
export function patchTopoSvgHtml(html) {
  if (!html || typeof html !== "string") return html;

  const viewBoxMatch = html.match(/viewBox=["']([^"']+)["']/i);
  if (!viewBoxMatch) return html;

  const parts = viewBoxMatch[1].trim().split(/[\s,]+/).map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n))) return html;

  const [vx, vy, vw, vh] = parts;
  let minX = vx;
  let minY = vy;
  let maxX = vx + vw;
  let maxY = vy + vh;

  COORD_ATTR_RE.lastIndex = 0;
  let match = COORD_ATTR_RE.exec(html);
  while (match) {
    const attr = match[1].toLowerCase();
    const value = parseFloat(match[2]);
    if (!Number.isFinite(value)) {
      match = COORD_ATTR_RE.exec(html);
      continue;
    }
    if (attr === "x" || attr === "x1" || attr === "x2" || attr === "cx") {
      minX = Math.min(minX, value);
      maxX = Math.max(maxX, value);
    } else {
      minY = Math.min(minY, value);
      maxY = Math.max(maxY, value);
    }
    match = COORD_ATTR_RE.exec(html);
  }

  const pad = 48;
  const newX = Math.min(vx, Math.floor(minX - pad));
  const newY = Math.min(vy, Math.floor(minY - pad));
  const newW = Math.max(vw, Math.ceil(maxX - newX + pad));
  const newH = Math.max(vh, Math.ceil(maxY - newY + pad));

  if (newX === vx && newY === vy && newW === vw && newH === vh) return html;

  let patched = html.replace(viewBoxMatch[0], `viewBox="${newX} ${newY} ${newW} ${newH}"`);
  patched = patched.replace(/(<svg[^>]*\s)height=["']\d+["']/i, `$1height="${newH}"`);
  patched = patched.replace(/(<svg[^>]*\s)width=["']\d+["']/i, `$1width="${newW}"`);
  return patched;
}

/**
 * 遍历 SVG 子元素计算内容包围盒。
 * 根节点 getBBox 受原始 viewBox 限制，无法包含 viewBox 外的图形。
 */
export function measureSvgContentBBox(svg) {
  if (!svg) return null;

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let hasGeometry = false;

  GRAPHIC_TAGS.forEach((tag) => {
    svg.querySelectorAll(tag).forEach((el) => {
      if (typeof el.getBBox !== "function") return;
      try {
        const b = el.getBBox();
        if (!Number.isFinite(b.x) || !Number.isFinite(b.y)) return;
        if (b.width <= 0 && b.height <= 0) return;
        hasGeometry = true;
        minX = Math.min(minX, b.x);
        minY = Math.min(minY, b.y);
        maxX = Math.max(maxX, b.x + b.width);
        maxY = Math.max(maxY, b.y + b.height);
      } catch (e) {
        // 忽略无法测量的节点
      }
    });
  });

  if (!hasGeometry) {
    try {
      const b = svg.getBBox();
      if (b.width > 0 && b.height > 0) return b;
    } catch (e) {
      return null;
    }
    return null;
  }

  return {
    x: minX,
    y: minY,
    width: maxX - minX,
    height: maxY - minY,
  };
}

export function fitTopoSvgElement(svg, pad = 16) {
  if (!svg) return false;

  const fixedViewBox = svg.getAttribute("data-fixed-view-box");
  if (fixedViewBox) {
    // 线路一次接线图由后端在固定 900×620 坐标系内完成布局，前端只负责等比缩放。
    // 若再次按内容包围盒裁剪，会破坏两站分区和底部联络线预留的固定边距。
    svg.setAttribute("viewBox", fixedViewBox);
  } else {
    const bbox = measureSvgContentBBox(svg);
    if (bbox && bbox.width > 0 && bbox.height > 0) {
      svg.setAttribute(
        "viewBox",
        `${bbox.x - pad} ${bbox.y - pad} ${bbox.width + pad * 2} ${
          bbox.height + pad * 2
        }`,
      );
    }
  }

  svg.removeAttribute("width");
  svg.removeAttribute("height");
  svg.setAttribute("preserveAspectRatio", "xMidYMid meet");
  svg.style.overflow = "visible";
  return true;
}

export function scheduleFitTopoSvg(vm, getSvg) {
  vm.$nextTick(() => {
    requestAnimationFrame(() => {
      const svg = typeof getSvg === "function" ? getSvg() : null;
      if (svg) fitTopoSvgElement(svg);
      requestAnimationFrame(() => {
        const svgRetry = typeof getSvg === "function" ? getSvg() : null;
        if (svgRetry) fitTopoSvgElement(svgRetry);
      });
    });
  });
}
