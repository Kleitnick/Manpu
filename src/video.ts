import type { Choice, Config, Episode, Progress, Skip, SkipKind, VideoMatrix, VoiceKind } from './model.ts'
import { obj, positiveId, stringValue, numberValue, array } from './values.ts'

const hosts = new Map([
  ['yummyplayer.me', 'Yummy'],
  ['kodikplayer.com', 'Kodik'],
  ['alloha.yani.tv', 'Alloha'],
  ['ru.yummyani.me', 'CVH'],
])
export function embedUrl(value: unknown) {
  if (typeof value !== 'string' || !/^https:\/\/[^/\\]/i.test(value) || /[\s\\]/.test(value)) return
  try {
    const url = new URL(value)
    if (url.username || url.password || url.port || url.protocol !== 'https:' ||
      !/^(?:[a-z0-9][a-z0-9-]*\.)+[a-z]{2,}$/.test(url.hostname)) return
    return { url: url.href, host: url.hostname, provider: hosts.get(url.hostname) }
  } catch { return }
}
export function episodeNumber(value: unknown) {
  const num = String(value).trim().replace(',', '.')
  return /^\d+(?:\.\d+)?$/.test(num) && Number.isFinite(Number(num)) ? String(Number(num)) : ''
}
export function translation(value: string) {
  const label = value.trim().replace(/\s+/g,' ')
  const kind: VoiceKind = /^субтитры(?:\s|$)/i.test(label) ? 'subtitles' : /^дубляж(?:\s|$)/i.test(label) ? 'dub' : 'voice'
  const name = label.replace(/^(?:озвучка|дубляж|субтитры)(?:\s+|$)/i, '').trim() || 'Без названия'
  return { key: kind + ':' + name, kind, name }
}
export function playerName(value: string) {
  return value.trim().replace(/^плеер\s*/i, '').trim()
}
function marker(raw: unknown, duration: number): Skip | undefined {
  const {time, length} = obj(raw)
  if (typeof time !== 'number' || typeof length !== 'number' || !Number.isFinite(time + length) ||
    time < 0 || length <= 0 || (duration > 0 && time >= duration)) return
  return {time, length: duration > 0 ? Math.min(length, duration-time) : length}
}
export function activeSkip(ep: Episode, time: number, duration: number, seekable: boolean) {
  if (!seekable || !Number.isFinite(duration) || duration <= 0) return
  for (const kind of ['opening','ending'] as const) {
    const mark = ep.skips[kind]
    if (mark && time >= mark.time && time < Math.min(duration, mark.time + mark.length))
      return { kind, target: Math.min(duration, mark.time + mark.length) }
  }
}

export type VideoData = { matrix: VideoMatrix; embeds: Record<number,string> }
export function parseVideos(input: unknown): VideoData {
  const rows = array(input)
  const voices = new Map<string,VideoMatrix[number]>()
  const embeds: Record<number,string> = {}
  const seen = new Set<string>()
  for (const row of rows) {
    const v = obj(row), data = obj(v.data)
    const player = playerName(stringValue(data.player))
    const dubbing = stringValue(data.dubbing)
    const number = episodeNumber(v.number)
    const videoId = positiveId(v.video_id), id = positiveId(data.player_id)
    const link = embedUrl(v.iframe_url)
    if (!player || !dubbing || !number || !videoId || !id || !link || embeds[videoId]) continue
    const voice = translation(dubbing)
    const key = JSON.stringify([voice.key,player,number])
    if (seen.has(key)) continue
    seen.add(key)
    let group = voices.get(voice.key)
    if (!group) {
      group = {...voice, players: []}
      voices.set(voice.key,group)
    }
    let source = group.players.find(p=>p.name===player)
    if (!source) {
      source = {name:player, id, episodes:[]}
      group.players.push(source)
    }
    const duration = Math.max(0,numberValue(v.duration))
    const skips: Partial<Record<SkipKind,Skip>> = {}
    for (const kind of ['opening','ending'] as const) {
      const mark = marker(obj(v.skips)[kind],duration)
      if (mark) skips[kind] = mark
    }
    source.episodes.push({videoId,number,host:link.host,known:link.provider===player,duration,skips})
    // Never pass the provider's signed iframe URL to the local UI.
    embeds[videoId] = link.url
  }
  if (rows.length && !voices.size) throw Error('Нет корректных ссылок HTTPS в ответе плееров.')
  for (const voice of voices.values())
    for (const player of voice.players) player.episodes.sort((a,b)=>Number(a.number)-Number(b.number))
  return { matrix:[...voices.values()], embeds }
}

export type VideoChoice = Choice & { video: Episode; voice: string }
export function choices(matrix: VideoMatrix, cfg: Config): VideoChoice[] {
  const rank = (name:string) => {
    const i = cfg.playerOrder.indexOf(name)
    return i<0 ? Infinity : i
  }
  return matrix.flatMap(v=>v.players.flatMap(p=>p.episodes
    .filter(ep=> !cfg.strict || (p.name==='Yummy' && ep.host==='yummyplayer.me' && ep.known))
    .map(video=>({voiceKey:v.key, voice:v.name, player:p.name,episode:video.number,video}))))
    .sort((a,b)=>rank(a.player)-rank(b.player) || Number(a.episode)-Number(b.episode))
}
export function initialChoice(all: VideoChoice[], saved?: Choice, history?: Progress) {
  const episode = episodeNumber(saved?.episode ?? history?.episode)
  const key = saved?.voiceKey ?? history?.voiceKey ?? (history?.voice && translation(history.voice.replace(/\s+\(\d+.*$/, '')).key)
  const player = saved?.player ?? history?.player
  const matching = all.filter(v=>v.episode===episode)
  return matching.find(v=>v.voiceKey===key && v.player===player) ??
    matching.find(v=>v.voiceKey===key) ?? matching.find(v=>v.player===player) ?? matching[0] ?? all[0]
}
export function fallbackQueue(all: VideoChoice[], selected: VideoChoice) {
  const seen = new Set<string>()
  return [selected,...all].filter(v=>{
    if (v.episode!==selected.episode || v.voiceKey!==selected.voiceKey || seen.has(v.player)) return false
    seen.add(v.player)
    return true
  })
}
export function neighbor(all: VideoChoice[], current: VideoChoice, step: 1|-1) {
  const same = all.filter(v=>v.voiceKey===current.voiceKey)
  const numbers = [...new Set(same.map(v=>v.episode))].sort((a,b)=>Number(a)-Number(b))
  const next = numbers[numbers.indexOf(current.episode)+step]
  return same.find(v=>v.episode===next && v.player===current.player) ?? same.find(v=>v.episode===next)
}
