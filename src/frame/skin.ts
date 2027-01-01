// Lives inside the frame of a foreign player. Hides its buttons, draws ours over the same video and keeps the picture helper.
// The program asks it four times in two seconds what is going on, there is no other line between them.
import { Picture, type Level, type Nets, type PictureState } from './picture.ts'

export type SkinSetup = { player: string; skin: boolean; level: Level; compare: boolean; room: boolean; next: boolean; marks: { kind: 'opening' | 'ending'; from: number; to: number }[]; volume?: number; quality?: string; fonts?: string[] }
export type SkinReport = { picture: PictureState; asks: string[]; nets: boolean; skin: boolean }

const roots = () => { const all: (Document | ShadowRoot)[] = [document]; for (const r of all) for (const e of r.querySelectorAll('*')) if (e.shadowRoot && !e.hasAttribute('data-manpu')) all.push(e.shadowRoot); return all }
const findVideo = () => roots().map((r) => r.querySelector('video')).find(Boolean) ?? undefined
// Yummy has an enlarger of its own: the sound plays in one element and the picture in another, hidden under its canvas.
const findPicture = () => { const all = roots().flatMap((r) => [...r.querySelectorAll('video')]); return all.find((v) => v.videoWidth > 0 && v.parentElement?.className.includes('aiSurface')) ?? all.find((v) => v.videoWidth > 0) }
type Option = { name: string; on: boolean; pick: () => void }
const words = (e: Element) => (e.textContent ?? '').replace(/\s+/g, ' ').trim()
// What each player calls its own things. A list that is not found is simply not shown.
const players: Record<string, { hide: string; quality: () => Option[]; subs: () => Option[] }> = {
  Kodik: {
    hide: '.fp-ui,.fp-help,.fp-context-menu,.movie-panel,.player-tooltip,.fp-message{opacity:0!important;pointer-events:none!important}.fp-captions{bottom:84px!important}',
    quality: () => [...document.querySelectorAll<HTMLElement>('.fp-quality .items > div')].map((e) => ({ name: words(e), on: e.classList.contains('current'), pick: () => e.click() })),
    subs: () => [...document.querySelectorAll<HTMLElement>('.fp-subtitles .items > div')].map((e) => ({ name: words(e), on: e.classList.contains('current'), pick: () => e.click() })),
  },
  Alloha: {
    hide: '.allplay__controls,.allplay__control--overlaid,.allplay__menu__container{opacity:0!important;pointer-events:none!important}.allplay__captions{bottom:64px!important;transform:none!important}',
    quality: () => allplay('quality'),
    subs: () => allplay('captions'),
  },
}
const allplay = (kind: string): Option[] => [...document.querySelectorAll<HTMLElement>(`[id^="allplay-settings"][id$="-${kind}"] > div button`)].map((e) => ({ name: words(e.querySelector('.allplay__control__title') ?? e), on: e.getAttribute('aria-checked') === 'true', pick: () => e.click() }))

const icons: Record<string, string> = {
  play: '<path d="M7 4.500v15a1 1 0 0 0 1.5.86l12.5-7.500a1 1 0 0 0 0-1.720L8.5 3.640A1 1 0 0 0 7 4.500z" fill="currentColor" stroke="none"/>',
  pause: '<rect x="6" y="4" width="4.5" height="16" rx="1.4" fill="currentColor" stroke="none"/><rect x="13.5" y="4" width="4.5" height="16" rx="1.4" fill="currentColor" stroke="none"/>',
  back: '<path d="M3 12a9 9 0 1 0 3-6.700L3 8"/><path d="M3 3v5h5"/>', on: '<path d="M21 12a9 9 0 1 1-3-6.700L21 8"/><path d="M21 3v5h-5"/>',
  loud: '<path d="M11 5 6.5 9H3v6h3.500L11 19z"/><path d="M15 9a4.2 4.2 0 0 1 0 6M18 6.500a8 8 0 0 1 0 11"/>', mute: '<path d="M11 5 6.5 9H3v6h3.500L11 19z"/><path d="m16 9.5 5 5m0-5-5 5"/>',
  full: '<path d="M8 3H5a2 2 0 0 0-2 2v3M16 3h3a2 2 0 0 1 2 2v3M8 21H5a2 2 0 0 1-2-2v-3M16 21h3a2 2 0 0 0 2-2v-3"/>', small: '<path d="M8 3v3a2 2 0 0 1-2 2H3M21 8h-3a2 2 0 0 1-2-2V3M3 16h3a2 2 0 0 1 2 2v3M16 21v-3a2 2 0 0 1 2-2h3"/>',
  next: '<path d="M5 5v14l11-7z" fill="currentColor" stroke-linejoin="round"/><path d="M19 5v14"/>',
  spark: '<path d="M12 3c.6 4.8 3.2 7.4 8 8-4.8.6-7.4 3.2-8 8-.6-4.8-3.2-7.4-8-8 4.8-.6 7.4-3.2 8-8z"/><path d="M19.5 3v3M21 4.500h-3"/>', tick: '<path d="m5 12.5 4.5 4.500L19 7.5"/>',
}
const svg = (k: string) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${icons[k]}</svg>`
const clock = (n: number) => { const s = Math.max(0, Math.floor(n || 0)), p = (v: number) => String(v).padStart(2, '0'); return (s >= 3600 ? Math.floor(s / 3600) + ':' : '') + p(Math.floor(s / 60) % 60) + ':' + p(s % 60) }
const look = `
:host{all:initial;position:fixed;inset:0;z-index:2147483000;font:500 14px/20px ManpuOnest,Onest,"Segoe UI",sans-serif;letter-spacing:-.015em;color:#f6eef3;user-select:none;--a:#ffb3c5;--e:cubic-bezier(.22,1,.36,1)}
*{box-sizing:border-box}button{all:unset;box-sizing:border-box;cursor:pointer;border-radius:12px}button:focus-visible{box-shadow:0 0 0 2px var(--a)}svg{width:22px;height:22px;display:block}
.a{position:absolute;inset:0;overflow:hidden}.a.idle{cursor:none}
.shade{position:absolute;inset:auto 0 0;height:190px;background:linear-gradient(transparent,rgb(7 7 8/38%) 40%,rgb(7 7 8/88%));pointer-events:none;transition:opacity .4s var(--e)}
.bar{position:absolute;left:28px;right:28px;bottom:16px;transition:opacity .35s var(--e),translate .45s var(--e)}
.idle .bar,.idle .shade{opacity:0}.idle .bar{translate:0 14px}
.line{position:relative;height:22px;cursor:pointer;touch-action:none}.line i{position:absolute;left:0;right:0;top:9px;height:4px;border-radius:2px;background:rgb(246 238 243/20%);transform-origin:50% 50%;transition:scale .25s var(--e);overflow:hidden}.line:hover i,.line.hold i{scale:1 1.7}
.line i b{position:absolute;inset:0;transform-origin:0 0;background:rgb(246 238 243/26%)}.line i .p{background:var(--a)}.line i .m{inset:0 auto;background:rgb(255 255 255/52%)}
.line u{position:absolute;top:11px;left:0;width:14px;height:14px;margin:-7px;border-radius:50%;background:#fff;box-shadow:0 2px 10px rgb(0 0 0/50%);scale:0;transition:scale .25s var(--e)}.line:hover u,.line.hold u{scale:1}
.tip{position:absolute;bottom:26px;padding:4px 10px;border-radius:9px;background:#1b1b1e;translate:-50% 0;opacity:0;pointer-events:none;transition:opacity .15s;font-variant-numeric:tabular-nums;white-space:nowrap}.line:hover .tip,.line.hold .tip{opacity:1}
.row{display:flex;align-items:center;gap:4px;margin-top:2px}.row>button,.vol>button{display:grid;place-items:center;min-width:44px;height:44px;transition:background .2s,scale .2s var(--e)}.row>button:hover,.vol>button:hover{background:rgb(246 238 243/12%)}.row>button:active{scale:.92}.txt{padding:0 12px;font-variant-numeric:tabular-nums}
.play svg{width:26px;height:26px}.time{margin:0 12px;font-variant-numeric:tabular-nums;white-space:nowrap}.time span{color:#a49ba4}.gap{flex:1}
.vol{display:flex;align-items:center}.vol .s{width:0;overflow:hidden;transition:width .35s var(--e)}.vol:hover .s,.vol .s:focus-within{width:96px}
input{appearance:none;width:84px;height:22px;margin:0 4px;background:none;cursor:pointer;display:block}input::-webkit-slider-runnable-track{height:4px;border-radius:2px;background:linear-gradient(90deg,#f6eef3 var(--v,100%),rgb(246 238 243/24%) 0)}input::-webkit-slider-thumb{appearance:none;width:12px;height:12px;margin-top:-4px;border-radius:50%;background:#fff}
.lit{color:var(--a)}
.menu{position:absolute;right:0;bottom:84px;min-width:250px;max-height:min(460px,70vh);overflow:hidden auto;scrollbar-width:none;padding:8px;border-radius:20px;background:#161618;box-shadow:0 20px 60px rgb(0 0 0/60%);animation:up .32s var(--e)}@keyframes up{from{opacity:0;translate:0 12px;scale:.98}}
.menu button{display:flex;align-items:center;gap:12px;width:100%;min-height:42px;padding:6px 12px}.menu button:hover{background:#232327}.menu button svg{width:16px;height:16px;color:var(--a);margin-left:auto;flex:none}.menu small{display:block;color:#8b858e;font-size:12.5px;line-height:17px;font-weight:400}.menu p{margin:0;padding:8px 12px 10px;color:#a49ba4;font-weight:400;font-size:13px;line-height:18px;max-width:280px}.menu h4{margin:0;padding:8px 12px 4px;font:inherit;color:#a49ba4}
.big{position:absolute;left:50%;top:50%;width:92px;height:92px;margin:-46px;display:grid;place-items:center;border-radius:50%;background:rgb(246 238 243/96%);color:#121014;transition:opacity .25s,scale .4s var(--e)}.big svg{width:36px;height:36px;translate:2px 0}.big:hover{scale:1.06}.big[hidden]{display:grid;opacity:0;scale:.8;pointer-events:none}
.wait{position:absolute;left:50%;top:50%;width:56px;height:56px;margin:-28px;opacity:0;transition:opacity .3s;pointer-events:none}.wait.on{opacity:1}.wait svg{width:56px;height:56px;color:var(--a);animation:turn 1.5s var(--e) infinite}@keyframes turn{to{rotate:90deg}}
.skip{position:absolute;right:28px;bottom:108px;padding:12px 20px;border-radius:14px;background:#f6eef3;color:#121014;animation:up .4s var(--e);transition:bottom .4s var(--e)}.idle .skip{bottom:36px}.skip:hover{background:#fff}
.flash{position:absolute;top:50%;width:84px;height:84px;margin:-42px;display:grid;place-items:center;border-radius:50%;background:rgb(7 7 8/56%);opacity:0;pointer-events:none}.flash.go{animation:flash .55s var(--e)}@keyframes flash{0%{opacity:0;scale:.7}25%{opacity:1}100%{opacity:0;scale:1.15}}
.cut{position:absolute;top:0;bottom:0;left:50%;width:2px;margin-left:-1px;background:#fff;box-shadow:0 0 20px rgb(0 0 0/60%);cursor:ew-resize}.cut::before{content:"";position:absolute;inset:0 -14px}.cut::after{content:"";position:absolute;left:-15px;top:50%;width:32px;height:32px;margin-top:-16px;border-radius:50%;background:#fff}.cut span{position:absolute;top:20px;padding:4px 12px;border-radius:10px;background:rgb(7 7 8/70%);white-space:nowrap}.cut .l{right:16px}.cut .r{left:16px}
@media(max-width:640px){.bar{left:14px;right:14px}.vol,.row .ten{display:none!important}}
`
const levels: [Level, string, string][] = [['auto', 'Авто', 'сила по видеокарте'], ['strong', 'Сильное', 'чётче всего, для мощных карт'], ['light', 'Лёгкое', 'только чёткость и покой'], ['off', 'Выключено', 'как отдаёт плеер']]
// The frame draws its controls itself. Only the wish leaves it.
class Skin {
  picture = new Picture()
  setup: SkinSetup = { player: '', skin: false, level: 'off', compare: false, room: false, next: false, marks: [] }
  asks: string[] = []
  private video?: HTMLVideoElement
  private host?: HTMLElement
  private $: Record<string, HTMLElement> = {}
  private menu = ''
  private idle = 0
  private hold = false
  private cut = 0.5
  private heard?: number
  private loud = 0
  private fonts?: string[]
  private picked?: HTMLVideoElement
  constructor() { this.picture.moving = () => !!this.video && !this.video.paused; setInterval(() => this.tick(), 200) }
  tune(s: SkinSetup) {
    const first = !this.setup.player
    this.setup = s
    this.fonts ??= s.fonts
    if (s.skin && players[s.player]) this.mount()
    if (first && s.volume !== undefined) this.heard = s.volume
    this.tick()
    return this.report()
  }
  learn(n: Nets) { this.picture.learn(n); this.tick() }
  report(): SkinReport {
    const asks = this.asks
    this.asks = []
    return { picture: this.picture.state, asks, nets: this.picture.ready, skin: !!this.host }
  }
  private tick() {
    const v = findVideo()
    if (v !== this.video) {
      this.video = v
      // The loudness a person chose goes with them from player to player.
      this.loud = v && this.host ? 1 : 0
    }
    // Some players begin without sound to be allowed to begin at all. Once the film runs, its sound comes back.
    if (v && this.loud && !v.paused && v.currentTime > 0.2) {
      this.loud = 0
      if (this.heard !== undefined) v.volume = this.heard
      if (v.muted && this.heard !== 0) { v.muted = false; setTimeout(() => { if (v.paused) { v.muted = true; void v.play().catch(() => {}) } }, 60) }
    }
    const seen = this.setup.level === 'off' ? undefined : findPicture()
    if (seen || this.setup.level === 'off') void this.picture.set(this.setup.level, seen)
    this.split()
    if (this.host) this.draw()
  }
  // Left of the line stays the picture of the player, right of it ours.
  private split() {
    const on = this.setup.compare && this.picture.state.on, c = this.picture.canvas
    c.style.clipPath = on ? `inset(0 0 0 ${this.cut * 100}%)` : ''
    if (on && !this.$.cut) {
      const host = this.host ? this.$.area : this.bare()
      const e = (this.$.cut = document.createElement('div'))
      e.className = 'cut'
      e.innerHTML = '<span class="l">до</span><span class="r">после</span>'
      e.onpointerdown = (d) => { d.stopPropagation(); e.setPointerCapture(d.pointerId); e.onpointermove = (m) => { this.cut = Math.max(0.02, Math.min(0.98, m.clientX / innerWidth)); this.split() }; e.onpointerup = () => { e.onpointermove = null } }
      e.onclick = (d) => d.stopPropagation()
      host.append(e)
    }
    if (!on && this.$.cut) { this.$.cut.remove(); delete this.$.cut }
    if (this.$.cut) this.$.cut.style.left = this.cut * 100 + '%'
  }
  private shadow(pass: boolean) {
    const host = document.createElement('div'), root = host.attachShadow({ mode: 'open' }), sheet = new CSSStyleSheet()
    host.setAttribute('data-manpu', '')
    sheet.replaceSync(look + (pass ? ':host{pointer-events:none}.cut{pointer-events:auto}' : ''))
    root.adoptedStyleSheets = [sheet]
    ;(document.body ?? document.documentElement).append(host)
    return { host, root }
  }
  private bare() { const { root } = this.shadow(true), a = document.createElement('div'); a.className = 'a'; root.append(a); return a }
  private mount() {
    if (this.host || !document.body) return
    // The font comes as bytes, so the rules of the page about foreign files do not matter.
    this.fonts?.forEach((font, i) => void new FontFace('ManpuOnest', Uint8Array.from(atob(font), (c) => c.charCodeAt(0)), { weight: '100 900', unicodeRange: i ? 'U+0301,U+0400-045F,U+0490-0491,U+2116' : 'U+0000-00FF,U+2000-206F,U+20AC,U+2122,U+2190-2193' }).load().then((f) => document.fonts.add(f), (e) => console.error("шрифт", String(e))))
    const own = new CSSStyleSheet()
    own.replaceSync(players[this.setup.player].hide)
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, own]
    const { host, root } = this.shadow(false)
    this.host = host
    root.innerHTML = `<div class="a" id="area"><div class="shade"></div><div class="wait" id="wait"><svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round"><path d="M19 5c0 9-5 14-14 14M29 5c0 9 5 14 14 14M19 43c0-9-5-14-14-14M29 43c0-9 5-14 14-14"/></svg></div><div class="flash" id="fl" style="left:22%">${svg('back')}</div><div class="flash" id="fr" style="left:78%">${svg('on')}</div><button class="big" id="big" aria-label="Смотреть">${svg('play')}</button>
<div class="bar" id="bar"><div class="line" id="line"><i><b id="buf"></b><span id="marks"></span><b class="p" id="pos"></b></i><u id="dot"></u><div class="tip" id="tip"></div></div>
<div class="row"><button class="play" id="play" aria-label="Пауза"></button><button class="ten" id="back" aria-label="Назад на 10 секунд">${svg('back')}</button><button class="ten" id="on" aria-label="Вперёд на 10 секунд">${svg('on')}</button><button id="next" aria-label="Следующая серия">${svg('next')}</button><div class="vol"><button id="loud" aria-label="Звук"></button><div class="s"><input id="vol" type="range" min="0" max="1" step="0.01" aria-label="Громкость"></div></div><div class="time" id="time"></div><div class="gap"></div>
<button id="pic" aria-label="Улучшение картинки">${svg('spark')}</button><button class="txt" id="sub">Субтитры</button><button class="txt" id="rate">1×</button><button class="txt" id="qual"></button><button id="full" aria-label="Во весь экран"></button></div></div></div>`
    for (const e of root.querySelectorAll<HTMLElement>('[id]')) this.$[e.id] = e
    const $ = this.$, go = (e: HTMLElement, f: () => void) => { e.onclick = (x) => { x.stopPropagation(); this.wake(); f() } }
    go($.play, () => this.toggle()); go($.big, () => this.toggle()); go($.back, () => this.jump(-10)); go($.on, () => this.jump(10)); go($.next, () => this.asks.push('next'))
    go($.loud, () => { const v = this.video; if (v) { if (v.muted || !v.volume) { v.muted = false; v.volume ||= 0.6 } else v.muted = true; this.say() } })
    $.vol.oninput = () => { const v = this.video, n = +($.vol as HTMLInputElement).value; if (v) { v.volume = n; v.muted = !n; this.say() } }
    go($.full, () => this.full())
    for (const k of ['pic', 'sub', 'rate', 'qual']) go($[k], () => this.open(k))
    $.area.onclick = () => { if (this.menu) return this.open(''); this.toggle() }
    $.area.ondblclick = (e) => { if (e.target === $.area) this.full() }
    $.bar.onclick = $.bar.ondblclick = (e) => e.stopPropagation()
    $.area.onpointermove = () => this.wake()
    $.area.onpointerleave = () => { this.idle = Math.min(this.idle, performance.now() + 500) }
    const at = (e: PointerEvent) => { const r = $.line.getBoundingClientRect(); return Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) }
    const tip = (e: PointerEvent) => { const k = at(e), v = this.video; if (!v?.duration) return; const t = k * v.duration, m = this.setup.marks.find((m) => t >= m.from && t < m.to); $.tip.textContent = clock(t) + (m ? (m.kind === 'opening' ? ' · опенинг' : ' · эндинг') : ''); $.tip.style.left = k * 100 + '%' }
    $.line.onpointerdown = (e) => { this.hold = true; $.line.classList.add('hold'); $.line.setPointerCapture(e.pointerId); tip(e); this.spot(at(e)) }
    $.line.onpointermove = (e) => { tip(e); if (this.hold) this.spot(at(e)) }
    $.line.onpointerup = (e) => { if (!this.hold) return; this.hold = false; $.line.classList.remove('hold'); const v = this.video; if (v?.duration) v.currentTime = at(e) * v.duration }
    window.addEventListener('keydown', (e) => this.key(e), true)
    document.addEventListener('fullscreenchange', () => this.draw())
    this.wake()
  }
  private wake() { this.idle = performance.now() + 2600; this.$.area?.classList.remove('idle') }
  private toggle() {
    const v = this.video
    if (v && (v.readyState > 0 || v.currentSrc)) return void (v.paused ? v.play().catch(() => this.native()) : v.pause())
    this.native()
  }
  // Before the first start only the button of the player itself knows how to begin.
  private native() { (document.querySelector<HTMLElement>('.fp-big-play,.fp-x-play,.allplay__control--overlaid,[class*=play-button],.play_button') ?? undefined)?.click() }
  private jump(n: number) {
    const v = this.video
    if (!v?.duration) return
    v.currentTime = Math.max(0, Math.min(v.duration - 0.1, v.currentTime + n))
    const f = this.$[n < 0 ? 'fl' : 'fr']
    f.classList.remove('go'); void f.offsetWidth; f.classList.add('go')
  }
  private full() { void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => this.asks.push('full')) }
  private key(e: KeyboardEvent) {
    if (e.ctrlKey || e.altKey || e.metaKey) return
    const v = this.video, k = e.code
    if (k === 'Space' || k === 'KeyK') this.toggle()
    else if (k === 'ArrowLeft') this.jump(e.shiftKey ? -30 : -5)
    else if (k === 'ArrowRight') this.jump(e.shiftKey ? 30 : 5)
    else if (k === 'ArrowUp' || k === 'ArrowDown') { if (v) { v.muted = false; v.volume = Math.max(0, Math.min(1, v.volume + (k === 'ArrowUp' ? 0.05 : -0.05))); this.say() } }
    else if (k === 'KeyM') this.$.loud.click()
    else if (k === 'KeyF') this.full()
    else return
    e.preventDefault()
    e.stopImmediatePropagation()
    this.wake()
  }
  private say() { const v = this.video; if (v) { this.heard = v.muted ? 0 : Math.round(v.volume * 100) / 100; this.loud = 0; this.asks = this.asks.filter((a) => !a.startsWith('volume')); this.asks.push('volume:' + this.heard) } }
  private spot(k: number) { this.$.pos.style.transform = `scaleX(${k})`; this.$.dot.style.left = k * 100 + '%' }
  private open(name: string) {
    this.$.menu?.remove()
    delete this.$.menu
    this.menu = this.menu === name ? '' : name
    if (!this.menu) return
    const m = (this.$.menu = document.createElement('div')), v = this.video, line = (title: string, note: string, on: boolean, pick: () => void) => { const b = document.createElement('button'); b.innerHTML = '<span></span>' + (on ? svg('tick') : ''); b.firstElementChild!.textContent = title; if (note) { const s = document.createElement('small'); s.textContent = note; b.firstElementChild!.append(s) } b.onclick = (e) => { e.stopPropagation(); pick() }; m.append(b) }
    m.className = 'menu'
    m.onclick = (e) => e.stopPropagation()
    if (name === 'pic') {
      const h = document.createElement('h4'); h.textContent = 'Улучшение картинки'; m.append(h)
      for (const [id, title, note] of levels) line(title, note, this.setup.level === id, () => { this.asks.push('picture:' + id); this.setup = { ...this.setup, level: id, compare: id === 'off' ? false : this.setup.compare }; this.tick(); this.open(''); })
      if (this.setup.level !== 'off') line('Сравнить до и после', '', this.setup.compare, () => { this.asks.push('compare'); this.setup = { ...this.setup, compare: !this.setup.compare }; this.split(); this.open('') })
      const s = this.picture.state, p = document.createElement('p'); p.textContent = s.error || (s.on && s.from ? s.from + ' → ' + s.to + (s.ms ? ', ' + s.ms.toLocaleString('ru') + ' мс на кадр' : '') : this.setup.level === 'off' ? 'Нейросеть дорисовывает линии и убирает мерцание сжатия' : 'Включаем'); m.append(p)
    } else if (name === 'rate') for (const r of [0.5, 0.75, 1, 1.25, 1.5, 2]) line(r === 1 ? 'Обычная' : String(r).replace('.', ',') + '×', '', v?.playbackRate === r, () => { if (v) v.playbackRate = r; this.open('') })
    else for (const o of this.options(name)) line(o.name, '', o.on, () => { o.pick(); if (name === 'qual') this.asks.push('quality:' + o.name); this.open('') })
    this.$.bar.append(m)
  }
  private options(name: string) { const p = players[this.setup.player]; try { return (name === 'qual' ? p.quality() : p.subs()).filter((o) => o.name) } catch { return [] } }
  private draw() {
    const $ = this.$, v = this.video, s = this.setup, set = (e: HTMLElement, html: string) => { if (e.dataset.k !== html) { e.dataset.k = html; e.innerHTML = html } }
    const paused = !v || v.paused, started = !!v && v.readyState > 0
    set($.play, svg(paused ? 'play' : 'pause'))
    $.big.hidden = !paused || (started && v!.currentTime > 0.5)
    $.wait.classList.toggle('on', !!v && !v.paused && v.readyState < 3)
    if (v?.duration) {
      const d = v.duration
      if (!this.hold) this.spot(v.currentTime / d)
      let end = 0
      for (let i = 0; i < v.buffered.length; i++) if (v.buffered.start(i) <= v.currentTime + 0.5) end = Math.max(end, v.buffered.end(i))
      $.buf.style.transform = `scaleX(${end / d})`
      set($.marks, s.marks.map((m) => `<b class="m" style="left:${(m.from / d) * 100}%;width:${((m.to - m.from) / d) * 100}%"></b>`).join(''))
      set($.time, clock(v.currentTime) + ' <span>/ ' + clock(d) + '</span>')
      const m = s.marks.find((m) => v.currentTime >= m.from && v.currentTime < m.to - 1)
      if (m && !$.skip) { const b = ($.skip = document.createElement('button')); b.className = 'skip'; b.textContent = m.kind === 'opening' ? 'Пропустить опенинг' : 'Пропустить эндинг'; b.onclick = (e) => { e.stopPropagation(); v.currentTime = Math.min(d, m.to) }; $.area.append(b) }
      if (!m && $.skip) { $.skip.remove(); delete $.skip }
    }
    const loud = v ? (v.muted ? 0 : v.volume) : 1
    set($.loud, svg(loud ? 'loud' : 'mute'))
    if (document.activeElement !== this.host) ($.vol as HTMLInputElement).value = String(loud)
    $.vol.style.setProperty('--v', loud * 100 + '%')
    $.next.style.display = s.next ? '' : 'none'
    $.rate.style.display = s.room ? 'none' : ''
    set($.rate, String(v?.playbackRate ?? 1).slice(0, 4).replace('.', ',') + '×')
    const q = this.options('qual'), now = q.find((o) => o.on)?.name
    // The quality once chosen is asked from every next episode too. Until then it is 720p: some players begin with 360p.
    if (v && this.picked !== v && q.length > 1 && started) { this.picked = v; const tall = (o: Option) => parseInt(o.name) || 0, want = q.find((o) => o.name === s.quality) ?? q.filter((o) => tall(o) <= 720).sort((a, b) => tall(b) - tall(a))[0]; if (want && !want.on) want.pick() }
    $.qual.style.display = q.length > 1 ? '' : 'none'
    set($.qual, now || 'Качество')
    $.sub.style.display = this.options('sub').length > 1 ? '' : 'none'
    $.pic.classList.toggle('lit', this.picture.state.on)
    set($.full, svg(document.fullscreenElement ? 'small' : 'full'))
    $.area.classList.toggle('idle', performance.now() > this.idle && !paused && !this.menu && !this.hold)
  }
}
const w = window as unknown as { __manpu?: Skin }
w.__manpu ??= new Skin()
