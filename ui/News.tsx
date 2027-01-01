import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ExternalLink } from 'lucide-react'
import type { News as Item, NewsSource } from '../src/model'
import { Ago, api, Cover, errorText, Failure, local, Loader, Pic, Rich, Skeleton, sourceNames, step, units, useApp, useLoad } from './kit'
import { Comments } from './Talk'
import { Glow } from './Glow'

export function News() {
  const { live, go } = useApp()
  const [source, set] = useState<NewsSource>(), [older, setOlder] = useState<Item[]>([]), [page, setPage] = useState(0), [state, setState] = useState<'idle' | 'busy' | 'end'>('idle'), [error, setError] = useState('')
  const all = [...new Map([...(live.news?.items ?? []), ...older].map((n) => [n.id, n])).values()]
  const list = all.filter((n) => !source || n.source === source).sort((a, b) => b.date - a.date)
  const more = async () => {
    setState('busy')
    setError('')
    try {
      const r = await api.news(page + 1)
      setOlder((o) => [...o, ...r.items])
      setPage(page + 1)
      setState(r.more ? 'idle' : 'end')
    } catch (e) {
      setError(errorText(e))
      setState('idle')
    }
  }
  const top = list.find((n) => n.image), picture = useRef<HTMLSpanElement>(null)
  const open = (n: Item) => (n.full ? go({ page: 'article', id: n.id }) : void api.openLink(n.link))
  return (
    <div className="page">
      {top ? (
        <button className="light story" onClick={() => open(top)}>
          <Glow scene={picture} sign={top.id} />
          <span className="story-set" ref={picture}><span className="story-pic" data-lit={local(top.image, 'pic')} data-tilt="-2.4"><Pic key={top.id} src={top.image} eager /></span></span>
          <span className="light-kicker">главное сейчас</span>
          <span className="light-side" key={top.id}><b data-size={top.title.length > 70 ? 's' : 'm'}>{top.title}</b><span>{sourceNames[top.source]}, <Ago at={top.date} /></span></span>
        </button>
      ) : <div className="head big"><h1>Новости</h1></div>}
      <div className="tabs" role="group" aria-label="Источник">
        <button aria-pressed={!source} onClick={() => set(undefined)}>Все</button>
        {(Object.keys(sourceNames) as NewsSource[]).map((s) => <button key={s} aria-pressed={s === source} onClick={() => set(s)}>{sourceNames[s]}</button>)}
      </div>
      {!!live.news?.failed.length && <p className="note">Сейчас не отвечает: {live.news.failed.map((s) => sourceNames[s]).join(', ')}.</p>}
      <div className="news-grid" key={source}>
        {list.filter((n) => n !== top).map((n, i) => (
          <button key={n.id} className={'news-card rise' + (n.image ? '' : ' plain')} style={step(i)} onClick={() => open(n)}>
            {n.image && <Pic src={n.image} />}
            <span><b>{n.title}</b><span className="excerpt">{n.excerpt}</span>
              <small>{sourceNames[n.source]} · <Ago at={n.date} />{n.comments > 0 && ' · ' + units(n.comments, 'комментарий', 'комментария', 'комментариев')}{!n.full && <ExternalLink aria-label="Откроется в браузере" />}</small></span>
          </button>
        ))}
        {!list.length && !live.error && <Skeleton n={6} />}
      </div>
      {!list.length && live.error && <Failure text="Новости не загрузились." />}
      {error && <Failure text={error} />}
      {(!source || source === 'yummy') && list.length > 0 && state !== 'end' && <button className="btn center" disabled={state === 'busy'} onClick={more}>{state === 'busy' ? 'Загружаем' : 'Показать раньше'}</button>}
    </div>
  )
}
export function ArticlePage({ id }: { id: string }) {
  const { back } = useApp()
  const { data: a, error, reload } = useLoad('article/' + id, () => api.article(id), 600000)
  const top = useRef<HTMLDivElement>(null)
  useEffect(() => top.current?.focus({ preventScroll: true }), [])
  const number = Number(id.split(':')[1])
  return (
    <div className="page article" ref={top} tabIndex={-1}>
      <button className="link" onClick={back}><ArrowLeft />Назад</button>
      {error && <Failure text={error} retry={reload} />}
      {!a && !error && <Loader text="Открываем новость" />}
      {a && <>
        <h1>{a.title}</h1>
        <p className="dim">{[sourceNames[a.source], a.category, a.author].filter(Boolean).join(' · ')} · <Ago at={a.date} /></p>
        {a.image && <Pic className="article-pic" src={a.image} eager />}
        <Rich blocks={a.blocks} />
        <button className="link" onClick={() => api.openLink(a.link)}><ExternalLink />Открыть на {sourceNames[a.source]}</button>
        {a.titles.length > 0 && <section><div className="head"><h2>В новости</h2></div><div className="grid">{a.titles.map((c, i) => <Cover key={c.slug} card={c} i={i} />)}</div></section>}
        <section><div className="head"><h2>Комментарии</h2></div><Comments kind={a.source === 'yummy' ? 'post' : 'shiki-topic'} id={number} /></section>
      </>}
    </div>
  )
}
