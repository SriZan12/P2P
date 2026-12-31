// Opt-in, single-user loopback mode. The portable build never calls this server.
import { createServer } from 'node:http'
import { execFile } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { extname } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { matchesReading, readingIssue } from '../src/measurements.ts'
import { isPlanInput, matchesPlan } from '../src/plan.ts'

const dist = new URL('../dist/', import.meta.url)
const worker = fileURLToPath(new URL('../lm/suggest.mjs', import.meta.url))
const types = {'.css':'text/css', '.js':'text/javascript', '.woff2':'font/woff2', '.png':'image/png', '.svg':'image/svg+xml'}

export function runLocalModel(input, signal) {
  // Fresh process per request. Pass no application environment, user text or
  // report identifier. Kill a stuck native worker independently of its event loop.
  return new Promise((resolve, reject) => {
    const child = execFile(process.execPath, [worker], {
      env: { PATH: process.env.PATH, LANG:'C' },
      timeout:isPlanInput(input) ? 60000 : 35000, killSignal:'SIGKILL', maxBuffer:16384, signal,
    }, (error, output) => {
      if (error) return reject(new Error('Inference unavailable'))
      try { resolve(JSON.parse(output)) }
      catch { reject(new Error('Invalid inference response')) }
    })
    child.stdin.on('error', () => reject(new Error('Worker unavailable')))
    child.stdin.end(JSON.stringify(input))
  })
}

async function body(req) {
  const chunks = []
  let length = 0
  for await (const chunk of req) {
    length += chunk.length
    if (length > 1024) throw new Error('Too large')
    chunks.push(chunk)
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}

export function localServer(generate = runLocalModel, plan = generate) {
  let busy = false
  return createServer({requestTimeout:10000, headersTimeout:10000}, async (req, res) => {
    const host = '127.0.0.1:' + req.socket.localPort
    const origin = 'http://' + host
    res.setHeader('Cache-Control','no-store')
    res.setHeader('X-Content-Type-Options','nosniff')
    res.setHeader('Cross-Origin-Resource-Policy','same-origin')
    res.setHeader('Content-Security-Policy',
      "default-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; object-src 'none'")
    const send = (status, data) => {
      if (!res.destroyed) res.writeHead(status, {'Content-Type':'application/json'}).end(JSON.stringify(data))
    }
    if (req.headers.host !== host || req.socket.localAddress !== '127.0.0.1') return send(403, {})
    if (req.method === 'GET') {
      try {
        if (req.url === '/' || req.url === '/index.html') {
          const page = await readFile(new URL('index.html', dist), 'utf8')
          const tag = '<meta name="p2p-local-model" content="enabled">'
          return res.writeHead(200, {'Content-Type':'text/html; charset=utf-8'}).end(page.replace('<head>', '<head>' + tag))
        }
        if (/^\/(mark\.svg|kathmandu\.png|assets\/[\w.-]+\.(js|css|woff2))$/.test(req.url)) {
          const data = await readFile(new URL(req.url.slice(1),dist))
          return res.writeHead(200, {'Content-Type':types[extname(req.url)]}).end(data)
        }
      } catch { return send(404, {}) }
      return send(404, {})
    }
    const planning = req.url === '/api/plan'
    if (req.method !== 'POST' || (!planning && req.url !== '/api/results')) return send(404, {})
    if (req.headers.origin !== origin) return send(403, {})
    if (req.headers['content-type'] !== 'application/json') return send(415, {})
    if (Number(req.headers['content-length']) > 1024) return send(413, {})
    let request
    try { request = await body(req) } catch { return send(400, {}) }
    // Approval is a claim by this single-user app. Only the browser has the
    // outline and its revision. Never transmit that snapshot to the model.
    if (planning ? !isPlanInput(request) :
      request?.approved !== true || Object.keys(request).length !== 2 || readingIssue(request.reading)) {
      return send(422, {})
    }
    if (res.destroyed) return
    if (busy) return send(429, {})
    busy = true
    const controller = new AbortController()
    res.once('close', () => controller.abort())
    try {
      if (planning) {
        const choice = await plan(request, controller.signal)
        if (!matchesPlan(request, choice)) return send(502, {})
        return send(200, choice)
      }
      const {text, mode} = await generate(request.reading, controller.signal)
      if (!['direct','constrained'].includes(mode) || !matchesReading(request.reading, text)) return send(502, {})
      return send(200, {text, mode})
    } catch {
      return send(503, {})
    } finally {
      busy = false
    }
  })
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await readFile(new URL('index.html',dist))
  localServer().listen(4174, '127.0.0.1', () => {
    console.log('Prompt2Page local demo at http://127.0.0.1:4174/ — use synthetic measurements only.')
  })
}
