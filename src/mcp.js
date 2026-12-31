// Minimal MCP stdio server: 4 tools over the same functions as the CLI.
import { createInterface } from 'node:readline'
import { readFileSync } from 'node:fs'
import * as T from './tools.js'
const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
const S = {
    type: 'object',
    properties: {
      src: { type: 'string', description: 'Ogee source text' },
      times: {
        type: 'array',
        items: { type: 'number' },
        description: 'seconds; several = contact sheet / per-frame report',
      },
    },
    required: ['src'],
  },
  tools = [
    {
      name: 'ogee_spec',
      description: 'The Ogee language in one page. Read once before writing a scene.',
      inputSchema: { type: 'object', properties: {} },
    },
    {
      name: 'ogee_probe',
      description:
        'Compile and report what is on screen as JSON: coverage, boxes, colours, warnings, or line-numbered errors with fixes. Use before ogee_shot; costs no vision tokens.',
      inputSchema: S,
    },
    { name: 'ogee_shot', description: 'Render to PNG.', inputSchema: S },
    {
      name: 'ogee_html',
      description: 'Compile to one self-contained HTML file (about 70 KB, no network).',
      inputSchema: S,
    },
  ]
const call = (n, a = {}) => {
  const J = x => ({ content: [{ type: 'text', text: JSON.stringify(x) }], isError: !!x.errs })
  switch (n) {
    case 'ogee_spec':
      return { content: [{ type: 'text', text: T.spec() }] }
    case 'ogee_probe':
      return J(T.probe(a.src, { times: a.times }))
    case 'ogee_shot': {
      const r = T.shot(a.src, { times: a.times, w: 640, h: 400 })
      return r.errs ? J(r) : { content: [{ type: 'image', data: r.png.toString('base64'), mimeType: 'image/png' }] }
    }
    case 'ogee_html': {
      const r = T.html(a.src)
      return r.errs ? J(r) : { content: [{ type: 'text', text: r.html }] }
    }
  }
  throw Error('unknown tool ' + n)
}
createInterface({ input: process.stdin }).on('line', l => {
  let m
  try {
    m = JSON.parse(l)
  } catch {
    return
  }
  if (m.id === undefined) return
  const R = r => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: m.id, ...r }) + '\n')
  try {
    if (m.method === 'initialize')
      R({
        result: {
          protocolVersion: m.params?.protocolVersion ?? '2025-06-18',
          capabilities: { tools: {} },
          serverInfo: { name: 'ogee', version },
        },
      })
    else if (m.method === 'tools/list') R({ result: { tools } })
    else if (m.method === 'tools/call') R({ result: call(m.params.name, m.params.arguments) })
    else if (m.method === 'ping') R({ result: {} })
    else R({ error: { code: -32601, message: 'no such method' } })
  } catch (e) {
    R({
      result: {
        content: [{ type: 'text', text: JSON.stringify({ errs: [{ code: 'crash', msg: e.message }] }) }],
        isError: true,
      },
    })
  }
})
