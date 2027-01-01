import { useEffect, useState } from 'react'
import { ExternalLink, ThumbsDown, ThumbsUp } from 'lucide-react'
import type { Comment, Liked, Review, TalkKind, Vote } from '../src/model'
import { Ago, api, Avatar, errorText, Failure, forgetCache, Loader, Poster, Rich, step, units, useApp, useLoad } from './kit'

function Head({ c, children }: { c: Comment | Review; children?: React.ReactNode }) {
  const { go } = useApp()
  const inner = <><Avatar src={c.avatar} name={c.name} /><b>{c.name}</b></>
  return <div className="said-head">{c.userId ? <button onClick={() => go({ page: 'profile', id: c.userId })}>{inner}</button> : <span>{inner}</span>}{children}<Ago at={c.date} /></div>
}
function Likes({ c, kind }: { c: Comment | Review; kind: Liked['kind'] }) {
  const { account, say } = useApp()
  const [now, set] = useState({ likes: c.likes, dislikes: c.dislikes, vote: ('vote' in c && c.vote) || 0 })
  const [busy, setBusy] = useState(false)
  const open = c.source === 'yummy' && account.person && account.person.id !== c.userId
  if (!open) return now.likes + now.dislikes > 0 ? <span className="likes"><ThumbsUp />{now.likes}<ThumbsDown />{now.dislikes}</span> : null
  const press = async (v: 1 | -1) => {
    const vote: Vote = now.vote === v ? 0 : v
    setBusy(true)
    try {
      set({ ...(await api.vote(kind, c, vote)), vote })
      forgetCache('liked')
    } catch (e) {
      say(errorText(e))
    }
    setBusy(false)
  }
  return <span className="likes">
    <button disabled={busy} aria-pressed={now.vote === 1} aria-label="Нравится" title="Нравится" onClick={() => press(1)}><ThumbsUp />{now.likes}</button>
    <button disabled={busy} aria-pressed={now.vote === -1} aria-label="Не нравится" title="Не нравится" onClick={() => press(-1)}><ThumbsDown />{now.dislikes}</button>
  </span>
}
function Place({ c }: { c: Comment | Review }) {
  const { go } = useApp()
  const article = 'article' in c ? c.article : undefined
  if (c.anime) return <button className="place" onClick={() => go({ page: 'title', card: c.anime! })}><Poster card={c.anime} /><b>{c.anime.title}</b></button>
  if (article && !article.id) return <span className="place"><b>{article.title}</b></span>
  return article ? <button className="place" onClick={() => go({ page: 'article', id: article.id })}><b>{article.title}</b></button> : null
}
const opinions = { positive: 'Понравилось', negative: 'Не понравилось', neutral: 'Нейтрально' }
function Said({ c, i, kind, where, who = true }: { c: Comment | Review; i: number; kind: Liked['kind']; where?: boolean; who?: boolean }) {
  const r = c as Review, replies = 'replies' in c ? c.replies : 0
  return (
    <article className={'said rise ' + (r.opinion ?? '')} style={step(i % 20)}>
      {where && <div className="said-where"><Place c={c} />{!who && <>{r.score && <span className="score">{r.score}</span>}<Ago at={c.date} /></>}</div>}
      {who && <Head c={c}>{r.score && <span className="score">{r.score}</span>}{r.opinion && <span className="opinion">{opinions[r.opinion]}</span>}</Head>}
      <div className="bubble"><Rich blocks={c.blocks} short /></div>
      <div className="said-foot"><Likes c={c} kind={kind} />{replies > 0 && units(replies, 'ответ', 'ответа', 'ответов')}{r.link && <button className="link" onClick={() => api.openLink(r.link)}><ExternalLink />Открыть на Shikimori</button>}</div>
    </article>
  )
}
export function PersonReviews({ id }: { id: number }) {
  const { data, error, reload } = useLoad('person-reviews/' + id, () => api.personReviews(id), 120000)
  if (error) return <Failure text={error} retry={reload} />
  if (!data) return <Loader text="Загружаем рецензии" />
  return data.length ? <div className="talk">{data.map((r, i) => <Said key={r.id} c={r} i={i} kind="review" where who={false} />)}</div> : <p className="note">Рецензий пока нет.</p>
}
export function MyLikes() {
  const { data } = useLoad('liked', api.liked, 1000)
  if (!data) return <Loader text="Открываем лайки" />
  return <>
    <p className="dim">Здесь лайки, которые вы ставите в «Манпу». Прежние лайки сайт списком не отдаёт.</p>
    {data.length ? <div className="talk">{data.map((l, i) => <Said key={l.item.id} c={l.item} i={i} kind={l.kind} where />)}</div> : <p className="note">Поставьте лайк комментарию или рецензии, и они появятся здесь.</p>}
  </>
}

export function Comments({ kind, id, best }: { kind: TalkKind; id: number; best?: boolean }) {
  const [list, set] = useState<Comment[]>(), [page, setPage] = useState(0), [more, setMore] = useState(false), [error, setError] = useState(''), [turn, again] = useState(0)
  useEffect(() => {
    let on = true
    setError('')
    api.talk(kind, id, page, best).then((r) => {
      if (!on) return
      set((old) => [...new Map([...(page ? old ?? [] : []), ...r.items].map((c) => [c.id, c])).values()])
      setMore(r.more)
    }, (e) => on && setError(errorText(e)))
    return () => { on = false }
  }, [kind, id, page, best, turn])
  if (error && !list) return <Failure text={error} retry={() => again((n) => n + 1)} />
  if (!list) return <Loader text="Загружаем комментарии" />
  if (!list.length) return <p className="note">Комментариев пока нет.</p>
  return (
    <div className="talk">
      {list.map((c, i) => (
        <Said key={c.id} c={c} i={i} kind="comment" where={kind === 'user'} who={kind !== 'user'} />
      ))}
      {more && <button className="btn" onClick={() => setPage((n) => n + 1)}>Показать ещё</button>}
    </div>
  )
}
export function Reviews({ source, id }: { source: 'yummy' | 'shikimori'; id: number }) {
  const { data, error, reload } = useLoad('reviews/' + source + id, () => api.reviews(source, id), 600000)
  if (error) return <Failure text={error} retry={reload} />
  if (!data) return <Loader text="Загружаем отзывы" />
  if (!data.items.length) return <p className="note">Отзывов пока нет.</p>
  return (
    <div className="talk">
      {data.items.map((r, i) => (
        <Said key={r.id} c={r} i={i} kind="review" />
      ))}
    </div>
  )
}
export function Talk({ id, shikimori }: { id?: number; shikimori?: number }) {
  const tabs = [id && 'Отзывы Yummy', shikimori && 'Отзывы Shikimori', id && 'Комментарии Yummy', shikimori && 'Комментарии Shikimori'].filter(Boolean) as string[]
  const [tab, set] = useState(tabs[0])
  if (!tabs.length) return null
  return (
    <section>
      <div className="head"><h2>Что говорят зрители</h2></div>
      <div className="tabs" role="group" aria-label="Источник">{tabs.map((t) => <button key={t} aria-pressed={t === tab} onClick={() => set(t)}>{t}</button>)}</div>
      {tab === 'Отзывы Yummy' ? <Reviews source="yummy" id={id!} /> : tab === 'Отзывы Shikimori' ? <Reviews source="shikimori" id={shikimori!} /> :
        tab === 'Комментарии Yummy' ? <Comments key="y" kind="anime" id={id!} /> : <Comments key="s" kind="shiki-anime" id={shikimori!} />}
    </section>
  )
}
