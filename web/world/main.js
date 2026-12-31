import { stage } from './stage.js'
import { place, rail } from './rail.js'
import { source } from './source.js'
import { ogee, supported } from '../ogee.js'
import { compile } from '../compile.js'
import { sizes } from '../sizes.js'

const $ = id => document.getElementById(id),
  all = q => [...document.querySelectorAll(q)],
  num = v => Math.round(v).toLocaleString('en'),
  ms = v => (v < 10 ? v.toFixed(1) : num(v)) + ' ms',
  calm = matchMedia('(prefers-reduced-motion:reduce)').matches
const small = matchMedia('(pointer:coarse)').matches || innerWidth < 760
all('[data-size]').forEach(e => (e.textContent = sizes[e.dataset.size]))

// ---- is there a GPU worth using? Ogee makes the same check for its own 'auto' mode
const gpu = (() => {
  try {
    const g = document.createElement('canvas').getContext('webgl2', { failIfMajorPerformanceCaveat: true })
    if (!g) return false
    const e = g.getExtension('WEBGL_debug_renderer_info'),
      r = String(g.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : g.RENDERER))
    g.getExtension('WEBGL_lose_context')?.loseContext()
    return /swiftshader|llvmpipe|softpipe|software|basic render|paravirtual/i.test(r) ? false : r
  } catch {
    return false
  }
})()
const modest = small || !gpu || /Intel|Mali|Adreno [1-6]/i.test(gpu) || (navigator.deviceMemory ?? 8) < 4,
  army = (t, n) => t.replace(/let army \d+/, `let army ${n}`)

let W = null,
  E = null,
  text = '',
  typing = 0 // a rebuild that waits for the visitor to stop typing
const start = async () => {
  if (!supported())
    throw Error('This browser has no WebAssembly SIMD. Chrome 91, Firefox 89 or Safari 16.4 can show it.')
  const r = await fetch(new URL('./world.og', import.meta.url))
  if (!r.ok) throw Error(`The scene file did not arrive (${r.status}). Reload to try again.`)
  text = await r.text()
  const first = army(text, modest ? 4000 : 10080)
  W = await stage($('world'), first, {
    gpu: !!gpu,
    calm,
    shadow: modest ? 2048 : 4096,
    sheets: modest ? 9 : 18,
    dpr: Math.min(devicePixelRatio || 1, modest ? 1.25 : 1.5),
  })
  document.body.classList.add('live')
  if (!gpu) document.body.classList.add('still')
  if (calm) document.body.classList.add('calm')
  return first
}

// ---- say what is true on this device
const adapt = () => {
  const put = (sel, t) => (document.querySelector(sel).textContent = t)
  if (small) {
    put('#orders', 'Tap the ground to give an order.')
    put('#how', 'Tap into it and type. The scene behind changes with you.')
    put('#steer', 'Drag to steer.')
  }
  if (calm || !gpu) put('#dragon h2', '3,120 scales on 120 points')
  if (gpu) return
  put(
    '#army p',
    'Their stance, their lean and the spears they raise are maths in the scene file. With a GPU they would be moving.',
  )
  put('#twin-stop h2', 'This is the CPU renderer')
  put(
    '#twin-stop p',
    'Your browser offers no usable GPU, so Ogee draws every view of the valley on one CPU core. With a GPU it runs live, and the picture is the same.',
  )
}

// ---- scrolling is the camera
let marks = [],
  here = ''
const secs = all('section[data-stop]')
const survey = () => {
  marks = [
    ...secs.map(s => ({ id: s.dataset.stop, y: Math.max(0, s.offsetTop + s.offsetHeight / 2 - innerHeight / 2) })),
    { id: 'docs', y: $('docs').offsetTop - innerHeight * 0.55 },
  ]
  roll()
}
const roll = () => {
  const y = scrollY,
    near = marks.reduce((a, m) => (Math.abs(m.y - y) < Math.abs(a.y - y) ? m : a), marks[0]),
    dock = $('docs').getBoundingClientRect().top
  if (near.id !== here) {
    here = near.id
    secs.forEach(s => s.classList.toggle('here', s.dataset.stop === here))
    if (here !== 'light') W?.hour(null)
    if (here !== 'light') $('sun').value = -100
  }
  document.body.classList.toggle('ashore', dock < innerHeight * 0.6)
  if (!$('twin').hidden && Math.abs(opened - y) > innerHeight * 0.3) closeTwin()
  const p = place(marks, y),
    white = rail(p).white
  document.body.style.setProperty('--clear', Math.max(0, 1 - white * 3).toFixed(3))
  W?.go(p)
  W?.sleep(dock <= 0)
}
addEventListener('scroll', roll, { passive: true })
addEventListener('resize', survey)

// ---- pointer: the pearl follows it, a press gives the order
const busy = e => e.target.closest?.('a,button,input,textarea,.panel,#docs,#twin')
const at = e => [(e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2]
addEventListener('pointermove', e => W?.pointer(...at(e)), { passive: true })
addEventListener('pointerdown', e => {
  if (!W || busy(e)) return
  W.pointer(...at(e))
  W.press(true)
  if (W.order(...at(e))) $('orders')?.classList.add('done')
})
for (const k of ['pointerup', 'pointercancel', 'blur']) addEventListener(k, () => W?.press(false))

// ---- army size
const sizesOf = () => all('#sizes button')
$('sizes').onclick = async e => {
  const n = +e.target.dataset?.n
  if (!n || !W) return
  clearTimeout(typing)
  sizesOf().forEach(b => b.setAttribute('aria-pressed', b === e.target))
  $('built').textContent = 'Building the new army…'
  E.text = army(E.text, n)
  try {
    const r = await W.mount(E.text)
    $('built').textContent =
      `${num(r.info.instances)} objects, compiled in ${ms(W.meter.compile)} and drawn ${ms(W.meter.start)} later.`
  } catch (x) {
    // .old: a newer build has taken over, and it reports for itself
    $('built').textContent = x.old ? '' : x.message
  }
}

// ---- while something covers the page, the rest is out of reach for keys and screen readers
const cover = on => {
  for (const e of [document.querySelector('main'), document.querySelector('header'), $('docs'), $('meter')])
    e.inert = on
}

// ---- flying
let deck = 0
const keys = new Set(),
  STEER = { ArrowLeft: [-1, 0], a: [-1, 0], ArrowRight: [1, 0], d: [1, 0], ArrowUp: [0, 1], w: [0, 1], ArrowDown: [0, -1], s: [0, -1] } // prettier-ignore
const fly = on => {
  if (!W || !gpu) return
  document.body.classList.toggle('flying', on)
  cover(on)
  keys.clear()
  W.lean(0, 0, false)
  W.fly(on)
  clearInterval(deck)
  if (on) {
    $('land').focus()
    deck = setInterval(() => ($('alt').textContent = `${num(W.height)} m up, ${num(W.speed * 3.6)} km/h`), 150)
  } else $('reins').focus()
}
$('reins').onclick = () => fly(true)
$('land').onclick = () => fly(false)
const flying = () => document.body.classList.contains('flying')
const lean = () => {
  const v = [...keys].map(k => STEER[k] ?? [0, 0]),
    sum = i =>
      Math.max(
        -1,
        Math.min(
          1,
          v.reduce((n, q) => n + q[i], 0),
        ),
      )
  W.lean(sum(0), sum(1), keys.has('Shift'))
}
for (const [type, down] of [
  ['keydown', true],
  ['keyup', false],
])
  // prettier-ignore
  addEventListener(type, e => {
    if (down && e.key === 'Escape') {
      if (flying()) fly(false)
      else if (!$('twin').hidden) closeTwin()
    }
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key
    if (!flying() || !(k in STEER || k === 'Shift')) return
    e.preventDefault()
    keys[down ? 'add' : 'delete'](k)
    lean()
  })

// ---- the sun
$('sun').oninput = e => W?.hour(e.target.value / 100)

// ---- one frame, two renderers
let opened = 0 // where the page was scrolled to when the comparison opened
const closeTwin = () => {
  $('twin').hidden = true
  cover(false)
  W.thaw()
  $('compare').focus({ preventScroll: true })
}
$('compare').onclick = async () => {
  if (!W) return
  const b = $('compare')
  b.disabled = true
  b.textContent = 'Drawing…'
  await new Promise(r => setTimeout(r, 40))
  try {
    const cpu = document.createElement('canvas')
    $('cpu').replaceWith(cpu)
    cpu.id = 'cpu'
    const r = await W.twin($('gpu'), cpu)
    $('cpums').textContent = `One CPU core, ${ms(r.ms)}`
    $('twin').hidden = false
    opened = scrollY
    cover(true)
    $('seam').value = 50
    $('twin').style.setProperty('--x', '50%')
    $('seam').focus()
  } catch (x) {
    $('said').textContent = 'The CPU copy could not be drawn: ' + x.message
    W.thaw()
  }
  b.disabled = false
  b.textContent = 'Draw this frame on the CPU'
}
$('seam').oninput = e => $('twin').style.setProperty('--x', e.target.value + '%')
$('back').onclick = closeTwin

// ---- the file itself
const say = (t, bad) => {
  $('note').textContent = t
  $('note').classList.toggle('bad', !!bad)
}
const failed = x => {
  if (x.old) return
  const e = x.errs?.[0]
  say(e ? `Line ${e.line}: ${e.msg}${e.fix ? '. ' + e.fix[0].toUpperCase() + e.fix.slice(1) : ''}` : x.message, true)
  if (e) E.line(e.line)
}
const apply = async t => {
  try {
    const r = await W.mount(t)
    E.line(0)
    say(`${num(t.length)} characters, ${num(r.info.instances)} objects, compiled in ${ms(W.meter.compile)}.`)
    return true
  } catch (x) {
    failed(x)
    return false
  }
}
let live = null
const openSource = first => {
  E = source($('code'), first, {
    changed(t) {
      clearTimeout(typing)
      typing = setTimeout(() => apply(t), 450)
    },
    grab(t, v) {
      clearTimeout(typing)
      const mine = (live = { ready: false, v })
      W.mount(`var zz9 ${v}; ${t}`)
        .then(() => {
          mine.ready = true
          W.set('zz9', mine.v)
        })
        .catch(() => (mine.baked = true)) // shape sizes and counts are baked in: those rebuild when you let go
    },
    drag(v) {
      if (!live) return
      live.v = v
      if (live.ready) W.set('zz9', v)
      say(
        live.ready ? 'Live: this number is now an input of the running scene.' : 'Let go to rebuild with this number.',
      )
    },
    drop(t) {
      const l = live
      live = null
      if (!l?.ready) apply(t)
    },
  })
  E.show(/^cam /)
}
$('reset').onclick = () => {
  if (!E) return
  clearTimeout(typing)
  E.text = army(text, modest ? 4000 : 10080)
  E.show(/^cam /)
  apply(E.text)
}

// ---- meter
const tell = () => {
  if (!W || document.hidden) return
  const m = W.meter
  $('mo').textContent = num(m.objects)
  if (!gpu) return
  $('mt').textContent = (m.tris / 1e6).toFixed(1) + ' million'
  $('mj').textContent = m.js.toFixed(1) + ' ms'
  $('mg').textContent = m.gpu ? m.gpu.toFixed(1) + ' ms' : `${Math.min(60, m.fps).toFixed(0)} fps`
  $('mgl').textContent = m.gpu ? 'on the GPU' : 'frame rate'
  all('[data-js]').forEach(e => (e.textContent = m.js.toFixed(1) + ' ms'))
}
$('raw').onclick = () => {
  const on = $('raw').getAttribute('aria-pressed') !== 'true'
  $('raw').setAttribute('aria-pressed', on)
  W?.polish(!on)
}

// ---- documentation
for (const b of all('[data-copy]'))
  b.onclick = async () => {
    const was = b.textContent,
      t = b.dataset.copy.startsWith('#') ? document.querySelector(b.dataset.copy).textContent : b.dataset.copy
    try {
      await navigator.clipboard.writeText(t)
      b.textContent = 'Copied'
    } catch {
      b.textContent = 'Press Ctrl+C'
      const r = document.createRange()
      r.selectNodeContents(b.dataset.copy.startsWith('#') ? document.querySelector(b.dataset.copy) : b)
      getSelection().removeAllRanges()
      getSelection().addRange(r)
    }
    setTimeout(() => (b.textContent = was), 1500)
  }
new IntersectionObserver((e, o) => {
  if (!e.some(q => q.isIntersecting)) return
  o.disconnect()
  ogee($('mini'), $('five').textContent, { compile }).catch(() => $('mini').remove())
}).observe($('mini'))

survey()
start()
  .then(first => {
    openSource(first)
    survey()
    setInterval(tell, 400)
    sizesOf().forEach(b => b.setAttribute('aria-pressed', first.includes(`let army ${b.dataset.n}\n`)))
    adapt()
  })
  .catch(e => {
    document.body.classList.add('fallback')
    $('trouble').textContent = 'The valley cannot be drawn here. ' + e.message
  })
