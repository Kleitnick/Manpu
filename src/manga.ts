import { hour, minute, sleep, type Requests } from './http.ts'
import type { Card, Chapter, Comic, ComicDetail, ComicFilters, ComicNews } from './model.ts'
import type { Library } from './store.ts'
import { mapped, numberValue, obj, positiveId, stringValue } from './values.ts'

// MangaDex has an open interface for programs like this one. Only Russian chapters that can be read here are shown.
const base = 'https://api.mangadex.org', shiki = 'https://shikimori.io', day = 24 * hour
const headers = { 'User-Agent': 'manpu-desktop' }
const calm = '&contentRating[]=safe&contentRating[]=suggestive'
const rows = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
export const uuid = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(v)
const kinds: Record<string, string> = { ja: 'Манга', ko: 'Манхва', zh: 'Маньхуа', 'zh-hk': 'Маньхуа' }
const states: Record<string, string> = { ongoing: 'выходит', completed: 'завершена', hiatus: 'пауза', cancelled: 'брошена' }
export const tags: Record<string, string> = {
  Action: 'Экшен', Adventure: 'Приключения', Comedy: 'Комедия', Drama: 'Драма', Fantasy: 'Фэнтези', Romance: 'Романтика', 'Slice of Life': 'Повседневность', 'School Life': 'Школа',
  Supernatural: 'Сверхъестественное', Mystery: 'Тайна', Psychological: 'Психология', Thriller: 'Триллер', Horror: 'Ужасы', Isekai: 'Исекай', Reincarnation: 'Перерождение', Magic: 'Магия',
  'Martial Arts': 'Боевые искусства', Historical: 'История', 'Sci-Fi': 'Фантастика', Sports: 'Спорт', Tragedy: 'Трагедия', Crime: 'Криминал', Survival: 'Выживание', 'Video Games': 'Игры',
  Monsters: 'Монстры', Demons: 'Демоны', Vampires: 'Вампиры', Zombies: 'Зомби', Samurai: 'Самураи', Ninja: 'Ниндзя', Mecha: 'Меха', Military: 'Военное', Music: 'Музыка', Cooking: 'Кулинария',
  Police: 'Полиция', Medical: 'Медицина', Superhero: 'Супергерои', 'Time Travel': 'Путешествия во времени', 'Post-Apocalyptic': 'Постапокалипсис', Philosophical: 'Философия', 'Office Workers': 'Офис', Animals: 'Животные',
}
// Text of the site is written with links and marks, only words are kept.
export function plain(s: string) {
  return s.split(/\n\s*(?:---|\*\*\*|___)/)[0].replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\[\/?[^\]]{1,60}\]/g, '').replace(/[*_~]{2,}|^#+\s*/gm, '').replace(/\r/g, '').replace(/\n{3,}/g, '\n\n').trim()
}
const linked = (v: unknown, type: string) => rows(obj(v).relationships).map(obj).filter((r) => r.type === type)
export function parseComic(raw: unknown): Comic | undefined {
  const d = obj(raw), a = obj(d.attributes)
  if (!uuid(d.id)) return
  const all = [a.title, ...rows(a.altTitles)].map(obj)
  const ru = all.map((t) => stringValue(t.ru)).find((t) => /[а-яё]/i.test(t)), first = Object.values(obj(a.title)).map(stringValue).find(Boolean) || ''
  const en = stringValue(obj(a.title).en) || all.map((t) => stringValue(t.en)).find(Boolean) || first
  if (!ru && !first) return
  const file = stringValue(obj(linked(d, 'cover_art')[0]?.attributes).fileName)
  return {
    key: d.id, rating: '', slug: 'manga-' + d.id, title: ru || en || first, alt: ru ? first || en : first !== en ? first : '',
    image: /^[\w.-]+$/.test(file) ? 'pic://uploads.mangadex.org/covers/' + d.id + '/' + file + '.512.jpg' : '',
    year: String(positiveId(a.year) || ''), kind: kinds[stringValue(a.originalLanguage)] ?? 'Комикс', status: states[stringValue(a.status)] ?? '',
    shikimori: positiveId(Number(obj(a.links).mal)) || undefined,
    genres: rows(a.tags).map((t) => stringValue(obj(obj(obj(t).attributes).name).en)).flatMap((t) => tags[t] ?? []),
    strip: rows(a.tags).some((t) => stringValue(obj(obj(obj(t).attributes).name).en) === 'Long Strip'),
  }
}
export function parseChapter(raw: unknown): (Chapter & { comic?: Comic }) | undefined {
  const d = obj(raw), a = obj(d.attributes), pages = numberValue(a.pages)
  if (!uuid(d.id) || a.externalUrl || a.isUnavailable === true || pages < 1) return
  const manga = linked(d, 'manga')[0]
  return {
    id: d.id, number: stringValue(a.chapter), volume: stringValue(a.volume), title: stringValue(a.title), pages,
    at: Math.floor((Date.parse(stringValue(a.readableAt)) || 0) / 1000), group: linked(d, 'scanlation_group').map((g) => stringValue(obj(g.attributes).name)).filter(Boolean).join(', '),
    comic: manga?.attributes ? parseComic(manga) : undefined,
  }
}
// One chapter is often translated by several teams. The team that did most of the title goes first.
export function oneEach(list: Chapter[]): Chapter[] {
  const count = new Map<string, number>()
  for (const c of list) count.set(c.group, (count.get(c.group) ?? 0) + 1)
  const best = new Map<string, Chapter>()
  for (const c of list) {
    const key = c.number || 'x' + c.id, old = best.get(key)
    if (!old || count.get(c.group)! > count.get(old.group)!) best.set(key, c)
  }
  return [...best.values()].sort((a, b) => (Number(a.number) || 0) - (Number(b.number) || 0) || a.at - b.at)
}
type Home = { base: string; hash: string; full: string[]; small: string[]; at: number }
export class Manga {
  private next = 0
  private homes = new Map<string, Promise<Home>>()
  private requests: Requests
  private pictures: Requests
  private store: Pick<Library, 'get' | 'set'>
  constructor(requests: Requests, pictures: Requests, store: Pick<Library, 'get' | 'set'>) {
    this.requests = requests
    this.pictures = pictures
    this.store = store
  }
  // The service allows five questions a second.
  private async json(url: string, wait = 12000) {
    if (url.startsWith(base)) {
      const at = Math.max(Date.now(), this.next)
      this.next = at + 210
      if (at > Date.now()) await sleep(at - Date.now())
    }
    return this.requests.request(url, { headers }, (r) => r.json() as Promise<unknown>, wait)
  }
  private async kept<T>(key: string, ttl: number, load: () => Promise<T>): Promise<T> {
    const old = this.store.get<T>('manga/' + key)
    if (old && Date.now() - old.stamp < ttl) return old.value
    try {
      const value = await load()
      this.store.set('manga/' + key, value)
      return value
    } catch (e) {
      if (old) return old.value
      throw e
    }
  }
  private tagIds = () => this.kept('tags', 30 * day, async () => Object.fromEntries(rows(obj(await this.json(base + '/manga/tag')).data).flatMap((t) => {
    const name = tags[stringValue(obj(obj(obj(t).attributes).name).en)], id = obj(t).id
    return name && uuid(id) ? [[name, id]] : []
  })) as Record<string, string>)
  async genres() {
    return Object.keys(await this.tagIds()).sort((a, b) => a.localeCompare(b, 'ru'))
  }
  async list(f: ComicFilters): Promise<{ items: Comic[]; more: boolean }> {
    const offset = Math.max(0, Math.min(9900, Math.floor(Number(f.offset) || 0))), q = String(f.q ?? '').trim().slice(0, 200)
    const sort = { popular: 'followedCount', rating: 'rating', fresh: 'latestUploadedChapter', created: 'createdAt' }[f.sort ?? 'popular'] ?? 'followedCount'
    let path = '/manga?limit=30&offset=' + offset + '&hasAvailableChapters=true&availableTranslatedLanguage[]=ru&includes[]=cover_art' + calm
    path += q ? '&title=' + encodeURIComponent(q) + '&order[relevance]=desc' : '&order[' + sort + ']=desc'
    if (f.genre) { const id = (await this.tagIds())[f.genre]; if (id) path += '&includedTags[]=' + id }
    const langs = Object.keys(kinds).filter((k) => kinds[k] === f.kind)
    path += langs.map((l) => '&originalLanguage[]=' + l).join('')
    return this.kept('list' + path, q ? hour : 30 * minute, async () => {
      const d = obj(await this.json(base + path))
      return { items: mapped(d.data, parseComic), more: offset + 30 < numberValue(d.total) }
    })
  }
  // Popular titles are often taken away by their owners, so every title is asked how much of it is left.
  async counts(ids: string[]): Promise<Record<string, number>> {
    const list = ids.filter(uuid).slice(0, 10)
    const all = await Promise.all(list.map((id) => this.kept('count/' + id, 3 * day, async () => {
      const volumes = obj(await this.json(base + '/manga/' + id + '/aggregate?translatedLanguage[]=ru')).volumes
      return new Set(Object.values(obj(volumes)).flatMap((v) => Object.keys(obj(obj(v).chapters)))).size
    }).catch(() => 1)))
    return Object.fromEntries(list.map((id, i) => [id, all[i]]))
  }
  async latest(): Promise<ComicNews[]> {
    return this.kept('latest', 5 * minute, async () => {
      const d = obj(await this.json(base + '/chapter?limit=100&translatedLanguage[]=ru&includes[]=manga&includes[]=scanlation_group&order[readableAt]=desc&includeExternalUrl=0&includeEmptyPages=0&includeFutureUpdates=0' + calm))
      const news = new Map<string, ComicNews>()
      for (const c of mapped(d.data, parseChapter)) if (c.comic && !news.has(c.comic.key)) news.set(c.comic.key, { comic: c.comic, chapter: { ...c, comic: undefined } as Chapter })
      // Chapters know their title but not its cover.
      const ids = [...news.keys()].slice(0, 60), covers = obj(await this.json(base + '/manga?limit=60&includes[]=cover_art' + calm + ids.map((i) => '&ids[]=' + i).join('')))
      for (const m of mapped(covers.data, parseComic)) { const n = news.get(m.key); if (n) n.comic = m }
      return [...news.values()].filter((n) => n.comic.image)
    })
  }
  async detail(id: string): Promise<ComicDetail> {
    if (!uuid(id)) throw Error('Неверная ссылка')
    return this.kept('detail/' + id, 20 * minute, async () => {
      const [raw, feed] = await Promise.all([this.json(base + '/manga/' + id + '?includes[]=cover_art&includes[]=author'), this.feed(id)])
      const d = obj(raw).data, comic = parseComic(d)
      if (!comic) throw Error('Нет данных о манге.')
      const site = comic.shikimori ? obj(await this.json(shiki + '/api/mangas/' + comic.shikimori, 6000).catch(() => ({}))) : {}
      const text = obj(obj(obj(d).attributes).description), genres = rows(site.genres).map((g) => stringValue(obj(g).russian)).filter(Boolean)
      this.store.set('manga/count/' + id, feed.length)
      return {
        ...comic, title: /[а-яё]/i.test(comic.title) ? comic.title : stringValue(site.russian) || comic.title,
        description: plain(stringValue(text.ru) || stringValue(site.description)), rating: numberValue(Number(site.score)) ? stringValue(site.score) : '',
        genres: genres.length ? genres : comic.genres, authors: [...new Set(linked(d, 'author').map((a) => stringValue(obj(a.attributes).name)).filter(Boolean))], chapters: feed,
      }
    })
  }
  private async feed(id: string): Promise<Chapter[]> {
    const all: Chapter[] = []
    for (let offset = 0; offset < 3000; offset += 500) {
      const d = obj(await this.json(base + '/manga/' + id + '/feed?limit=500&offset=' + offset + '&translatedLanguage[]=ru&order[chapter]=asc&includes[]=scanlation_group&includeExternalUrl=0&includeEmptyPages=0' + calm, 20000))
      all.push(...mapped(d.data, parseChapter).map(({ comic: _c, ...c }) => c))
      if (offset + 500 >= numberValue(d.total)) break
    }
    return oneEach(all)
  }
  // The manga an anime was made from, when it can be read here.
  async of(anime: number): Promise<Comic | null> {
    if (!positiveId(anime)) return null
    return this.kept('of/' + anime, 7 * day, async () => {
      const list = rows(await this.json(shiki + '/api/animes/' + anime + '/related', 8000)).map((r) => obj(obj(r).manga)).filter((m) => /^(manga|manhwa|manhua|one_shot)$/.test(stringValue(m.kind)))
      for (const m of list.slice(0, 2)) {
        const d = obj(await this.json(base + '/manga?limit=20&availableTranslatedLanguage[]=ru&includes[]=cover_art' + calm + '&title=' + encodeURIComponent(stringValue(m.name))))
        const found = mapped(d.data, parseComic).find((c) => c.shikimori === positiveId(m.id))
        if (found && (await this.counts([found.key]))[found.key] > 0) return found
      }
      return null
    })
  }
  private home(chapter: string, fresh = false) {
    const old = this.homes.get(chapter)
    if (old && !fresh) return old
    const job = this.json(base + '/at-home/server/' + chapter).then((raw) => {
      const d = obj(raw), c = obj(d.chapter), names = (v: unknown) => rows(v).map(stringValue).filter((n) => /^[\w.-]+$/.test(n)), u = new URL(stringValue(d.baseUrl)), hash = stringValue(c.hash)
      if (u.protocol !== 'https:' || !/(^|\.)mangadex\.(network|org)$/.test(u.hostname) || !/^[0-9a-f]+$/.test(hash)) throw Error('Недопустимый адрес страниц.')
      return { base: u.origin + u.pathname.replace(/\/$/, ''), hash, full: names(c.data), small: names(c.dataSaver), at: Date.now() }
    })
    this.homes.delete(chapter)
    this.homes.set(chapter, job)
    if (this.homes.size > 12) this.homes.delete(this.homes.keys().next().value!)
    job.catch(() => { if (this.homes.get(chapter) === job) this.homes.delete(chapter) })
    return job
  }
  async pageUrls(chapter: string) {
    if (!uuid(chapter)) throw Error('Неверная глава')
    const home = await this.home(chapter)
    const h = Date.now() - home.at > 12 * minute ? await this.home(chapter, true) : home
    return h.full.map(name => h.base + '/data/' + h.hash + '/' + name)
  }
  async pages(chapter: string) {
    if (!uuid(chapter)) throw Error('Неверная глава')
    return (await this.home(chapter)).full.length
  }
  async page(chapter: string, n: number): Promise<Response> {
    if (!uuid(chapter) || !Number.isInteger(n) || n < 0) return new Response(null, { status: 404 })
    // Addresses of pages live a quarter of an hour, and a page server can go away at any moment.
    for (let k = 0; k < 3; k++) {
      try {
        const known = await this.home(chapter, k > 0), h = Date.now() - known.at > 12 * minute ? await this.home(chapter, true) : known
        const small = k === 2 && h.small[n], name = small || h.full[n]
        if (!name) return new Response(null, { status: 404 })
        return await this.pictures.request(h.base + (small ? '/data-saver/' : '/data/') + h.hash + '/' + name, { cache: 'force-cache', headers }, async (r) => {
          const type = (r.headers.get('content-type') || '').split(';')[0]
          if (!/^image\/(avif|webp|jpeg|png|gif)$/i.test(type)) { await r.body?.cancel(); throw Error('Неверный формат') }
          return new Response(await r.arrayBuffer(), { headers: { 'Content-Type': type, 'X-Content-Type-Options': 'nosniff', 'Access-Control-Allow-Origin': '*' } })
        }, 25000)
      } catch {}
    }
    return new Response(null, { status: 502 })
  }
}
