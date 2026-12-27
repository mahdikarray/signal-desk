/**
 * Minimal, accessible SVG charts styled to Achromatic ledger tokens:
 * 3-4 quiet horizontal gridlines, round y-ticks above max, square bars,
 * single chart hue (#1d5fbf) on the lead element, zero gradients.
 */
const NS = 'http://www.w3.org/2000/svg';

function el(tag, attrs = {}, parent) {
  const node = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v != null) node.setAttribute(k, String(v));
  }
  if (parent) parent.appendChild(node);
  return node;
}

function niceTicks(maxVal, count = 4) {
  const safeMax = Math.max(1, maxVal);
  const raw = safeMax / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) || 10 * mag;
  const hi = Math.ceil(safeMax / step) * step;
  const out = [];
  for (let v = 0; v <= hi + 0.001; v += step) out.push(Math.round(v));
  if (out[out.length - 1] <= safeMax) out.push(out[out.length - 1] + step);
  return out;
}

export function renderVolumeBarChart(container, data, { onSelect } = {}) {
  container.innerHTML = '';
  const width = 500;
  const height = 200;
  const pad = { top: 18, right: 12, bottom: 34, left: 32 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const maxVal = Math.max(...data.map((d) => d.value), 1);
  const ticks = niceTicks(maxVal, 4);
  const yMax = ticks[ticks.length - 1];
  const y = (v) => pad.top + plotH - (v / yMax) * plotH;

  const wrap = document.createElement('div');
  wrap.className = 'chart-wrap';
  const summaryText = data.map((d) => `${d.label}: ${d.value}`).join(', ');
  const svg = el('svg', {
    viewBox: `0 0 ${width} ${height}`,
    class: 'chart-svg',
    role: 'img',
    'aria-label': `Signal volume by category. ${summaryText}.`
  }, wrap);

  const tooltip = document.createElement('div');
  tooltip.className = 'chart-tooltip';
  tooltip.hidden = true;
  wrap.appendChild(tooltip);

  // Horizontal gridlines & y-axis ticks (no vertical y-axis line)
  for (const t of ticks) {
    const yy = y(t);
    el('line', {
      x1: pad.left,
      x2: width - pad.right,
      y1: yy,
      y2: yy,
      stroke: t === 0 ? 'var(--control)' : 'var(--grid)',
      'stroke-width': 1
    }, svg);
    const label = el('text', {
      x: pad.left - 8,
      y: yy + 4,
      'text-anchor': 'end',
      fill: 'var(--axis-ink)',
      'font-size': 12,
      'font-family': 'var(--font-mono)'
    }, svg);
    label.textContent = String(t);
  }

  const slotW = plotW / Math.max(1, data.length);
  const barW = Math.min(42, Math.max(18, slotW * 0.56));
  const peak = Math.max(...data.map((d) => d.value));

  data.forEach((d, idx) => {
    const cx = pad.left + slotW * idx + slotW / 2;
    const bx = cx - barW / 2;
    const by = y(d.value);
    const bh = Math.max(0, y(0) - by);
    const isLead = d.value === peak && d.value > 0;

    const g = el('g', {
      class: 'chart-bar-hit',
      tabindex: '0',
      role: 'button',
      'aria-label': `${d.label}: ${d.value} items. Select to open.`
    }, svg);

    el('rect', {
      x: cx - slotW / 2,
      y: pad.top,
      width: slotW,
      height: plotH,
      fill: 'transparent'
    }, g);

    el('rect', {
      class: 'chart-bar',
      x: bx,
      y: by,
      width: barW,
      height: bh,
      fill: isLead ? 'var(--chart-1)' : 'var(--chart-muted)'
    }, g);

    const valTxt = el('text', {
      x: cx,
      y: Math.max(pad.top + 10, by - 6),
      'text-anchor': 'middle',
      fill: isLead ? 'var(--text)' : 'var(--axis-ink)',
      'font-size': 12,
      'font-weight': isLead ? 600 : 400,
      'font-family': 'var(--font-mono)'
    }, g);
    valTxt.textContent = String(d.value);

    const xTxt = el('text', {
      x: cx,
      y: height - 10,
      'text-anchor': 'middle',
      fill: 'var(--axis-ink)',
      'font-size': 11.5,
      'font-family': 'var(--font)'
    }, svg);
    xTxt.textContent = d.shortLabel || d.label;

    const showTip = () => {
      const rect = svg.getBoundingClientRect();
      const leftPx = (cx / width) * rect.width;
      const topPx = (by / height) * rect.height;
      tooltip.textContent = `${d.label}: ${d.value} items`;
      tooltip.style.left = `${leftPx}px`;
      tooltip.style.top = `${Math.max(24, topPx)}px`;
      tooltip.hidden = false;
    };
    const hideTip = () => { tooltip.hidden = true; };

    g.addEventListener('mouseenter', showTip);
    g.addEventListener('mouseleave', hideTip);
    g.addEventListener('focus', showTip);
    g.addEventListener('blur', hideTip);
    g.addEventListener('click', () => onSelect?.(d));
    g.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter' || ev.key === ' ') {
        ev.preventDefault();
        onSelect?.(d);
      }
    });
  });

  container.appendChild(wrap);
}

export function renderBenchmarkChart(container, models) {
  container.innerHTML = '';
  const scored = models.filter((m) => typeof m.aaIndex === 'number').sort((a, b) => b.aaIndex - a.aaIndex);
  if (!scored.length) return;

  const width = 620;
  const rowH = 44;
  const pad = { top: 8, right: 56, bottom: 26, left: 152 };
  const plotW = width - pad.left - pad.right;
  const height = pad.top + scored.length * rowH + pad.bottom;
  const xMax = 75;
  const xTicks = [0, 25, 50, 75];
  const x = (v) => pad.left + (v / xMax) * plotW;

  const svg = el('svg', {
    viewBox: `0 0 ${width} ${height}`,
    class: 'chart-svg',
    role: 'img',
    'aria-label': `Artificial Analysis Index v5.1 scores: ${scored.map((m) => `${m.name} ${m.aaIndex}`).join(', ')}.`
  });

  for (const t of xTicks) {
    const xx = x(t);
    el('line', {
      x1: xx,
      x2: xx,
      y1: pad.top,
      y2: height - pad.bottom,
      stroke: t === 0 ? 'var(--control)' : 'var(--grid)',
      'stroke-width': 1
    }, svg);
    const tl = el('text', {
      x: xx,
      y: height - 8,
      'text-anchor': 'middle',
      fill: 'var(--axis-ink)',
      'font-size': 11,
      'font-family': 'var(--font-mono)'
    }, svg);
    tl.textContent = String(t);
  }

  scored.forEach((m, idx) => {
    const cy = pad.top + idx * rowH + rowH / 2;
    const isTop = idx === 0;
    const lbl = el('text', {
      x: pad.left - 12,
      y: cy + 4,
      'text-anchor': 'end',
      fill: isTop ? 'var(--text)' : 'var(--muted)',
      'font-size': 12.5,
      'font-weight': isTop ? 600 : 400,
      'font-family': 'var(--font)'
    }, svg);
    lbl.textContent = m.name;

    el('rect', {
      x: pad.left,
      y: cy - 10,
      width: Math.max(2, x(m.aaIndex) - pad.left),
      height: 20,
      fill: isTop ? 'var(--chart-1)' : 'var(--chart-muted)'
    }, svg);

    const val = el('text', {
      x: x(m.aaIndex) + 8,
      y: cy + 4,
      fill: 'var(--text)',
      'font-size': 12,
      'font-weight': isTop ? 600 : 400,
      'font-family': 'var(--font-mono)'
    }, svg);
    val.textContent = m.aaIndex.toFixed(1);
  });

  container.appendChild(svg);
}

/**
 * Horizontal value chart: AA Intelligence Index points per blended $1/1M tokens.
 * Uses 3:1 input:output blended pricing for consistent apple-to-apple ranking.
 */
export function renderEfficiencyChart(container, models) {
  container.innerHTML = '';
  const items = models
    .filter((m) => typeof m.aaIndex === 'number' && typeof m.inputPrice === 'number' && typeof m.outputPrice === 'number')
    .map((m) => {
      const blended = (m.inputPrice * 3 + m.outputPrice) / 4;
      return { ...m, blended, scorePerDollar: m.aaIndex / blended };
    })
    .sort((a, b) => b.scorePerDollar - a.scorePerDollar);
  if (!items.length) return;

  const width = 560;
  const rowH = 38;
  const pad = { top: 8, right: 78, bottom: 26, left: 150 };
  const plotW = width - pad.left - pad.right;
  const height = pad.top + items.length * rowH + pad.bottom;
  // Square-root scale keeps $0.26 DeepSeek Flash from crushing $6-$16 frontier bars to 1px,
  // while labels show the exact raw score/$ ratio truthfully.
  const maxRatio = Math.max(...items.map((i) => i.scorePerDollar), 1);
  const scale = (v) => Math.sqrt(v / maxRatio) * plotW;

  const svg = el('svg', {
    viewBox: `0 0 ${width} ${height}`,
    class: 'chart-svg',
    role: 'img',
    'aria-label': `Quality to price ratio (AA score per blended $1/1M tokens, sqrt scale): ${items.map((i) => `${i.name} ${i.scorePerDollar.toFixed(1)}`).join(', ')}.`
  });

  el('line', {
    x1: pad.left,
    x2: pad.left,
    y1: pad.top,
    y2: height - pad.bottom,
    stroke: 'var(--control)',
    'stroke-width': 1
  }, svg);

  items.forEach((m, idx) => {
    const cy = pad.top + idx * rowH + rowH / 2;
    const isTop = idx === 0;
    const lbl = el('text', {
      x: pad.left - 10,
      y: cy + 4,
      'text-anchor': 'end',
      fill: isTop ? 'var(--text)' : 'var(--muted)',
      'font-size': 12,
      'font-weight': isTop ? 600 : 400,
      'font-family': 'var(--font)'
    }, svg);
    lbl.textContent = m.name;

    const w = Math.max(4, scale(m.scorePerDollar));
    el('rect', {
      x: pad.left,
      y: cy - 9,
      width: w,
      height: 18,
      fill: isTop ? 'var(--chart-1)' : 'var(--chart-muted)'
    }, svg);

    const val = el('text', {
      x: pad.left + w + 7,
      y: cy + 4,
      fill: 'var(--text)',
      'font-size': 11.5,
      'font-weight': isTop ? 600 : 400,
      'font-family': 'var(--font-mono)'
    }, svg);
    val.textContent = `${m.scorePerDollar.toFixed(1)} / $`;
  });

  const note = el('text', {
    x: pad.left,
    y: height - 7,
    fill: 'var(--axis-ink)',
    'font-size': 11,
    'font-family': 'var(--font)'
  }, svg);
  note.textContent = 'AA Index ÷ blended 3:1 $/1M (sqrt bar scale; exact labels shown)';

  container.appendChild(svg);
}

/**
 * Horizontal readiness chart comparing a user's profile stack vs market demand.
 */
export function renderFitChart(container, rows) {
  container.innerHTML = '';
  if (!rows.length) return;
  const width = 560;
  const rowH = 38;
  const pad = { top: 8, right: 48, bottom: 26, left: 168 };
  const plotW = width - pad.left - pad.right;
  const height = pad.top + rows.length * rowH + pad.bottom;
  const x = (v) => pad.left + (v / 100) * plotW;

  const svg = el('svg', {
    viewBox: `0 0 ${width} ${height}`,
    class: 'chart-svg',
    role: 'img',
    'aria-label': `Stack readiness against market demand: ${rows.map((r) => `${r.area} ${r.score}%`).join(', ')}.`
  });

  for (const t of [0, 50, 100]) {
    const xx = x(t);
    el('line', {
      x1: xx,
      x2: xx,
      y1: pad.top,
      y2: height - pad.bottom,
      stroke: t === 0 ? 'var(--control)' : 'var(--grid)',
      'stroke-width': 1
    }, svg);
    const tl = el('text', {
      x: xx,
      y: height - 8,
      'text-anchor': 'middle',
      fill: 'var(--axis-ink)',
      'font-size': 11,
      'font-family': 'var(--font-mono)'
    }, svg);
    tl.textContent = `${t}%`;
  }

  rows.forEach((r, idx) => {
    const cy = pad.top + idx * rowH + rowH / 2;
    const isStrong = r.score >= 70;
    const isTop = idx === 0;
    const lbl = el('text', {
      x: pad.left - 10,
      y: cy + 4,
      'text-anchor': 'end',
      fill: isStrong ? 'var(--text)' : 'var(--muted)',
      'font-size': 12,
      'font-weight': isTop ? 600 : 400,
      'font-family': 'var(--font)'
    }, svg);
    lbl.textContent = r.area;

    el('rect', {
      x: pad.left,
      y: cy - 9,
      width: Math.max(2, x(r.score) - pad.left),
      height: 18,
      fill: isTop ? 'var(--chart-1)' : isStrong ? 'var(--text)' : 'var(--chart-muted)',
      opacity: isTop ? 1 : isStrong ? 0.78 : 1
    }, svg);

    const val = el('text', {
      x: x(r.score) + 7,
      y: cy + 4,
      fill: 'var(--text)',
      'font-size': 11.5,
      'font-weight': isStrong ? 500 : 400,
      'font-family': 'var(--font-mono)'
    }, svg);
    val.textContent = `${r.score}%`;
  });

  container.appendChild(svg);
}
