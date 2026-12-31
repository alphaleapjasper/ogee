#!/usr/bin/env node
// ogee CLI. JSON on stdout, exit 1 on error. Written for agents.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname, basename } from 'node:path'
import { spawn } from 'node:child_process'
import * as T from '../src/tools.js'
const [cmd, ...a] = process.argv.slice(2),
  o = {},
  pos = []
for (let i = 0; i < a.length; i++) {
  if (a[i] === '--map') o.map = true
  else if (/^--?[a-z]/.test(a[i])) o[a[i].replace(/^-+/, '')] = a[++i]
  else pos.push(a[i])
}
const out = (x, c = 0) => {
    console.log(JSON.stringify(x))
    process.exitCode = c
  },
  f = pos[0],
  src = () => readFileSync(f === '-' ? 0 : f, 'utf8'),
  dir = f && f !== '-' ? dirname(f) : '.',
  times = (o.t ?? '0').split(',').map(Number),
  [w, h] = (o.s ?? '').split('x').map(Number),
  name = (f ?? 'out').replace(/\.og$/, '')
const H = {
  cmds: {
    check: 'f.og',
    build: 'f.og [-o f.ogb]',
    shot: 'f.og [-t 0,1,2] [-s 800x500] [-o f.png]  several times = one contact sheet',
    probe: 'f.og [-t 0,1] [--map]  what is on screen, as JSON',
    html: 'f.og [-o f.html] [--title x]  single self-contained file',
    video: 'f.og [-d seconds] [-fps 30] [-s 1280x720] [-o f.mp4]  needs ffmpeg',
    spec: 'print the language',
    mcp: 'stdio MCP server',
  },
  file: '- reads stdin',
}
try {
  switch (cmd) {
    case 'check': {
      const r = T.check(src(), dir)
      out(r, +!r.ok)
      break
    }
    case 'build': {
      const r = T.comp(src(), dir)
      if (r.errs.length) return_(r)
      else {
        const p = o.o ?? name + '.ogb'
        writeFileSync(p, r.bin)
        out({ ok: true, file: p, bytes: r.bin.length, ...r.info })
      }
      break
    }
    case 'shot': {
      const r = T.shot(src(), { dir, times, ...(w ? { w, h } : {}) })
      if (r.errs) return_(r)
      else {
        const p = o.o ?? name + '.png'
        writeFileSync(p, r.png)
        out({ ok: true, file: p, w: r.w, h: r.h, layout: r.layout })
      }
      break
    }
    case 'probe': {
      const r = T.probe(src(), { dir, times, map: o.map, ...(w ? { w, h } : {}) })
      out(r, +!r.ok)
      break
    }
    case 'html': {
      const r = T.html(src(), { dir, title: o.title ?? basename(name) })
      if (r.errs) return_(r)
      else {
        const p = o.o ?? name + '.html'
        writeFileSync(p, r.html)
        out({ ok: true, file: p, bytes: r.html.length })
      }
      break
    }
    case 'video': {
      const r = T.comp(src(), dir)
      if (r.errs.length) {
        return_(r)
        break
      }
      const W = w || 1280,
        Hh = h || 720,
        fps = +(o.fps ?? 30),
        n = Math.round(+(o.d ?? 4) * fps),
        p = o.o ?? name + '.mp4',
        s = T.opener(r, W, Hh),
        ff = spawn(
          'ffmpeg',
          [
            '-loglevel',
            'error',
            '-y',
            '-f',
            'rawvideo',
            '-pix_fmt',
            'rgba',
            '-s',
            `${W}x${Hh}`,
            '-r',
            fps,
            '-i',
            '-',
            '-pix_fmt',
            'yuv420p',
            '-crf',
            '16',
            p,
          ],
          { stdio: ['pipe', 'inherit', 'inherit'] },
        )
      const t0 = performance.now()
      for (let i = 0; i < n; i++) {
        s.frame(i / fps)
        if (!ff.stdin.write(Buffer.from(s.pixels()))) await new Promise(r => ff.stdin.once('drain', r))
      }
      ff.stdin.end()
      const code = await new Promise(r => ff.on('close', r))
      out({ ok: !code, file: p, frames: n, ms: Math.round(performance.now() - t0) }, code)
      break
    }
    case 'spec':
      console.log(T.spec())
      break
    case 'mcp':
      await import('../src/mcp.js')
      break
    default:
      out(H, cmd ? 1 : 0)
  }
} catch (e) {
  out({ ok: false, errs: [{ code: 'io', msg: e.message }] }, 1)
}
function return_(r) {
  out({ ok: false, errs: r.errs }, 1)
}
