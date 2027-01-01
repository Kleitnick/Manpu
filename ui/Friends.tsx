import { useRef, useState } from 'react'
import { ArrowLeft, Check, ChevronRight, Copy, DoorOpen, EyeOff, Ghost, LogIn, LogOut, Plus, UserMinus, UserPlus, Users, X } from 'lucide-react'
import type { Card, Friend, MemberState, Privacy, RoomView, SharedTitle, SignInWay, SocialAct } from '../src/model'
import { Fan, Light } from './Glow'
import { CodeField, InviteCard } from './Invite'
import { Ago, api, Avatar, Count, errorText, forgetCache, morph, plural, Poster, step, units, useApp, useLoad } from './kit'

// Every button here talks to the main process and may be refused with a reason.
export function useSocial() {
  const { setSocial, say } = useApp()
  return (act: SocialAct, done?: string) => api.socialAct(act).then((s) => { setSocial(s); if (done) say(done); return true }, (e) => { say(errorText(e)); return false })
}
const switches: [Exclude<keyof Privacy, 'on' | 'who' | 'name' | 'avatar' | 'hidden'>, string, string][] = [
  ['online', 'Показывать, что я в сети', 'Если выключить, друзья всегда видят «не в сети»'],
  ['now', 'Показывать, что я сейчас смотрю', 'Название и номер серии'],
  ['stats', 'Показывать счёт', 'Сколько серий и аниме просмотрено'],
  ['titles', 'Показывать просмотренные аниме', 'Список с числом серий, без комментариев и лайков'],
  ['invites', 'Разрешить звать меня и проситься ко мне', 'Без этого совместный просмотр начинаете только вы'],
  ['requests', 'Принимать новые заявки', 'Если выключить, по вашему коду никто не постучится'],
]
// Watching together starts with a person: an account of the site or a ghost for one evening.
export function Door({ title = 'Кем войти в зал' }: { title?: string }) {
  const { account, setAccount } = useApp(), act = useSocial()
  const [busy, set] = useState(''), [error, setError] = useState('')
  const enter = async (way?: SignInWay) => {
    set(way ?? 'account')
    setError('')
    try {
      if (way) {
        const a = await api.signIn(way)
        forgetCache('')
        setAccount(a)
      }
      await act({ do: 'enter', who: 'account' })
    } catch (e) {
      setError(errorText(e))
    }
    set('')
  }
  const p = account.person
  return (
    <div className="door">
      <h2>{title}</h2>
      {p ? <button disabled={!!busy} onClick={() => enter()}><Avatar src={p.avatar} name={p.nickname} /><span><b>{p.nickname}</b><small>Ваш аккаунт YummyAnime</small></span><ChevronRight /></button> : <>
        <button disabled={!!busy} onClick={() => enter('mail')}><i><LogIn /></i><span><b>Войти в YummyAnime</b><small>Имя и аватар возьмём из профиля</small></span><ChevronRight /></button>
        <button disabled={!!busy} onClick={() => enter('register')}><i><UserPlus /></i><span><b>Зарегистрироваться</b><small>Аккаунт создаётся на сайте</small></span><ChevronRight /></button></>}
      <button disabled={!!busy} onClick={() => act({ do: 'enter', who: 'ghost' })}><i><Ghost /></i><span><b>Режим призрака</b><small>Без аккаунта, друзей и статистики, только по приглашению</small></span><ChevronRight /></button>
      {busy && busy !== 'account' && <p className="dim" role="status">Продолжите в открывшемся окне.</p>}
      {error && <p className="dim" role="alert">{error}</p>}
      <p className="dim">Компьютеры связываются напрямую, поэтому те, с кем вы смотрите, могут узнать ваш IP-адрес.</p>
    </div>
  )
}
function Me() {
  const { social } = useApp(), act = useSocial(), p = social.privacy, ghost = p.who === 'ghost'
  return <div className="me-card">{ghost ? <span className="avatar ghost"><Ghost /></span> : <Avatar src={p.avatar} name={p.name} />}<span><b>{p.name}</b><small>{ghost ? 'Имя на один вечер, вас никто не видит' : 'Так вас видят друзья'}</small></span>
    {ghost ? <button className="btn" onClick={() => act({ do: 'privacy', privacy: { ...p, on: false } })}>Перестать быть призраком</button> : <button className="btn" title="Друзья увидят, что вы не в сети" onClick={() => act({ do: 'enter', who: 'ghost' })}><Ghost />Стать призраком</button>}</div>
}
export function PrivacySettings() {
  const { social } = useApp(), act = useSocial(), p = social.privacy
  const set = (patch: Partial<Privacy>) => act({ do: 'privacy', privacy: { ...p, ...patch } })
  return (
    <section id="privacy"><h2>Друзья и приватность</h2><div>
      {social.gate ? <Door title="Друзья выключены" /> : <>
        <Me />
        {p.who === 'ghost' ? <p className="dim">Призрак ничего не показывает и никого не видит. Ваши друзья, список и настройки ждут, пока вы вернётесь в аккаунт.</p> : <>
          {switches.map(([k, text, hint]) => <button key={k} className="toggle" role="switch" aria-checked={p[k]} onClick={() => set({ [k]: !p[k] })}><span>{text}<small className="dim">{hint}</small></span><i /></button>)}
          <h3>Скрытые аниме</h3>
          {p.hidden.length ? <ul className="hidden-titles">{p.hidden.map((c) => <li key={c.slug}><span>{c.title}</span><button className="icon" aria-label={'Больше не скрывать: ' + c.title} title="Больше не скрывать" onClick={() => set({ hidden: p.hidden.filter((x) => x.slug !== c.slug) })}><X /></button></li>)}</ul> :
            <p className="dim">Отдельное аниме можно скрыть на его странице. Оно не попадёт ни в счёт, ни в список.</p>}
        </>}
        <button className="link" onClick={() => set({ on: false })}>Выключить друзей и совместный просмотр</button>
        <p className="dim">Компьютеры связываются напрямую, без сервера посередине. Поэтому друзья могут узнать ваш IP-адрес, а прокси из раздела «Подключение» на эту связь не действует.</p>
      </>}
    </div></section>
  )
}
const score = (f: Friend) => f.stats?.episodes === undefined ? '' : [units(f.stats.episodes, 'серия', 'серии', 'серий'), units(f.stats.titles ?? 0, 'аниме', 'аниме', 'аниме'), f.stats.finished ? f.stats.finished + ' до конца' : ''].filter(Boolean).join(' · ')
export function FriendAct({ f }: { f: Friend }) {
  const { social, room } = useApp(), act = useSocial()
  const inside = f.now?.room
  if (!f.online || !f.open || !f.now || room || social.invites.some((i) => i.from === f.id)) return null
  return <button className="btn" disabled={social.called.includes(f.id) || (!!inside && inside.size >= inside.max)} onClick={() => act({ do: 'knock', id: f.id })}><DoorOpen />{social.called.includes(f.id) ? 'Ждём ответа' : inside && inside.size >= inside.max ? 'Мест нет' : 'Смотреть вместе'}</button>
}
function Person({ f, i, lead }: { f: Friend; i: number; lead: boolean }) {
  const { go } = useApp()
  return (
    <div className={'person rise' + (f.online ? ' on' : '')} style={step(i)}>
      <button className="person-main" onClick={() => go({ page: 'friend', id: f.id })}><Avatar src={f.avatar} name={f.name} />
        <span><b>{f.name}</b><small>{f.online ? (f.now ? 'Серия ' + f.now.episode + ' · ' + f.now.card.title : 'В сети') : f.lastSeen ? <>В сети <Ago at={f.lastSeen / 1000} /></> : 'Не в сети'}</small>{score(f) && <small>{score(f)}</small>}</span></button>
      {!lead && <FriendAct f={f} />}
      {f.now && !lead && <button className="person-pic" title={f.now.card.title} aria-label={'Открыть: ' + f.now.card.title} onClick={() => go({ page: 'title', card: f.now!.card })}><Poster card={f.now.card} /></button>}
    </div>
  )
}
export function FriendsPage() {
  const { social, go, entries, live, say } = useApp(), act = useSocial(), fan = useRef<HTMLDivElement>(null)
  if (social.gate) return <div className="login"><Fan cards={(entries.length ? entries.map((e) => e.card) : live.feed?.topCarousel.items ?? []).slice(0, 5)} scene={fan} /><div className="login-card"><h1>Друзья</h1><Door title="Смотрите вместе, до четырёх человек" /></div></div>
  const ghost = social.privacy.who === 'ghost'
  const friends = social.friends.filter((f) => f.rel === 'friend'), asks = social.friends.filter((f) => f.rel === 'asks'), sent = social.friends.filter((f) => f.rel === 'sent')
  const online = friends.filter((f) => f.online).length, watching = friends.filter((f) => f.now), first = watching[0]
  return (
    <div className="page crew">
      {first ? <Light cards={[first.now!.card]} kicker={online + ' в сети'} title={<><Avatar src={first.avatar} name={first.name} />{first.name}</>}>
        <p>смотрит серию {first.now!.episode}<br />{first.now!.card.title}</p><div className="buttons"><FriendAct f={first} /></div>
      </Light> : <div className="crew-head"><h1>{ghost ? 'Вы призрак' : 'Друзья'}</h1><p>{ghost ? 'Войдите по приглашению или включите серию и покажите свой QR-код' : online ? online + ' в сети' : friends.length ? 'Сейчас никого нет в сети' : 'Пока никого, но это поправимо'}</p></div>}
      <div className={'crew-cols' + (ghost ? ' solo' : '')}>
        {!ghost && <div>
          {asks.length > 0 && <section><h2>Хотят в друзья</h2><div className="people">{asks.map((f) => (
            <div key={f.id} className="person"><div className="person-main"><Avatar src={f.avatar} name={f.name} /><span><b>{f.name}</b><small>Прислал заявку по вашему коду</small></span></div>
              <button className="btn main" onClick={() => act({ do: 'accept', id: f.id }, f.name + ' теперь в друзьях')}><Check />Принять</button><button className="icon" title="Отклонить" aria-label={'Отклонить: ' + f.name} onClick={() => act({ do: 'decline', id: f.id })}><X /></button></div>))}</div></section>}
          {friends.length > 0 ? <section>{(asks.length > 0 || !!first) && <h2>Друзья</h2>}<div className="people">{friends.map((f, i) => <Person key={f.id} f={f} i={i} lead={f === first} />)}</div></section> :
            !asks.length && <section className="crew-empty"><h2>С чего начать</h2><ol><li>Скопируйте свой код и отправьте другу</li><li>Друг вставит его у себя в «Манпу», а вы примете заявку</li><li>Откройте аниме и нажмите «Вместе»</li></ol></section>}
          {sent.length > 0 && <section><h2>Ждут ответа</h2><div className="people">{sent.map((f) => (
            <div key={f.id} className="person"><div className="person-main"><Avatar src="" name="?" /><span><b>{f.name}</b><small>Дойдёт, когда вы оба будете в сети</small></span></div><button className="btn" onClick={() => act({ do: 'remove', id: f.id })}>Отозвать</button></div>))}</div></section>}
        </div>}
        <aside>
          {!ghost && <><h2>Ваш код</h2>
            {social.code ? <button className="my-code" title="Скопировать" onClick={() => api.copyCode('friend').then(() => say('Код скопирован'), (e) => say(errorText(e)))}><code>{social.code.slice(0, 10)}…{social.code.slice(-6)}</code><Copy /></button> :
              <p className="dim" role="status">{social.error ?? 'Выходим на связь'}</p>}</>}
          <h2>{ghost ? 'Войти в комнату' : 'Добавить друга или войти'}</h2>
          <CodeField ghost={ghost} />
          <Me />
          {!ghost && <><button className="link" onClick={() => go({ page: 'settings', part: 'privacy' })}><EyeOff />Что видят друзья</button></>}
        </aside>
      </div>
    </div>
  )
}
const parts = { all: 'Всё', both: 'Смотрели оба', done: 'До конца', mine: 'Вы ещё не смотрели' }
export function FriendPage({ id }: { id: string }) {
  const { social, seen, go, back } = useApp(), act = useSocial()
  const f = social.friends.find((x) => x.id === id && x.rel === 'friend')
  const { data } = useLoad(f ? 'friend/' + id + '/' + f.stats?.at : undefined, () => api.friendTitles(id), 5000)
  const [part, set] = useState<keyof typeof parts>('all'), [limit, setLimit] = useState(60), [sure, setSure] = useState(false)
  if (!f) return <div className="page"><button className="link" onClick={back}><ArrowLeft />Назад</button><p className="note">Этого друга больше нет в списке.</p></div>
  const list = data ?? [], mine = (t: SharedTitle) => !!seen[t.card.slug]?.episodes.length, whole = (t: SharedTitle) => t.total > 0 && t.seen >= t.total
  const fits = { all: () => true, both: mine, done: whole, mine: (t: SharedTitle) => !mine(t) }, shown = list.filter(fits[part])
  const facts = f.stats?.episodes === undefined ? [] : ([[f.stats.episodes, plural(f.stats.episodes, 'серия', 'серии', 'серий')], [f.stats.titles ?? 0, 'аниме начато'], [f.stats.finished ?? 0, 'досмотрено до конца'], ...(list.length ? [[list.filter(mine).length, 'смотрели оба']] : [])] as [number, string][])
  return (
    <div className="page profile">
      <Light cards={[...(f.now ? [f.now.card] : []), ...list.map((t) => t.card)].filter((c, i, all) => all.findIndex((x) => x.slug === c.slug) === i)} title={<><Avatar src={f.avatar} name={f.name} />{f.name}</>}
        kicker={<><button className="link" onClick={back}><ArrowLeft />Назад</button>{f.online ? 'в сети' : 'не в сети'}</>}>
        <p>{f.now ? <>смотрит серию {f.now.episode}<br />{f.now.card.title}</> : !f.online && f.lastSeen ? <>последний раз <Ago at={f.lastSeen / 1000} /></> : ''}</p>
        <div className="buttons"><FriendAct f={f} />
          {sure ? <><button className="btn" onClick={() => act({ do: 'remove', id }, f.name + ' больше не в друзьях').then((ok) => ok && back())}>Точно удалить</button><button className="btn" onClick={() => setSure(false)}>Оставить</button></> : <button className="btn" onClick={() => setSure(true)}><UserMinus />Удалить из друзей</button>}</div>
      </Light>
      {facts.length > 0 && <div className="numbers">{facts.map(([n, name]) => <span key={name}><b><Count n={n} /></b>{name}</span>)}</div>}
      <button className="toggle" role="switch" aria-checked={f.shy} onClick={() => act({ do: 'shy', id, on: !f.shy })}><span>Скрыть мой просмотр только от этого друга<small className="dim">Не увидит ни счёт, ни список, ни что вы смотрите сейчас</small></span><i /></button>
      {list.length ? <section>
        <div className="tabs" role="group" aria-label="Аниме друга">{Object.entries(parts).map(([k, name]) => <button key={k} aria-pressed={k === part} onClick={() => { morph(() => set(k as typeof part)); setLimit(60) }}>{name}<small>{list.filter(fits[k as typeof part]).length}</small></button>)}</div>
        <div className="grid">{shown.slice(0, limit).map((t, i) => (
          <button key={t.card.slug} className="cover rise" style={step(i % 60)} onClick={(e) => go({ page: 'title', card: t.card }, e.currentTarget.querySelector<HTMLElement>('.cover-art'))}>
            <span className="cover-art"><Poster card={t.card} />{t.total > 0 && t.seen > 0 && <span className="done"><i><b style={{ transform: `scaleX(${Math.min(1, t.seen / t.total)})` }} /></i></span>}</span>
            <span className="caption">{t.card.title}</span><span className="dim">{!t.seen ? 'Первая серия начата' : whole(t) ? 'До конца' : t.total ? t.seen + ' из ' + t.total : units(t.seen, 'серия', 'серии', 'серий')}{mine(t) && ' · у вас ' + seen[t.card.slug].episodes.length}</span>
          </button>))}</div>
        {!shown.length && <p className="note">Таких аниме нет.</p>}
        {shown.length > limit && <button className="btn center" onClick={() => setLimit(limit + 60)}>Показать ещё</button>}
      </section> : <p className="note">{f.stats?.listed ? 'Здесь появятся аниме, когда друг что-нибудь посмотрит.' : f.stats ? 'Друг не показывает, какие аниме смотрит.' : 'Список придёт, когда вы оба будете в сети.'}</p>}
    </div>
  )
}
// Who of the friends has seen this title.
export function Watchers({ card }: { card: Card }) {
  const { social, go } = useApp(), act = useSocial(), p = social.privacy
  const { data } = useLoad(p.on ? 'watchers/' + card.slug + '/' + social.friends.map((f) => f.stats?.at).join() : undefined, () => api.watchers(card.slug), 30000)
  if (social.gate || p.who === 'ghost') return null
  const hidden = p.hidden.some((c) => c.slug === card.slug)
  return (
    <div className="watchers">
      {data?.map((w) => <button key={w.id} onClick={() => go({ page: 'friend', id: w.id })}><Avatar src={social.friends.find((f) => f.id === w.id)?.avatar ?? ''} name={w.name} /><span><b>{w.name}</b><small>{w.total && w.seen >= w.total ? 'до конца' : w.seen ? w.seen + (w.total ? ' из ' + w.total : ' ' + plural(w.seen, 'серия', 'серии', 'серий')) : 'начата первая серия'}</small></span></button>)}
      <button className="link" aria-pressed={hidden} onClick={() => act({ do: 'privacy', privacy: { ...p, hidden: hidden ? p.hidden.filter((c) => c.slug !== card.slug) : [...p.hidden, card] } }, hidden ? 'Друзья снова видят это аниме' : 'Друзья не увидят это аниме')}><EyeOff />{hidden ? 'Скрыто от друзей. Показать' : 'Скрыть от друзей'}</button>
    </div>
  )
}

const stateNames: Record<MemberState, string> = { loading: 'загружает', ready: 'смотрит', late: 'догоняет', done: 'конец серии', away: 'не у экрана', failed: 'нет видео' }
export function RoomPanel() {
  const { social, room } = useApp(), act = useSocial(), [more, setMore] = useState(false)
  if (social.gate) return <Door title="Смотреть вместе" />
  const p = social.privacy, max = room?.max ?? 4
  const people = room?.members ?? [{ id: 1, name: p.name, avatar: p.avatar, state: 'ready' as MemberState, host: true, me: true }]
  const friends = social.friends.filter((f) => f.rel === 'friend' && f.online && !room?.members.some((m) => m.name === f.name && m.avatar === f.avatar)), away = social.friends.filter((f) => f.rel === 'friend' && !f.online).length
  const open = !room || (room.mine && people.length < max), alone = people.length < 2
  return (
    <>
      <section>
        <div className="seats">{Array.from({ length: max }, (_, i) => people[i]).map((m, i) => m ? (
          <div key={m.id} className={'seat ' + (room && room.paused && m.state === 'ready' ? 'paused' : m.state)} title={m.name + ': ' + (room?.paused && m.state === 'ready' ? 'на паузе' : stateNames[m.state])}><Avatar src={m.avatar} name={m.name} /><b>{m.me ? 'Вы' : m.name}</b><small>{alone ? '' : room?.paused && m.state === 'ready' ? 'на паузе' : stateNames[m.state]}</small>
            {room?.mine && !m.me && <button aria-label={'Убрать из комнаты: ' + m.name} title="Убрать из комнаты" onClick={() => act({ do: 'kick', member: m.id })}><X /></button>}</div>
        ) : <div key={'free' + i} className="seat free"><i><Plus /></i><b>свободно</b><small /></div>)}</div>
      </section>
      {open && p.who !== 'ghost' && (friends.length > 0 || alone) && <section><h2>Позвать друзей</h2>
        {friends.map((f) => <div key={f.id} className="ask"><Avatar src={f.avatar} name={f.name} /><span><b>{f.name}</b><small>{f.now ? 'Смотрит ' + f.now.card.title : 'В сети'}</small></span>
          <button className="btn" disabled={!f.open || social.called.includes(f.id)} onClick={() => act({ do: 'call', id: f.id })}>{!f.open ? 'Закрыто' : social.called.includes(f.id) ? 'Ждём' : 'Позвать'}</button></div>)}
        {!friends.length && <p className="dim">{away ? 'Сейчас никого нет в сети. Отправьте другу QR-код.' : 'Друзей пока нет. Отправьте QR-код, добавлять в друзья не обязательно.'}</p>}</section>}
      {open && <section><h2>{p.who !== 'ghost' && (friends.length > 0 || alone) ? 'Или по QR-коду' : 'Пригласить по QR-коду'}</h2>{alone || more ? <InviteCard /> : <button className="btn wide" onClick={() => setMore(true)}>Показать QR-код</button>}</section>}
      {room && <section>
        {room.mine ? <>
          <div className="choice"><span>Мест в комнате</span><div className="tabs" role="group" aria-label="Сколько мест">{[2, 3, 4].map((n) => <button key={n} aria-pressed={max === n} disabled={n < people.length} onClick={() => act({ do: 'room', max: n })}>{n}</button>)}</div></div>
          <button className="toggle" role="switch" aria-checked={room.everyone} onClick={() => act({ do: 'room', everyone: !room.everyone })}><span>Управляют все<small className="dim">Пауза, перемотка и серия</small></span><i /></button>
        </> : <p className="dim">{room.everyone ? 'Пауза, перемотка и серия общие. Озвучка и плеер у каждого свои.' : 'Паузой и перемоткой управляет только тот, кто ведёт комнату.'}</p>}
        <button className="btn wide" onClick={() => act({ do: 'leave' })}><LogOut />{room.mine ? 'Закрыть комнату' : 'Выйти из комнаты'}</button>
      </section>}
    </>
  )
}
// Calls and knocks. In the player there is no place over the video, so they sit in its upper line.
export function Calls({ bar }: { bar?: boolean }) {
  const { social } = useApp(), act = useSocial()
  const call = social.invites[0], knock = social.knocks[0]
  if (!call && !knock) return null
  const buttons = call ? <><button className="btn main" onClick={() => act({ do: 'join', id: call.from })}>Присоединиться</button><button className={bar ? 'icon' : 'btn'} aria-label="Не сейчас" onClick={() => act({ do: 'ignore', id: call.from })}>{bar ? <X /> : 'Не сейчас'}</button></> :
    <><button className="btn main" onClick={() => act({ do: 'letIn', id: knock.from })}>Впустить</button><button className={bar ? 'icon' : 'btn'} aria-label="Не сейчас" onClick={() => act({ do: 'refuse', id: knock.from })}>{bar ? <X /> : 'Не сейчас'}</button></>
  if (bar) return <div className="calls-bar" role="alert"><span><b>{call?.name ?? knock.name}</b> {call ? 'зовёт: ' + call.card.title : 'хочет смотреть с вами'}</span>{buttons}</div>
  return <div className="calls" role="alert">{call ? <Poster card={call.card} /> : <Avatar src={knock.avatar} name={knock.name} />}<div><b>{call?.name ?? knock.name} {call ? 'зовёт смотреть' : 'хочет смотреть с вами'}</b>{call && <small>{call.card.title} · серия {call.episode}</small>}<div className="buttons">{buttons}</div></div></div>
}
export function RoomPill({ room }: { room: RoomView }) {
  const act = useSocial()
  return <div className="room-pill"><Users /><span><b>{room.card.title}</b><small>{room.members.map((m) => m.name).join(', ')}</small></span><button className="btn main" onClick={() => act({ do: 'return' })}>Вернуться</button><button className="icon" aria-label={room.mine ? 'Закрыть комнату' : 'Выйти из комнаты'} title={room.mine ? 'Закрыть комнату' : 'Выйти из комнаты'} onClick={() => act({ do: 'leave' })}><LogOut /></button></div>
}
