import { useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Bell, LogOut } from 'lucide-react'
import { listNames, type Person, type SignInWay } from '../src/model'
import { Comments, MyLikes, PersonReviews } from './Talk'
import { Fan, Light } from './Glow'
import { Ago, api, Avatar, Count, Cover, dayText, errorText, Failure, forgetCache, Loader, plural, Skeleton, useApp, useLoad } from './kit'

const ways: { way: SignInWay; name: string; art: string }[] = [
  { way: 'vk', name: 'VK', art: 'M4 8h4c.3 5 2.300 7.500 4 8V8h3.800v4.300c1.700-.2 3.400-2.200 4-4.300h3.700c-.6 3-2.700 5-4.200 6 1.500.7 3.900 2.500 4.800 5.700h-4.100c-.7-2-2.300-3.500-4.200-3.700v3.700h-.6C8.300 19.700 4.200 16 4 8z' },
  { way: 'tg', name: 'Telegram', art: 'M22 4 2 11.700l5.500 2L18 7l-8 7.700-.3 5L13 16.500l4.500 3.300z' },
  { way: 'discord', name: 'Discord', art: 'M8 5.500 9 7a17 17 0 0 1 6 0l1-1.500 4 1.600c2 3 2.700 6.200 2.500 9.900l-4.600 2.500-1.300-2.200a14 14 0 0 1-9.200 0L6.100 19.500 1.500 17C1.300 13.300 2 10 4 7.100zM8.700 10.500a1.900 1.900 0 1 0 0 3.800 1.900 1.900 0 0 0 0-3.800zm6.600 0a1.900 1.900 0 1 0 0 3.800 1.900 1.900 0 0 0 0-3.800z' },
  { way: 'shiki', name: 'Shikimori', art: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 3.200a6.800 6.800 0 0 1 6.600 5.200H15a3.400 3.400 0 1 0 0 3.200h3.600A6.800 6.800 0 1 1 12 5.200z' },
  { way: 'passkey', name: 'PassKey', art: 'M8 7a5 5 0 0 1 4.900 4H22v4h-2v3h-4v-3h-3.100A5 5 0 1 1 8 7zm0 3a2 2 0 1 0 0 4 2 2 0 0 0 0-4z' },
]
function Login() {
  const { setAccount, say, go } = useApp(), fan = useRef<HTMLDivElement>(null)
  const popular = useLoad('popular', () => api.catalog({ status: ['ongoing'], sort: 'views', sortForward: false, limit: 30 }), 600000)
  const [busy, set] = useState<SignInWay>(), [error, setError] = useState('')
  async function enter(way: SignInWay) {
    set(way)
    setError('')
    try {
      const a = await api.signIn(way)
      forgetCache('')
      setAccount(a)
      say('Здравствуйте, ' + a.person?.nickname)
    } catch (err) {
      setError(errorText(err))
      set(undefined)
    }
  }
  return (
    <div className="login">
      <Fan cards={popular.data?.items.slice(0, 5) ?? []} scene={fan} />
      <div className="login-card">
        <h1>Вход</h1>
        <p>Войдите в свой аккаунт YummyAnime. Появятся профиль, списки и уведомления с сайта.</p>
        <button className="btn main" onClick={() => enter('mail')}>Почта и пароль</button>
        <h2>Способы входа</h2>
        <div className="ways">{ways.map((w) => <button key={w.way} className={'btn way ' + w.way} onClick={() => enter(w.way)}><svg viewBox="0 0 24 24" fillRule="evenodd" aria-hidden="true"><path d={w.art} /></svg>{w.name}</button>)}</div>
        {busy && !error && <p className="note" role="status">Продолжите в открывшемся окне.</p>}
        {error && <p className="note" role="alert">{error}</p>}
        <div className="login-more"><button className="link" onClick={() => enter('register')}>Регистрация</button><button className="link" onClick={() => enter('reset')}>Забыли пароль?</button></div>
        <button className="link" onClick={() => go({ page: 'settings', part: 'places' })}>Войти на Shikimori или AniLiberty<ArrowRight /></button>
        <p className="dim small">Откроется официальная страница YummyID. «Манпу» не видит ваш пароль, а ключ входа хранит зашифрованным.</p>
      </div>
    </div>
  )
}
const tabs: [number, string][] = [...Object.entries(listNames).map(([k, v]) => [Number(k), v] as [number, string]), [4, 'Любимое']]
function Lists({ person }: { person: Person }) {
  const [tab, set] = useState(() => tabs.find(([k]) => person.counts[k])?.[0] ?? 0), [limit, setLimit] = useState(60)
  const { data, error, reload } = useLoad('list/' + person.id + '/' + tab, () => api.personList(person.id, tab), 120000)
  return (
    <section>
      <div className="tabs" role="group" aria-label="Списки">{tabs.map(([k, name]) => <button key={k} aria-pressed={k === tab} onClick={() => { set(k); setLimit(60) }}>{name}{person.counts[k] > 0 && <small>{person.counts[k].toLocaleString('ru')}</small>}</button>)}</div>
      {error ? <Failure text={error} retry={reload} /> : <div className="grid" key={tab}>{data ? data.slice(0, limit).map((c, i) => <Cover key={c.slug} card={c} i={i % 60} />) : <Skeleton n={12} />}</div>}
      {data?.length === 0 && <p className="note">Список пуст.</p>}
      {data && data.length > limit && <button className="btn center" onClick={() => setLimit(limit + 60)}>Показать ещё</button>}
    </section>
  )
}
function Notices() {
  const { go, account, setAccount } = useApp()
  const { data, error, reload } = useLoad('notices', api.notices, 60000)
  if (error) return <Failure text={error} retry={reload} />
  if (!data) return <Loader text="Загружаем уведомления" />
  return (
    <section>
      <div className="head"><h2>Уведомления</h2>{data.some((n) => !n.viewed) && <button className="link" onClick={() => api.readNotices().then(() => { setAccount({ ...account, unread: 0 }); reload() }, () => {})}>Отметить прочитанными</button>}</div>
      {!data.length && <p className="note">Пока ничего нового.</p>}
      <div className="notices">{data.map((n) => <button key={n.id} className={n.viewed ? '' : 'new'} disabled={!n.slug} onClick={() => n.slug && api.detail(n.slug).then((card) => go({ page: 'title', card }), () => {})}><b>{n.title}</b><span>{n.text}</span><Ago at={n.date} /></button>)}</div>
    </section>
  )
}
function Words({ id }: { id: number }) {
  const [best, set] = useState(false)
  return <section>
    <div className="tabs" role="group" aria-label="Порядок"><button aria-pressed={!best} onClick={() => set(false)}>Новые</button><button aria-pressed={best} onClick={() => set(true)}>С лайками</button></div>
    <Comments key={String(best)} kind="user" id={id} best={best} />
  </section>
}
export function Profile({ id }: { id?: number }) {
  const { account, entries, seen, setAccount, back, cfg, setConfig, say } = useApp()
  const own = !id || id === account.person?.id
  const [bell, setBell] = useState(false), [part, setPart] = useState<'lists' | 'words' | 'reviews' | 'likes'>('lists')
  const { data, error, reload } = useLoad(own ? undefined : 'person/' + id, () => api.person(id!), 120000)
  const p = own ? account.person : data, first = p ? tabs.find(([k]) => p.counts[k])?.[0] ?? 0 : 0
  const list = useLoad(p ? 'list/' + p.id + '/' + first : undefined, () => api.personList(p!.id, first), 120000)
  const cards = [...(own ? entries.map((e) => e.card) : []), ...(list.data ?? [])].filter((c, i, all) => all.findIndex((x) => x.slug === c.slug) === i)
  if (own && !p) return <Login />
  if (error) return <div className="page"><button className="link" onClick={back}><ArrowLeft />Назад</button><Failure text={error} retry={reload} /></div>
  if (!p) return <div className="page"><Loader text="Открываем профиль" /></div>
  const online = Date.now() / 1000 - p.lastOnline < 600
  const watched = own ? Object.values(seen).reduce((n, r) => n + r.episodes.length, 0) : 0
  const facts: [number, string][] = [[watched, plural(watched, 'серия', 'серии', 'серий') + ' посмотрено'], [Math.round(p.watchedSeconds / 3600), 'часов просмотра'], [p.daysOnline, 'дней на сайте'], [p.friends, 'друзей'], [p.comments, 'комментариев'], [p.reviews, 'рецензий'], [p.posts, 'постов']].filter(([n]) => n) as [number, string][]
  const parts = [['lists', 'Списки'], ['words', own ? 'Мои комментарии' : 'Комментарии'], ['reviews', 'Рецензии'], ...(own ? [['likes', 'Мои лайки']] : [])] as [typeof part, string][]
  return (
    <div className="page profile">
      <Light cards={cards} kicker={<>{!own && <button className="link" onClick={back}><ArrowLeft />Назад</button>}{facts[0] ? facts[0][0].toLocaleString('ru') + ' ' + facts[0][1] : 'профиль'}</>} title={<><Avatar src={p.avatar} name={p.nickname} />{p.nickname}</>}>
        <p>{online ? 'в сети' : p.lastOnline ? <>последний визит <Ago at={p.lastOnline} /></> : ''}{p.registered > 0 && <><br />на сайте с {dayText(p.registered)}</>}</p>
        {own && <div className="buttons">
          <button className="btn" aria-pressed={bell} onClick={() => setBell(!bell)}><Bell />Уведомления{!!account.unread && <small>{account.unread}</small>}</button>
          <button className="btn" onClick={() => api.logout().then((a) => { forgetCache(''); setAccount(a); say('Вы вышли из аккаунта') })}><LogOut />Выйти</button>
        </div>}
      </Light>
      {p.about && <p className="about">{p.about}</p>}
      <div className="numbers">{facts.slice(1).map(([n, name]) => <span key={name}><b><Count n={n} /></b>{name}</span>)}</div>
      {own && <button className="toggle" role="switch" aria-checked={cfg.presence} onClick={() => api.save({ ...cfg, presence: !cfg.presence }).then(setConfig, (e) => say(errorText(e)))}><span>Показывать на сайте, что я в сети<small className="dim">Отметка обновляется, пока открыто приложение</small></span><i /></button>}
      {own && bell ? <Notices /> : <>
        <div className="parts" role="group" aria-label="Разделы профиля">{parts.map(([k, name]) => <button key={k} aria-pressed={k === part} onClick={() => setPart(k)}>{name}</button>)}</div>
        {part === 'lists' ? <Lists key={p.id} person={p} /> : part === 'words' ? <Words key={p.id} id={p.id} /> : part === 'reviews' ? <PersonReviews id={p.id} /> : <MyLikes />}
      </>}
    </div>
  )
}
