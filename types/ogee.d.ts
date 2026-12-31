export interface Options {
  /** 'auto' picks the GPU only if there is a real one. Default 'auto' */
  backend?: 'auto' | 'cpu' | 'gpu'
  /** Software renderer: how many CPU cores may draw. Default min(4, hardwareConcurrency). 1 = never start helpers */
  cores?: number
  /** Render off the main thread (true), or the URL of the worker script. pick() and stats() then return promises; on, host and draw are not available */
  worker?: boolean | string | URL
  fps?: number
  dpr?: number
  /** Fixed drawing size in pixels. Default: canvas CSS size times dpr */
  width?: number
  height?: number
  /** false = never lower the resolution under load */
  adapt?: boolean
  /** Lowest resolution scale the governor may use. Default .45 (CPU), .5 (GPU) */
  minScale?: number
  /** You call draw(t) yourself; nothing runs on its own */
  manual?: boolean
  /** Start time in seconds */
  t?: number
  /** Override prefers-reduced-motion. When true the scene shows one still frame */
  reduced?: boolean
  /** Time of that still frame. Default 1 */
  still?: number
  on?: ((t: number, dt: number) => void) | null
  /** Where ogee.wasm is: URL, bytes, base64 string or a compiled module. Default: next to the script */
  wasm?: string | URL | Uint8Array | ArrayBuffer | WebAssembly.Module
  /** Compiler to use when src is source text. Default: loads ./compile.js on demand */
  compile?: (src: string, opt?: object) => CompileResult
  compiler?: string
  /** Element whose pointer movement drives mx and my. Default: the canvas */
  track?: EventTarget
  power?: 'low-power' | 'high-performance' | 'default'
  /** GPU backend: multisampling. Default true */
  aa?: boolean
  /** GPU backend: shadow map size. Default 1024 */
  shadow?: number
  desync?: boolean
}
export interface CompileError { line: number; code: string; msg: string; fix?: string }
export interface CompileResult { bin: Uint8Array | null; errs: CompileError[] }
export interface Hit { node: number; name: string | null; i: number }
export interface Stats { ms: number; frames: number; skipped: number; scale: number; draws: number }
/** Live views into the instance transforms of a `host` node. Rotations in degrees */
export interface Host { readonly n: number; readonly x: Float32Array; readonly y: Float32Array; readonly z: Float32Array; readonly rx: Float32Array; readonly ry: Float32Array; readonly rz: Float32Array; readonly sx: Float32Array; readonly sy: Float32Array; readonly sz: Float32Array }
export interface Scene {
  readonly backend: 'cpu' | 'gpu'
  /** Cores drawing right now */
  readonly cores: number
  readonly nodes: Record<string, number>
  readonly vars: Record<string, number>
  readonly cv: HTMLCanvasElement | OffscreenCanvas
  readonly stats: Stats
  /** Scene time in seconds */
  t: number
  speed: number
  fps: number
  on: ((t: number, dt: number) => void) | null
  set(name: string, value: number): Scene
  host(label: string): Host
  hide(label: string, hidden?: boolean): Scene
  /** What is under this CSS pixel of the canvas */
  pick(x: number, y: number): Hit | null
  play(): Scene
  pause(): Scene
  /** Aborted by stop(). Pass it to addEventListener so nothing is left behind */
  readonly signal: AbortSignal
  /** Frees everything. The scene cannot be restarted */
  stop(): void
  /** Milliseconds spent, 0 if nothing changed, -1 if helpers are still drawing the previous frame */
  draw(t?: number): number
}
export interface WorkerScene {
  readonly backend: string
  readonly nodes: Record<string, number>
  readonly vars: Record<string, number>
  set(name: string, value: number): WorkerScene
  hide(label: string, hidden?: boolean): WorkerScene
  pick(x: number, y: number): Promise<Hit | null>
  stats(): Promise<Stats>
  play(): WorkerScene
  pause(): WorkerScene
  stop(): void
}
/** Errors carry `code`: 'fetch' | 'unsupported' | 'csp' | 'binary' | 'version'; source errors carry `errs` */
export interface OgeeError extends Error { code?: 'fetch' | 'unsupported' | 'csp' | 'binary' | 'version'; errs?: CompileError[] }
/** src: URL of a .ogb file, its bytes, or source text */
export function ogee(canvas: HTMLCanvasElement, src: string | Uint8Array | ArrayBuffer, options: Options & { worker: true | string | URL }): Promise<WorkerScene>
export function ogee(canvas: HTMLCanvasElement | OffscreenCanvas, src: string | Uint8Array | ArrayBuffer, options?: Options): Promise<Scene>
/** Can this browser run Ogee? (WebAssembly SIMD) */
export function supported(): boolean
