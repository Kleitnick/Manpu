import { useEffect, useRef, useState } from 'react'
import { Bookmark, Play, Trash2, X } from 'lucide-react'
import type { Card, Filters } from '../src/model'
import { Light } from './Glow'
import { RecapShelf } from './Recap'
import { hyphens, morph, api, clock, Cover, Done, plural, errorText, Failure, Poster, units, sameDay, Skeleton, step, time, useApp, useLoad, useNow } from './kit'

type Pick = { genre: string; year: string; kind: string; status: string; sort: string }
const empty: Pick = { genre: '', year: '', kind: '', status: '', sort: 'views' }
let kept = { pick: empty, items: [] as Card[], more: true }
const kinds = { tv: 'Сериал', movie: 'Фильм', ova: 'OVA', ona: 'ONA', special: 'Спешл', shortfilm: 'Короткометражка', shorttv: 'Короткий сериал' }
const statuses = { ongoing: 'Выходит', released: 'Вышел', announcement: 'Анонс' }
const sorts: Record<string, [string, NonNullable<Filters['sort']>, boolean]> = { views: ['Популярные', 'views', false], top: ['По рейтингу', 'top', true], id: ['Недавно добавленные', 'id', false], year: ['Сначала новые', 'year', false], title: ['По названию', 'title', true] }
const years: Record<string, [string, number, number]> = Object.fromEntries([
  ...Array.from({ length: 8 }, (_, i) => new Date().getFullYear() - i).map((y) => [String(y), [String(y), y, y]]),
  ...[2010, 2000, 1990, 1980].map((y) => [y + 's', [y + '-е', y, y + 9]]),
])
export function Catalog() {
  const genres = useLoad('genres', api.genres, 3600000)
  const [pick, setPick] = useState(kept.pick), [items, setItems] = useState(kept.items), [more, setMore] = useState(kept.more), [error, setError] = useState(''), [busy, setBusy] = useState(false)
  const end = useRef<HTMLDivElement>(null), run = useRef(0)
  kept = { pick, items, more }
  const load = async (p: Pick, old: Card[]) => {
    const id = ++run.current
    setBusy(true)
    setError('')
    const [, sort, sortForward] = sorts[p.sort], y = years[p.year]
    try {
      const r = await api.catalog({ sort, sortForward, limit: 60, offset: old.length, ...(p.genre ? { genres: [Number(p.genre)] } : {}), ...(p.kind ? { types: [p.kind as 'tv'] } : {}), ...(p.status ? { status: [p.status as 'ongoing'] } : {}), ...(y ? { fromYear: y[1], toYear: y[2] } : {}) })
      if (id !== run.current) return
      setItems([...new Map([...old, ...r.items].map((c) => [c.slug, c])).values()])
      setMore(r.more)
    } catch (e) {
      if (id === run.current) setError(errorText(e))
    }
    if (id === run.current) setBusy(false)
  }
  useEffect(() => { if (!items.length) void load(pick, []); return () => { run.current++ } }, [])
  useEffect(() => {
    const o = new IntersectionObserver(([e]) => { if (e.isIntersecting && more && !busy && !error && items.length) void load(pick, items) }, { rootMargin: '900px' })
    if (end.current) o.observe(end.current)
    return () => o.disconnect()
  })
  const change = (patch: Partial<Pick>) => {
    const next = { ...pick, ...patch }
    setPick(next)
    setItems([])
    void load(next, [])
  }
  const fields: [keyof Pick, string, [string, string][]][] = [
    ['genre', 'Жанр', (genres.data ?? []).map((g) => [String(g.id), g.title])], ['year', 'Год', Object.entries(years).map(([k, v]) => [k, v[0]])],
    ['kind', 'Тип', Object.entries(kinds)], ['status', 'Статус', Object.entries(statuses)],
  ]
  const active = fields.filter(([k]) => pick[k])
  return (
    <div className="page">
      <div className="head big"><h1>Каталог</h1></div>
      <div className="filters">
        {fields.map(([k, label, list]) => <select key={k} aria-label={label} value={pick[k]} onChange={(e) => change({ [k]: e.target.value })}><option value="">{label}</option>{list.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>)}
        <select aria-label="Сортировка" className="right" value={pick.sort} onChange={(e) => change({ sort: e.target.value })}>{Object.entries(sorts).map(([k, v]) => <option key={k} value={k}>{v[0]}</option>)}</select>
      </div>
      {active.length > 0 && <div className="chips">{active.map(([k, label, list]) => <button key={k} aria-label={'Снять: ' + label} onClick={() => change({ [k]: '' })}>{list.find((x) => x[0] === pick[k])?.[1]}<X /></button>)}<button className="link" onClick={() => change({ ...empty, sort: pick.sort })}>Сбросить</button></div>}
      <div className="grid">{items.map((c, i) => <Cover key={c.slug} card={c} i={i % 60} />)}{busy && <Skeleton n={items.length ? 6 : 18} />}</div>
      {!busy && !error && !items.length && <p className="note">С такими фильтрами ничего нет.</p>}
      {error && <Failure text={error} retry={() => load(pick, items)} />}
      <div ref={end} />
    </div>
  )
}
export function Schedule() {
  const { go, entries } = useApp()
  const { data, error, reload } = useLoad('schedule', api.schedule, 600000)
  const now = useNow(60000)
  const days = Array.from({ length: 7 }, (_, i) => { const d = new Date(now); d.setDate(d.getDate() + i - 2); return d })
  const shows = (data ?? []).flatMap((s) => [
    ...(s.episodes.prevDate ? [{ card: s as Card, at: s.episodes.prevDate, n: s.episodes.aired, out: true }] : []),
    ...(s.episodes.nextDate && s.episodes.nextDate !== s.episodes.prevDate ? [{ card: s as Card, at: s.episodes.nextDate, n: s.episodes.aired + 1, out: s.episodes.nextDate * 1000 < now }] : []),
  ]).sort((a, b) => a.at - b.at)
  const today = shows.filter((s) => sameDay(s.at * 1000, now)), left = today.filter((s) => !s.out)
  return (
    <div className="page">
      <Light cards={(left.length ? left : [...today].reverse()).map((s) => s.card)} title="Программа" kicker={!data ? 'загружаем расписание' : (left.length || today.length) + ' ' + (left.length ? plural(left.length, 'серия', 'серии', 'серий') + ' ещё ' + plural(left.length, 'выйдет', 'выйдут', 'выйдут') : plural(today.length, 'серия', 'серии', 'серий') + ' ' + plural(today.length, 'вышла', 'вышли', 'вышло')) + ' сегодня'}>
        <p>{left[0] ? <>ближайшая в {clock(left[0].at)}<br />{left[0].card.title}</> : 'время показано ваше'}</p>
      </Light>
      {error && <Failure text={error} retry={reload} />}
      {data && <div className="week">{days.map((day, i) => (
        <section key={+day} className={i === 2 ? 'today' : ''}>
          <h2><small>{i === 2 ? 'Сегодня' : day.toLocaleDateString('ru', { weekday: 'long' })}</small>{day.getDate()}</h2>
          {shows.filter((s) => sameDay(s.at * 1000, +day)).map((s, n) => (
            <button key={s.card.slug + s.at} className={'show rise' + (s.out ? ' out' : '')} style={step(n)} onClick={() => go({ page: 'title', card: s.card })}>
              {i === 2 && <Poster card={s.card} />}
              <span><time>{clock(s.at)}{entries.some((e) => e.favorite && e.card.slug === s.card.slug) && <Bookmark fill="currentColor" aria-label="На полке" />}</time><b>{hyphens(s.card.title)}</b>{s.n > 0 && <small>Серия {s.n}</small>}</span>
            </button>
          ))}
        </section>
      ))}</div>}
    </div>
  )
}
export function Shelf() {
  const { entries, play, setEntries, go, live, seen } = useApp()
  const rows = Object.values(seen), watched = rows.reduce((n, r) => n + r.episodes.length, 0), whole = rows.filter((r) => r.total && r.episodes.length >= r.total).length
  const history = entries.filter((e) => e.progress), favorites = entries.filter((e) => e.favorite)
  return (
    <div className="page">
      {watched > 0 ? (
        <Light cards={[...history, ...favorites.filter((f) => !f.progress)].map((e) => e.card)} title="Полка" kicker={watched + ' ' + plural(watched, 'серия', 'серии', 'серий') + ' посмотрено'}>
          <p>{units(rows.length, 'аниме начато', 'аниме начато', 'аниме начато')}{whole > 0 && <><br />{whole} досмотрено целиком</>}</p>
        </Light>
      ) : <div className="head big"><h1>Полка</h1></div>}
      <section>
        <div className="head"><h2>Избранное</h2><span className="dim">{favorites.length || ''}</span></div>
        {favorites.length ? <div className="grid">{favorites.map((e, i) => <Cover key={e.card.slug} card={e.card} i={i} band={live.feed?.newVideos.some((v) => v.slug === e.card.slug) ? 'Новая серия' : undefined} />)}</div> :
          <p className="note">Здесь будут аниме, которые вы сохраните кнопкой «На полку». <button className="link" onClick={() => go({ page: 'catalog' })}>Открыть каталог</button></p>}
      </section>
      <RecapShelf />
      <section>
        <div className="head"><h2>История</h2></div>
        {history.length ? <div className="history">{history.map((e, i) => (
          <div key={e.card.slug} className="rise" style={step(i)}>
            <button className="resume" onClick={() => play(e.card)}><Poster card={e.card} /><span><b>{e.card.title}</b><small>Серия {e.progress!.episode} · {time(e.progress!.position)}{e.progress!.voice && ' · ' + e.progress!.voice}</small><Done slug={e.card.slug} text /></span><Play fill="currentColor" /></button>
            <button className="icon" aria-label={'Убрать из истории: ' + e.card.title} title="Убрать из истории" onClick={() => api.forget(e.card.slug).then((list) => morph(() => setEntries(list)))}><Trash2 /></button>
          </div>
        ))}</div> : <p className="note">Начатые серии появятся здесь.</p>}
      </section>
    </div>
  )
}
