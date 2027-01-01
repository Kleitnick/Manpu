import { useState } from 'react'
import { ArrowRight, Check, LogOut } from 'lucide-react'
import type { Place, PlaceKey, Taste } from '../src/model'
import { Light } from './Glow'
import { api, Avatar, Cover, errorText, Failure, forgetCache, keepFront, lastKnown, Loader, Poster, Row, Skeleton, step, units, useApp, useLoad } from './kit'

const readOff = (): string[] => { try { const v = JSON.parse(localStorage.getItem('taste-off') || '[]'); return Array.isArray(v) ? v : [] } catch { return [] } }
const why = (names: string[]) => 'похоже на «' + (names[0].length > 34 ? names[0].slice(0, 32).replace(/\s+\S*$/, '') + '…' : names[0]) + '»'
// The advice depends on the shelf, so a new favourite asks for it anew.
export function useTaste(ready = true) {
  const { entries, account } = useApp(), [off, set] = useState(readOff)
  const key = 'taste/' + [off.length, off.join(), entries.length, entries.filter((e) => e.favorite).length, account.person?.id].join('|')
  const load = useLoad<Taste>(key, async () => { const t = await api.taste(off); keepFront('taste', t); return t }, 1800000, ready)
  const change = (next: string[]) => { localStorage.setItem('taste-off', JSON.stringify(next)); set(next) }
  return { ...load, data: load.data ?? lastKnown<Taste>('taste'), fresh: !!load.data, off, change }
}
export function TasteRow({ ready }: { ready: boolean }) {
  const { go } = useApp(), { data } = useTaste(ready)
  if (!data?.items.length) return null
  return (
    <section>
      <div className="head"><h2>На ваш вкус</h2><button className="link" onClick={() => go({ page: 'taste' })}>Все советы<ArrowRight /></button></div>
      <Row label="На ваш вкус">{data.items.slice(0, 24).map((x, i) => <Cover key={x.card.slug} card={x.card} i={i} note={why(x.because)} />)}</Row>
    </section>
  )
}
export function TastePage() {
  const { go } = useApp(), { data, fresh, error, reload, off, change } = useTaste()
  const on = data?.seeds.filter((s) => !off.includes(s.card.slug)) ?? []
  if (!data) return <div className="page">{error ? <Failure text={error} retry={reload} /> : <Loader text="Смотрим, что вам нравится" />}</div>
  return (
    <div className="page">
      <Light cards={data.items.map((x) => x.card)} title={<>На ваш<br />вкус</>} kicker={data.seeds.length ? 'по ' + units(on.length, 'вашему аниме', 'вашим аниме', 'вашим аниме') : 'пока не с чего начать'}>
        {!!data.genres?.length && <p>вы чаще выбираете<br />{data.genres.slice(0, 3).join(', ').toLowerCase()}</p>}
      </Light>
      {!data.seeds.length ? <p className="note">Отметьте аниме кнопкой «На полку» или посмотрите пару серий, и здесь появятся советы. <button className="link" onClick={() => go({ page: 'catalog' })}>Открыть каталог</button></p> : <>
        <section>
          <div className="head"><h2>На чём основано</h2><span className="dim">нажмите, чтобы убрать или вернуть</span></div>
          <Row label="На чём основано">{data.seeds.map((s, i) => { const used = !off.includes(s.card.slug); return <button key={s.card.slug} className="seed rise" style={step(i)} aria-pressed={used} title={s.card.title} onClick={() => change(used ? [...off, s.card.slug] : off.filter((x) => x !== s.card.slug))}><span><Poster card={s.card} />{used && <i><Check /></i>}</span><b>{s.card.title}</b><small>{s.why}</small></button> })}</Row>
        </section>
        {data.next.length > 0 && <section><div className="head"><h2>Продолжения, которых вы не видели</h2></div><Row label="Продолжения">{data.next.map((c, i) => <Cover key={c.slug} card={c} i={i} />)}</Row></section>}
        <section>
          <div className="head"><h2>Вам может понравиться</h2></div>
          {error && !fresh && <Failure text={error} retry={reload} />}
          <div className={'grid' + (fresh ? '' : ' waiting')}>{data.items.map((x, i) => <Cover key={x.card.slug} card={x.card} i={i % 30} note={why(x.because)} />)}{!data.items.length && !fresh && <Skeleton n={12} />}</div>
          {fresh && !data.items.length && <p className="note">Включите хотя бы одно аниме выше.</p>}
        </section>
        <p className="dim">Советы собираются на вашем компьютере. Сайту известно только, про какие аниме спросили.</p>
      </>}
    </div>
  )
}
const art: Record<PlaceKey, string> = { shikimori: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 3.2a6.8 6.8 0 0 1 6.6 5.2H15a3.4 3.4 0 1 0 0 3.2h3.6A6.8 6.8 0 1 1 12 5.2z', aniliberty: 'M12 2.5 21 20.5h-4.6l-1.5-3.2H9.1l-1.5 3.2H3zm0 7.3-1.7 3.9h3.4z' }
export function Places() {
  const { say } = useApp(), { data, reload } = useLoad<Place[]>('places', api.places, 1000), [busy, set] = useState<PlaceKey>()
  const after = () => { forgetCache('taste/'); forgetCache('places'); reload() }
  const enter = async (p: Place, how: 'login' | 'register') => { set(p.key); try { const list = await api.placeEnter(p.key, how); after(); const t = list.find((x) => x.key === p.key)?.person; if (t) say(p.name + ': ' + t.name + ', ' + units(t.titles, 'аниме', 'аниме', 'аниме') + ' в списках') } catch (e) { say(errorText(e)) } set(undefined) }
  return <div className="places">{(data ?? []).map((p) => (
    <div key={p.key}>
      {p.person?.avatar ? <Avatar src={p.person.avatar} name={p.person.name} /> : <i><svg viewBox="0 0 24 24" fill="currentColor" fillRule="evenodd" aria-hidden="true"><path d={art[p.key]} /></svg></i>}
      <span><b>{p.name}</b><small>{busy === p.key ? 'Продолжите в открывшемся окне' : p.person ? p.person.name + ' · ' + units(p.person.titles, 'аниме', 'аниме', 'аниме') + ' в списках' : 'Ваши оценки пойдут в советы «На ваш вкус»'}</small></span>
      {p.person ? <button className="btn" onClick={() => api.placeLeave(p.key).then(after)}><LogOut />Выйти</button> : <><button className="btn" onClick={() => enter(p, 'register')}>Регистрация</button><button className="btn main" onClick={() => enter(p, 'login')}>Войти</button></>}
    </div>
  ))}</div>
}
