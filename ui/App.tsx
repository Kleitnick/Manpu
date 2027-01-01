import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import { BookOpen, Bookmark, CalendarDays, House, LayoutGrid, Newspaper, Search, Settings2, TicketSlash, UserRound, Users, X } from 'lucide-react'
import { defaults, type Account, type Card, type Config, type Entry, type RoomView, type Seen, type ShelfComic, type Social, type Stream } from '../src/model'
import { api, AppContext, Avatar, errorText, keepFront, lastKnown, Mark, Poster, type AppState, type Live, type Route } from './kit'
import { Calls, FriendPage, FriendsPage, RoomPill } from './Friends'
import { Home } from './Home'
import { ArticlePage, News } from './News'
import { Catalog, Schedule, Shelf } from './Lists'
import { ComicPage, MangaPage, Reader } from './Manga'
import { Omikuji } from './Omikuji'
import { Profile } from './Profile'
import { RecapPage } from './Recap'
import { Settings } from './Settings'
import { applyPrefs, loadPrefs, menuNames, type Prefs } from './prefs'
import { TastePage } from './Taste'
import { Title } from './Title'
import { Watch } from './Watch'
import './app.css'
import './motion.css'
import { startMotion, still, transit } from './motion'

const icons = { home: House, news: Newspaper, schedule: CalendarDays, catalog: LayoutGrid, manga: BookOpen, omikuji: TicketSlash, shelf: Bookmark, friends: Users }
const alone: Social = { state: 'off', gate: true, code: '', invite: '', entering: false, friends: [], invites: [], knocks: [], called: [], privacy: { on: false, name: '', avatar: '', online: true, now: true, stats: true, titles: true, invites: true, requests: true, hidden: [] } }
const keyOf = (r: Route) => r.page + ('card' in r ? r.card.slug : 'id' in r ? r.id ?? '' : '')

function SearchBox({ close }: { close: () => void }) {
  const { go } = useAppState()
  const ref = useRef<HTMLDialogElement>(null), [q, setQ] = useState(''), [items, set] = useState<Card[]>(), [at, setAt] = useState(0), [error, setError] = useState('')
  useEffect(() => { const d = ref.current!; d.showModal(); return () => d.close() }, [])
  useEffect(() => {
    const text = q.trim()
    setError('')
    if (text.length < 2) return set(undefined)
    let on = true
    const id = setTimeout(() => api.list('search', text, 1).then((r) => { if (on) { set(r.items); setAt(0) } }, (e) => on && setError(errorText(e))), 260)
    return () => { on = false; clearTimeout(id) }
  }, [q])
  const open = (c?: Card) => { if (c) { close(); go({ page: 'title', card: c }) } }
  return (
    <dialog ref={ref} className="search" aria-label="Поиск" onCancel={close} onClick={(e) => e.target === ref.current && close()}>
      <div className="search-in">
        <label><Search /><input autoFocus placeholder="Название или ссылка" aria-label="Поиск аниме" value={q} maxLength={400} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => {
          if (e.key === 'Enter') open(items?.[at])
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setAt((n) => Math.max(0, Math.min((items?.length ?? 1) - 1, n + (e.key === 'ArrowDown' ? 1 : -1)))) }
        }} /><button className="icon" aria-label="Закрыть" onClick={close}><X /></button></label>
        <div role="listbox" aria-label="Результаты">{items?.map((c, i) => <button key={c.slug} role="option" aria-selected={i === at} onPointerMove={() => setAt(i)} onClick={() => open(c)}><Poster card={c} /><span><b>{c.title}</b><small>{[c.rating, c.year, c.kind].filter(Boolean).join(' · ')}</small></span></button>)}</div>
        {(error || items?.length === 0) && <p className="note">{error || 'Ничего не нашлось. Попробуйте часть названия.'}</p>}
      </div>
    </dialog>
  )
}
let current: AppState
const useAppState = () => current

function useLive(entries: Entry[], say: (t: string) => void) {
  const [live, set] = useState<Live>({ at: 0, fresh: new Set(), error: false, feed: lastKnown('feed'), news: lastKnown('news') })
  const known = useRef<Set<number>>(undefined), shelf = useRef(entries)
  shelf.current = entries
  useEffect(() => {
    let on = true, turn = 0, id = 0
    const run = async () => {
      // News sites can be slow, the feed does not wait for them.
      if (turn % 3) turn++
      else void api.news(0).then((news) => { turn++; keepFront('news', news); if (on) set((l) => ({ ...l, news })) }, () => {})
      const [feed] = await Promise.allSettled([api.feed(true)])
      if (!on) return
      if (feed.status === 'fulfilled') {
        const ids = feed.value.newVideos.map((v) => v.videoId), fresh = new Set(known.current ? ids.filter((n) => !known.current!.has(n)) : [])
        keepFront('feed', feed.value)
        known.current = new Set([...(known.current ?? []), ...ids])
        const mine = feed.value.newVideos.find((v) => fresh.has(v.videoId) && shelf.current.some((e) => e.favorite && e.card.slug === v.slug))
        if (mine) say('Вышла серия ' + mine.episode + ': ' + mine.title)
        set((l) => ({ ...l, feed: feed.value, fresh, at: Date.now(), error: false }))
      } else set((l) => ({ ...l, error: true }))
      id = window.setTimeout(run, !known.current ? 6000 : document.hidden ? 180000 : 45000)
    }
    void run()
    return () => { on = false; clearTimeout(id) }
  }, [])
  return live
}
function App() {
  const [route, setRoute] = useState<Route>({ page: 'home' }), [entries, setEntries] = useState<Entry[]>([]), [cfg, setConfig] = useState<Config>(defaults), [account, setAccount] = useState<Account>({}), [seen, setSeen] = useState<Seen>({})
  const [social, setSocial] = useState<Social>(alone), [room, setRoom] = useState<RoomView>(), [comics, setComics] = useState<ShelfComic[]>([])
  const [stream, setStream] = useState<Stream>(), [search, setSearch] = useState(false), [toast, setToast] = useState<{ text: string; id: number }>()
  const [prefs, keepPrefs] = useState(loadPrefs)
  const setPrefs = (p: Prefs) => { applyPrefs(p); keepPrefs(p) }
  const past = useRef<{ route: Route; y: number }[]>([]), main = useRef<HTMLElement>(null), restore = useRef(0), now = useRef(route), wanted = useRef(route)
  now.current = route
  const doorRef = useRef(() => {})
  const say = useCallback((text: string) => setToast({ text, id: Date.now() }), [])
  const live = useLive(entries, say)
  useEffect(() => {
    api.init().then((x) => { setConfig(x.config); setEntries(x.entries) })
    api.account().then(setAccount, () => {})
    api.seen().then(setSeen, () => {})
    api.comicShelf().then(setComics, () => {})
    if (!window.mobile) api.social().then(setSocial, () => {})
    const off = [api.onStatus(setStream), api.onSeen(setSeen), api.onSocial(setSocial), api.onRoom(setRoom), api.onSay(say), api.onConfig(setConfig), api.onDoor(() => doorRef.current())]
    return () => off.forEach((f) => f())
  }, [])
  useEffect(() => { if (!toast) return; const id = setTimeout(() => setToast(undefined), 5000); return () => clearTimeout(id) }, [toast])
  const show = (next: Route, y: number, from?: HTMLElement | null) => {
    restore.current = y
    // The video lies over the window as a layer of its own, so every way out of the player has to close it.
    if (now.current.page === 'watch' && next.page !== 'watch') { void api.stop().then(setEntries); setStream(undefined) }
    // Two quick clicks overlap their transitions, and the last one wins.
    wanted.current = next
    const change = () => flushSync(() => setRoute(wanted.current))
    // A cover that was clicked grows into the poster of its own page.
    if (from) from.style.viewTransitionName = 'poster'
    if ([next.page, now.current.page].some((p) => p === 'watch' || p === 'read' || p === 'recap') || still()) { change(); if (from) from.style.viewTransitionName = ''; return }
    void transit(() => { if (from) from.style.viewTransitionName = ''; change() })
  }
  const go = (next: Route, from?: HTMLElement | null) => {
    if (keyOf(next) === keyOf(now.current)) { main.current?.scrollTo({ top: 0, behavior: 'smooth' }); return }
    past.current.push({ route: now.current, y: main.current?.scrollTop ?? 0 })
    show(next, 0, from)
  }
  const back = () => {
    const last = past.current.pop() ?? { route: { page: 'home' } as Route, y: 0 }
    show(last.route, last.y)
    if (last.route.page === 'watch') start(last.route.card, false, last.route.videoId)
  }
  useLayoutEffect(() => { main.current?.scrollTo(0, restore.current) }, [route])
  const start = (card: Card, mirror = false, videoId?: number) => {
    setStream(undefined)
    api.play(card, mirror, videoId).catch((e) => setStream({ state: 'error', slug: card.slug, host: '', blocked: 0, message: errorText(e) }))
  }
  const play = (card: Card, videoId?: number, together?: boolean) => { go({ page: 'watch', card, videoId, together }); start(card, false, videoId) }
  // The common room opened a title, the player is already on its way.
  const follow = (card: Card) => {
    setStream(undefined)
    if (now.current.page === 'watch') show({ page: 'watch', card, together: true }, 0)
    else go({ page: 'watch', card, together: true })
  }
  const toggle = (card: Card) => { void api.favorite(card).then(setEntries) }
  doorRef.current = () => { go({ page: 'friends' }); say('Чтобы войти в комнату, выберите, кем войти') }
  useEffect(() => {
    const off = api.onBack(back), offOpen = api.onOpen(follow)
    const keys = (e: KeyboardEvent) => {
      if (window.mobile && e.key === 'Escape' && !document.querySelector('dialog[open]')) { back(); return }
      if (e.ctrlKey && e.code === 'KeyK' && route.page !== 'watch' && route.page !== 'read' && route.page !== 'recap') { e.preventDefault(); setSearch(true) }
      if (search || document.querySelector('dialog[open]')) return
      if (route.page === 'watch') {
        if (e.key === 'Escape') void api.command('back')
        if (e.key === 'F11') { e.preventDefault(); void api.command('full') }
        if (e.ctrlKey && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) void api.command(e.key === 'ArrowRight' ? 'next' : 'prev')
        if (e.code === 'Space' && !(e.target as Element).closest('button,select,input')) { e.preventDefault(); void api.command('pause') }
      } else if (e.altKey && e.key === 'ArrowLeft') back()
    }
    if (window.mobile) window.manpuBack = () => {
      if (search) { setSearch(false); return true }
      if (!past.current.length && route.page === 'home') return false
      back()
      return true
    }
    window.addEventListener('keydown', keys)
    return () => { off(); offOpen(); window.removeEventListener('keydown', keys) }
  })
  const state: AppState = { prefs, setPrefs, cfg, entries, account, live, seen, setSeen, social, setSocial, comics, setComics, room, setAccount, setConfig, setEntries, go, back, play, toggle, say, said: toast?.text }
  current = state
  const waiting = social.friends.filter((f) => f.rel === 'asks').length
  const page = useMemo(() => route.page, [route])
  const body = route.page === 'home' ? <Home /> : route.page === 'news' ? <News /> : route.page === 'schedule' ? <Schedule /> : route.page === 'catalog' ? <Catalog /> :
    route.page === 'taste' ? <TastePage /> : route.page === 'manga' ? <MangaPage /> : route.page === 'comic' ? <ComicPage key={route.card.key} card={route.card} /> : route.page === 'omikuji' ? <Omikuji /> : route.page === 'shelf' ? <Shelf /> : route.page === 'settings' ? <Settings part={route.part} /> : route.page === 'friends' ? <FriendsPage /> : route.page === 'friend' ? <FriendPage key={route.id} id={route.id} /> :
    route.page === 'title' ? <Title key={route.card.slug} card={route.card} /> : route.page === 'article' ? <ArticlePage key={route.id} id={route.id} /> :
    route.page === 'profile' ? <Profile key={route.id ?? account.person?.id} id={route.id} /> : null
  return (
    <AppContext.Provider value={state}>
      {route.page === 'watch' ? <Watch key={route.card.slug} card={route.card} together={route.together} stream={stream} restart={(m) => start(route.card, m, route.videoId)} /> : route.page === 'recap' ? <RecapPage key={route.month} month={route.month} /> : route.page === 'read' ? <Reader key={route.card.key} card={route.card} first={route.chapter} /> : (
        <div className={'shell ' + prefs.place}>
          <header className="rail">
            <button className="logo" aria-label="Манпу, на главную" onClick={() => go({ page: 'home' })}><Mark awake={live.fresh.size ? live.at : 0} /><span>манпу</span></button>
            <nav aria-label="Разделы">{prefs.menu.filter((m) => m.on && (!window.mobile || m.key !== 'friends')).map(({ key }) => { const Icon = icons[key]; return <button key={key} title={menuNames[key]} aria-current={page === key || (key === 'manga' && page === 'comic') ? 'page' : undefined} onClick={() => go({ page: key })}><Icon /><span>{menuNames[key].toLowerCase()}</span>{key === 'friends' && waiting > 0 && <small className="badge">{waiting}</small>}</button> })}</nav>
            <div className="rail-end">
              <button className="find" aria-label="Поиск" title="Поиск (Ctrl K)" onClick={() => setSearch(true)}><Search /><span>Поиск</span><kbd>Ctrl K</kbd></button>
              <button className="gear" title="Настройки" aria-label="Настройки" aria-current={page === 'settings' ? 'page' : undefined} onClick={() => go({ page: 'settings' })}><Settings2 /><span>Настройки</span></button>
              {!window.mobile && <button className="me" title="Профиль" aria-current={page === 'profile' && !(route as { id?: number }).id ? 'page' : undefined} onClick={() => go({ page: 'profile' })}>
                {account.person ? <Avatar src={account.person.avatar} name={account.person.nickname} /> : <UserRound />}<span>{account.person?.nickname ?? 'Войти'}</span>{!!account.unread && <small>{account.unread}</small>}</button>}
            </div>
          </header>
          <main ref={main}>{body}</main>
          <div className="float">{room && <RoomPill room={room} />}<Calls /></div>
          {search && <SearchBox close={() => setSearch(false)} />}
        </div>
      )}
      {toast && <p className="toast" role="status" key={toast.id}>{toast.text}</p>}
    </AppContext.Provider>
  )
}
applyPrefs(loadPrefs())
startMotion(document.getElementById('root')!)
createRoot(document.getElementById('root')!).render(<App />)
