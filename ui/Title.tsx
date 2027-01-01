import { useMemo, useState } from 'react'
import { Scene } from './Glow'
import { ArrowLeft, BookOpen, Bookmark, BookmarkCheck, Check, CheckCheck, ChevronDown, ChevronUp, Play, Users } from 'lucide-react'
import { listNames, type Card, type Detail, type ListId, type VideoMatrix } from '../src/model'
import { api, Done, episodesText, errorText, Failure, Loader, Pic, Poster, step, time, useApp, useLoad } from './kit'
import { Talk } from './Talk'
import { Watchers } from './Friends'

// Only services from the CIS are shown here.
const ratingNames: Record<string, string> = { average: 'YummyAnime', shikimori_rating: 'Shikimori', kp_rating: 'Кинопоиск', worldart_rating: 'World Art', anidub_rating: 'AniDUB' }
const kinds = { voice: '', dub: 'дубляж', subtitles: 'субтитры' }

function MyList({ id }: { id: number }) {
  const { account, say } = useApp()
  const { data, reload } = useLoad(account.person ? 'state/' + id : undefined, () => api.listState(id), 30000)
  const [busy, set] = useState(false)
  if (!account.person) return null
  return (
    <select className="btn" aria-label="Список в аккаунте" disabled={busy} value={data ?? ''} onChange={async (e) => {
      set(true)
      try {
        const next = e.target.value === '' ? null : (Number(e.target.value) as ListId)
        await api.setListState(id, next)
        say(next === null ? 'Убрано из списков аккаунта' : 'В аккаунте: ' + listNames[next])
      } catch (err) {
        say(errorText(err))
      }
      set(false)
      reload()
    }}>
      <option value="">Не в списке</option>
      {Object.entries(listNames).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
    </select>
  )
}
function Videos({ card, matrix }: { card: Detail; matrix: VideoMatrix }) {
  const { cfg, entries, play, seen, setSeen, say } = useApp()
  const [marking, setMarking] = useState(false)
  const watched = new Set(seen[card.slug]?.episodes)
  const progress = entries.find((e) => e.card.slug === card.slug)?.progress
  const rank = (name: string) => (cfg.playerOrder.indexOf(name) + 1 || 99)
  const [pick, set] = useState<{ voice?: string; player?: string }>({ voice: progress?.voiceKey, player: progress?.player })
  const [all, showAll] = useState(false), [limit, setLimit] = useState(60)
  const voice = matrix.find((v) => v.key === pick.voice) ?? [...matrix].sort((a, b) => Math.min(...a.players.map((p) => rank(p.name))) - Math.min(...b.players.map((p) => rank(p.name))))[0]
  const players = [...voice.players].sort((a, b) => rank(a.name) - rank(b.name))
  const player = players.find((p) => p.name === pick.player) ?? players[0]
  const total = Math.max(Number(card.episodes) || 0, player.episodes.length)
  const mark = (episodes: string[], on: boolean) => api.markSeen(card.slug, episodes, on, total).then(setSeen, (e) => say(errorText(e)))
  const numbers = player.episodes.map((e) => e.number), whole = numbers.every((n) => watched.has(n))
  const shown = all ? matrix : [voice, ...matrix.filter((v) => v !== voice)].slice(0, 6)
  return (
    <section className="videos">
      <div>
        <div className="head"><h2>Озвучка и плеер</h2></div>
        {shown.map((v) => (
          <div key={v.key} className={'voice' + (v === voice ? ' on' : '')}>
            <span>{v.name}{kinds[v.kind] && <small>{kinds[v.kind]}</small>}</span>
            <div>{[...v.players].sort((a, b) => rank(a.name) - rank(b.name)).map((p) => (
              <button key={p.name} aria-pressed={v === voice && p === player} title={p.name + ' · ' + episodesText(p.episodes.length)} onClick={() => set({ voice: v.key, player: p.name })}>{p.name}<small>{p.episodes.length}</small></button>
            ))}</div>
          </div>
        ))}
        {matrix.length > 6 && <button className="link" onClick={() => showAll(!all)}>{all ? 'Свернуть' : 'Все варианты · ' + matrix.length}{all ? <ChevronUp /> : <ChevronDown />}</button>}
      </div>
      <div>
        <div className="head"><h2>Серии</h2><span className="dim">{voice.name} · {player.name}</span></div>
        <div className="eps-head"><Done slug={card.slug} total={total} text />
          <button className="link" aria-pressed={marking} onClick={() => setMarking(!marking)}><CheckCheck />{marking ? 'Готово' : 'Отметить просмотренные'}</button>
          {marking && <button className="link rise" onClick={() => mark(numbers, !whole)}>{whole ? 'Снять все отметки' : 'Отметить все'}</button>}
        </div>
        <div className={'eps' + (marking ? ' marking' : '')}>{player.episodes.slice(0, limit).map((e, i) => (
          <button key={e.videoId} className={'rise' + (progress?.episode === e.number ? ' on' : '') + (watched.has(e.number) ? ' seen' : '')} style={step(i)} aria-pressed={marking ? watched.has(e.number) : undefined} aria-label={'Серия ' + e.number + (watched.has(e.number) ? ', просмотрена' : '')}
            title={[watched.has(e.number) && 'Просмотрена', e.duration && time(e.duration)].filter(Boolean).join(' · ')} onClick={() => (marking ? mark([e.number], !watched.has(e.number)) : play(card, e.videoId))}>{e.number}{watched.has(e.number) && <Check />}</button>
        ))}</div>
        {player.episodes.length > limit && <button className="link" onClick={() => setLimit(9999)}>Все {episodesText(player.episodes.length)}<ChevronDown /></button>}
      </div>
    </section>
  )
}
export function Title({ card }: { card: Card }) {
  const { back, play, toggle, entries, go } = useApp()
  const { data: d, error, reload } = useLoad<Detail>('detail/' + card.slug, () => api.detail(card.slug), 600000)
  const videos = useLoad('videos/' + card.slug, () => api.videos(card.slug), 600000)
  const comic = useLoad(d?.shikimori ? 'comic-of/' + d.shikimori : undefined, () => api.comicOf(d!.shikimori!), 86400000)
  const [open, setOpen] = useState(false)
  const entry = entries.find((e) => e.card.slug === card.slug), p = entry?.progress
  const frames = useMemo(() => (d?.screenshots ?? []).filter((s) => Number(s.episode) <= 3).slice(0, 8), [d])
  const full = d ?? card
  const ratings = Object.entries(ratingNames).filter(([k]) => d?.ratings?.[k])
  return (
    <div className="title">
      <div className="spread">
        <Scene card={full.image ? full : card} shots={d && (d.screenshots ?? [])} shikimori={d?.shikimori} className="title-scene" />
        <button className="link" onClick={back}><ArrowLeft />Назад</button>
        <div className="spread-row">
          <div className="spread-text">
            <h1 data-size={card.title.length > 60 ? 's' : card.title.length > 28 ? 'm' : 'l'}>{card.title}</h1>
            {d?.alt && <p className="dim">{d.alt}</p>}
            <p className="facts">{[d?.year, d?.kind, d?.status, d?.episodes && episodesText(Number(d.episodes) || 0), d?.studios?.[0]].filter(Boolean).join(' · ')}</p>
            <div className="ratings">{ratings.map(([k, name]) => <span key={k}><b>{d!.ratings![k].toFixed(1)}</b>{name}</span>)}</div>
            <div className="buttons">
              {window.mobile && videos.data?.length === 0 ? <button className="btn main" onClick={() => api.openLink('https://yummyani.me/catalog/item/' + full.slug)}>На YummyAnime</button> :
              <button className="btn main" disabled={videos.data?.length === 0} onClick={() => play(full)}><Play fill="currentColor" />{p ? 'Продолжить серию ' + p.episode : 'Смотреть'}</button>}
              {!window.mobile && <button className="btn" disabled={videos.data?.length === 0} onClick={() => play(full, undefined, true)}><Users />Вместе</button>}
              <button className="btn" aria-pressed={!!entry?.favorite} onClick={() => toggle(full)}>{entry?.favorite ? <BookmarkCheck /> : <Bookmark />}{entry?.favorite ? 'На полке' : 'На полку'}</button>
              {comic.data && <button className="btn rise" data-in="" onClick={() => go({ page: 'comic', card: comic.data! })}><BookOpen />Манга</button>}
              {d?.id && <MyList id={d.id} />}
            </div>
          </div>
        </div>
      </div>
      <div className="page">
        {error && <Failure text={error} retry={reload} />}
        <Watchers card={full} />
        {!!d?.genres?.length && <p className="genres">{d.genres.map((g) => <span key={g}>{g}</span>)}</p>}
        {d?.description && <div className="about"><p className={open ? '' : 'clamp'}>{d.description}</p>{d.description.length > 320 && <button className="link" onClick={() => setOpen(!open)}>{open ? 'Свернуть' : 'Читать полностью'}</button>}</div>}
        {videos.data?.length ? <Videos key={card.slug} card={full} matrix={videos.data} /> : videos.error ? <Failure text={videos.error} retry={videos.reload} /> : videos.data ? <p className="note">Серии ещё не добавили.</p> : <Loader text="Ищем серии и озвучки" />}
        {frames.length > 2 && <section><div className="head"><h2>Кадры</h2><span className="dim">Из первых серий, без спойлеров</span></div><div className="frames">{frames.map((f) => <Pic key={f.id} kind="frame" src={f.small || f.full} />)}</div></section>}
        {(d?.viewingOrder?.length ?? 0) > 1 && (
          <section><div className="head"><h2>Порядок просмотра</h2></div>
            <ol className="order">{d!.viewingOrder!.map((r, i) => (
              <li key={r.slug + i} aria-current={r.slug === card.slug ? 'step' : undefined}>
                <button disabled={r.slug === card.slug} onClick={() => go({ page: 'title', card: r })}><Poster card={r} /><span><small>{[r.year, r.kind].filter(Boolean).join(' · ')}</small>{r.title}</span></button>
              </li>
            ))}</ol>
          </section>
        )}
        {d && <Talk id={d.id} shikimori={d.shikimori} />}
      </div>
    </div>
  )
}
