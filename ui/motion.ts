// Movement that CSS cannot do alone: gliding wheel, entrances on scroll and cards that lean to the pointer.
// The app moves even when Windows effects are off. Its own switch in the settings adds the class "still".
export const still = () => document.documentElement.classList.contains('still')

type Glide = { to: number; pos: number; set: number; side: 'scrollTop' | 'scrollLeft' }
const gliding = new Map<Element, Glide>()
let last = 0
function step(now: number) {
  const dt = Math.min(48, now - last)
  last = now
  for (const [el, g] of gliding) {
    // Something else moved the page: a key, the scrollbar or another section.
    if (Math.abs(el[g.side] - g.set) > 2) { gliding.delete(el); continue }
    g.pos += (g.to - g.pos) * (1 - Math.exp(-dt / 120))
    if (Math.abs(g.to - g.pos) < 0.5) g.pos = g.to
    el[g.side] = g.pos
    g.set = el[g.side]
    if (g.pos === g.to) gliding.delete(el)
  }
  if (gliding.size) requestAnimationFrame(step)
}
export function glide(el: Element, to: number, side: Glide['side'] = 'scrollTop') {
  if (still()) { el[side] = to; return }
  const g = gliding.get(el)
  if (g) { g.to = to; return }
  if (!gliding.size) { last = performance.now(); requestAnimationFrame(step) }
  gliding.set(el, { to, pos: el[side], set: el[side], side })
}
export const target = (el: Element) => gliding.get(el)?.to
// One turn of the wheel belongs either to the page or to the row it started over, so a long scroll is never caught by a row on its way.
let owner: Element | undefined, turned = 0
function wheel(e: WheelEvent) {
  if (e.ctrlKey || e.shiftKey || e.defaultPrevented || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return
  // A touchpad already sends a smooth stream of small steps.
  if (Math.abs((e as WheelEvent & { wheelDeltaY: number }).wheelDeltaY) % 120) return
  const same = e.timeStamp - turned < 320
  turned = e.timeStamp
  if (!same) {
    owner = undefined
    const row = (e.target as Element).closest?.('.row')
    if (row) {
      const from = target(row) ?? row.scrollLeft
      if (e.deltaY > 0 ? from < row.scrollWidth - row.clientWidth - 2 : from > 2) owner = row
    }
  }
  if (owner) {
    e.preventDefault()
    glide(owner, Math.max(0, Math.min(owner.scrollWidth - owner.clientWidth, (target(owner) ?? owner.scrollLeft) + e.deltaY * 1.8)), 'scrollLeft')
    return
  }
  if (still()) return
  for (let el = e.target as Element | null; el; el = el.parentElement) {
    const max = el.scrollHeight - el.clientHeight
    if (max < 5 || !/auto|scroll/.test(getComputedStyle(el).overflowY)) continue
    const g = gliding.get(el), from = g ? g.to : el.scrollTop, to = Math.max(0, Math.min(max, from + e.deltaY * 1.2))
    if (to === from && !g) continue
    e.preventDefault()
    glide(el, to)
    return
  }
}
// A row can also be pulled with the mouse. A pull is not a press on the cover under it.
function pull(e: PointerEvent) {
  const row = e.button === 0 && e.pointerType === 'mouse' ? (e.target as Element).closest?.<HTMLElement>('.row') : null
  if (!row || row.scrollWidth <= row.clientWidth) return
  const from = row.scrollLeft, x = e.clientX
  let on = false, past = x, speed = 0, at = e.timeStamp
  const move = (m: PointerEvent) => {
    if (!on && Math.abs(m.clientX - x) < 7) return
    if (!on) { on = true; gliding.delete(row); row.classList.add('drag') }
    if (m.timeStamp > at) speed = speed * 0.6 + ((m.clientX - past) / (m.timeStamp - at)) * 0.4
    past = m.clientX
    at = m.timeStamp
    row.scrollLeft = from - (m.clientX - x)
  }
  const end = (m: PointerEvent) => {
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerup', end)
    window.removeEventListener('pointercancel', end)
    if (!on) return
    row.classList.remove('drag')
    if (m.timeStamp - at < 80 && Math.abs(speed) > 0.2) glide(row, Math.max(0, Math.min(row.scrollWidth - row.clientWidth, row.scrollLeft - speed * 260)), 'scrollLeft')
    const stop = (c: Event) => { c.preventDefault(); c.stopPropagation() }
    window.addEventListener('click', stop, { capture: true, once: true })
    setTimeout(() => window.removeEventListener('click', stop, true), 60)
  }
  window.addEventListener('pointermove', move)
  window.addEventListener('pointerup', end)
  window.addEventListener('pointercancel', end)
}
const leaning = '.cover-art, .scene-poster, .scene-frame, .story-pic, .review-pic, .fan > button'
let leaned: HTMLElement | null = null
function lean(e: PointerEvent) {
  const el = still() ? null : (e.target as Element).closest?.<HTMLElement>(leaning) ?? null
  if (leaned && leaned !== el) { leaned.style.removeProperty('--rx'); leaned.style.removeProperty('--ry') }
  leaned = el
  if (!el) return
  const r = el.getBoundingClientRect()
  el.style.setProperty('--ry', ((e.clientX - r.left) / r.width - 0.5) * 16 + 'deg')
  el.style.setProperty('--rx', (0.5 - (e.clientY - r.top) / r.height) * 12 + 'deg')
}
let current: ViewTransition | undefined
// The browser hides the real page under a transition, so a press ends it at once and goes to what is below.
export function transit(change: () => void) {
  if (!document.startViewTransition) { change(); return Promise.resolve() }
  const t = document.startViewTransition(change)
  current = t
  t.ready.catch(() => {})
  const done = t.finished.catch(() => {}).then(() => { if (current === t) current = undefined })
  return done
}
function press(e: PointerEvent) {
  if (!current || e.button) return
  const t = current
  t.skipTransition()
  void t.finished.catch(() => {}).then(() => requestAnimationFrame(() => (document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('button, summary, a'))?.click()))
}
export function startMotion(root: HTMLElement) {
  // The focus ring is only for those who move with the keyboard.
  window.addEventListener('keydown', (e) => { if (e.key === 'Tab') document.documentElement.classList.add('keys') })
  window.addEventListener('pointerdown', () => document.documentElement.classList.remove('keys'), true)
  window.addEventListener('wheel', wheel, { passive: false })
  window.addEventListener('pointerdown', press, true)
  window.addEventListener('pointerdown', pull)
  window.addEventListener('pointermove', lean, { passive: true })
  // Entrances wait until the element is really on the screen.
  const eye = new IntersectionObserver((list) => {
    for (const e of list) if (e.isIntersecting) { e.target.setAttribute('data-in', ''); eye.unobserve(e.target) }
  }, { rootMargin: '0px 40px' })
  const watch = (el: Element) => { if (el.matches('.rise')) eye.observe(el); el.querySelectorAll('.rise').forEach((x) => eye.observe(x)) }
  new MutationObserver((list) => { for (const m of list) for (const n of m.addedNodes) if (n instanceof Element) watch(n) }).observe(root, { childList: true, subtree: true })
  watch(root)
}
