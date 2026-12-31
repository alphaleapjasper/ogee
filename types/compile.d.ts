export interface CompileError { line: number; code: string; msg: string; fix?: string }
export interface Node { kind: string; line: number; n: number; name?: string }
export interface Info { nodes: number; instances: number; geometries: number; materials: number }
export interface Options { /** Loads the file named in a mesh "..." statement */ mesh?: (path: string) => unknown }
export type Result =
  | { bin: Uint8Array; errs: []; names: Record<string, number>; vars: Record<string, unknown>; nodes: Node[]; info: Info }
  | { bin: null; errs: [CompileError, ...CompileError[]] }
/** Never throws: every problem is an entry in errs, with a line and usually a fix */
export function compile(src: string, options?: Options): Result
