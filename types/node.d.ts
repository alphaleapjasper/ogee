export * from './compile.js'
export interface Headless {
  readonly w: number; readonly h: number
  size(w: number, h: number): void
  /** Draws time t. Returns the changed rectangle x0,y0,x1,y1 */
  frame(t: number): [number, number, number, number]
  /** RGBA, w*h*4, a view that the next frame overwrites */
  pixels(): Uint8Array
  ids(x: number, y: number): number
  ids(): Uint32Array
  stats(): number[]
}
/** Renders without a browser or GPU */
export function open(bin: Uint8Array, w?: number, h?: number): Headless
export function png(rgba: Uint8Array, w: number, h: number): Uint8Array
