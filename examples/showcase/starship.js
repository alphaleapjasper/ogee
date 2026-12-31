// every tap launches a different ship
export default (s, o) => {
  let n = 3
  s.cv.addEventListener('pointerdown', () => s.set('seed', ++n))
}
