import { useEffect, useMemo, useState } from 'react'
import { ArrowLeft, Check, Maximize2, PanelRight, PictureInPicture2, Plus, RefreshCw, SkipBack, SkipForward, Sparkles, Timer, Users } from 'lucide-react'
import type { Card, Stream } from '../src/model'
import { choices, neighbor, type VideoChoice } from '../src/video'
import { Calls, RoomPanel } from './Friends'
import { api, Avatar, Done, errorText, Mark, Sign, time, useApp, useLoad } from './kit'

const PANEL = 360, BAR = 64
const kinds = { voice: '', dub: ' · дубляж', subtitles: ' · субтитры' }
export function Watch({ card, stream: s, restart, together }: { card: Card; together?: boolean; stream?: Stream; restart: (mirror: boolean) => void }) {
  const { cfg, back, say, seen, room, social, said } = useApp()
  const watched = new Set(seen[card.slug]?.episodes)
  const { data: matrix } = useLoad('videos/' + card.slug, () => api.videos(card.slug), 600000)
  const [panel, setPanel] = useState<'video' | 'room' | ''>(() => (window.mobile ? (innerHeight > innerWidth ? 'video' : '') : together ? 'room' : innerWidth <= 1180 ? '' : (localStorage.getItem('side') as 'video' | 'room' | '') ?? 'room')), [sleep, setSleep] = useState<number | 'end' | 0>(0)
  const mini = !!s?.mini, ready = !!s && ['ready', 'waiting', 'playing'].includes(s.state)
  // The video is a separate native layer, so the panel has to push it aside.
  useEffect(() => { void api.inset(BAR, panel ? PANEL : 0) }, [panel])
  useEffect(() => { if (together || room?.id) setPanel('room') }, [together, room?.id])
  const side = (next: typeof panel) => { document.querySelector('.watch')?.classList.remove('expanded'); localStorage.setItem('side', next); setPanel(next) }
  // What somebody in the room did stays in the upper line for a moment.
  const [note, setNote] = useState('')
  useEffect(() => {
    if (!room?.note) return
    setNote(room.note.text)
    const id = setTimeout(() => setNote(''), 5000)
    return () => clearTimeout(id)
  }, [room?.note?.n])
  const shared = room && !room.away && room.card.slug === card.slug ? (room.waiting.length ? 'Ждём: ' + room.waiting.join(', ') : note) : ''
  useEffect(() => {
    if (typeof sleep !== 'number' || !sleep) return
    const id = setTimeout(() => { if (s?.state === 'playing') void api.command('pause'); setSleep(0); say('Таймер сна остановил просмотр') }, Math.max(0, sleep - Date.now()))
    return () => clearTimeout(id)
  }, [sleep, s?.state === 'playing'])
  useEffect(() => { if (sleep === 'end' && s?.nextIn !== undefined) { void api.command('cancelNext'); setSleep(0) } }, [sleep, s?.nextIn])
  const all = useMemo(() => choices(matrix ?? [], cfg), [matrix, cfg])
  const now = all.find((v) => v.video.videoId === s?.videoId)
  const best = (list: VideoChoice[]) => list.find((v) => v.player === now?.player) ?? list[0]
  const players = [...new Set(all.map((v) => v.player))]
  const series = [...new Map(all.filter((v) => v.voiceKey === now?.voiceKey).sort((a, b) => Number(a.player === now?.player) - Number(b.player === now?.player)).map((v) => [v.episode, v])).values()].sort((a, b) => Number(a.episode) - Number(b.episode))
  const select = (v?: VideoChoice) => { if (v) api.selectVideo(v.video.videoId).catch((e) => say(errorText(e))) }
  const forPlayer = (name: string) => all.find((v) => v.player === name && v.episode === now?.episode && v.voiceKey === now?.voiceKey) ?? all.find((v) => v.player === name && v.episode === now?.episode)
  useEffect(() => { document.querySelector('.watch-eps .on')?.scrollIntoView({ block: 'nearest' }) }, [s?.videoId, panel])
  return (
    <div className={'watch' + (mini ? ' mini' : '') + (panel && !mini ? ' split' : '')}>
      <div className="watch-bar">
        {!mini && <button className="icon" onClick={back} aria-label="Назад" title="Назад (Esc)"><ArrowLeft /></button>}
        <div className="watch-now" aria-live="polite"><b>{card.title}</b><small className={shared ? 'shared' : ''}>{s?.notice || shared || said || [s?.episode && 'Серия ' + s.episode, s?.voice, s?.player, s?.state === 'waiting' && 'загружается'].filter(Boolean).join(' · ')}</small></div>
        {s?.nextIn !== undefined ? <button className="btn main" onClick={() => api.command('cancelNext')}>Следующая через {s.nextIn} с. Отменить</button> :
          s?.skip && <button className="btn main pop" onClick={() => api.command('skip')}>Пропустить {s.skip === 'opening' ? 'опенинг' : 'эндинг'}</button>}
        {!mini && <Calls bar />}
        {!mini && <>
          <button className="icon" disabled={!now || !neighbor(all, now, -1)} aria-label="Предыдущая серия" title="Предыдущая серия (Ctrl + ←)" onClick={() => api.command('prev')}><SkipBack /></button>
          <button className="icon" disabled={!now || !neighbor(all, now, 1)} aria-label="Следующая серия" title="Следующая серия (Ctrl + →)" onClick={() => api.command('next')}><SkipForward /></button>
          <button className="icon" aria-label="Во весь экран" title="Во весь экран (F11)" disabled={!ready} onClick={() => api.command('full')}><Maximize2 /></button>
        </>}
        {!window.mobile && <button className="icon" aria-label={mini ? 'Вернуть в окно' : 'Мини-плеер'} title={mini ? 'Вернуть в окно (Esc)' : 'Мини-плеер поверх окон'} disabled={!ready && !mini} onClick={() => api.command('mini')}>{mini ? <Maximize2 /> : <PictureInPicture2 />}</button>}
        {!mini && <>
          {!window.mobile && (!social.gate ? <button className="crowd" aria-label="Смотреть вместе" title={room ? room.members.map((m) => m.name).join(', ') : 'Смотреть вместе'} aria-expanded={panel === 'room'} onClick={() => side(panel === 'room' ? '' : 'room')}>{(room?.members ?? [{ id: 1, ...social.privacy }]).map((m) => <Avatar key={m.id} src={m.avatar} name={m.name} />)}{(!room || (room.mine && room.members.length < room.max)) && <i><Plus /></i>}</button> :
            <button className="icon" aria-label="Смотреть вместе" title="Смотреть вместе" aria-expanded={panel === 'room'} onClick={() => side(panel === 'room' ? '' : 'room')}><Users /></button>)}
          <button className="icon" aria-label="Боковая панель" title="Боковая панель" aria-expanded={!!panel} onClick={() => side(panel ? '' : room ? 'room' : 'video')}><PanelRight /></button>
        </>}
      </div>
      <div className="watch-stage">
        {window.mobile && ready && s.videoId && <iframe title="Плеер" key={s.videoId} src={window.mobile.video(s.videoId)}
          sandbox="allow-scripts allow-same-origin allow-presentation" allow="autoplay; fullscreen; picture-in-picture" allowFullScreen />}
        {!s || s.state === 'loading' ? <div className="watch-wait" role="status"><span className="spin"><Mark /></span><p>{s?.message || 'Загружаем плеер'}</p></div> : !ready && (
          <div className="watch-wait" role="alert"><Sign kind="sweat" />
            <h2>{s.state === 'confirm' ? 'Незнакомый домен' : s.state === 'empty' ? 'Нет доступных серий' : 'Видео не запустилось'}</h2><p>{s.message}</p>
            {s.failures?.map((f) => <p key={f.player} className="dim">{f.player}: {f.reason}</p>)}
            <div className="buttons">{s.pendingHost ? <><button className="btn main" onClick={() => api.confirmHost(s.pendingHost!, true)}>Открыть {s.pendingHost}</button><button className="btn" onClick={() => api.confirmHost(s.pendingHost!, false)}>Не открывать</button></> :
              <><button className="btn main" onClick={() => restart(false)}>Повторить</button>{window.mobile ? <button className="btn" onClick={() => api.openLink('https://yummyani.me/catalog/item/' + card.slug)}>На YummyAnime</button> : <button className="btn" onClick={() => restart(true)}><RefreshCw />Через другое зеркало</button>}</>}</div>
          </div>
        )}
      </div>
      {panel && !mini && <aside className={'watch-panel ' + panel}>
        {!window.mobile && <div className="tabs side-tabs" role="group" aria-label="Боковая панель"><button aria-pressed={panel === 'room'} onClick={() => side('room')}>Вместе</button><button aria-pressed={panel === 'video'} onClick={() => side('video')}>Серии и плеер</button></div>}
        {panel === 'room' ? <RoomPanel /> : <>
        <h2>Плеер</h2>
        {window.mobile && <button className="link" onClick={() => api.openLink('https://yummyani.me/catalog/item/' + card.slug)}>Открыть на YummyAnime</button>}
        <div className="watch-players">{players.map((name) => { const v = forPlayer(name); return <button key={name} disabled={!v} aria-pressed={name === now?.player} onClick={() => select(v)}>{name === now?.player && <Check />}{name}</button> })}</div>
        <label>Озвучка<select value={now?.voiceKey ?? ''} disabled={!now} onChange={(e) => select(best(all.filter((v) => v.voiceKey === e.target.value && v.episode === now?.episode)))}>
          {!now && <option value="">Загружаем</option>}
          {matrix?.map((v) => <option key={v.key} value={v.key} disabled={!all.some((x) => x.voiceKey === v.key && x.episode === now?.episode)}>{v.name}{kinds[v.kind]}</option>)}</select></label>
        {!window.mobile && <><label><span><Timer />Таймер сна</span><select value={typeof sleep === 'number' && sleep ? 'on' : sleep} onChange={(e) => setSleep(e.target.value === 'end' ? 'end' : Number(e.target.value) ? Date.now() + Number(e.target.value) * 60000 : 0)}>
          <option value={0}>Выключен</option>{typeof sleep === 'number' && sleep > 0 && <option value="on">До {new Date(sleep).toLocaleTimeString('ru', { hour: '2-digit', minute: '2-digit' })}</option>}<option value={30}>30 минут</option><option value={60}>1 час</option><option value={90}>1,5 часа</option><option value="end">До конца серии</option></select></label>
        <label><span><Sparkles />Улучшение картинки</span><select value={cfg.picture} onChange={(e) => api.picture(e.target.value as typeof cfg.picture, s?.picture?.compare)}>
          <option value="auto">Авто, по видеокарте</option><option value="strong">Сильное</option><option value="light">Лёгкое</option><option value="off">Выключено</option></select>
          {cfg.picture !== 'off' && <span className="pic-note"><small>{s?.picture?.error || (s?.picture?.on && s.picture.from ? s.picture.from + ' → ' + s.picture.to + (s.picture.ms ? ', ' + s.picture.ms.toLocaleString('ru') + ' мс на кадр' : '') : 'Включится вместе с видео')}</small>{s?.picture?.on && <button className="link" aria-pressed={s.picture.compare} onClick={(e) => { e.preventDefault(); void api.picture(cfg.picture, !s.picture!.compare) }}>{s.picture.compare ? 'Убрать сравнение' : 'Сравнить'}</button>}</span>}</label>
        </>}<h2>Серии<Done slug={card.slug} text /></h2>
        <div className="watch-eps">{series.map((v) => <button key={v.episode} className={v.episode === now?.episode ? 'on' : ''} onClick={() => select(v)}><span>Серия {v.episode}{watched.has(v.episode) && <Check aria-label="Просмотрена" />}</span>{v.video.duration > 0 && <time>{time(v.video.duration)}</time>}</button>)}</div>
        </>}
      </aside>}
    </div>
  )
}
