// Captures and measures the page in Chrome with the real GPU.
//   node tools/capture.mjs <url> <outDir> name=query[@WxH] ... [--fps]
// SCALE=2 renders as a Retina screen would.
// Example: node tools/capture.mjs http://localhost:5173/ /tmp/shots midday=hour=13
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const [url, out, ...rest] = process.argv.slice(2)
const fps = rest.includes('--fps')
const jobs = rest.filter((a) => a.includes('=') && !a.startsWith('--'))
fs.mkdirSync(out, { recursive: true })
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'marea-'))
const port = 20000 + (process.pid % 20000) // one per process, so captures can run side by side
const chrome = spawn(
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--use-angle=metal', '--enable-gpu', '--hide-scrollbars', '--mute-audio', '--no-first-run', ...(fps ? ['--disable-gpu-vsync', '--disable-frame-rate-limit'] : []), 'about:blank'],
  { stdio: 'ignore' },
)
setTimeout(() => {
  console.error('capture: gave up after two minutes')
  chrome.kill('SIGKILL')
  process.exit(1)
}, 120000)
const base = `http://127.0.0.1:${port}`
for (let i = 0; i < 60; i++) {
  try {
    await fetch(base + '/json/version')
    break
  } catch {
    await wait(150)
  }
}

async function open(query, w, h, extra = {}) {
  const t = await (await fetch(base + '/json/new?about:blank', { method: 'PUT' })).json()
  const ws = new WebSocket(t.webSocketDebuggerUrl)
  await new Promise((r) => (ws.onopen = r))
  let id = 0
  const waiting = new Map()
  const logs = []
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data)
    if (m.id) waiting.get(m.id)?.(m)
    else if (m.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(m.params.type)) logs.push(m.params.args.map((a) => a.value ?? a.description).join(' ').slice(0, 1500))
    else if (m.method === 'Runtime.exceptionThrown') logs.push(m.params.exceptionDetails.exception?.description?.slice(0, 900))
  }
  const send = (method, params = {}) => new Promise((r) => { waiting.set(++id, r); ws.send(JSON.stringify({ id, method, params })) })
  const run = async (expression) => (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result.result?.value
  await send('Runtime.enable')
  await send('Page.enable')
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: extra.scale ?? 1, mobile: !!extra.mobile })
  if (extra.mobile) await send('Emulation.setTouchEmulationEnabled', { enabled: true })
  await send('Page.navigate', { url: `${url}?${query}` })
  for (let i = 0; i < 150 && !(await run(`!!document.querySelector('.ready')`)); i++) await wait(100)
  await wait(1300)
  return { send, run, logs, close: () => fetch(`${base}/json/close/${t.id}`) }
}

for (const job of jobs) {
  const eq = job.indexOf('=')
  const name = job.slice(0, eq)
  const [query, dims = '1440x900', act] = job.slice(eq + 1).split('@')
  const [w, h] = dims.split('x').map(Number)
  const p = await open(query, w, h, w < 700 ? { mobile: true, scale: 2 } : { scale: Number(process.env.SCALE ?? 1) })
  // act: h<seconds held>r<seconds after release>, played with a real pointer on the sea
  const m = act?.match(/^h([\d.]+)r([\d.]+)$/)
  const mouse = (type) => p.send('Input.dispatchMouseEvent', { type, x: w * 0.4, y: h * 0.5, button: 'left', clickCount: 1 })
  if (m) {
    await mouse('mousePressed')
    await wait(m[1] * 1000)
    if (+m[2]) {
      await mouse('mouseReleased')
      await wait(m[2] * 1000)
    }
  }
  if (fps) {
    const r = await p.run(`new Promise(d => { let n = 0, t0 = performance.now(), last = t0, ds = []; const f = t => { ds.push(t-last); last = t; if (performance.now()-t0 < 6000) { n++; requestAnimationFrame(f) } else { ds.sort((a,b)=>a-b); const c = document.querySelector('canvas'); d(JSON.stringify({fps: Math.round(n/6), p95ms: +ds[Math.floor(ds.length*.95)].toFixed(1), buffer: c.width+'x'+c.height})) } }; requestAnimationFrame(f) })`)
    console.log(name, r)
  }
  if (name.includes('.')) await p.run(`document.querySelectorAll('.chip').forEach((e) => (e.style.display = 'none'))`) // files with an extension are pictures for the page: no controls in them
  const type = name.endsWith('.webp') ? 'webp' : name.endsWith('.jpg') ? 'jpeg' : 'png'
  const shot = await p.send('Page.captureScreenshot', { format: type, ...(type !== 'png' && { quality: 84 }) })
  fs.writeFileSync(path.join(out, name.includes('.') ? name : name + '.png'), Buffer.from(shot.result.data, 'base64'))
  if (p.logs.length) console.log(name, 'LOG', [...new Set(p.logs)].join('\n').slice(0, 4000))
  await p.close()
}

chrome.kill()
await wait(400)
fs.rmSync(profile, { recursive: true, force: true })
process.exit(0)
