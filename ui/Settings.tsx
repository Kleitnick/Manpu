import { useEffect, useState } from 'react'
import { ArrowDown, ArrowUp, Check, Eye, EyeOff, GripVertical, RefreshCw, WifiOff } from 'lucide-react'
import type { Check as Result, Config } from '../src/model'
import { api, errorText, morph, useApp } from './kit'
import { PrivacySettings } from './Friends'
import { Places } from './Taste'
import { blockNames, menuNames, normalizePrefs, type Item } from './prefs'

function Sorter<K extends string>({ items, names, locked, change }: { items: Item<K>[]; names: Record<K, string>; locked?: K; change: (items: Item<K>[]) => void }) {
  const [drag, setDrag] = useState<number>()
  const move = (from: number, to: number) => {
    if (to < 0 || to >= items.length) return
    const next = [...items]
    next.splice(to, 0, next.splice(from, 1)[0])
    morph(() => change(next))
  }
  return (
    <ol className="rank">{items.map((m, i) => (
      <li key={m.key} className={m.on ? '' : 'hid'} draggable onDragStart={() => setDrag(i)} onDragEnd={() => setDrag(undefined)} onDragOver={(e) => e.preventDefault()} onDrop={() => drag !== undefined && move(drag, i)}>
        <GripVertical /><span>{names[m.key]}</span>
        <button className="icon" disabled={m.key === locked} aria-pressed={m.on} aria-label={(m.on ? 'Скрыть: ' : 'Показать: ') + names[m.key]} title={m.key === locked ? 'Этот раздел всегда виден' : m.on ? 'Скрыть' : 'Показать'} onClick={() => change(items.map((x) => (x === m ? { ...x, on: !x.on } : x)))}>{m.on ? <Eye /> : <EyeOff />}</button>
        <button className="icon" aria-label={names[m.key] + ' выше'} disabled={!i} onClick={() => move(i, i - 1)}><ArrowUp /></button><button className="icon" aria-label={names[m.key] + ' ниже'} disabled={i === items.length - 1} onClick={() => move(i, i + 1)}><ArrowDown /></button>
      </li>))}</ol>
  )
}
function Choice<K extends string>({ label, value, options, change }: { label: string; value: K; options: [K, string][]; change: (v: K) => void }) {
  return <div className="choice"><h3>{label}</h3><div className="tabs" role="group" aria-label={label}>{options.map(([k, name]) => <button key={k} aria-pressed={k === value} onClick={() => change(k)}>{name}</button>)}</div></div>
}
export function Settings({ part }: { part?: string }) {
  useEffect(() => { if (part) document.getElementById(part)?.scrollIntoView({ block: 'start' }) }, [part])
  const { cfg, setConfig, say } = useApp()
  const { prefs, setPrefs } = useApp()
  const [net, setNet] = useState({ mode: cfg.mode, address: cfg.address, token: cfg.token }), [drag, setDrag] = useState<number>(), [checks, setChecks] = useState<Result[]>(), [busy, setBusy] = useState(false), [error, setError] = useState('')
  const save = (patch: Partial<Config>, done?: string) => api.save({ ...cfg, ...patch }).then((c) => { setConfig(c); setError(''); if (done) say(done) }, (e) => setError(errorText(e)))
  const move = (from: number, to: number) => {
    const order = [...cfg.playerOrder]
    if (to < 0 || to >= order.length) return
    order.splice(to, 0, order.splice(from, 1)[0])
    void save({ playerOrder: order })
  }
  const switches: [keyof Config, string, string][] = [['autoSkip', 'Пропускать опенинг и эндинг', 'Там, где на сайте отмечено время'], ['autoNext', 'Включать следующую серию', 'С обратным отсчётом и отменой'], ['skin', 'Своё оформление Kodik и Alloha', 'Кнопки «Манпу» вместо кнопок плеера'], ['strict', 'Только плеер Yummy', 'Без рекламы, но серий меньше']]
  const dirty = net.mode !== cfg.mode || net.address !== cfg.address || net.token !== cfg.token
  return (
    <div className="page settings">
      <div className="head big"><h1>Настройки</h1></div>
      <section><h2>Анимации</h2><div>
        <button className="toggle" role="switch" aria-checked={prefs.motion} onClick={() => setPrefs({ ...prefs, motion: !prefs.motion })}><span>Плавные анимации<small className="dim">Живые цифры, прокрутка и переходы</small></span><i /></button>
      </div></section>
      <section><h2>Меню</h2><div>
        <Choice label="Где показывать" value={prefs.place} options={[['top', 'Сверху'], ['left', 'Слева']]} change={(place) => setPrefs({ ...prefs, place })} />
        <Sorter items={prefs.menu.filter(m => !window.mobile || m.key !== 'friends')} names={menuNames} locked="home" change={(menu) => setPrefs({ ...prefs, menu })} />
      </div></section>
      <section><h2>Главная</h2><div>
        <p className="dim">Перетащите блоки в нужном порядке или скройте лишние.</p>
        <Sorter items={prefs.blocks} names={blockNames} change={(blocks) => setPrefs({ ...prefs, blocks })} />
        <button className="link" onClick={() => { setPrefs(normalizePrefs({})); say('Вид сброшен') }}>Вернуть вид по умолчанию</button>
      </div></section>
      <section><h2>Просмотр</h2><div>
        <h3>Порядок плееров</h3><p className="dim">Первым откроется верхний. {window.mobile ? 'Плеер можно сменить в списке серий.' : 'Если он не ответит, включится следующий.'}</p>
        <ol className="rank">{cfg.playerOrder.map((name, i) => (
          <li key={name} draggable onDragStart={() => setDrag(i)} onDragEnd={() => setDrag(undefined)} onDragOver={(e) => e.preventDefault()} onDrop={() => drag !== undefined && move(drag, i)}>
            <GripVertical /><b>{i + 1}</b><span>{name}</span>
            <button className="icon" aria-label={name + ' выше'} disabled={!i} onClick={() => move(i, i - 1)}><ArrowUp /></button><button className="icon" aria-label={name + ' ниже'} disabled={i === cfg.playerOrder.length - 1} onClick={() => move(i, i + 1)}><ArrowDown /></button>
          </li>))}</ol>
        {switches.filter(([k]) => !window.mobile || k === 'strict').map(([k, name, hint]) => <button key={k} className="toggle" role="switch" aria-checked={!!cfg[k]} onClick={() => save({ [k]: !cfg[k] })}><span>{name}<small className="dim">{hint}</small></span><i /></button>)}
      </div></section>
      {!window.mobile && <><section id="places"><h2>Другие сайты</h2><div><Places /><p className="dim">Вход и регистрация проходят на странице самого сайта, пароль программа не видит. Оттуда берутся имя и списки аниме.</p></div></section>
      <PrivacySettings />
      </>}
      <section><h2>Подключение</h2><div>{!window.mobile && <>
        <label>Соединение<select value={net.mode} onChange={(e) => setNet({ ...net, mode: e.target.value as Config['mode'] })}><option value="system">{window.manpuMac ? 'Как в macOS' : 'Как в Windows'}</option><option value="direct">Напрямую</option><option value="http">HTTP-прокси</option><option value="socks5">SOCKS5-прокси</option></select></label>
        {['http', 'socks5'].includes(net.mode) && <label>Адрес прокси<input placeholder="127.0.0.1:1080" value={net.address} onChange={(e) => setNet({ ...net, address: e.target.value })} /></label>}
        </>}
        <label>Публичный токен приложения YummyAnime<input type="password" autoComplete="off" placeholder="Необязательно" value={net.token} onChange={(e) => setNet({ ...net, token: e.target.value })} /></label>
        {error && <p className="note" role="alert">{error}</p>}
        <div className="buttons"><button className="btn main" disabled={!dirty} onClick={() => save(net, 'Подключение сохранено')}>Сохранить</button>
          <button className="btn" disabled={busy || dirty} onClick={() => { setBusy(true); api.check().then(setChecks, (e) => setError(errorText(e))).finally(() => setBusy(false)) }}><RefreshCw className={busy ? 'spin' : ''} />Проверить сеть</button></div>
        {checks?.map((c) => <p key={c.name} className="check">{c.ok ? <Check /> : <WifiOff />}{c.name}<span className="dim">{c.info}</span></p>)}
      </div></section>
    </div>
  )
}
