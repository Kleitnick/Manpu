import { defaults, linkSlug, normalizeConfig, slugOK, type API, type Card, type Filters, type Stream } from '../src/model.ts'
import { catalogPath, parseCatalog, parseDetailApi, parseFeed, parseGenres, parseSchedule } from '../src/api.ts'
import { apiCard } from '../src/catalog.ts'
import { parsePerson } from '../src/account.ts'
import { mapped } from '../src/values.ts'
import { Community, outsideLink } from '../src/community.ts'
import { Manga } from '../src/manga.ts'
import { Requests, hour, minute } from '../src/http.ts'
import { choices, initialChoice, neighbor, parseVideos, type VideoChoice, type VideoData } from '../src/video.ts'
import { makeTaste, parseNear } from '../src/taste.ts'
import { makeRecap, recapMonths } from '../src/recap.ts'
import { PhoneLibrary } from './library.ts'

const db = new PhoneLibrary(localStorage)
// Yummy only allows frames on the publisher's own sites.
function phoneConfig(value: typeof defaults) {
  const settings = normalizeConfig({ ...value, strict: false })
  settings.playerOrder = settings.playerOrder.filter(name => name !== 'Yummy')
  return settings
}
let config = phoneConfig(db.read('config', defaults))
const net = new Requests(fetch.bind(window), db)
const other = new Requests(fetch.bind(window), db)
const community = new Community(other, db, () => config.token)
const manga = new Manga(other, other, db)
const pages = new Map<string, string[]>()
const detail = async (slug: string) => {
  if (!slugOK(slug)) throw Error('Неверная ссылка')
  return net.api('/anime/' + slug, config.token, parseDetailApi, hour)
}
const catalog = (f: Filters) => net.api(catalogPath(f), config.token, d => parseCatalog(d, f.limit ?? 20))
const videos = async (slug: string) => {
  const { id } = await detail(slug)
  if (!id) throw Error('Не удалось определить номер тайтла')
  return net.api('/anime/' + id + '/videos', config.token, parseVideos, 10 * minute)
}

let session = 0, current: { card: Card; data: VideoData; all: VideoChoice[]; choice: VideoChoice } | undefined
let status: (s: Stream) => void = () => {}
let back = () => {}
function select(choice: VideoChoice) {
  if (!current || !choice.video.known) throw Error('Плеер недоступен')
  const { card } = current
  current.choice = choice
  const { voice, voiceKey, episode, player, video } = choice
  db.change(card, { voice, voiceKey, player, episode, at: Date.now(), position: 0 })
  status({ state: 'ready', slug: card.slug, host: video.host, videoId: video.videoId, blocked: 0, voice, voiceKey, episode, player })
}

const desktop = async (): Promise<never> => { throw Error('Эта функция доступна в Манпу для компьютера') }
const idle = () => () => {}
const api: API = {
  async init() { return { config, entries: db.entries() } },
  async save(value) { return config = db.write('config', phoneConfig(value)) },
  async favorite(card) { return db.change(card, 'favorite') },
  async forget(slug) {
    const entry = db.entries().find(e => e.card.slug === slug)
    return entry ? db.change(entry.card, 'forget') : db.entries()
  },
  async seen() { return db.seen() },
  async markSeen(...args) { return db.mark(...args) },
  async recapMonths() { return recapMonths(db) },
  recap: month => makeRecap(db, detail, month),
  async savePicture(png, name) {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([png], { type: 'image/png' }))
    a.download = name + '.png'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 60000)
    return true
  },
  feed: fresh => net.api('/feed', config.token, parseFeed, fresh ? 40000 : 10 * minute),
  schedule: () => net.api('/anime/schedule', config.token, parseSchedule, 10 * minute),
  genres: () => net.api('/anime/genres', config.token, parseGenres, 24 * hour),
  catalog, detail,
  async random(filters) { return (await catalog({ ...filters, sort: 'random', limit: 1, offset: 0 })).items[0] ?? null },
  async list(section, q, page) {
    if (section !== 'search') {
      const presets: Record<typeof section, Filters> = {
        movies: { types: ['movie'], sort: 'top', sortForward: true }, top: { types: ['tv'], sort: 'top', sortForward: true },
        ongoing: { status: ['ongoing'], sort: 'top', sortForward: true }, latest: { sort: 'id', sortForward: false },
      }
      return catalog({ ...presets[section], limit: 50, offset: (page - 1) * 50 })
    }
    const slug = linkSlug(q)
    if (slug) return { items: [await detail(slug)], host: 'api.yani.tv', more: false }
    return net.api('/search?' + new URLSearchParams({ q, limit: '30', offset: String((page - 1) * 30) }), config.token, d => parseCatalog(d, 30))
  },
  screenshots: async slug => (await detail(slug)).screenshots ?? [],
  viewingOrder: async slug => (await detail(slug)).viewingOrder ?? [],
  backdrops: (...args) => community.backdrops(...args),
  news: page => community.news(page),
  article: id => community.article(id),
  talk: (...args) => community.talk(...args),
  latestReviews: () => community.latestReviews(),
  reviews: (...args) => community.reviews(...args),
  personReviews: id => community.personReviews(id),
  person: id => net.api('/users/id' + id + '?need_counts=true', config.token, parsePerson),
  personList: (id, list) => net.api('/users/' + id + '/lists/' + list, config.token, data => mapped(data, apiCard)),
  async openLink(url) {
    const link = outsideLink(url)
    if (link) window.open(link, '_blank', 'noopener,noreferrer')
  },
  taste: off => makeTaste(db, {
    detail, outside: () => [], lists: async () => [],
    near: (id, people) => net.api('/anime/' + id + '/recommendations?limit=24&from_ai=' + !people, config.token, parseNear, hour),
    byShikimori: ids => net.api('/anime?limit=50&' + ids.slice(0, 50).map(i => 'shikimori_ids=' + i).join('&'), config.token, parseNear, hour),
  }, off),
  comics: f => manga.list(f), comicCounts: ids => manga.counts(ids), comicGenres: () => manga.genres(),
  comicNews: () => manga.latest(), comic: id => manga.detail(id), comicOf: anime => manga.of(anime),
  async comicPages(id) {
    const urls = await manga.pageUrls(id)
    pages.set(id, urls)
    return urls.length
  },
  async comicShelf() { return db.comics() },
  async comicAct(...args) { return db.comic(...args) },
  async check() {
    const start = Date.now()
    const ok = await catalog({ limit: 1 }).then(() => true, () => false)
    return [{ name: 'YummyAnime', ok, info: ok ? Date.now() - start + ' мс' : 'Нет связи' }]
  },
  async videos(slug) {
    return (await videos(slug)).matrix.map(v => ({ ...v, players: v.players.map(p =>
      ({ ...p, episodes: p.episodes.filter(e => e.known && e.host !== 'yummyplayer.me') })).filter(p => p.episodes.length) })).filter(v => v.players.length)
  },
  async play(card, _mirror, id) {
    const job = ++session
    current = undefined
    try {
      const data = await videos(card.slug)
      if (job !== session) return
      const options = choices(data.matrix, config)
      const all = options.filter(v => v.video.known && v.video.host !== 'yummyplayer.me')
      const requested = options.find(v => v.video.videoId === id)
      const choice = requested ? all.find(v => v.video.videoId === id)
        ?? all.find(v => v.episode === requested.episode && v.voiceKey === requested.voiceKey)
        ?? all.find(v => v.episode === requested.episode)
        : initialChoice(all, undefined, db.entries().find(e => e.card.slug === card.slug)?.progress)
      if (!choice) return status({ state: 'empty', slug: card.slug, host: '', blocked: 0, message: 'Эту серию можно поискать на сайте YummyAnime.' })
      current = { card, data, all, choice }
      select(choice)
    } catch (e) { if (job === session) throw e }
  },
  async selectVideo(id) {
    const choice = current?.all.find(v => v.video.videoId === id)
    if (choice) select(choice)
  },
  async stop() { session++; current = undefined; return db.entries() },
  async command(action) {
    if (action === 'back') return back()
    if (action === 'full') {
      const frame = document.querySelector('.watch-stage iframe')
      if (frame?.requestFullscreen && document.fullscreenEnabled) {
        try { await frame.requestFullscreen(); return } catch {}
      }
      document.querySelector('.watch')?.classList.toggle('expanded')
    }
    if (current && (action === 'next' || action === 'prev')) {
      const next = neighbor(current.all, current.choice, action === 'next' ? 1 : -1)
      if (next) select(next)
    }
  },
  onStatus(fn) { status = fn; return () => { status = () => {} } },
  onBack(fn) { back = fn; return () => { back = () => {} } },
  onSeen: idle, onSocial: idle, onRoom: idle, onOpen: idle, onSay: idle, onConfig: idle, onDoor: idle,
  account: async () => ({}), liked: async () => [], places: async () => [], watchers: async () => [],
  inset: async () => {}, show: async () => {}, social: desktop, socialAct: desktop, friendTitles: desktop,
  copyCode: desktop, copyPicture: desktop, vote: desktop, signIn: desktop, logout: desktop,
  placeEnter: desktop, placeLeave: desktop, notices: desktop, readNotices: desktop,
  listState: desktop, setListState: desktop, confirmHost: desktop, picture: desktop,
}

window.mobile = {
  page: (id, n) => pages.get(id)?.[n] ?? '',
  video: id => current?.choice.video.videoId === id ? current.data.embeds[id] : undefined,
}
window.yummy = api
if ('serviceWorker' in navigator && location.hostname !== 'appassets.androidplatform.net')
  void navigator.serviceWorker.register('./sw.js').catch(() => {})
