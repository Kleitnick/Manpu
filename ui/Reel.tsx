import { useEffect, useRef, useState } from 'react'
import type { Card } from '../src/model'
import { local, Poster } from './kit'
import { still } from './motion'

const mod = (a: number, n: number) => ((a % n) + n) % n
const soft = (x: number) => x * x * x * (x * (x * 6 - 15) + 10)
// Covers run past one lit place in the middle. At rest they step by one, a spin speeds them up, and stop brings the wanted one exactly to the place.
export function Reel({ cards, spin, stop, landed, lit, seen, open }: { cards: Card[]; spin: boolean; stop?: string; landed: () => void; lit: boolean; seen: (slug: string) => void; open: (c: Card) => void }) {
  // Short lists are repeated, so there is never a hole in the row.
  const list = cards.length ? Array.from({ length: Math.max(cards.length, 9) }, (_, i) => cards[i % cards.length]) : []
  const box = useRef<HTMLDivElement>(null), slot = useRef<HTMLDivElement>(null), [front, setFront] = useState(0)
  const now = useRef({ spin, stop, landed, list })
  now.current = { spin, stop, landed, list }
  useEffect(() => { if (list[front]) seen(list[front].slug) }, [front, cards])
  useEffect(() => {
    const n = list.length, half = Math.floor(n / 2)
    if (!n) return
    const items = [...box.current!.querySelectorAll<HTMLElement>('.reel-card')]
    let id = 0, last = performance.now(), p = 0, v = 0, shown = -1
    let step: { from: number; at: number } | undefined, rest = last + 2600, end: { from: number; way: number; at: number; time: number } | undefined, over = false
    const frame = (t: number) => {
      id = requestAnimationFrame(frame)
      const dt = Math.min(0.05, (t - last) / 1000), s = now.current
      last = t
      if (end) {
        const x = Math.min(1, (t - end.at) / end.time), before = p
        p = end.from + end.way * (1 - (1 - x) ** 3.4)
        v = dt ? (p - before) / dt : 0
        if (x >= 1 && !over) { over = true; v = 0; s.landed() }
      } else if (s.spin) {
        step = undefined
        v += (11 - v) * (1 - Math.exp(-dt * 2.4))
        p += v * dt
        const aim = s.stop ? s.list.findIndex((c) => c.slug === s.stop) : -1
        if (aim >= 0 && v > 8) {
          const least = (v * 2.9) / 3.4, way = least + mod(-aim - (p + least), n)
          end = { from: p, way, at: t, time: ((way * 3.4) / v) * 1000 }
        }
      } else if (!still()) {
        if (!step && t > rest) step = { from: p, at: t }
        if (step) {
          const x = Math.min(1, (t - step.at) / 1500)
          p = step.from + soft(x)
          if (x >= 1) { p = Math.round(p); step = undefined; rest = t + 2600 }
        }
      }
      const place = slot.current!, w = place.offsetWidth, left = place.offsetLeft
      items.forEach((el, i) => {
        const at = mod(p + i + half, n) - half, far = Math.abs(at)
        el.style.transform = `translate(${left + at * w * 1.07}px, ${Math.min(9, at * at) * w * 0.006}px) rotate(${at * 1.5}deg) scale(${1 - Math.min(0.24, far * 0.06)})`
        el.style.opacity = String(Math.max(0, Math.min(1, 1.1 - far * 0.24, (half - far) * 2)))
        el.style.zIndex = String(20 - Math.round(far * 2))
      })
      const blur = Math.min(7, Math.max(0, v - 1.2) * 0.75)
      box.current!.style.filter = blur > 0.3 ? `blur(${blur.toFixed(1)}px)` : ''
      const nearest = mod(-Math.round(p), n)
      if (nearest !== shown && v < 1.5) setFront((shown = nearest))
    }
    if (still()) {
      // Without motion the result is simply put in its place.
      const wait = setInterval(() => {
        const s = now.current, aim = s.spin && s.stop ? s.list.findIndex((c) => c.slug === s.stop) : -1
        if (aim >= 0 && !over) { over = true; p = -aim; s.landed() }
      }, 200)
      id = requestAnimationFrame(frame)
      return () => { clearInterval(wait); cancelAnimationFrame(id) }
    }
    id = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(id)
  }, [cards])
  return (
    <div className="reel">
      <div className="reel-slot" ref={slot} {...(lit ? { 'data-lit': spin || !list[front] ? '' : local(list[front].image, 'poster'), 'data-tilt': '0' } : {})} />
      <div className="reel-row" ref={box}>{list.map((c, i) => <button key={i} className="reel-card" tabIndex={i === front ? 0 : -1} disabled={spin} title={c.title} aria-label={'Открыть: ' + c.title} onClick={() => open(c)}><Poster card={c} eager large /></button>)}</div>
    </div>
  )
}
