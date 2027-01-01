import { createContext, useCallback, useContext, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { ChevronLeft, ChevronRight, Ghost, ImageOff, RefreshCw } from 'lucide-react'
import type { Account, API, Block, Card, Comic, Config, Entry, Feed, NewsPage, NewsSource, RoomView, Screenshot, Seen, ShelfComic, Social } from '../src/model'
import type { Prefs } from './prefs'
import { glide, still, target, transit } from './motion'

declare global {
  interface Window {
    yummy: API
    manpuMac?: boolean
    manpuBack?: () => boolean
    mobile?: { page(chapter: string, n: number): string; video(id: number): string | undefined }
  }
}
export const api = window.yummy
export const mobile = window.mobile
if (window.manpuMac) document.documentElement.classList.add('mac')
export type Route =
  | { page: 'home' | 'news' | 'schedule' | 'catalog' | 'manga' | 'omikuji' | 'shelf' | 'friends' | 'taste' }
  | { page: 'settings'; part?: 'privacy' | 'places' }
  | { page: 'friend'; id: string }
  | { page: 'title'; card: Card }
  | { page: 'comic'; card: Comic }
  | { page: 'recap'; month: string }
  | { page: 'read'; card: Comic; chapter: string }
  | { page: 'article'; id: string }
  | { page: 'profile'; id?: number }
  | { page: 'watch'; card: Card; videoId?: number; together?: boolean }
export type Live = { feed?: Feed; news?: NewsPage; at: number; fresh: Set<number>; error: boolean }
export type AppState = {
  prefs: Prefs
  setPrefs: (p: Prefs) => void
  cfg: Config
  entries: Entry[]
  account: Account
  live: Live
  seen: Seen
  setSeen: (s: Seen) => void
  comics: ShelfComic[]
  setComics: (c: ShelfComic[]) => void
  social: Social
  setSocial: (s: Social) => void
  room?: RoomView
  setAccount: (a: Account) => void
  setConfig: (c: Config) => void
  setEntries: (e: Entry[]) => void
  go: (r: Route, from?: HTMLElement | null) => void
  back: () => void
  play: (card: Card, videoId?: number, together?: boolean) => void
  toggle: (card: Card) => void
  say: (text: string) => void
  said?: string
}
export const AppContext = createContext<AppState>(null!)
export const useApp = () => useContext(AppContext)

const slow = (e: unknown) => /due to timeout|net::ERR|fetch failed/i.test(String(e))
// Rows glide to their new places instead of jumping.
export function morph(change: () => void) {
  if (still()) return change()
  const root = document.documentElement
  root.classList.add('morph')
  void transit(() => flushSync(change)).then(() => root.classList.remove('morph'))
}
export const errorText = (e: unknown) => slow(e) ? 'Сайт не ответил вовремя' : String(e).split('Error: ').at(-1) || 'Произошла ошибка.'
export function units(n: number, one: string, few: string, many: string) {
  const k = n % 10
  return n.toLocaleString('ru') + ' ' + (n % 100 >= 11 && n % 100 <= 14 ? many : k === 1 ? one : k >= 2 && k <= 4 ? few : many)
}
export const plural = (n: number, one: string, few: string, many: string) => units(n, one, few, many).split(' ').at(-1)!
export const episodesText = (n: number) => units(n, 'серия', 'серии', 'серий')
export function time(n: number) {
  const s = Math.floor(Math.max(0, n)), pad = (v: number) => String(v).padStart(2, '0')
  return (s >= 3600 ? Math.floor(s / 3600) + ':' : '') + pad(Math.floor(s / 60) % 60) + ':' + pad(s % 60)
}
export const clock = (unix: number) => new Date(unix * 1000).toLocaleTimeString('ru', { hour: '2-digit', minute: '2-digit' })
export const sameDay = (a: number, b: number) => new Date(a).toDateString() === new Date(b).toDateString()
export const dayText = (unix: number) => {
  const d = new Date(unix * 1000)
  return d.toLocaleDateString('ru', { day: 'numeric', month: 'long', ...(d.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}) })
}
// Lets long Russian words break between syllables in narrow columns.
const vowels = 'аеёиоуыэюя', others = 'бвгджзйклмнпрстфхцчшщьъ'
const seam = new RegExp(`([${vowels}][${others}]?)(?=[бвгджзклмнпрстфхцчшщ][${vowels}])`, 'gi')
export const hyphens = (s: string) => s.replace(/[а-яё]{10,}/gi, (w) => w.slice(0, 2) + w.slice(2, -2).replace(seam, '$1\u00AD') + w.slice(-2))
export const sourceNames: Record<NewsSource, string> = { yummy: 'YummyAnime', shikimori: 'Shikimori', kg: 'КГ-Портал', animag: 'АниМаг' }
export const step = (i: number) => ({ '--i': Math.min(i, 8) }) as CSSProperties

export function useNow(every = 15000) {
  const [now, set] = useState(Date.now)
  useEffect(() => {
    const id = setInterval(() => set(Date.now()), every)
    return () => clearInterval(id)
  }, [every])
  return now
}
// Numbers run up to their value once.
export function Count({ n }: { n: number }) {
  const [shown, set] = useState(still() ? n : 0)
  const from = useRef(shown)
  useEffect(() => {
    const start = performance.now(), a = from.current
    let id = 0
    const tick = (t: number) => {
      const k = Math.min(1, (t - start) / 900), v = Math.round(a + (n - a) * (1 - (1 - k) ** 4))
      from.current = v
      set(v)
      if (k < 1) id = requestAnimationFrame(tick)
    }
    id = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(id)
  }, [n])
  return <>{shown.toLocaleString('ru')}</>
}
export function Ago({ at }: { at: number }) {
  const s = Math.max(0, Math.floor(useNow() / 1000 - at))
  const text = s < 60 ? 'только что' : s < 3600 ? Math.floor(s / 60) + ' мин назад' : s < 86400 ? Math.floor(s / 3600) + ' ч назад' : dayText(at)
  return <time dateTime={new Date(at * 1000).toISOString()} title={new Date(at * 1000).toLocaleString('ru')}>{text}</time>
}

// What the front page showed last time stands on the screen at once and is renewed behind it.
const front = ['popular', 'films', 'latest-reviews', 'schedule', 'comic-news', 'genres', 'feed', 'news', 'taste']
const cache = new Map<string, { value: unknown; at: number }>(front.flatMap((k) => { try { const v = localStorage.getItem('front/' + k); return v ? [[k, { value: JSON.parse(v), at: 0 }]] : [] } catch { return [] } }))
export const lastKnown = <T,>(key: string) => cache.get(key)?.value as T | undefined
export function keepFront(key: string, value: unknown) {
  if (!front.includes(key)) return
  const save = () => { try { localStorage.setItem('front/' + key, JSON.stringify(value)) } catch { localStorage.removeItem('front/' + key) } }
  requestIdleCallback(save, { timeout: 4000 })
}
export const forgetCache = (prefix: string) => {
  for (const k of cache.keys()) if (k.startsWith(prefix)) cache.delete(k)
}
export function useLoad<T>(key: string | undefined, load: () => Promise<T>, age = 120000, ready = true) {
  const [state, set] = useState<{ key?: string; error: string }>({ error: '' })
  const [version, bump] = useState(0)
  const job = useRef(load)
  job.current = load
  const tries = useRef({ key, n: 0 })
  if (tries.current.key !== key) tries.current = { key, n: 0 }
  useEffect(() => {
    if (!key || !ready) return
    const hit = cache.get(key)
    if (hit && Date.now() - hit.at < age) return
    let on = true, again: ReturnType<typeof setTimeout> | undefined
    set({ key, error: '' })
    job.current().then(
      (value) => {
        cache.set(key, { value, at: Date.now() })
        keepFront(key, value)
        if (on) set({ key, error: '' })
      },
      (e) => {
        if (!on) return
        set({ key, error: errorText(e) })
        // A slow site often answers a moment later.
        if (slow(e) && tries.current.n++ < 3) again = setTimeout(() => bump((n) => n + 1), 4000)
      },
    )
    return () => {
      on = false
      clearTimeout(again)
    }
  }, [key, version, age, ready])
  const data = key ? (cache.get(key)?.value as T | undefined) : undefined
  const reload = useCallback(() => {
    if (key) cache.delete(key)
    bump((n) => n + 1)
  }, [key])
  return { data, error: state.key === key && data === undefined ? state.error : '', reload }
}

export const local = (src: string, scheme: string) => mobile ? src.replace(/^(poster|frame|pic):/, 'https:').replace(/\?l$/, '') : src.replace(/^https:/, scheme + ':')
export function Pic({ src, kind = 'pic', title = '', className = '', eager }: { src?: string; kind?: 'pic' | 'poster' | 'frame'; title?: string; className?: string; eager?: boolean }) {
  const [state, set] = useState<{ src?: string; as: 'wait' | 'ok' | 'bad' }>({ src, as: 'wait' })
  const as = state.src === src ? state.as : 'wait'
  // One lost answer must not leave a person without a face for the whole evening.
  const tries = useRef({ src, n: 0 })
  if (tries.current.src !== src) tries.current = { src, n: 0 }
  useEffect(() => {
    if (as !== 'bad' || tries.current.n >= 6) return
    const id = setTimeout(() => { tries.current.n++; set({ src, as: 'wait' }) }, [1500, 4000, 10000, 20000, 40000, 60000][tries.current.n])
    return () => clearTimeout(id)
  }, [as, src])
  if (!src || as === 'bad') return <span className={'nopic ' + className}>{title ? <span>{title}</span> : <ImageOff />}</span>
  return (
    <img className={className + (as === 'ok' ? ' in' : '')} src={local(src, kind)} alt="" draggable={false} loading={eager ? 'eager' : 'lazy'}
      onLoad={() => set({ src, as: 'ok' })} onError={() => set({ src, as: 'bad' })} />
  )
}
export const Poster = ({ card, eager, large }: { card: Card; eager?: boolean; large?: boolean }) => <Pic kind="poster" src={card.image && large && !card.image.startsWith('pic:') ? card.image + '?l' : card.image} title={card.title} eager={eager} />
// Things below the first screen ask the site a little later, so the first screen gets the whole line.
export function useCalm(ms: number) {
  const [on, set] = useState(() => performance.now() > ms)
  useEffect(() => { if (on) return; const id = setTimeout(() => set(true), Math.max(0, ms - performance.now())); return () => clearTimeout(id) }, [])
  return on
}
export function Avatar({ src, name }: { src: string; name: string }) {
  const ghost = !src && /^Призрак \d{3}$/.test(name)
  // People without a picture still differ from each other: every name has its own quiet tone.
  const tone = [...name].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 360, 7)
  return <span className="avatar" style={{ '--tone': tone } as CSSProperties}><span className="nopic">{ghost ? <Ghost /> : name[0]}</span>{src && <Pic src={src} title={name[0]} eager />}</span>
}
// Later frames can give the story away, so only the first three episodes are used.
export const earlyFrame = (list?: Screenshot[], seed = 3) => {
  const early = (list ?? []).filter((s) => Number(s.episode) <= 3)
  return early.length ? early[seed % early.length] : undefined
}

export function Cover({ card, i = 0, band, note }: { card: Card; i?: number; band?: string; note?: string }) {
  const { go, entries } = useApp()
  const p = entries.find((e) => e.card.slug === card.slug)?.progress
  return (
    <button className="cover rise" style={step(i)} onClick={(e) => go({ page: 'title', card }, e.currentTarget.querySelector<HTMLElement>('.cover-art'))}>
      <span className="cover-art">
        <Poster card={card} />
        {(band || p) && <span className="band">{band || 'Серия ' + p!.episode}</span>}
        <Done slug={card.slug} />
      </span>
      <span className="caption">{card.title}</span>
      {(note || card.year || card.rating) && <span className="dim">{note || [card.rating && Number(card.rating).toFixed(1), card.year, card.kind?.replace('Полнометражный фильм', 'Фильм')].filter(Boolean).join(' · ')}</span>}
    </button>
  )
}
// How much of a title is watched.
export function Done({ slug, total = 0, text }: { slug: string; total?: number; text?: boolean }) {
  const row = useApp().seen[slug], n = row?.episodes.length ?? 0, all = Math.max(total, row?.total ?? 0)
  if (!n) return null
  const part = all ? Math.min(1, n / all) : 0
  return <span className="done">{text && <span>{all && n >= all ? 'Просмотрено целиком' : 'Посмотрено ' + (all ? n + ' из ' + all : episodesText(n))}</span>}{all > 0 && <i><b style={{ transform: `scaleX(${part})` }} /></i>}</span>
}
export function Row({ children, label }: { children: ReactNode; label: string }) {
  const ref = useRef<HTMLDivElement>(null)
  const [edge, set] = useState({ l: false, r: true })
  const move = (d: number) => {
    const e = ref.current!, [a, b] = e.children as unknown as HTMLElement[], one = a && b ? b.offsetLeft - a.offsetLeft : e.clientWidth
    // Whole covers only, so the row never stops in the middle of one.
    const at = Math.round((target(e) ?? e.scrollLeft) / one) + d * Math.max(1, Math.floor((e.clientWidth * 0.9) / one))
    glide(e, Math.max(0, Math.min(e.scrollWidth - e.clientWidth, at * one)), 'scrollLeft')
  }
  const measure = () => {
    const e = ref.current
    if (e) set({ l: e.scrollLeft > 8, r: e.scrollLeft + e.clientWidth < e.scrollWidth - 8 })
  }
  useEffect(measure, [children])
  return (
    <div className="row-wrap">
      <div className="row" ref={ref} onScroll={measure} role="group" aria-label={label}>{children}</div>
      {edge.l && <button className="row-go l" aria-label="Назад" onClick={() => move(-1)}><ChevronLeft /></button>}
      {edge.r && <button className="row-go r" aria-label="Дальше" onClick={() => move(1)}><ChevronRight /></button>}
    </div>
  )
}
export function Skeleton({ n = 6, kind = 'cover' }: { n?: number; kind?: 'cover' | 'line' }) {
  return <>{Array.from({ length: n }, (_, i) => <span key={i} className={'bone ' + kind} style={step(i)} aria-hidden="true" />)}</>
}
export const Loader = ({ text }: { text: string }) => <p className="loader" role="status"><span className="spin"><Mark /></span>{text}</p>
export const Failure = ({ text, retry }: { text: string; retry?: () => void }) => (
  <div className="note" role="alert">
    <Sign kind="sweat" />
    <p>{text}</p>
    {retry && <button className="btn" onClick={retry}><RefreshCw />Повторить</button>}
  </div>
)
export function Rich({ blocks, short }: { blocks: Block[]; short?: boolean }) {
  const [open, setOpen] = useState(false)
  const size = blocks.reduce((n, b) => n + (b.t === 'img' ? 300 : b.s.length), 0)
  const cut = short && size > 700 && !open
  return (
    <div className="rich">
      <div className={cut ? 'cut' : ''}>
        {blocks.map((b, i) =>
          b.t === 'img' ? <Pic key={i} src={b.s} /> :
          b.t === 'h' ? <h3 key={i}>{b.s}</h3> :
          b.t === 'q' ? <blockquote key={i}>{b.s}</blockquote> :
          b.t === 'li' ? <p key={i} className="li">{b.s}</p> :
          b.t === 'spoiler' ? <details key={i} className="spoiler"><summary>Спойлер</summary>{b.s}</details> :
          <p key={i}>{b.s}</p>)}
      </div>
      {cut && <button className="link" onClick={() => setOpen(true)}>Читать полностью</button>}
    </div>
  )
}
// Manpu are the small signs that comics use for feelings. Each one has a single meaning in the app.
export function Mark({ awake }: { awake?: number }) {
  return (
    <svg className="mark" key={awake} viewBox="0 0 48 48" aria-hidden="true">
      <path d="M19 5c0 9-5 14-14 14" /><path d="M29 5c0 9 5 14 14 14" /><path d="M43 29c-9 0-14 5-14 14" /><path d="M5 29c9 0 14 5 14 14" />
    </svg>
  )
}
const signs = {
  sweat: 'M24 5c7 11 12 18 12 25a12 12 0 0 1-24 0c0-7 5-14 12-25z',
  spark: 'M24 3l5 16 16 5-16 5-5 16-5-16-16-5 16-5z',
  sleep: 'M7 8h16L8 25h17M27 24h14L28 40h15',
}
export const Sign = ({ kind }: { kind: keyof typeof signs }) => <svg className={'sign ' + kind} viewBox="0 0 48 48" aria-hidden="true"><path d={signs[kind]} /></svg>
