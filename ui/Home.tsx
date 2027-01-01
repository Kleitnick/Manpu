import { Fragment, useEffect, useState, type ReactNode } from 'react'
import { ArrowRight, ListVideo, Play } from 'lucide-react'
import { Scene } from './Glow'
import { ComicCover } from './Manga'
import { RecapCall } from './Recap'
import { TasteRow } from './Taste'
import type { Card, Review } from '../src/model'
import type { BlockKey } from './prefs'
import { Ago, api, Avatar, clock, Done, Mark, Sign, Cover, earlyFrame, Failure, Pic, Poster, Row, sameDay, Skeleton, sourceNames, step, time, useApp, useCalm, useLoad, useNow } from './kit'

type Slide = { card: Card; kicker: string; note: string; at?: number; resume?: boolean }
function Stage({ slides }: { slides: Slide[] }) {
  const { go, play } = useApp()
  const [index, set] = useState(0), [hold, setHold] = useState(false)
  const i = index % slides.length, s = slides[i], after = slides[(i + 1) % slides.length]
  const { data } = useLoad('detail/' + s.card.slug, () => api.detail(s.card.slug), 600000)
  // The next slide is loaded beforehand.
  useLoad('detail/' + after.card.slug, () => api.detail(after.card.slug), 600000)
  useEffect(() => {
    if (hold || slides.length < 2) return
    const id = setTimeout(() => set(i + 1), 14000)
    return () => clearTimeout(id)
  }, [i, hold, slides.length])
  return (
    <section className="air" onPointerEnter={() => setHold(true)} onPointerLeave={() => setHold(false)} aria-label="Главное сейчас">
      <Scene card={s.card} shots={data && (data.screenshots ?? [])} shikimori={data?.shikimori} open={() => go({ page: 'title', card: s.card })} />
      <header><p key={s.kicker}>{s.kicker}</p><LiveNote /></header>
      <footer>
        <div className="fate-title" key={s.card.slug}><h1 data-size={s.card.title.length > 46 ? 's' : s.card.title.length > 24 ? 'm' : 'l'}>{s.card.title}</h1></div>
        <div className="fate-side"><p key={s.card.slug}>{s.note}<br />{s.at ? <Ago at={s.at} /> : 'продолжить с этого места'}</p>
          <div className="buttons"><button className="btn" onClick={() => go({ page: 'title', card: s.card })}><ListVideo />Все серии</button><button className="btn main" onClick={() => play(s.card)}><Play fill="currentColor" />{s.resume ? 'Продолжить' : 'Смотреть'}</button></div></div>
      </footer>
      <div className="stage-nav">{slides.map((x, n) => <button key={x.card.slug} className={'dot' + (n === i ? ' on' : '') + (hold ? ' hold' : '')} aria-label={x.card.title} aria-current={n === i} onClick={() => set(n)}><i /></button>)}</div>
    </section>
  )
}
export function LiveNote() {
  const { live } = useApp()
  const s = Math.max(0, Math.round((useNow(5000) - live.at) / 1000))
  return (
    <span className={'live' + (live.error ? ' off' : '')} role="status">
      {live.error ? <Sign kind="sweat" /> : <Mark awake={live.at} />}{live.error ? 'Нет связи' : !live.at ? 'Подключаемся' : <><i>Обновлено</i>{s < 10 ? 'сейчас' : s < 60 ? s + ' с назад' : Math.floor(s / 60) + ' мин назад'}</>}
    </span>
  )
}
function JustOut() {
  const { live, play } = useApp()
  const rows = live.feed?.newVideos ?? []
  const list = rows.filter((v, i) => rows.findIndex((x) => x.slug === v.slug && x.voice === v.voice) === i).slice(0, 9)
  return (
    <section className="just" aria-label="Только что вышли"><div className="just-in">
      <div className="head"><h2>Новые серии</h2></div>
      <div className="just-list">
        {!list.length && <Skeleton n={7} kind="line" />}
        {list.map((v, i) => (
          <button key={v.videoId} className={'just-item rise' + (live.fresh.has(v.videoId) ? ' fresh' : '')} style={step(i)} onClick={() => play(v)}>
            <Poster card={v} />
            <span><b>{v.title}</b><span><small>Серия {v.episode} · {v.voice.replace(/^Озвучка /, '')}</small><Ago at={v.date} /></span></span>
          </button>
        ))}
      </div>
    </div></section>
  )
}
export function ReviewCard({ r, i = 0 }: { r: Review; i?: number }) {
  const { go } = useApp()
  const text = r.blocks.filter((b) => b.t === 'p').map((b) => b.s).join(' ')
  return (
    <article className="review-card rise" style={step(i)}>
      {r.anime && <button className="review-pic" aria-label={r.anime.title} onClick={() => go({ page: 'title', card: r.anime! })}><Poster card={r.anime} /></button>}
      <div>
        <p className="quote">{text.length > 210 ? text.slice(0, 210).replace(/\s+\S*$/, '') + '…' : text}</p>
        <button className="review-title" onClick={() => r.anime && go({ page: 'title', card: r.anime })}>{r.anime?.title}</button>
        <button className="by" onClick={() => r.userId && go({ page: 'profile', id: r.userId })}><Avatar src={r.avatar} name={r.name} />{r.name}{r.score && <b>{r.score} из 10</b>}</button>
      </div>
    </article>
  )
}
export function Home() {
  const { entries, live, go, play, prefs } = useApp()
  const calm = useCalm(2500)
  const popular = useLoad('popular', () => api.catalog({ status: ['ongoing'], sort: 'views', sortForward: false, limit: 30 }), 600000)
  const films = useLoad('films', () => api.catalog({ types: ['movie'], status: ['released'], sort: 'top', sortForward: true, limit: 30 }), 3600000, calm)
  const reviews = useLoad('latest-reviews', api.latestReviews, 300000, calm)
  const schedule = useLoad('schedule', api.schedule, 600000, calm)
  const comicNews = useLoad('comic-news', api.comicNews, 300000, calm)
  const started = entries.filter((e) => e.progress)
  const videos = live.feed?.newVideos ?? [], newest = videos.filter((v, i) => videos.findIndex((x) => x.slug === v.slug) === i)
  const slides: Slide[] = [
    ...started.slice(0, 1).map((e) => ({ card: e.card, kicker: 'продолжить просмотр', note: ['серия ' + e.progress!.episode, e.progress!.voice, time(e.progress!.position)].filter(Boolean).join(', '), resume: true })),
    ...newest.filter((v) => v.slug !== started[0]?.card.slug).slice(0, 6).map((v) => ({ card: v as Card, kicker: 'только что вышла серия', note: 'серия ' + v.episode + ', ' + v.voice.replace(/^Озвучка /, ''), at: v.date })),
  ]
  const now = useNow(60000)
  const today = (schedule.data ?? []).filter((s) => sameDay(s.episodes.nextDate * 1000, now) && s.episodes.nextDate * 1000 > now - 3600000).sort((a, b) => a.episodes.nextDate - b.episodes.nextDate)
  const news = live.news?.items ?? []
  const lead = news.find((n) => n.image && n.full), rest = news.filter((n) => n !== lead).slice(0, 6)
  const blocks: Record<BlockKey, ReactNode> = {
    front: (
      <>{slides.length ? <Stage slides={slides} /> : <span className="air bone" />}<RecapCall /><JustOut /></>
    ),
    resume: started.length > 0 && (
        <section>
          <div className="head"><h2>Продолжить</h2><button className="link" onClick={() => go({ page: 'shelf' })}>Вся история<ArrowRight /></button></div>
          <Row label="Продолжить">{started.slice(0, 14).map((e, i) => (
            <button key={e.card.slug} className="resume rise" style={step(i)} onClick={() => play(e.card)}>
              <Poster card={e.card} /><span><b>{e.card.title}</b><small>Серия {e.progress!.episode} · {time(e.progress!.position)}</small><Done slug={e.card.slug} /></span><Play fill="currentColor" />
            </button>
          ))}</Row>
        </section>
      ),
    taste: <TasteRow ready={calm} />,
    popular: (
      <section>
        <div className="head"><h2>Сейчас смотрят</h2><button className="link" onClick={() => go({ page: 'catalog' })}>Весь каталог<ArrowRight /></button></div>
        <Row label="Сейчас смотрят">{popular.data ? popular.data.items.map((c, i) => <Cover key={c.slug} card={c} i={i} />) : <Skeleton n={8} />}</Row>
      </section>
    ),
    news: (
      <section>
        <div className="head"><h2>Новости</h2><button className="link" onClick={() => go({ page: 'news' })}>Все новости<ArrowRight /></button></div>
        <div className="news-front">
          {lead ? (
            <button className="lead rise" onClick={() => go({ page: 'article', id: lead.id })}>
              <Pic src={lead.image} /><span><b>{lead.title}</b><span>{lead.excerpt}</span><small>{sourceNames[lead.source]} · <Ago at={lead.date} /></small></span>
            </button>
          ) : <span className="bone lead" />}
          <div className="headlines">
            {rest.map((n, i) => (
              <button key={n.id} className="rise" style={step(i)} onClick={() => (n.full ? go({ page: 'article', id: n.id }) : api.openLink(n.link))}>
                <b>{n.title}</b><small>{sourceNames[n.source]} · <Ago at={n.date} /></small>
              </button>
            ))}
            {!news.length && <Skeleton n={5} kind="line" />}
          </div>
        </div>
      </section>
    ),
    today: today.length > 0 && (
        <section>
          <div className="head"><h2>Сегодня выйдут</h2><button className="link" onClick={() => go({ page: 'schedule' })}>Вся неделя<ArrowRight /></button></div>
          <Row label="Сегодня выйдут">{today.map((s, i) => (
            <button key={s.slug} className="slot rise" style={step(i)} onClick={() => go({ page: 'title', card: s })}>
              <time>{clock(s.episodes.nextDate)}</time><b>{s.title}</b><small>Серия {s.episodes.aired + 1}</small>
            </button>
          ))}</Row>
        </section>
      ),
    reviews: !!reviews.data?.length && (
        <section>
          <div className="head"><h2>Говорят зрители</h2></div>
          <div className="review-grid">{reviews.data.slice(0, 3).map((r, i) => <ReviewCard key={r.id} r={r} i={i} />)}</div>
        </section>
      ),
    manga: !!comicNews.data?.length && (
      <section>
        <div className="head"><h2>Новые главы манги</h2><button className="link" onClick={() => go({ page: 'manga' })}>Вся манга<ArrowRight /></button></div>
        <Row label="Новые главы манги">{comicNews.data.slice(0, 24).map((n, i) => <ComicCover key={n.comic.key} comic={n.comic} i={i} band={n.chapter.number ? 'Глава ' + n.chapter.number : 'Новая глава'} />)}</Row>
      </section>
    ),
    films: (
      <section>
        <div className="head"><h2>Фильмы на вечер</h2></div>
        <Row label="Фильмы">{films.data ? films.data.items.map((c, i) => <Cover key={c.slug} card={c} i={i} />) : <Skeleton n={8} />}</Row>
      </section>
    ),
  }
  return <div className="page home">{prefs.blocks.filter((b) => b.on).map((b) => <Fragment key={b.key}>{blocks[b.key]}</Fragment>)}</div>
}
