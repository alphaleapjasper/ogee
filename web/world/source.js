// The scene file as a text field in which every number can be dragged.
const esc = s => s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c])
const NUM = /(?<![\w#.])-?\d*\.?\d+(?![\w.])/g
const HEAD = /^(\s*)(?:([A-Za-z_]\w*)(:)\s*)?([+&-]\s*[a-z]+|[a-z]+)/
const comment = l => {
  let q = 0
  for (let i = 0; i < l.length; i++) {
    if (l[i] === '"') q ^= 1
    else if (!q && l[i] === '/' && l[i + 1] === '/') return i
  }
  return l.length
}
const paint = line => {
  const c = comment(line),
    code = line.slice(0, c),
    h = HEAD.exec(code)
  let at = 0,
    out = ''
  if (h) {
    out = esc(h[1]) + (h[2] ? `<u>${h[2]}</u>:${esc(code.slice(h[1].length + h[2].length + 1, h[0].length - h[4].length))}` : '') + `<b>${esc(h[4])}</b>` // prettier-ignore
    at = h[0].length
  }
  out += esc(code.slice(at)).replace(/#[0-9a-fA-F]{3,6}\b|(?<![\w#.&])-?\d*\.?\d+(?![\w.])/g, m =>
    m[0] === '#' ? `<s style="--c:${m}">${m}</s>` : `<i>${m}</i>`,
  )
  return out + (c < line.length ? `<em>${esc(line.slice(c))}</em>` : '')
}

/** the number that covers column c of a line, or null */
export const numberAt = (line, c) => {
  const end = comment(line)
  for (const m of line.matchAll(NUM))
    if (m.index < end && c >= m.index && c < m.index + m[0].length) return { at: m.index, text: m[0], v: +m[0] }
  return null
}
/** what a number becomes after being dragged d pixels */
export const nudge = (text, d) => {
  const v = +text,
    dec = (text.split('.')[1] ?? '').length,
    fine = 10 ** -dec,
    step = Math.max(fine, 10 ** Math.floor(Math.log10(Math.abs(v) * 0.02 || fine)))
  return (v + Math.round(d / 6) * step).toFixed(dec).replace(/^-0(\.0+)?$/, '0$1')
}

export function source(root, text, { changed, grab, drag, drop }) {
  const pre = root.querySelector('pre'),
    ta = root.querySelector('textarea')
  let lines = [],
    cw = 8,
    lh = 20,
    pad = [0, 0],
    hot = null,
    held = null
  const draw = () => {
    lines = ta.value.split('\n')
    pre.innerHTML = lines.map(l => `<span>${paint(l) || ' '}</span>`).join('')
  }
  const measure = () => {
    const c = getComputedStyle(ta),
      x = document.createElement('canvas').getContext('2d')
    x.font = `${c.fontWeight} ${c.fontSize} ${c.fontFamily}`
    cw = x.measureText('0'.repeat(100)).width / 100
    lh = parseFloat(c.lineHeight)
    pad = [parseFloat(c.paddingLeft), parseFloat(c.paddingTop)]
  }
  const under = e => {
    const r = ta.getBoundingClientRect(),
      row = Math.floor((e.clientY - r.top + ta.scrollTop - pad[1]) / lh),
      col = Math.floor((e.clientX - r.left + ta.scrollLeft - pad[0]) / cw),
      n = lines[row] === undefined ? null : numberAt(lines[row], col)
    return n && { ...n, row, start: lines.slice(0, row).reduce((s, l) => s + l.length + 1, 0) + n.at }
  }
  const put = (h, t) => {
    const top = ta.scrollTop,
      left = ta.scrollLeft
    ta.value = ta.value.slice(0, h.start) + t + ta.value.slice(h.start + h.len)
    h.len = t.length
    ta.scrollTop = top
    ta.scrollLeft = left
    draw()
  }
  ta.value = text
  draw()
  measure()
  document.fonts?.ready.then(measure)
  addEventListener('resize', measure)
  ta.addEventListener('scroll', () => {
    pre.style.transform = `translate(${-ta.scrollLeft}px,${-ta.scrollTop}px)`
  })
  ta.addEventListener('input', () => {
    draw()
    changed(ta.value)
  })
  ta.addEventListener('mousemove', e => {
    if (held || e.buttons) return
    hot = under(e)
    ta.style.cursor = hot ? 'ew-resize' : 'text'
  })
  ta.addEventListener('mousedown', e => {
    const h = e.button === 0 && !e.shiftKey ? under(e) : null
    if (!h) return
    e.preventDefault()
    held = { ...h, x: e.clientX, len: h.text.length, moved: false }
  })
  addEventListener('mousemove', e => {
    if (!held) return
    const d = e.clientX - held.x
    if (!held.moved) {
      if (Math.abs(d) < 4) return
      held.moved = true
      root.classList.add('dragging')
      // the same file with this number turned into an input, so that dragging needs no recompiling
      grab(ta.value.slice(0, held.start) + 'zz9' + ta.value.slice(held.start + held.len), held.v)
    }
    const t = nudge(held.text, d)
    if (t === held.now) return
    held.now = t
    put(held, t)
    drag(+t, ta.value)
  })
  addEventListener('mouseup', () => {
    if (!held) return
    const h = held
    held = null
    root.classList.remove('dragging')
    if (h.moved) drop(ta.value)
    else {
      ta.focus()
      ta.setSelectionRange(h.start, h.start + h.len)
    }
  })
  return {
    get text() {
      return ta.value
    },
    set text(v) {
      ta.value = v
      draw()
    },
    /** put a line in the middle of the view and mark it */
    line(n) {
      ;[...pre.children].forEach((q, i) => q.classList.toggle('bad', i === n - 1))
      if (n) ta.scrollTop = Math.max(0, n * lh - ta.clientHeight / 2)
    },
    show(re) {
      const i = lines.findIndex(l => re.test(l))
      if (i >= 0) ta.scrollTop = Math.max(0, (i - 2) * lh)
    },
  }
}
