// highlight whatever is under the pointer, every frame, because the shapes move
export default (s, o) => {
  let x = -1,
    y = -1
  s.cv.addEventListener('pointermove', e => {
    const r = s.cv.getBoundingClientRect()
    x = e.clientX - r.left
    y = e.clientY - r.top
  })
  if (o?.demo) {
    x = 640
    y = 300
  }
  s.on = () => {
    if (x >= 0) s.set('hit', s.pick(x, y)?.i ?? -1)
  }
}
