// 自己寫的圖表：線圖、K 線、散布圖。手指滑動會顯示當天的數字，放開就回到最新。
const NS = 'http://www.w3.org/2000/svg'
const calm = matchMedia('(prefers-reduced-motion: reduce)')

function el(name, attrs, parent, text) {
  const node = document.createElementNS(NS, name)
  for (const key in attrs) node.setAttribute(key, attrs[key])
  if (text != null) node.textContent = text
  if (parent) parent.appendChild(node)
  return node
}

function nice(lo, hi, count) {
  const raw = (hi - lo) / count,
    power = 10 ** Math.floor(Math.log10(raw)),
    step = [1, 2, 2.5, 5, 10].find((k) => k * power >= raw) * power,
    out = []
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(+v.toPrecision(12))
  return out
}

/** 圖的共同骨架：尺寸改變就重畫；滑動與方向鍵移動準星。 */
function stage(box, label, draw, count, onMove) {
  const svg = el('svg', { role: 'img', 'aria-label': label, tabindex: 0 })
  box.replaceChildren(svg)
  let geo = null,
    at = null,
    first = true
  const render = () => {
    const w = box.clientWidth,
      h = box.clientHeight
    if (!w || !h) return
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`)
    svg.replaceChildren()
    geo = draw(svg, w, h, first && !calm.matches)
    first = false
    if (at != null) geo.mark(at)
  }
  const move = (i) => {
    at = i
    geo.mark(i)
    onMove && onMove(i)
  }
  const seek = (e) => {
    const r = svg.getBoundingClientRect(),
      x = ((e.clientX - r.left) / r.width) * box.clientWidth
    move(Math.max(0, Math.min(count - 1, geo.index(x))))
  }
  svg.addEventListener('pointerdown', (e) => {
    svg.setPointerCapture(e.pointerId)
    seek(e)
  })
  svg.addEventListener('pointermove', (e) => (e.pointerType == 'mouse' || e.buttons) && seek(e))
  for (const name of ['pointerup', 'pointercancel', 'pointerleave', 'blur'])
    svg.addEventListener(name, (e) => (e.type == 'pointerup' && e.pointerType == 'mouse' ? 0 : move(null)))
  svg.addEventListener('keydown', (e) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key]
    if (!step) return
    e.preventDefault()
    move(Math.max(0, Math.min(count - 1, (at == null ? count - 1 : at) + step * (e.shiftKey ? 20 : 1))))
  })
  new ResizeObserver(render).observe(box)
  return { render }
}

const join = (pts) => 'M' + pts.map((p) => p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('L')

/** lines: [{values,tone,area,dash,quiet}]；band: {lo,hi}。tone 對應 CSS 的 .s-名稱。 */
export function lineChart(box, o) {
  const n = o.lines[0].values.length,
    all = o.lines.flatMap((l) => l.values).concat(o.band ? o.band.lo.concat(o.band.hi) : [])
  let lo = o.zero ? Math.min(0, ...all) : Math.min(...all),
    hi = Math.max(...all)
  const room = (hi - lo || 1) * 0.06
  hi += room
  if (!o.zero) lo -= room
  return stage(
    box,
    o.label,
    (svg, w, h, animate) => {
      const top = 8,
        bottom = h - (o.days ? 24 : 6),
        left = o.bleed ? 0 : 2,
        right = w - (o.axis ? 46 : o.bleed ? 14 : 8),
        X = (i) => left + (i * (right - left)) / Math.max(1, n - 1),
        Y = (v) => bottom - ((v - lo) / (hi - lo)) * (bottom - top)
      if (o.axis)
        for (const v of nice(lo, hi, 4)) {
          el('line', { x1: left, x2: right, y1: Y(v), y2: Y(v), class: 'grid' }, svg)
          el('text', { x: w - 2, y: Y(v) + 4, class: 'tick', 'text-anchor': 'end' }, svg, o.axis(v))
        }
      if (o.base != null)
        el('line', { x1: left, x2: right, y1: Y(o.base), y2: Y(o.base), class: 'base' }, svg)
      if (o.days) {
        el('text', { x: left + 2, y: h - 5, class: 'tick' }, svg, o.days[0])
        el('text', { x: right, y: h - 5, class: 'tick', 'text-anchor': 'end' }, svg, o.days[1])
      }
      if (o.band) {
        const up = o.band.hi.map((v, i) => [X(i), Y(v)]),
          down = o.band.lo.map((v, i) => [X(i), Y(v)]).reverse()
        el('path', { d: join(up) + 'L' + join(down).slice(1) + 'Z', class: 'band' }, svg)
      }
      const dots = []
      for (const l of o.lines) {
        const pts = l.values.map((v, i) => [X(i), Y(v)]),
          d = join(pts)
        if (l.area) {
          const id = 'fade-' + l.tone,
            g = el('linearGradient', { id, x1: 0, x2: 0, y1: 0, y2: 1 }, el('defs', {}, svg))
          el('stop', { offset: 0, class: 'fade-a s-' + l.tone }, g)
          el('stop', { offset: 1, class: 'fade-b s-' + l.tone }, g)
          el(
            'path',
            {
              d: `${d}L${X(n - 1)} ${bottom}L${X(0)} ${bottom}Z`,
              fill: `url(#${id})`,
              class: animate ? 'rise' : ''
            },
            svg
          )
        }
        const path = el(
          'path',
          {
            d,
            class: `line s-${l.tone}${l.quiet ? ' quiet' : ''}${l.thin ? ' thin' : ''}${l.dash ? ' dash' : ''}`
          },
          svg
        )
        if (animate && !l.dash) {
          path.setAttribute('pathLength', 1)
          path.classList.add('draw')
        }
        if (!l.quiet && !l.dash && !l.thin)
          dots.push([
            el('circle', { r: 4.5, class: 'dot s-' + l.tone, cx: X(n - 1), cy: Y(l.values[n - 1]) }, svg),
            l
          ])
      }
      const hair = el('line', { y1: top, y2: bottom, class: 'hair', visibility: 'hidden' }, svg)
      return {
        index: (x) => Math.round(((x - left) / (right - left)) * (n - 1)),
        mark(i) {
          const k = i == null ? n - 1 : i
          hair.setAttribute('visibility', i == null ? 'hidden' : 'visible')
          hair.setAttribute('x1', X(k))
          hair.setAttribute('x2', X(k))
          for (const [dot, l] of dots) {
            dot.setAttribute('cx', X(k))
            dot.setAttribute('cy', Y(l.values[k]))
          }
        }
      }
    },
    n,
    o.onMove
  )
}

/** 一串 K 棒加成交量；avg 是跟著畫的均線。 */
export function candleChart(box, o) {
  const b = o.bars,
    n = b.length,
    lines = o.avg.filter((a) => a.values.some((v) => v != null)),
    mids = lines.flatMap((a) => a.values.filter((v) => v != null)),
    hi = Math.max(...b.map((x) => x.high), ...mids),
    lo = Math.min(...b.map((x) => x.low), ...mids),
    most = Math.max(...b.map((x) => x.volume), 1)
  return stage(
    box,
    o.label,
    (svg, w, h, animate) => {
      const top = 10,
        floor = h - 24,
        bottom = floor - 46,
        right = w - 46,
        slot = right / n,
        body = Math.max(1, Math.min(9, slot * 0.66)),
        X = (i) => (i + 0.5) * slot,
        Y = (v) => bottom - ((v - lo) / (hi - lo || 1)) * (bottom - top)
      for (const v of nice(lo, hi, 4)) {
        el('line', { x1: 0, x2: right, y1: Y(v), y2: Y(v), class: 'grid' }, svg)
        el(
          'text',
          { x: w - 2, y: Y(v) + 4, class: 'tick', 'text-anchor': 'end' },
          svg,
          v >= 1000 ? Math.round(v).toLocaleString('en-US') : v.toFixed(v < 10 ? 2 : 1)
        )
      }
      el('text', { x: 2, y: h - 5, class: 'tick' }, svg, o.days[0])
      el('text', { x: right, y: h - 5, class: 'tick', 'text-anchor': 'end' }, svg, o.days[1])
      const g = el('g', { class: animate ? 'rise' : '' }, svg),
        wick = { up: '', down: '' },
        block = { up: '', down: '' },
        vol = { up: '', down: '' }
      b.forEach((x, i) => {
        const k = x.close >= x.open ? 'up' : 'down',
          a = Y(Math.max(x.open, x.close)),
          z = Math.max(Y(Math.min(x.open, x.close)), a + 1),
          l = X(i) - body / 2,
          t = floor - (x.volume / most) * 36
        wick[k] += `M${X(i).toFixed(1)} ${Y(x.high).toFixed(1)}V${Y(x.low).toFixed(1)}`
        block[k] +=
          `M${l.toFixed(1)} ${a.toFixed(1)}h${body.toFixed(1)}V${z.toFixed(1)}h${(-body).toFixed(1)}Z`
        vol[k] += `M${l.toFixed(1)} ${t.toFixed(1)}h${body.toFixed(1)}V${floor}h${(-body).toFixed(1)}Z`
      })
      for (const k of ['up', 'down']) {
        el('path', { d: vol[k] || 'M0 0', class: 'vol ' + k }, g)
        el('path', { d: wick[k] || 'M0 0', class: 'wick ' + k }, g)
        el('path', { d: block[k] || 'M0 0', class: 'block ' + k }, g)
      }
      for (const m of o.marks || []) {
        const x = X(m.i),
          up = m.side == 'buy',
          y = up ? Y(b[m.i].low) + 8 : Y(b[m.i].high) - 8,
          k = up ? 1 : -1
        el('path', { d: `M${x} ${y}l-5 ${7 * k}h10z`, class: 'mark ' + m.side }, svg)
      }
      for (const a of lines) {
        const from = a.values.findIndex((v) => v != null)
        el(
          'path',
          {
            d: join(a.values.slice(from).map((v, i) => [X(i + from), Y(v)])),
            class: 'line thin s-' + a.tone
          },
          svg
        )
      }
      const hair = el('line', { y1: top, y2: floor, class: 'hair', visibility: 'hidden' }, svg)
      return {
        index: (x) => Math.floor(x / slot),
        mark(i) {
          hair.setAttribute('visibility', i == null ? 'hidden' : 'visible')
          if (i != null) {
            hair.setAttribute('x1', X(i))
            hair.setAttribute('x2', X(i))
          }
        }
      }
    },
    n,
    o.onMove
  )
}

/** 風險與報酬的散布圖；點一下選取。 */
export function scatter(box, o) {
  const draw = () => {
    const w = box.clientWidth,
      h = box.clientHeight
    if (!w) return
    const svg = el('svg', { viewBox: `0 0 ${w} ${h}`, role: 'group', 'aria-label': o.label })
    const left = 36,
      right = w - 12,
      top = 22,
      bottom = h - 34,
      X = (v) => left + (v / 0.4) * (right - left),
      Y = (v) => bottom - (v / 0.25) * (bottom - top)
    for (const v of [0.05, 0.1, 0.15, 0.2, 0.25]) {
      el('line', { x1: left, x2: right, y1: Y(v), y2: Y(v), class: 'grid' }, svg)
      el('text', { x: left - 6, y: Y(v) + 4, class: 'tick', 'text-anchor': 'end' }, svg, v * 100 + '%')
    }
    for (const v of [0.1, 0.2, 0.3, 0.4])
      el(
        'text',
        { x: X(v), y: bottom + 16, class: 'tick', 'text-anchor': v == 0.4 ? 'end' : 'middle' },
        svg,
        '−' + v * 100 + '%'
      )
    el('text', { x: left, y: 12, class: 'tick' }, svg, '平均每年報酬')
    el('text', { x: right, y: h - 3, class: 'tick', 'text-anchor': 'end' }, svg, '最深跌幅，越右邊跌越深')
    const order = o.points.filter((p) => p.key != o.picked).concat(o.points.filter((p) => p.key == o.picked))
    for (const p of order) {
      const on = p.key == o.picked,
        x = X(-p.mdd),
        y = Y(p.cagr),
        g = el(
          'g',
          { class: 'spot', tabindex: 0, role: 'button', 'data-pick': p.key, 'aria-label': p.say },
          svg
        )
      el('circle', { cx: x, cy: y, r: 17, class: 'hit' }, g)
      el('circle', { cx: x, cy: y, r: on ? 8 : 5.5, class: 'dot ' + (on ? 's-mine' : 's-rest') }, g)
      if (on) {
        const end = x > w * 0.6
        el(
          'text',
          { x: end ? x - 14 : x + 14, y: y + 5, class: 'name', 'text-anchor': end ? 'end' : 'start' },
          g,
          p.name
        )
      }
    }
    box.replaceChildren(svg)
  }
  new ResizeObserver(draw).observe(box)
}

export function spark(values, cls) {
  const lo = Math.min(...values),
    hi = Math.max(...values),
    pts = values.map((v, i) => [2 + (i * 72) / (values.length - 1), 26 - ((v - lo) / (hi - lo || 1)) * 22])
  return `<svg class="spark ${cls}" viewBox="0 0 76 30" aria-hidden="true"><path d="${join(pts)}"/></svg>`
}

export function ring(parts, label) {
  const r = 52,
    around = 2 * Math.PI * r
  let from = 0
  return `<svg class="ring" viewBox="0 0 128 128" role="img" aria-label="${label}">${parts
    .map((v, i) => {
      const size = (v / 100) * around,
        one = `<circle class="r${i}" cx="64" cy="64" r="${r}" stroke-dasharray="${Math.max(0, size - 4)} ${around}" stroke-dashoffset="${-from}"/>`
      from += size
      return one
    })
    .join('')}</svg>`
}

/** 類股熱力圖：面積是成交金額，顏色是漲跌。點一格看那個類股。 */
export function treemap(box, o) {
  const draw = () => {
    const w = box.clientWidth,
      h = box.clientHeight
    if (!w) return
    const svg = el('svg', { viewBox: `0 0 ${w} ${h}`, role: 'group', 'aria-label': o.label })
    const items = o.items.filter((x) => x.size > 0),
      total = items.reduce((t, x) => t + x.size, 0)
    const place = (list, x, y, cw, ch) => {
      if (!list.length) return
      if (list.length == 1) return cell(list[0], x, y, cw, ch)
      const sum = list.reduce((t, a) => t + a.size, 0)
      let half = 0,
        k = 0
      while (k < list.length - 1 && half + list[k].size < sum / 2) half += list[k++].size
      if (!k) half = list[k++].size
      const share = half / sum
      if (cw >= ch) {
        place(list.slice(0, k), x, y, cw * share, ch)
        place(list.slice(k), x + cw * share, y, cw * (1 - share), ch)
      } else {
        place(list.slice(0, k), x, y, cw, ch * share)
        place(list.slice(k), x, y + ch * share, cw, ch * (1 - share))
      }
    }
    const cell = (a, x, y, cw, ch) => {
      const g = el(
        'g',
        { class: 'tile', role: 'button', tabindex: 0, 'data-sector': a.name, 'aria-label': a.say },
        svg
      )
      el(
        'rect',
        {
          x: x + 1,
          y: y + 1,
          width: Math.max(0, cw - 2),
          height: Math.max(0, ch - 2),
          rx: Math.min(6, cw / 5, ch / 5),
          class: 'heat ' + o.tone(a.change)
        },
        g
      )
      if (cw > 46 && ch > 34) {
        el(
          'text',
          { x: x + cw / 2, y: y + ch / 2 - 2, class: 'tile-name', 'text-anchor': 'middle' },
          g,
          a.name
        )
        el(
          'text',
          { x: x + cw / 2, y: y + ch / 2 + 15, class: 'tile-pct', 'text-anchor': 'middle' },
          g,
          a.text
        )
      }
    }
    place(
      [...items].sort((a, b) => b.size - a.size),
      0,
      0,
      w,
      h,
      total
    )
    box.replaceChildren(svg)
  }
  new ResizeObserver(draw).observe(box)
}

/** 正負長條：法人每天買超賣超。 */
export function columns(box, o) {
  const draw = () => {
    const w = box.clientWidth,
      h = box.clientHeight
    if (!w) return
    const svg = el('svg', { viewBox: `0 0 ${w} ${h}`, role: 'img', 'aria-label': o.label }),
      n = o.values.length,
      most = Math.max(...o.values.map(Math.abs), 1),
      mid = (h - 18) / 2,
      slot = w / n
    el('line', { x1: 0, x2: w, y1: mid, y2: mid, class: 'base' }, svg)
    o.values.forEach((v, i) => {
      const len = (Math.abs(v) / most) * (mid - 4)
      el(
        'rect',
        {
          x: i * slot + slot * 0.18,
          width: slot * 0.64,
          y: v >= 0 ? mid - len : mid,
          height: Math.max(len, 0.5),
          rx: 1.5,
          class: 'col ' + (v >= 0 ? 'up' : 'down')
        },
        svg
      )
    })
    el('text', { x: 0, y: h - 3, class: 'tick' }, svg, o.days[0])
    el('text', { x: w, y: h - 3, class: 'tick', 'text-anchor': 'end' }, svg, o.days[1])
    box.replaceChildren(svg)
  }
  new ResizeObserver(draw).observe(box)
}
