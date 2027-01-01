import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight, Copy, Download, X } from 'lucide-react'
import type { Recap as Data } from '../src/model'
import { api, errorText, Failure, local, Loader, Poster, step, units, useApp, useLoad } from './kit'
import { big, inWords, like, long, say } from '../src/words'
import { months, type Spot } from './months'
import { SceneView } from './scenes'
import { still } from './motion'

const SLIDE = 8000
const key = (d = new Date()) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0')
const last = () => { const d = new Date(); return key(new Date(d.getFullYear(), d.getMonth() - 1, 15)) }
const indexOf = (month: string) => Number(month.slice(5)) - 1
const episodesWord = (n: number) => say(n, 'серия', 'серии', 'серий', true)
const partNames = { night: ['ночной зритель', 'чаще всего после полуночи'], morning: ['ранняя птица', 'чаще всего по утрам'], day: ['дневной зритель', 'чаще всего днём'], evening: ['вечерний зритель', 'чаще всего по вечерам'] }

// The card on the front page during the first days of a month, and the shelf of all twelve.
export function RecapCall() {
  const { go } = useApp(), now = new Date(), months12 = useLoad('recap-months', api.recapMonths, 60000), month = last()
  if (now.getDate() > 10 || !months12.data?.[month]) return null
  const m = months[indexOf(month)]
  return <section><button className="recap-call rise" data-in="" style={{ '--ink': m.ink, '--font': `'${m.font}'`, fontStyle: m.italic ? 'italic' : undefined } as CSSProperties} onClick={() => go({ page: 'recap', month })}><Still month={indexOf(month)} wide /><span><small>итоги месяца готовы</small><b style={{ fontWeight: m.weight, fontSize: 52 * m.size + 'px' }}>{m.name}</b></span><i>Смотреть<ChevronRight /></i></button></section>
}
export function RecapShelf() {
  const { go } = useApp(), { data } = useLoad('recap-months', api.recapMonths, 60000), year = new Date().getFullYear(), now = key()
  return (
    <section>
      <div className="head"><h2>Итоги месяца</h2><span className="dim">у каждого месяца своё оформление</span></div>
      <div className="recaps">{months.map((m, i) => {
        // The newest such month: this year's, or last year's when this year has not come to it yet.
        const own = [year, year - 1].map((y) => y + '-' + String(i + 1).padStart(2, '0')), month = own.find((k) => data?.[k]) ?? own[own[0] <= now ? 0 : 1], n = data?.[month]
        return <button key={m.name} className="rise" style={{ ...step(i), '--ink': m.ink, fontFamily: `'${m.font}'`, fontWeight: m.weight, fontStyle: m.italic ? 'italic' : undefined } as CSSProperties} onClick={() => go({ page: 'recap', month })}><Still month={i} /><span><b style={{ fontSize: 30 * m.size + 'px' }}>{m.name}</b><small>{n ? units(n, 'серия', 'серии', 'серий') : 'посмотреть оформление'}</small></span></button>
      })}</div>
    </section>
  )
}
// Small quiet pictures are drawn one after another by a single drawing board, so twelve cards cost as much as one.
let board: Promise<unknown> = Promise.resolve()
function Still({ month, wide }: { month: number; wide?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    let on = true
    board = board.then(() => new Promise((next) => setTimeout(() => {
      if (!on || !ref.current) return next(0)
      const to = ref.current, c = document.createElement('canvas')
      c.width = to.width; c.height = to.height
      const v = new SceneView(c, month)
      v.draw(month === 7 ? 17.4 : 14)
      to.getContext('2d')!.drawImage(c, 0, 0)
      to.classList.add('in')
      v.free()
      next(0)
    }, 30)))
    return () => { on = false }
  }, [month])
  return <canvas ref={ref} width={wide ? 1400 : 520} height={wide ? 420 : 340} aria-hidden="true" />
}

type Slide = { name: string; hero?: number; quiet?: boolean; body: ReactNode }
export function RecapPage({ month }: { month: string }) {
  const { back, account, say: tell } = useApp(), i = indexOf(month), m = months[i], { data, error, reload } = useLoad('recap/' + month, () => api.recap(month), 60000)
  const [at, setAt] = useState(0), [hold, setHold] = useState(false), area = useRef<HTMLDivElement>(null), film = useRef<HTMLCanvasElement>(null), spots = useRef<HTMLDivElement>(null), lines = useRef<SVGSVGElement>(null)
  const cards = useMemo(() => (data?.titles ?? []).filter((t) => t.card.image).slice(0, 7), [data])
  const slides = useMemo<Slide[]>(() => (data ? tellStory(data, m, account.person?.nickname) : []), [data, m, account.person?.nickname])
  const lastSlide = at === slides.length, slide = slides[at], now = useRef({ slide, lastSlide, hold }), born = useRef(0)
  now.current = { slide, lastSlide, hold }
  const move = (d: number) => setAt((x) => Math.max(0, Math.min(slides.length, x + d)))
  useEffect(() => {
    if (!slides.length || lastSlide || hold) return
    const id = setTimeout(() => move(1), SLIDE)
    return () => clearTimeout(id)
  }, [at, slides.length, hold, lastSlide])
  useEffect(() => {
    const keys = (e: KeyboardEvent) => { if (e.key === 'Escape') back(); else if (e.key === 'ArrowRight' || e.code === 'Space') { e.preventDefault(); move(1) } else if (e.key === 'ArrowLeft') move(-1) }
    window.addEventListener('keydown', keys)
    return () => window.removeEventListener('keydown', keys)
  })
  // The picture behind, and covers that live by the rules of their month.
  useEffect(() => {
    const c = film.current!, v = new SceneView(c, i), quiet = still()
    let id = 0, fine = 0.9, slow = 0, before = performance.now(), mx = 0, my = 0, tx = 0, ty = 0
    const began = (born.current = performance.now()), here = new Map<HTMLElement, Spot>()
    const point = (e: PointerEvent) => { tx = e.clientX / innerWidth - 0.5; ty = 0.5 - e.clientY / innerHeight }
    window.addEventListener('pointermove', point)
    const frame = (t: number) => {
      id = quiet ? 0 : requestAnimationFrame(frame)
      const dt = Math.min(0.1, (t - before) / 1000), s = (t - began) / 1000
      before = t
      // Heavy scenes give up sharpness before they give up smoothness.
      slow = dt > 0.026 ? slow + 1 : Math.max(0, slow - 0.4)
      if (slow > 14 && fine > 0.4) { fine -= 0.14; slow = 0 }
      const w = Math.round(innerWidth * fine), h = Math.round(innerHeight * fine)
      if (c.width !== w || c.height !== h) { c.width = w; c.height = h }
      mx += (tx - mx) * Math.min(1, dt * 3); my += (ty - my) * Math.min(1, dt * 3)
      v.draw(s + 12, quiet ? 1 : Math.min(1, s / 2.6), 0, mx, my)
      const unit = Math.min(innerWidth, innerHeight) / 100, wide = innerWidth / 100 / unit, list = [...(spots.current?.children ?? [])] as HTMLElement[], { slide, lastSlide } = now.current, pull = 1 - Math.exp(-dt * 4.2)
      list.forEach((el, k) => {
        const want: Spot = { ...m.place(k, list.length, s, wide) }
        if (slide?.hero === k) { const right = m.at[2] !== 'center'; want.x = right ? wide * 50 - 34 : 0; want.y = right ? -2 : -15; want.s = right ? 2.3 : 2; if (i === 2) { want.x = 20 - wide * 50; want.y = -2; want.s = 1.75 } want.r = wave(s) * 1.6; want.z = 5; want.o = 1 }
        else if (slide?.hero !== undefined || slide?.quiet || lastSlide) { want.o = 0; want.s *= 0.8 }
        const p = here.get(el) ?? { ...want, o: 0, s: want.s * 0.7 }
        for (const q of ['x', 'y', 's', 'r'] as const) p[q] += (want[q] - p[q]) * (Math.abs(want.x - p.x) > 90 && !slide?.hero ? 1 : pull)
        p.o = (p.o ?? 0) + ((want.o ?? 1) - (p.o ?? 0)) * pull
        here.set(el, p)
        el.classList.toggle('hero', slide?.hero === k)
        el.style.transform = `translate(${(p.x * unit).toFixed(1)}px, ${(p.y * unit).toFixed(1)}px) rotate(${p.r.toFixed(2)}deg) scale(${p.s.toFixed(3)})`
        el.style.opacity = p.o.toFixed(3)
        el.style.zIndex = String(want.z ?? 1)
        el.style.visibility = p.o < 0.01 ? 'hidden' : ''
      })
      // Strings, wires and lines of a constellation tie the covers together.
      if (lines.current) lines.current.innerHTML = tie(i, list.map((el) => here.get(el)!), unit)
      if (area.current) area.current.style.setProperty('--u', unit + 'px')
    }
    if (quiet) { const id = setInterval(() => frame(performance.now()), 400); frame(performance.now()); return () => { clearInterval(id); window.removeEventListener('pointermove', point); v.free() } }
    id = requestAnimationFrame(frame)
    return () => { cancelAnimationFrame(id); window.removeEventListener('pointermove', point); v.free() }
  }, [i])
  const [x, y, align, width] = m.at, low = y < 0 || (align === 'center' && i !== 2 && slide?.hero !== undefined)
  return (
    <div className={'recap m' + (i + 1) + ' ' + m.shape} ref={area} style={{ '--ink': m.ink, '--soft-ink': m.soft, '--mark': m.accent, '--font': `'${m.font}'`, '--weight': m.weight, '--size': m.size, '--track': m.track + 'em', '--lead': m.lead, '--slant': m.italic ? 'italic' : 'normal' } as CSSProperties}
      onPointerDown={() => setHold(true)} onPointerUp={() => setHold(false)} onPointerCancel={() => setHold(false)}>
      <canvas ref={film} aria-hidden="true" />
      <div className="recap-shade" style={{ background: m.shade }} />
      <svg ref={lines} className="recap-tie" aria-hidden="true" />
      <div className="recap-covers" ref={spots} aria-hidden="true">{cards.map((t) => <span key={t.card.slug}><i><Poster card={t.card} eager large /></i></span>)}</div>
      <header>
        <div className="recap-steps">{[...slides, 0].map((_, k) => <button key={k} aria-label={'Часть ' + (k + 1)} className={k < at ? 'past' : k === at ? 'on' + (hold || lastSlide ? ' hold' : '') : ''} onClick={() => setAt(k)}><i /></button>)}</div>
        <button className="icon" aria-label="Закрыть" title="Закрыть (Esc)" onClick={back}><X /></button>
      </header>
      {error ? <div className="recap-wait"><Failure text={error} retry={reload} /></div> : !data ? <div className="recap-wait"><Loader text="Вспоминаем ваш месяц" /></div> : lastSlide ? <Gift data={data} index={i} nick={account.person?.nickname} tell={tell} /> : (
        <article key={at} className={'recap-words ' + align + (low ? ' low' : '')} style={{ left: x + '%', width: (low ? Math.max(width, 62) : width) + '%', ...(low ? { bottom: (y < 0 ? -y : 7) + '%' } : { top: y + '%' }) }} aria-live="polite">{slide.body}</article>
      )}
      {data && at > 0 && <button className="recap-go l" aria-label="Назад" onClick={() => move(-1)}><ChevronLeft /></button>}
      {data && !lastSlide && <button className="recap-go r" aria-label="Дальше" onClick={() => move(1)}><ChevronRight /></button>}
    </div>
  )
}
const wave = Math.sin
function tie(i: number, p: Spot[], u: number) {
  const cx = innerWidth / 2, cy = innerHeight / 2, ok = p.filter((s) => s && (s.o ?? 1) > 0.05), at = (s: Spot, dy = 0) => [cx + s.x * u, cy + (s.y + dy) * u]
  if (i === 0) return ok.map((s) => { const [x, y] = at(s, -10 * s.s); return `<path d="M${x - 20 * s.s} ${y + 4}Q${x} ${y - 40} ${x} -10M${x + 20 * s.s} ${y + 4}Q${x} ${y - 40} ${x} -10" stroke="#ffcf9a" stroke-opacity="${(s.o ?? 1) * 0.75}" stroke-width="2"/>` }).join('')
  if (i === 6 || i === 11) {
    const list = [...ok].sort((a, b) => a.x - b.x), o = Math.min(1, ...list.map((s) => s.o ?? 1))
    if (list.length < 2) return ''
    if (i === 6) return `<path d="M${list.map((s) => at(s).join(' ')).join('L')}" stroke="#dcd2ff" stroke-opacity="${o * 0.5}" stroke-width="1.2"/>`
    return `<path d="M-10 ${cy - 46 * u}Q${cx} ${cy + 6 * u - 20 * u} ${innerWidth + 10} ${cy - 46 * u}" stroke="#123" stroke-opacity="${o * 0.9}" stroke-width="2.5"/>`
  }
  return ''
}
// What is told, in the order it is told.
function tellStory(d: Data, m: (typeof months)[number], nick?: string): Slide[] {
  const first = d.titles[0], others = d.titles.length - 1, out: Slide[] = []
  out.push({ name: 'month', body: <><h1>{m.name}</h1><p>{m.line}</p>{d.sample ? <small>в этом месяце вы ещё ничего не смотрели, поэтому здесь вся ваша библиотека</small> : nick && <small>{nick}</small>}</> })
  if (d.episodes) out.push({ name: 'time', body: <><small>вы смотрели аниме</small><h1 className={long(d.minutes).length > 12 ? 'm' : ''}>{big(long(d.minutes))}</h1><p>{episodesWord(d.episodes)}{d.titles.length > 1 ? ', ' + say(d.titles.length, 'история', 'истории', 'историй', true) : ''}. Это {like(d.minutes)}</p>{d.came > d.episodes * 0.3 && !d.sample && <small>вместе с тем, что пришло из вашего аккаунта</small>}</> })
  if (first) out.push({ name: 'hero', hero: 0, body: <><small>{d.sample ? 'больше всего' : 'главное аниме ' + m.of}</small><h1 className={first.card.title.length > 34 ? 'xs' : first.card.title.length > 18 ? 's' : ''}>{first.card.title}</h1><p>{big(episodesWord(first.episodes))}{first.done ? ', и вы дошли до конца' : ''}</p></> })
  if (others > 1) out.push({ name: 'rest', body: <><small>а ещё рядом были</small><h1 className="list">{d.titles.slice(1, 5).map((t, k) => <span key={t.card.slug} style={{ '--k': k } as CSSProperties}>{t.card.title.length > 30 ? t.card.title.slice(0, 30).replace(/[\s:—-]+\S*$/, '') + '…' : t.card.title}</span>)}</h1>{others > 4 && <p>и ещё {inWords(others - 4, true)}</p>}</> })
  if (d.genres.length) out.push({ name: 'genres', quiet: true, body: <><small>ваше настроение</small><ul className="recap-mood">{d.genres.map((g, k) => <li key={g.name} style={{ '--part': g.share / d.genres[0].share, '--k': k } as CSSProperties}><span>{g.name.toLowerCase()}</span><i><b /></i></li>)}</ul></> })
  if (d.part && d.bestDay) out.push({ name: 'days', quiet: true, body: <><small>{partNames[d.part][1]}</small><h1 className="s">Вы {partNames[d.part][0]}</h1><div className="recap-days">{d.days.slice(0, new Date(Number(d.month.slice(0, 4)), Number(d.month.slice(5)), 0).getDate()).map((n, k) => <i key={k} title={k + 1 + ' ' + m.of + (n ? ': ' + n : '')} style={{ '--n': n ? 0.35 + (0.65 * n) / Math.max(...d.days) : 0, '--k': k } as CSSProperties} />)}</div>{!d.sample && <p>Самый долгий день был {d.bestDay.day} {m.of}: {episodesWord(d.bestDay.episodes)}</p>}</> })
  if (d.voice || d.chapters) out.push({ name: 'more', body: <>{d.voice && <><small>голос месяца</small><h1 className="s">{d.voice}</h1></>}{d.chapters > 0 && <p>И {say(d.chapters, 'глава', 'главы', 'глав', true)} манги{d.comic ? ', чаще всего «' + d.comic + '»' : ''}</p>}</> })
  return out
}
// The last part: one picture to keep or to send.
function Gift({ data, index, nick, tell }: { data: Data; index: number; nick?: string; tell: (t: string) => void }) {
  const ref = useRef<HTMLCanvasElement>(null), [ready, set] = useState(false), m = months[index]
  useEffect(() => { let on = true; void drawGift(ref.current!, data, index, nick).then(() => on && set(true), () => {}); return () => { on = false } }, [data, index])
  const png = () => new Promise<Blob>((ok, no) => ref.current!.toBlob((b) => (b ? ok(b) : no(Error('Картинка не получилась'))), 'image/png'))
  const copy = async () => { try { const b = new Uint8Array(await (await png()).arrayBuffer()); let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768)); await api.copyPicture('data:image/png;base64,' + btoa(s)); tell('Картинка скопирована, вставьте её в чат') } catch (e) { tell(errorText(e)) } }
  const save = async () => { try { if (await api.savePicture(await (await png()).arrayBuffer(), 'Манпу, ' + m.name.toLowerCase() + ' ' + data.month.slice(0, 4))) tell('Картинка сохранена') } catch (e) { tell(errorText(e)) } }
  return (
    <div className="recap-gift" onPointerDown={(e) => e.stopPropagation()}>
      <canvas ref={ref} width={1080} height={1350} className={ready ? 'in' : ''} aria-label="Картинка с итогами" />
      <div><h1 className="s">Покажите друзьям</h1><p>Эта картинка остаётся у вас. Никуда не отправится, пока вы сами её не отдадите.</p>
        <div className="buttons"><button className="btn main" disabled={!ready} onClick={copy}><Copy />Скопировать</button><button className="btn" disabled={!ready} onClick={save}><Download />Сохранить</button></div></div>
    </div>
  )
}
const load = (src: string) => new Promise<HTMLImageElement | undefined>((ok) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => ok(i); i.onerror = () => ok(undefined); i.src = src })
async function drawGift(c: HTMLCanvasElement, d: Data, index: number, nick?: string) {
  const m = months[index], W = c.width, H = c.height, x = c.getContext('2d')!, gl = document.createElement('canvas')
  gl.width = W; gl.height = H
  const v = new SceneView(gl, index)
  v.draw(index === 7 ? 17.4 : 15)
  const list = d.titles.filter((t) => t.card.image).slice(0, 5), pictures = await Promise.all(list.map((t) => load(local(t.card.image, 'poster') + (t.card.image.startsWith('pic:') ? '' : '?l'))))
  const face = (size: number) => `${m.italic ? 'italic ' : ''}${m.weight} ${size}px '${m.font}'`
  await Promise.all([document.fonts.load(face(60), m.name + 'Aa1'), document.fonts.load('400 30px Onest', 'Манпу')])
  x.drawImage(gl, 0, 0)
  v.free()
  const light = index === 2 || index === 3, top = m.poster[0] * H, center = m.poster[1] === 'center'
  // Covers stand as a fan, the main one in front.
  const row = [3, 1, 0, 2, 4].filter((k) => pictures[k]), cw = list.length > 1 ? 262 : 380, ch = cw * 1.4, ring = index === 2, small = ring ? 0.6 : 1, cy = ring ? H * 0.86 : top > H * 0.5 ? H * 0.335 : top > H * 0.3 ? H * 0.2 : H * 0.69
  const order = [...row].sort((a, b) => b - a)
  for (const k of order) {
    const p = row.indexOf(k) - (row.length - 1) / 2, s = (k === 0 ? 1.24 : 1 - Math.abs(p) * 0.07) * small, a = (p * 5 * Math.PI) / 180
    x.save()
    x.translate(W / 2 + p * Math.min(190, 760 / Math.max(1, row.length - 1)) * small, cy + Math.abs(p) * 20 * small)
    x.rotate(a); x.scale(s, s)
    const shape = () => { x.beginPath(); if (m.shape === 'circle') x.arc(0, 0, cw * 0.62, 0, 7); else x.roundRect(-cw / 2, -ch / 2, cw, ch, m.shape === 'tape' ? 6 : 24) }
    x.shadowColor = light ? 'rgb(40 20 40 / 45%)' : 'rgb(0 0 0 / 65%)'; x.shadowBlur = 46; x.shadowOffsetY = 18
    x.fillStyle = m.accent
    shape(); x.fill(); x.shadowColor = 'transparent'; shape(); x.clip()
    const i = pictures[k]!, f = Math.max(cw * 1.26 / i.width, ch / i.height)
    x.drawImage(i, (-i.width * f) / 2, (-i.height * f) / 2, i.width * f, i.height * f)
    x.restore()
  }
  const left = center ? W / 2 : 84, wrap = (text: string, width: number) => { const out: string[] = []; let line = ''; for (const w of text.split(' ')) { const next = line ? line + ' ' + w : w; if (x.measureText(next).width > width && line) { out.push(line); line = w } else line = next } return [...out, line] }
  const facts = [episodesWord(d.episodes), d.titles.length > 1 ? say(d.titles.length, 'история', 'истории', 'историй', true) : ''].filter(Boolean)
  const mood = d.genres[0] ? 'Настроение: ' + d.genres.slice(0, 2).map((z) => z.name.toLowerCase()).join(' и ') : ''
  let y = 0, dry = true
  const words = (text: string, size: number, colour: string, font = face(size), lead = 1.12, space = m.track) => { x.font = font; x.letterSpacing = space * size + 'px'; x.fillStyle = colour; for (const l of wrap(text, ring ? 600 : W - 168)) { y += size * lead; if (!dry) x.fillText(l, left, y) } }
  const tell = () => {
    words(m.name + ' ' + d.month.slice(0, 4), 104 * m.size * (ring ? 0.86 : 1), m.ink, undefined, m.lead)
    y += 22
    words(big(long(d.minutes)) + ' аниме', 52 * m.size * (ring ? 0.9 : 1), m.accent, undefined, 1.2)
    y += 16
    for (const line of [big(facts.join(', ')), mood, d.titles[0] ? 'Главное аниме: ' + d.titles[0].card.title : '']) if (line) words(line, 32, m.soft, '400 32px Onest', 1.35, -0.015)
  }
  // First the words are only measured: a long name must not push the last line over the edge.
  tell()
  const start = ring ? H * 0.47 - y / 2 : Math.min(top + 20, H - 150 - y)
  // A soft shade under the words, so they are read over any sky.
  const g = x.createLinearGradient(0, top - 190, 0, Math.min(H, top + 560)), shade = light ? '255 240 238' : '8 6 20'
  g.addColorStop(0, `rgb(${shade} / 0%)`); g.addColorStop(0.35, `rgb(${shade} / 62%)`); g.addColorStop(1, `rgb(${shade} / ${top > H * 0.5 ? 82 : 0}%)`)
  x.fillStyle = g; if (!ring) x.fillRect(0, Math.max(0, top - 190), W, H)
  x.textAlign = center ? 'center' : 'left'; x.textBaseline = 'alphabetic'
  y = start
  dry = false
  tell()
  x.font = '500 30px Onest'; x.letterSpacing = '-0.6px'; x.fillStyle = m.ink; x.textAlign = 'left'
  x.fillText((nick ? nick + ' · ' : '') + 'манпу', 84, H - 62)
}
