import { useEffect, useRef, useState } from 'react'
import { Glow, Scene } from './Glow'
import { Reel } from './Reel'
import { Bookmark, BookmarkCheck, Play, RotateCw } from 'lucide-react'
import type { Card, Detail, Filters, VideoMatrix } from '../src/model'
import { api, episodesText, errorText, Failure, Poster, units, useApp, useLoad } from './kit'

const lengths: { name: string; hint: string; filters: Filters }[] = [
  { name: 'На один фильм', hint: 'полнометражные', filters: { types: ['movie'], status: ['released'], minRating: 7.3 } },
  { name: 'На пару вечеров', hint: 'до 13 серий', filters: { types: ['tv', 'ona'], status: ['released'], epFrom: 6, epTo: 13, minRating: 7.3 } },
  { name: 'Надолго', hint: 'от 24 серий', filters: { types: ['tv'], status: ['released'], epFrom: 24, minRating: 7.3 } },
]
// The grade is not a prophecy: it is the viewers' rating written the way shrine slips write luck.
const luck = (rating: number) =>
  rating >= 8.8 ? ['大吉', 'Большая удача'] : rating >= 8.3 ? ['中吉', 'Средняя удача'] : rating >= 7.8 ? ['小吉', 'Малая удача'] : ['吉', 'Удача']
type Slip = { card: Card; detail: Detail; matrix: VideoMatrix }
type Phase = 'rest' | 'shake' | 'paper'
const read = (): Card[] => {
  try {
    const v = JSON.parse(localStorage.getItem('tied') || '[]')
    return Array.isArray(v) ? v.slice(0, 12) : []
  } catch {
    return []
  }
}

export function Omikuji() {
  const { entries, play, toggle, go, say } = useApp()
  const genres = useLoad('genres', api.genres, 3600000)
  const [length, setLength] = useState(1), [genre, setGenre] = useState(0), [phase, set] = useState<Phase>('rest'), [slip, setSlip] = useState<Slip>(), [next, setNext] = useState<Slip>(), [round, setRound] = useState(0), [front, setFront] = useState(''), [sign, setSign] = useState(''), [error, setError] = useState(''), [tied, setTied] = useState(read)
  const seen = useRef(new Set<string>()), alive = useRef(true)
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
  useEffect(() => { try { localStorage.setItem('tied', JSON.stringify(tied)) } catch {} }, [tied])
  const busy = phase === 'shake', table = useRef<HTMLDivElement>(null)
  // What runs past is exactly what can come up: the covers are chosen by the same time and genre.
  const poolKey = 'fate/' + length + '/' + genre + '/' + round
  const pool = useLoad(poolKey, () => api.catalog({ ...lengths[length].filters, ...(genre ? { genres: [genre] } : {}), sort: 'random', limit: 16 }).then((r) => r.items.filter((c) => c.image)), 600000)
  async function find(): Promise<Slip> {
    const fresh = (pool.data ?? []).filter((c) => !seen.current.has(c.slug) && !entries.some((e) => e.progress && e.card.slug === c.slug)).sort(() => Math.random() - 0.5)
    for (const card of fresh.slice(0, 6)) {
      seen.current.add(card.slug)
      const [detail, matrix] = await Promise.all([api.detail(card.slug), api.videos(card.slug)])
      if (matrix.length) return { card, detail, matrix }
    }
    throw Error('По такому выбору ничего нового не нашлось. Смените жанр или время.')
  }
  async function draw() {
    if (busy || !pool.data) return
    setError('')
    setNext(undefined)
    if (slip) setTied((t) => [slip.card, ...t.filter((c) => c.slug !== slip.card.slug)].slice(0, 12))
    setSlip(undefined)
    // A new row for a new try.
    if (slip) return setRound((n) => n + 1), setAgain(true)
    set('shake')
    try {
      const found = await find()
      if (alive.current) setNext(found)
    } catch (e) {
      if (!alive.current) return
      setError(errorText(e))
      set('rest')
      setRound((n) => n + 1)
    }
  }
  const [again, setAgain] = useState(false)
  useEffect(() => {
    if (!again || !pool.data) return
    setAgain(false)
    void draw()
  }, [again, pool.data])
  const change = () => { if (slip) setRound((n) => n + 1); setSlip(undefined); setNext(undefined); set('rest'); setError('') }
  const d = slip?.detail, episodes = Number(d?.episodes) || slip?.matrix[0].players[0].episodes.length || 0
  const one = Math.max(0, ...(slip?.matrix.flatMap((v) => v.players.map((p) => p.episodes[0]?.duration || 0)) ?? []))
  const hours = Math.round((one * episodes) / 360) / 10
  const grade = luck(Number(slip?.card.rating) || 0), favorite = !!slip && entries.some((e) => e.favorite && e.card.slug === slip.card.slug)
  const line = d?.description?.match(/^.{30,170}?[.!?…](?=\s|$)/s)?.[0] ?? (d?.description ? d.description.slice(0, 150).replace(/\s+\S*$/, '') + '…' : '')
  return (
    <div className={'fate ' + phase}>
      <Glow scene={table} sign={slip ? sign : busy ? 'spin' : poolKey + front} wild={busy} />
      <header>
        <p>{busy ? 'крутим ленту' : slip ? grade[1].toLowerCase() : 'омикудзи на сегодня'}</p>
        {tied.length > 0 && <div className="fate-past"><span>раньше выпадало</span>{tied.slice(0, 6).map((c) => <button key={c.slug} title={c.title} aria-label={'Раньше выпадало: ' + c.title} onClick={() => go({ page: 'title', card: c })}><Poster card={c} /></button>)}</div>}
      </header>
      <div className={'table' + (slip ? ' won' : '')} ref={table}>
        {pool.data && pool.data.length > 0 && <Reel key={poolKey} cards={pool.data} spin={busy} stop={next?.card.slug} landed={() => { setSlip(next); set('paper') }} lit={!slip} seen={setFront} open={(card) => go({ page: 'title', card })} />}
        {slip && <Scene card={slip.card} shots={slip.detail.screenshots ?? []} shikimori={slip.detail.shikimori} open={() => go({ page: 'title', card: slip.card })} onSign={setSign} />}
      </div>
      <footer aria-live="polite">
        {slip ? <>
          <div className="fate-title" key={slip.card.slug}><h1 data-size={slip.card.title.length > 46 ? 's' : slip.card.title.length > 24 ? 'm' : 'l'}>{slip.card.title}</h1><p>{line}</p></div>
          <div className="fate-side" key={slip.card.slug + 1}>
            <p>{[episodes > 1 && episodesText(episodes), hours >= 1 ? 'около ' + hours.toLocaleString('ru') + ' ч' : one ? Math.round(one / 60) + ' мин' : ''].filter(Boolean).join(', ')}<br />{d?.genres?.slice(0, 3).join(', ').toLowerCase()}<br />{units(slip.matrix.length, 'озвучка', 'озвучки', 'озвучек')}</p>
            <div className="buttons">
              <button className="btn" disabled={busy} onClick={() => draw()}><RotateCw />Ещё раз</button>
              <button className="btn" aria-pressed={favorite} onClick={() => { toggle(slip.card); say(favorite ? 'Убрано с полки' : 'Теперь на полке') }}>{favorite ? <BookmarkCheck /> : <Bookmark />}{favorite ? 'На полке' : 'На полку'}</button>
              <button className="btn main" onClick={() => play(slip.card)}><Play fill="currentColor" />Смотреть</button>
            </div>
          </div>
        </> : <>
          <div className="fate-pick" role="group" aria-label="Сколько времени есть">{lengths.map((l, i) => <button key={l.name} aria-pressed={i === length} disabled={busy} onClick={() => { change(); setLength(i) }}>{l.name.toLowerCase()}<small>{l.hint}</small></button>)}</div>
          <div className="fate-do">
            <select className="btn" aria-label="Жанр" value={genre} disabled={busy} onChange={(e) => { change(); setGenre(Number(e.target.value)) }}><option value={0}>Любой жанр</option>{genres.data?.map((g) => <option key={g.id} value={g.id}>{g.title}</option>)}</select>
            <button className="btn main" disabled={busy || again || !pool.data?.length} onClick={() => draw()}>{busy || again ? 'Крутим' : 'Испытать удачу'}</button>
          </div>
        </>}
        {error ? <p className="note" role="alert">{error}</p> : pool.error ? <Failure text={pool.error} retry={pool.reload} /> : pool.data?.length === 0 && <p className="note">С таким жанром ничего нет. Выберите другой.</p>}
      </footer>
    </div>
  )
}
