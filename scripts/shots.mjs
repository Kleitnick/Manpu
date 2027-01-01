// Starts the built app with a separate profile and saves every screen to .work/shots.
// node scripts/shots.mjs 1370x875,880x610 home,title
import { spawn } from 'node:child_process'
import { cpSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { resolve } from 'node:path'
import electron from 'electron'
const sizes = (process.argv[2] || '1370x875,880x610,1920x1080').split(',').map((s) => s.split('x').map(Number))
const only = process.argv[3]?.split(',')
mkdirSync('.work/shots', { recursive: true })
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
async function run([w, h], n) {
  // SLOT lets several runs work side by side.
  const slot = Number(process.env.SLOT || 0) * 5 + n, port = 9340 + slot, profile = resolve('.work/shots-profile-' + slot)
  rmSync(profile, { recursive: true, force: true })
  // A prepared library: SEED=.work/seed-profile
  if (process.env.SEED) cpSync(process.env.SEED, profile, { recursive: true })
  const env = { ...process.env, MANPU_PROFILE: profile, MANPU_QUIET: '1' }
  delete env.ELECTRON_RUN_AS_NODE
  const app = spawn(electron, ['.', '--remote-debugging-port=' + port, '--enable-logging'], { env })
  const log = []
  app.stderr.on('data', (d) => { if (/FATAL|crash|Uncaught/i.test(d)) log.push(String(d).slice(0, 400)) })
  try {
    let target
    for (let i = 0; i < 60 && !target; i++) {
      await wait(250)
      target = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json()).then((l) => l.find((t) => t.url.endsWith('index.html'))).catch(() => {})
    }
    const ws = new WebSocket(target.webSocketDebuggerUrl)
    await new Promise((r) => (ws.onopen = r))
    ws.onclose = () => log.push('окно закрылось')
    app.on('exit', (code) => { log.push('приложение закрылось: ' + code); console.log(w + 'x' + h, log); process.exit(1) })
    let id = 0
    const calls = new Map()
    ws.onmessage = ({ data }) => {
      const m = JSON.parse(data)
      if (m.method === 'Runtime.exceptionThrown') log.push(m.params.exceptionDetails.exception?.description?.slice(0, 300))
      if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error' && !/404/.test(m.params.entry.text)) log.push(m.params.entry.text.slice(0, 200))
      calls.get(m.id)?.(m.result)
    }
    const send = (method, params = {}) => new Promise((r) => { calls.set(++id, r); ws.send(JSON.stringify({ id, method, params })) })
    const js = async (expression) => (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true }))?.result?.value
    await send('Runtime.enable'); await send('Log.enable')
    await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false })
    const until = async (test, ms = 12000) => { for (const end = Date.now() + ms; Date.now() < end; await wait(200)) if (await js('!!(' + test + ')')) return true; log.push('timeout: ' + test.slice(0, 70)); return false }
    const shot = async (name) => {
      await wait(900)
      const wide = await js('document.documentElement.scrollWidth-innerWidth+(document.querySelector("main")?.scrollWidth-document.querySelector("main")?.clientWidth||0)')
      if (wide > 0) log.push(name + ': шире окна на ' + wide)
      const { data } = await send('Page.captureScreenshot', { format: 'jpeg', quality: 82 })
      writeFileSync(`.work/shots/${name}-${w}.jpg`, Buffer.from(data, 'base64'))
    }
    const nav = (name) => js(`[...document.querySelectorAll('.rail button')].find(b=>b.title==='${name}')?.click()`)
    const steps = {
      home: async () => { await until('document.querySelector(".air .scene-poster img.in")'); await wait(1800); await shot('home'); await js('document.querySelector("main").scrollTo(0,innerHeight*.95)'); await wait(1200); await shot('home2'); await js('document.querySelector("main").scrollTo(0,1e6)'); await wait(1300); await shot('home3') },
      news: async () => { await nav('Новости'); await until('document.querySelector(".story-pic img.in")'); await wait(1500); await shot('news'); await js('document.querySelector("main").scrollTo(0,innerHeight*.7)'); await wait(900); await shot('news2'); await js('document.querySelector(".news-card:not(.plain)").click()'); await until('document.querySelector(".article .rich p")'); await wait(700); await shot('article') },
      schedule: async () => { await nav('Программа'); await until('document.querySelector(".week .show")'); await wait(1500); await shot('schedule') },
      catalog: async () => { await nav('Каталог'); await until('document.querySelectorAll(".cover img.in").length>5'); await shot('catalog') },
      omikuji: async () => { await nav('Омикудзи'); await wait(1800); await shot('omikuji'); await js('document.querySelector(".fate .btn.main").click()'); await wait(200); await shot('omikuji-shake'); await until('document.querySelector(".fate.paper .scene-poster img.in")', 25000); await wait(1800); await shot('omikuji-slip') },
      title: async () => { await js('document.dispatchEvent(new Event("x"))'); await nav('Каталог'); await until('document.querySelectorAll("button.cover").length>3'); await js('document.querySelectorAll("button.cover")[3].click()'); await until('document.querySelector(".videos .eps button")&&document.querySelector(".scene-poster img.in")'); await wait(1500); await shot('title'); await js('document.querySelector(".videos").scrollIntoView({block:"start"})'); await shot('title2'); await js('document.querySelector(".tabs").scrollIntoView({block:"start"});[...document.querySelectorAll(".tabs button")].find(b=>b.textContent==="Отзывы Shikimori")?.click()'); await until('document.querySelector(".said")'); await js('document.querySelector(".talk").scrollIntoView({block:"start"})'); await shot('title-talk') },
      profile: async () => { await nav('Профиль'); await wait(1500); await shot('login'); await nav('Главная'); await until('document.querySelector(".review-card .by")'); await js('document.querySelector(".review-card .by").click()'); await until('document.querySelector(".light h1")'); await wait(2200); await shot('profile') },
      settings: async () => { await nav('Настройки'); await shot('settings'); await nav('Полка'); await shot('shelf') },
      words: async () => { await nav('Главная'); await until('document.querySelector(".review-card .by")'); await js('document.querySelector(".review-card .by").click()'); await until('document.querySelector(".parts")'); await js('document.querySelectorAll(".parts button")[1].click()'); await until('document.querySelector(".said")'); await js('document.querySelector(".numbers").scrollIntoView({block:"start"})'); await shot('words'); await js('document.querySelectorAll(".parts button")[2].click()'); await until('document.querySelector(".said .score")'); await shot('person-reviews') },
      seen: async () => { await nav('Полка'); await until('document.querySelectorAll(".cover img.in").length>4'); await wait(1900); await shot('seen-shelf'); await js('document.querySelectorAll("button.cover")[2].click()'); await until('document.querySelector(".videos .eps button")'); await wait(400); await js('document.querySelector(".videos").scrollIntoView({block:"start"});[...document.querySelectorAll(".eps-head .link")][0].click()'); await shot('seen-title') },
      left: async () => { await nav('Настройки'); await js(`[...document.querySelectorAll('.settings .tabs button')].find(b=>b.textContent==='Слева').click()`); await wait(400); await shot('left-settings'); await nav('Главная'); await until('document.querySelector(".air .scene-poster img.in")'); await wait(1500); await shot('left-home'); await nav('Полка'); await wait(1800); await shot('left-shelf') },
      watch: async () => { await nav('Каталог'); await until('document.querySelectorAll("button.cover").length>3'); await js('document.querySelector("button.cover").click()'); await until('document.querySelector(".videos .eps button")'); await js('document.querySelector(".spread .btn.main").click()'); await wait(500); await shot('watch-wait'); await until('document.querySelectorAll(".watch-eps button").length>1&&!document.querySelector(".watch-wait")', 20000); await shot('watch') },
    }
    await until('document.querySelector(".rail")')
    for (const [name, step] of Object.entries(steps)) if (!only || only.includes(name)) await step().catch((e) => log.push(name + ': ' + e))
    app.removeAllListeners('exit')
    ws.close()
  } finally {
    app.kill()
  }
  console.log(w + 'x' + h, log.length ? log : 'без ошибок')
}
await Promise.all(sizes.map(run))
