import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ArrowDownUp, ArrowLeft, BookOpen, Bookmark, BookmarkCheck, Check, CheckCheck, ChevronDown, Maximize2, Search, SkipBack, SkipForward, X } from 'lucide-react'
import type { Chapter, Comic, ComicDetail, ComicFilters, ShelfComic } from '../src/model'
import { Light, Scene } from './Glow'
import { Ago, api, errorText, Failure, Loader, Mark, Pic, plural, Row, Skeleton, step, units, useApp, useLoad } from './kit'
import { glide, target } from './motion'

const nameOf = (c: { number: string; title?: string }) => (c.number ? 'Глава ' + c.number : 'Отдельная глава') + (c.title ? '. ' + c.title : '')
const mark = (c: Chapter) => c.number || c.id
const chaptersText = (n: number) => units(n, 'глава', 'главы', 'глав')

export function ComicCover({ comic, i = 0, note, band }: { comic: Comic; i?: number; note?: string; band?: string }) {
  const { go, comics } = useApp(), now = comics.find((c) => c.comic.key === comic.key)?.now
  return (
    <button className="cover rise" style={step(i)} onClick={(e) => go({ page: 'comic', card: comic }, e.currentTarget.querySelector<HTMLElement>('.cover-art'))}>
      <span className="cover-art"><Pic src={comic.image} title={comic.title} />{(band || now) && <span className="band">{band || (now!.number ? 'Глава ' + now!.number : 'Начато')}</span>}</span>
      <span className="caption">{comic.title}</span>
      <span className="dim">{note || [comic.year, comic.kind, comic.status].filter(Boolean).join(' · ')}</span>
    </button>
  )
}
const empty = { q: '', genre: '', kind: '', sort: 'popular' as NonNullable<ComicFilters['sort']> }
type Pick = typeof empty
let kept = { pick: empty, items: [] as (Comic & { count?: number })[], offset: 0, more: true }
const sorts = { popular: 'Популярные', rating: 'По рейтингу', fresh: 'Недавно обновлённые', created: 'Недавно добавленные' }
export function MangaPage() {
  const { go, comics } = useApp()
  const news = useLoad('comic-news', api.comicNews, 300000), genres = useLoad('comic-genres', api.comicGenres, 86400000)
  const [pick, setPick] = useState(kept.pick), [q, setQ] = useState(kept.pick.q), [items, setItems] = useState(kept.items), [more, setMore] = useState(kept.more), [busy, setBusy] = useState(false), [error, setError] = useState('')
  const end = useRef<HTMLDivElement>(null), run = useRef(0), offset = useRef(kept.offset)
  kept = { pick, items, offset: offset.current, more }
  const load = async (p: Pick, from: number) => {
    const id = ++run.current
    setBusy(true)
    setError('')
    try {
      const r = await api.comics({ ...p, offset: from })
      // Titles whose chapters were taken away do not appear at all. The others come in as soon as they are known.
      for (let i = 0; i < r.items.length; i += 6) {
        const part = r.items.slice(i, i + 6), n = await api.comicCounts(part.map((c) => c.key))
        if (id !== run.current) return
        const good = part.flatMap((c) => (n[c.key] ? [{ ...c, count: n[c.key] }] : []))
        setItems((old) => [...new Map([...old, ...good].map((c) => [c.key, c])).values()])
      }
      offset.current = from + 30
      setMore(r.more)
    } catch (e) {
      if (id === run.current) setError(errorText(e))
    }
    if (id === run.current) setBusy(false)
  }
  useEffect(() => { if (!items.length || (more && offset.current === 0)) void load(pick, 0); return () => { run.current++ } }, [])
  useEffect(() => {
    const o = new IntersectionObserver(([e]) => { if (e.isIntersecting && more && !busy && !error && offset.current) void load(pick, offset.current) }, { rootMargin: '700px' })
    if (end.current) o.observe(end.current)
    return () => o.disconnect()
  })
  const change = (patch: Partial<Pick>) => {
    const next = { ...pick, ...patch }
    setPick(next)
    setItems([])
    setMore(true)
    offset.current = 0
    void load(next, 0)
  }
  useEffect(() => { if (q.trim() === pick.q) return; const id = setTimeout(() => change({ q: q.trim() }), 420); return () => clearTimeout(id) }, [q])
  const started = comics.filter((c) => c.now), shelf = comics.filter((c) => c.favorite), list = news.data ?? [], busyFirst = busy && !items.length
  return (
    <div className="page">
      <Light cards={(started.length > 2 ? started.map((c) => c.comic) : list.map((n) => n.comic))} open={(c) => go({ page: 'comic', card: c as Comic })} title="Манга" kicker={list.length ? units(list.length, 'манга обновилась', 'манги обновились', 'манг обновились') + ' недавно' : 'загружаем новые главы'}>
        <p>читайте на русском<br />прямо здесь</p>
      </Light>
      {started.length > 0 && <section><div className="head"><h2>Продолжить чтение</h2></div><Row label="Продолжить чтение">{started.slice(0, 20).map((c, i) => <KeepReading key={c.comic.key} row={c} i={i} />)}</Row></section>}
      <section>
        <div className="head"><h2>Новые главы</h2></div>
        {news.error ? <Failure text={news.error} retry={news.reload} /> : <Row label="Новые главы">{list.length ? list.map((n, i) => <ComicCover key={n.comic.key} comic={n.comic} i={i} band={n.chapter.number ? 'Глава ' + n.chapter.number : 'Новая глава'} />) : <Skeleton n={8} />}</Row>}
      </section>
      {shelf.length > 0 && <section><div className="head"><h2>На полке</h2><span className="dim">{shelf.length}</span></div><Row label="Манга на полке">{shelf.map((c, i) => <ComicCover key={c.comic.key} comic={c.comic} i={i} />)}</Row></section>}
      <section className="comic-all">
        <div className="head"><h2>Вся манга</h2></div>
        <div className="filters">
          <label className="comic-find"><Search /><input value={q} maxLength={200} placeholder="Название" aria-label="Поиск манги" onChange={(e) => setQ(e.target.value)} />{q && <button className="icon" aria-label="Очистить" onClick={() => setQ('')}><X /></button>}</label>
          <select aria-label="Жанр" value={pick.genre} onChange={(e) => change({ genre: e.target.value })}><option value="">Жанр</option>{genres.data?.map((g) => <option key={g}>{g}</option>)}</select>
          <select aria-label="Тип" value={pick.kind} onChange={(e) => change({ kind: e.target.value })}><option value="">Тип</option>{['Манга', 'Манхва', 'Маньхуа'].map((g) => <option key={g}>{g}</option>)}</select>
          <select aria-label="Сортировка" className="right" disabled={!!pick.q} value={pick.sort} onChange={(e) => change({ sort: e.target.value as Pick['sort'] })}>{Object.entries(sorts).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        </div>
        <div className="grid">{items.map((c, i) => <ComicCover key={c.key} comic={c} i={i % 6} note={[c.year, c.kind, c.count && c.count > 1 && chaptersText(c.count)].filter(Boolean).join(' · ')} />)}{busy && <Skeleton n={busyFirst ? 18 : 6} />}</div>
        {!busy && !error && !items.length && <p className="note">Ничего не нашлось. Попробуйте другое название или жанр.</p>}
        {error && <Failure text={error} retry={() => load(pick, offset.current)} />}
        <div ref={end} />
        <p className="dim">Главы переводят команды с MangaDex, их названия стоят у каждой главы.</p>
      </section>
    </div>
  )
}
function KeepReading({ row, i }: { row: ShelfComic; i: number }) {
  const { go } = useApp(), n = row.now!
  return <button className="resume rise" style={step(i)} onClick={() => go({ page: 'read', card: row.comic, chapter: n.chapter })}><Pic src={row.comic.image} title={row.comic.title} /><span><b>{row.comic.title}</b><small>{nameOf(n)} · страница {n.page + 1} из {n.pages}</small></span><BookOpen /></button>
}
export function ComicPage({ card }: { card: Comic }) {
  const { back, go, comics, setComics, say } = useApp()
  const { data: d, error, reload } = useLoad<ComicDetail>('comic/' + card.key, () => api.comic(card.key), 600000)
  const row = comics.find((c) => c.comic.key === card.key), read = new Set(row?.read), full: Comic = d ? brief(d) : card
  const [down, setDown] = useState(false), [limit, setLimit] = useState(40), [open, setOpen] = useState(false), [marking, setMarking] = useState(false)
  const list = d?.chapters ?? [], shown = down ? [...list].reverse() : list
  const act = (a: Parameters<typeof api.comicAct>[1]) => api.comicAct(full, a).then(setComics, (e) => say(errorText(e)))
  const next = list.find((c) => c.id === row?.now?.chapter) ?? list.find((c) => !read.has(mark(c))) ?? list[0]
  const start = (c?: Chapter) => c && go({ page: 'read', card: full, chapter: c.id })
  const done = list.filter((c) => read.has(mark(c))).length
  return (
    <div className="title">
      <div className="spread">
        <Scene card={full} shots={d && []} shikimori={d?.shikimori} manga className="title-scene" />
        <button className="link" onClick={back}><ArrowLeft />Назад</button>
        <div className="spread-row"><div className="spread-text">
          <h1 data-size={full.title.length > 60 ? 's' : full.title.length > 28 ? 'm' : 'l'}>{full.title}</h1>
          {full.alt && <p className="dim">{full.alt}</p>}
          <p className="facts">{[full.year, full.kind, full.status, list.length && chaptersText(list.length), d?.authors[0]].filter(Boolean).join(' · ')}</p>
          {d?.rating && <div className="ratings"><span><b>{Number(d.rating).toFixed(1)}</b>Shikimori</span></div>}
          <div className="buttons">
            <button className="btn main" disabled={!next} onClick={() => start(next)}><BookOpen />{!d ? 'Загружаем главы' : !next ? 'Глав пока нет' : row?.now || done ? 'Продолжить' + (next.number ? ' с главы ' + next.number : '') : 'Читать'}</button>
            <button className="btn" aria-pressed={!!row?.favorite} onClick={() => act({ do: 'favorite' })}>{row?.favorite ? <BookmarkCheck /> : <Bookmark />}{row?.favorite ? 'На полке' : 'На полку'}</button>
          </div>
        </div></div>
      </div>
      <div className="page">
        {error && <Failure text={error} retry={reload} />}
        {!!d?.genres.length && <p className="genres">{d.genres.map((g) => <span key={g}>{g}</span>)}</p>}
        {d?.description && <div className="about"><p className={open ? '' : 'clamp'}>{d.description}</p>{d.description.length > 320 && <button className="link" onClick={() => setOpen(!open)}>{open ? 'Свернуть' : 'Читать полностью'}</button>}</div>}
        {!d && !error ? <Loader text="Ищем главы" /> : d && <section>
          <div className="head"><h2>Главы</h2><span className="dim">{done > 0 && 'Прочитано ' + done + ' из ' + list.length}</span></div>
          {!list.length ? <p className="note">Русских глав здесь сейчас нет. Их мог убрать правообладатель.</p> : <>
            <div className="eps-head"><button className="link" onClick={() => setDown(!down)}><ArrowDownUp />{down ? 'Сначала новые' : 'Сначала первые'}</button>
              <button className="link" aria-pressed={marking} onClick={() => setMarking(!marking)}><CheckCheck />{marking ? 'Готово' : 'Отметить прочитанные'}</button>
              {marking && <button className="link rise" onClick={() => act({ do: 'read', chapters: list.map(mark), on: done < list.length })}>{done < list.length ? 'Отметить все' : 'Снять все отметки'}</button>}</div>
            <div className={'chapters' + (marking ? ' marking' : '')}>{shown.slice(0, limit).map((c, i) => (
              <button key={c.id} className={'rise' + (read.has(mark(c)) ? ' seen' : '') + (row?.now?.chapter === c.id ? ' on' : '')} style={step(i % 40)} aria-pressed={marking ? read.has(mark(c)) : undefined} onClick={() => (marking ? act({ do: 'read', chapters: [mark(c)], on: !read.has(mark(c)) }) : start(c))}>
                <span><b>{nameOf(c)}</b><small>{[c.group, units(c.pages, 'страница', 'страницы', 'страниц')].filter(Boolean).join(' · ')}</small></span>{read.has(mark(c)) ? <Check /> : c.at > 0 && <Ago at={c.at} />}
              </button>
            ))}</div>
            {shown.length > limit && <button className="link" onClick={() => setLimit(9999)}>Все {chaptersText(shown.length)}<ChevronDown /></button>}
          </>}
        </section>}
      </div>
    </div>
  )
}
// Only what a shelf needs, without the list of chapters.
const brief = ({ chapters: _c, description: _d, authors: _a, ...c }: ComicDetail): Comic => c

export function Reader({ card, first }: { card: Comic; first: string }) {
  const { back, comics, setComics, say } = useApp()
  const { data: d, error, reload } = useLoad<ComicDetail>('comic/' + card.key, () => api.comic(card.key), 600000)
  const saved = useRef(comics.find((c) => c.comic.key === card.key)?.now)
  const [id, setId] = useState(first), [page, setPage] = useState(saved.current?.chapter === first ? saved.current.page : 0), [way, setWay] = useState(1)
  const [mode, setMode] = useState<'page' | 'strip'>(() => (localStorage.getItem('read/' + card.key) as 'page') || (card.strip ? 'strip' : 'page'))
  const pages = useLoad('comic-pages/' + id, () => api.comicPages(id), 600000)
  const list = d?.chapters ?? [], at = list.findIndex((c) => c.id === id), chapter = list[at], total = pages.data ?? chapter?.pages ?? 0
  const box = useRef<HTMLDivElement>(null), jump = useRef(page)
  const src = (n: number) => window.mobile ? window.mobile.page(id, n) : 'manga://page/' + id + '/' + n
  const open = (c: Chapter | undefined, last = false) => {
    if (!c) return
    jump.current = last ? c.pages - 1 : 0
    setWay(last ? -1 : 1)
    setId(c.id)
    setPage(jump.current)
  }
  const turn = (by: 1 | -1) => {
    if (!total) return
    setWay(by)
    if (page + by >= 0 && page + by < total) return setPage(page + by)
    if (by < 0 && at === 0) return
    if (by > 0 && at === list.length - 1) return say('Это последняя глава на русском')
    open(list[at + by], by < 0)
  }
  // The place is kept a moment after every page, so quick leafing writes once.
  useEffect(() => {
    if (!pages.data || !chapter) return
    const id = setTimeout(() => void api.comicAct(d ? brief(d) : card, { do: 'page', now: { chapter: chapter.id, number: chapter.number, page: Math.min(page, pages.data! - 1), pages: pages.data!, at: Date.now() } }).then(setComics, () => {}), 350)
    return () => clearTimeout(id)
  }, [page, pages.data, chapter?.id])
  // The next pages are already here when they are needed.
  useEffect(() => { if (mode === 'page') for (const n of [page + 1, page + 2, page + 3, page - 1]) if (n >= 0 && n < total) new Image().src = src(n) }, [page, total, id, mode])
  const change = (m: typeof mode) => { localStorage.setItem('read/' + card.key, m); jump.current = page; setMode(m) }
  useLayoutEffect(() => {
    if (mode !== 'strip' || !pages.data) return
    const el = box.current!
    el.scrollTop = jump.current ? (el.children[jump.current] as HTMLElement | undefined)?.offsetTop ?? 0 : 0
  }, [mode, id, pages.data])
  const scrolled = () => {
    const el = box.current!, line = el.scrollTop + el.clientHeight * 0.45, kids = [...el.querySelectorAll<HTMLElement>('.sheet')]
    let n = kids.findLastIndex((k) => k.offsetTop <= line)
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 80) n = kids.length - 1
    if (n >= 0 && n !== page) setPage(n)
  }
  const full = () => void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {})
  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      if ((e.target as Element).closest('select,input') || e.ctrlKey || e.altKey) return
      const el = box.current, far = (k: number) => el && glide(el, Math.max(0, Math.min(el.scrollHeight - el.clientHeight, (target(el) ?? el.scrollTop) + el.clientHeight * k)))
      if (e.key === 'Escape') { if (!document.fullscreenElement) back() }
      else if (e.key === 'F11') full()
      else if (e.key === 'ArrowRight') mode === 'page' ? turn(1) : open(list[at + 1])
      else if (e.key === 'ArrowLeft') mode === 'page' ? turn(-1) : open(list[at - 1])
      else if (e.code === 'Space' || e.key === 'PageDown' || e.key === 'ArrowDown') mode === 'page' ? turn(e.shiftKey ? -1 : 1) : far(e.key === 'ArrowDown' ? 0.25 : 0.85)
      else if (e.key === 'PageUp' || e.key === 'ArrowUp') mode === 'page' ? turn(-1) : far(e.key === 'ArrowUp' ? -0.25 : -0.85)
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', keys)
    return () => window.removeEventListener('keydown', keys)
  })
  useEffect(() => () => { if (document.fullscreenElement) void document.exitFullscreen().catch(() => {}) }, [])
  const wheel = useRef(0)
  const problem = pages.error || error
  const chapters = useMemo(() => list.map((c) => <option key={c.id} value={c.id}>{nameOf(c)}</option>), [list])
  return (
    <div className="read">
      <div className="watch-bar">
        <button className="icon" onClick={back} aria-label="Назад" title="Назад (Esc)"><ArrowLeft /></button>
        <div className="watch-now"><b>{card.title}</b><small>{chapter ? nameOf(chapter) + (chapter.group ? ' · ' + chapter.group : '') : 'Загружаем'}</small></div>
        <span className="read-count">{total ? page + 1 + ' из ' + total : ''}</span>
        <div className="tabs" role="group" aria-label="Как читать"><button aria-pressed={mode === 'page'} onClick={() => change('page')}>По странице</button><button aria-pressed={mode === 'strip'} onClick={() => change('strip')}>Лентой</button></div>
        <button className="icon" disabled={at <= 0} aria-label="Предыдущая глава" title="Предыдущая глава" onClick={() => open(list[at - 1])}><SkipBack /></button>
        <select className="btn" aria-label="Глава" value={id} disabled={!list.length} onChange={(e) => open(list.find((c) => c.id === e.target.value))}>{chapters}</select>
        <button className="icon" disabled={at < 0 || at >= list.length - 1} aria-label="Следующая глава" title="Следующая глава" onClick={() => open(list[at + 1])}><SkipForward /></button>
        <button className="icon" aria-label="Во весь экран" title="Во весь экран (F11)" onClick={full}><Maximize2 /></button>
      </div>
      {problem ? <div className="read-page"><Failure text={problem} retry={() => { reload(); pages.reload() }} /></div> :
        !pages.data ? <div className="read-page"><div className="watch-wait" role="status"><span className="spin"><Mark /></span><p>Загружаем главу</p></div></div> :
        mode === 'page' ? (
          <div className="read-page" onWheel={(e) => { if (e.timeStamp - wheel.current < 260 || Math.abs(e.deltaY) < 20) return; wheel.current = e.timeStamp; turn(e.deltaY > 0 ? 1 : -1) }}>
            <button className="read-half l" aria-label="Предыдущая страница" onClick={() => turn(-1)} />
            <Sheet key={id + page} src={src(page)} way={way} n={page + 1} />
            <button className="read-half r" aria-label="Следующая страница" onClick={() => turn(1)} />
          </div>
        ) : (
          <div className="read-strip" ref={box} key={id} onScroll={scrolled}>
            {Array.from({ length: pages.data }, (_, n) => <Sheet key={n} src={src(n)} n={n + 1} lazy={Math.abs(n - page) > 3} />)}
            <div className="read-end">{at < list.length - 1 && at >= 0 ? <button className="btn main" onClick={() => open(list[at + 1])}>{nameOf({ number: list[at + 1].number })}<SkipForward /></button> : <p className="dim">Это последняя глава на русском</p>}</div>
          </div>
        )}
      {total > 0 && <i className="read-line" style={{ transform: `scaleX(${(page + 1) / total})` }} />}
    </div>
  )
}
function Sheet({ src, n, way = 0, lazy }: { src: string; n: number; way?: number; lazy?: boolean }) {
  const [state, set] = useState<'wait' | 'ok' | 'bad'>('wait'), [tries, again] = useState(0)
  return (
    <div className={'sheet ' + state} style={{ '--way': way } as React.CSSProperties}>
      {state === 'bad' ? <button className="btn" onClick={() => { set('wait'); again(tries + 1) }}>Страница {n} не загрузилась. Повторить</button> :
        <img key={tries} src={src + (tries ? '?' + tries : '')} alt={'Страница ' + n} draggable={false} loading={lazy ? 'lazy' : 'eager'} onLoad={() => set('ok')} onError={() => set('bad')} />}
      {state === 'wait' && <span className="spin"><Mark /></span>}
    </div>
  )
}
