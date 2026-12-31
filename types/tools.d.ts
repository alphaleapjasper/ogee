import type { CompileError } from './compile.js'
export type Failed = { ok?: false; errs: CompileError[] }
export interface Seen { id: string; cover: number; box: [number, number, number, number]; color: string; seen?: string }
export interface Frame { t: number; brightness: number; nodes: Seen[]; warn: string[]; map?: string[]; key?: Record<string, string> }
export function check(src: string, dir?: string): Failed | { ok: true; bytes: number; nodes: number; instances: number; geometries: number; materials: number; labels: string[]; vars: string[] }
export function probe(src: string, options?: { dir?: string; times?: number[]; w?: number; h?: number; map?: boolean }): Failed | ({ ok: true; bytes: number } & (Frame | { frames: Frame[] }))
export function shot(src: string, options?: { dir?: string; times?: number[]; w?: number; h?: number }): Failed | { png: Uint8Array; w: number; h: number; layout?: string }
export function html(src: string, options?: { dir?: string; title?: string; opts?: object }): Failed | { html: string }
export function spec(): string
