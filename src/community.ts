import { parseHTML } from 'linkedom'
import { apiCard } from './catalog.ts'
import { minute, hour, type Requests } from './http.ts'
import type { Article, Block, Comment, News, NewsPage, NewsSource, Page, Review, TalkKind } from './model.ts'
import type { Library } from './store.ts'
import { mapped, numberValue, obj, positiveId, stringValue } from './values.ts'

const shiki = 'https://shikimori.io'
const rows = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const seconds = (v: string) => Math.floor((Date.parse(v) || 0) / 1000)

// Pictures come only from the services the texts belong to.
export function pictureUrl(src: string, base = 'https://static.yani.tv') {
  try {
    const u = new URL(src, base)
    // An empty address would turn into the front page of the picture server.
    if (u.protocol !== 'https:' || u.port || u.username || u.password || u.pathname === '/') return ''
    const ok =
      u.host === 'static.yani.tv' ||
      u.host === 'img.shikiimg.com' ||
      (u.host === 'shikimori.io' && u.pathname.startsWith('/system/')) ||
      (u.host === 's4.anilist.co' && u.pathname.startsWith('/file/anilistcdn/media/')) ||
      (u.host === 'uploads.mangadex.org' && u.pathname.startsWith('/covers/')) ||
      (u.host === 'img.youtube.com' && u.pathname.startsWith('/vi/'))
    return ok ? u.href : ''
  } catch {
    return ''
  }
}
const outside = ['yummyani.me', 'ru.yummyani.me', 'shikimori.io', 'kg-portal.ru', 'animag.ru']
export function outsideLink(url: unknown) {
  try {
    const u = new URL(String(url))
    if (u.protocol === 'https:' && outside.includes(u.host) && !u.username && !u.password) return u.href
  } catch {}
}

const blockTags = /^(P|DIV|UL|OL|SECTION|ARTICLE|FIGURE|TABLE|TR|HR|CENTER)$/
// Remote markup never reaches the interface: only plain text and checked picture addresses do.
export function blocks(html: string, base?: string): Block[] {
  const { document } = parseHTML('<!doctype html><html><body>' + html + '</body></html>')
  const out: Block[] = []
  let line = ''
  const flush = (t: 'p' | 'h' | 'q' | 'li' = 'p') => {
    const s = line.replace(/[ \t\r\f\v\u00a0]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim()
    line = ''
    if (s) out.push({ t, s })
  }
  const walk = (node: any) => {
    for (const el of node.childNodes) {
      if (el.nodeType === 3) line += el.textContent.replace(/\s+/g, ' ')
      if (el.nodeType !== 1) continue
      const tag = el.tagName.toUpperCase(), cls = String(el.getAttribute('class') || '')
      if (/^(SCRIPT|STYLE|IFRAME|NOSCRIPT|TEMPLATE|SVG|VIDEO)$/.test(tag)) continue
      if (/spoiler/i.test(cls) || tag === 'SPOILER') {
        flush()
        const s = el.textContent.replace(/\s+/g, ' ').trim()
        if (s) out.push({ t: 'spoiler', s })
      } else if (tag === 'IMG') {
        const src = /smil/i.test(cls + el.getAttribute('src')) ? '' : pictureUrl(el.getAttribute('src') || '', base)
        if (src) { flush(); out.push({ t: 'img', s: src }) }
      } else if (tag === 'BR') line += '\n'
      else if (/^H[1-6]$/.test(tag)) { flush(); walk(el); flush('h') }
      else if (tag === 'BLOCKQUOTE' || /b-quote/.test(cls)) { flush(); walk(el); flush('q') }
      else if (tag === 'LI') { flush(); walk(el); flush('li') }
      else if (blockTags.test(tag)) { flush(); walk(el); flush() }
      else walk(el)
    }
  }
  walk(document.body)
  flush()
  return out
}
// Comments mix HTML with forum tags.
export function commentBlocks(text: string) {
  return blocks(
    text
      .replace(/\[spoiler[^\]]*\]([\s\S]*?)\[\/spoiler\]/gi, '<div class="spoiler">$1</div>')
      .replace(/\[quote[^\]]*\]([\s\S]*?)\[\/quote\]/gi, '<blockquote>$1</blockquote>')
      .replace(/\[ник\]([^[\]]{1,60})\[\/ник\]/gi, '@$1')
      .replace(/\[\/?(?:b|i|u|s|url|user|comment|size|color|img)[^\]]*\]/gi, '')
      .replace(/\r?\n/g, '<br>'),
  )
}
const summary = (list: Block[], max = 220) => {
  const text = list.filter((b) => b.t !== 'img' && b.t !== 'spoiler').map((b) => b.s).join(' ').replace(/\s+/g, ' ')
  return text.length > max ? text.slice(0, max).replace(/\s+\S*$/, '') + '…' : text
}

export function parseRss(xml: string, source: NewsSource): News[] {
  const decode = (s: string) => {
    const cdata = s.match(/^\s*<!\[CDATA\[([\s\S]*)\]\]>\s*$/)
    if (cdata) return cdata[1]
    return parseHTML('<!doctype html><html><body><i>' + s.replace(/</g, '&lt;') + '</i></body></html>').document.body.textContent || ''
  }
  const out: News[] = []
  for (const [, item] of xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/g)) {
    const field = (name: string) => decode(item.match(new RegExp('<' + name + '\\b[^>]*>([\\s\\S]*?)</' + name + '>'))?.[1] ?? '').trim()
    const link = outsideLink(field('link')), title = field('title')
    if (!link || !title) continue
    out.push({ id: source + ':' + link, source, title, excerpt: summary(blocks(field('description'))),
      image: '', date: seconds(field('pubDate')), author: '', link, comments: 0, full: false })
  }
  return out
}
export function parsePost(raw: unknown): News | undefined {
  const d = obj(raw), id = positiveId(d.id), title = stringValue(d.title)
  if (!id || !title) return
  return { id: 'yummy:' + id, source: 'yummy', title, excerpt: summary(blocks(stringValue(d.content_preview))),
    image: pictureUrl(stringValue(d.preview_image)), date: numberValue(d.created_at), author: stringValue(obj(d.user).nickname),
    link: 'https://ru.yummyani.me/posts/' + id, comments: numberValue(d.comments), full: true,
    category: stringValue(obj(d.category).title) }
}
export function parseTopic(raw: unknown): Article | undefined {
  const d = obj(raw), id = positiveId(d.id), title = stringValue(d.topic_title), linked = obj(d.linked)
  if (!id || !title) return
  const footer = blocks(stringValue(d.html_footer), shiki).filter((b) => b.t === 'img')
  const poster = stringValue(obj(linked.image).original)
  const body = blocks(stringValue(d.html_body), shiki)
  return { id: 'shikimori:' + id, source: 'shikimori', title, excerpt: summary(body),
    image: footer[0]?.s || (poster ? pictureUrl(poster, shiki) : ''), date: seconds(stringValue(d.created_at)),
    author: stringValue(obj(d.user).nickname), link: shiki + '/forum/news/' + id, comments: numberValue(d.comments_count),
    full: true, blocks: [...body, ...footer.slice(1, 5)], titles: [] }
}
function place(d: Record<string, unknown>, id: unknown): Pick<Comment, 'anime' | 'article'> {
  const url = stringValue(d.url), title = stringValue(d.title), post = url.match(/\/posts\/(\d+)/)?.[1]
  if (post && title) return { article: { id: 'yummy:' + post, title } }
  const slug = url.match(/\/catalog\/item\/([\w-]+)/)?.[1], anime = slug && title ? apiCard({ anime_url: slug, anime_id: id, title, poster: d.posters }) : undefined
  return anime ? { anime } : title ? { article: { id: '', title } } : {}
}
export function parseYummyComments(raw: unknown): Comment[] {
  return rows(obj(raw).comments).flatMap((item) => {
    const d = obj(item), id = positiveId(d.id), text = commentBlocks(stringValue(d.text))
    if (!id || numberValue(d.deleted_at) || !text.length) return []
    return [{ id: 'yummy:' + id, source: 'yummy' as const, userId: positiveId(d.user_id), name: stringValue(d.name) || 'Гость',
      avatar: pictureUrl(stringValue(obj(d.avatars).big)), blocks: text, date: numberValue(d.time),
      likes: numberValue(d.likes), dislikes: numberValue(d.dislikes), replies: numberValue(d.children_count),
      ...(d.vote === 1 || d.vote === -1 ? { vote: d.vote } : {}), ...place(obj(d.item_data), d.object_id) }]
  })
}
export function parseShikiComments(raw: unknown): Comment[] {
  return rows(raw).flatMap((item) => {
    const d = obj(item), id = positiveId(d.id), text = blocks(stringValue(d.html_body), shiki), user = obj(d.user)
    if (!id || !text.length) return []
    return [{ id: 'shikimori:' + id, source: 'shikimori' as const, name: stringValue(user.nickname) || 'Гость',
      avatar: pictureUrl(stringValue(obj(user.image).x80)), blocks: text, date: seconds(stringValue(d.created_at)),
      likes: 0, dislikes: 0, replies: 0 }]
  })
}
export function parseYummyReviews(raw: unknown): Review[] {
  const list = Array.isArray(raw) ? raw : rows(obj(raw).reviews)
  return list.flatMap((item) => {
    const d = obj(item), id = positiveId(d.review_id), author = obj(d.author), likes = obj(d.likes)
    const text = blocks(stringValue(d.text_html) || stringValue(d.text_preview))
    if (!id || !text.length) return []
    const score = numberValue(obj(d.rating).average)
    return [{ id: 'yummy:' + id, source: 'yummy' as const, userId: positiveId(d.user_id), name: stringValue(author.nickname) || stringValue(d.nickname),
      avatar: pictureUrl(stringValue(obj(author.avatars).big)), blocks: text, date: numberValue(d.create_date),
      score: score > 0 ? score : undefined, likes: numberValue(likes.likes), dislikes: numberValue(likes.dislikes),
      link: '', anime: apiCard(d.anime) }]
  })
}
export function parseShikiReviews(html: string): Review[] {
  const { document } = parseHTML(html)
  return [...document.querySelectorAll('article.b-review-topic')].flatMap((node: any) => {
    const url = outsideLink(node.getAttribute('data-url')), body = node.querySelector('[itemprop=articleBody], .body-truncated-inner, .body')
    const text = body ? blocks(body.innerHTML, shiki) : []
    if (!url || !text.length) return []
    const opinion = String(node.querySelector('.opinion')?.getAttribute('class') || '').match(/positive|negative|neutral/)?.[0] as Review['opinion']
    const score = Number(String(node.querySelector('.review-info .score')?.getAttribute('class') || '').match(/score-(\d+)/)?.[1])
    return [{ id: 'shikimori:' + url, source: 'shikimori' as const, name: node.getAttribute('data-user_nickname') || 'Гость',
      avatar: pictureUrl(node.querySelector('header img')?.getAttribute('src') || '', shiki), blocks: text,
      date: seconds(node.querySelector('time')?.getAttribute('datetime') || ''), opinion, score: score > 0 ? score : undefined,
      likes: Number(node.querySelector('.votes-for')?.textContent) || 0, dislikes: Number(node.querySelector('.votes-against')?.textContent) || 0, link: url }]
  })
}

const headers = { 'User-Agent': 'manpu-desktop', Accept: 'application/json' }
export class Community {
  private requests: Requests
  private store: Pick<Library, 'get' | 'set'>
  private token: () => string
  constructor(requests: Requests, store: Pick<Library, 'get' | 'set'>, token: () => string) {
    this.requests = requests
    this.store = store
    this.token = token
  }
  private async cached<T>(key: string, ttl: number, load: () => Promise<T>): Promise<T> {
    const old = this.store.get<T>('talk/' + key)
    if (old && Date.now() - old.stamp < ttl) return old.value
    try {
      const value = await load()
      this.store.set('talk/' + key, value)
      return value
    } catch (error) {
      if (old) return old.value
      throw error
    }
  }
  private json = (path: string) => this.requests.request(shiki + path, { headers }, (r) => r.json() as Promise<unknown>, 10000)
  // Wide pictures for titles that have no frames of their own. The banner is the one the studio made, so it gives nothing away.
  backdrops(kind: 'anime' | 'manga', id: number): Promise<string[]> {
    return this.cached('back/' + kind + id, 30 * 24 * hour, async () => {
      const banner = this.requests.request('https://graphql.anilist.co', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ query: 'query($id:Int,$t:MediaType){Media(idMal:$id,type:$t){bannerImage}}', variables: { id, t: kind.toUpperCase() } }) },
        async (r) => pictureUrl(stringValue(obj(obj(obj(await r.json()).data).Media).bannerImage)), 8000).catch((e) => { if (/HTTP 404/.test(String(e))) return ''; throw e })
      const wide = await banner.catch(() => undefined)
      if (wide) return [wide]
      const shots = kind === 'anime' ? mapped(await this.json('/api/animes/' + id + '/screenshots'), (s) => pictureUrl(stringValue(obj(s).original), shiki) || undefined).slice(0, 3) : []
      // Nothing found because of a bad line is not remembered for a month.
      if (!shots.length && wide === undefined) throw Error('Баннер не ответил')
      return shots
    })
  }
  private topics = () =>
    this.cached('shiki-news', 4 * minute, async () => mapped(await this.json('/api/topics?forum=news&limit=20'), parseTopic))
  private rss = (source: NewsSource, url: string) =>
    this.cached('rss-' + source, 10 * minute, async () =>
      parseRss(await this.requests.request(url, { headers: { 'User-Agent': 'manpu-desktop' } }, (r) => r.text(), 10000), source))
  private posts = (skip: number) =>
    this.requests.api('/posts?limit=20&sort=new&skip=' + skip, this.token(), (d) => mapped(d, parsePost), 2 * minute)
  async news(page = 0): Promise<NewsPage> {
    if (!Number.isInteger(page) || page < 0 || page > 500) throw Error('Неверная страница.')
    if (page) {
      const items = await this.posts(page * 20)
      return { items, failed: [], more: items.length >= 20 }
    }
    const sources: [NewsSource, Promise<News[]>][] = [
      ['yummy', this.posts(0)],
      ['shikimori', this.topics().then((list) => list.map(({ blocks: _b, titles: _t, ...item }) => item))],
      ['kg', this.rss('kg', 'https://kg-portal.ru/rss/news_anime.rss')],
      ['animag', this.rss('animag', 'https://animag.ru/rss.xml')],
    ]
    const done = await Promise.allSettled(sources.map((s) => s[1]))
    const items = done.flatMap((r) => (r.status === 'fulfilled' ? r.value : []))
    const failed = sources.filter((_, i) => done[i].status === 'rejected').map((s) => s[0])
    if (!items.length) throw Error('Новости не загрузились. Проверьте подключение.')
    return { items: items.sort((a, b) => b.date - a.date), failed, more: true }
  }
  async article(id: string): Promise<Article> {
    const [, source, value] = String(id).match(/^(yummy|shikimori):(\d{1,12})$/) ?? []
    if (source === 'yummy')
      return this.requests.api('/posts/' + value, this.token(), (raw) => {
        const news = parsePost(raw), d = obj(raw)
        if (!news) throw Error('Новость не найдена.')
        const body = blocks(stringValue(d.content))
        return { ...news, blocks: body[0]?.t === 'img' ? body.slice(1) : body, titles: rows(d.animes).flatMap((a) => apiCard(a) ?? []) }
      }, 10 * minute)
    if (source === 'shikimori') {
      const known = (await this.topics().catch(() => [])).find((t) => t.id === id)
      if (known) return known
      const topic = parseTopic(await this.json('/api/topics/' + value))
      if (topic) return topic
    }
    throw Error('Новость не найдена.')
  }
  async talk(kind: TalkKind, id: number, page = 0, best = false, own?: (path: string) => Promise<unknown>): Promise<Page<Comment>> {
    if (!positiveId(id) || !Number.isInteger(page) || page < 0 || page > 1000) throw Error('Неверный запрос.')
    if (kind === 'anime' || kind === 'post' || kind === 'user') {
      const path = '/comments/' + kind + '/' + id + '?sort=' + (best ? 'nice' : 'new') + '&limit=20&skip=' + page * 20
      const parse = (d: unknown) => ({ items: parseYummyComments(d), more: rows(obj(d).comments).length >= 20 })
      // With the account the site also tells which comments the person has liked.
      return own ? parse(await own(path)) : this.requests.api(path, this.token(), parse, minute)
    }
    const topic = kind === 'shiki-topic' ? id : await this.cached('topic/' + id, 24 * hour, async () => {
      const found = positiveId(obj(await this.json('/api/animes/' + id)).topic_id)
      if (!found) throw Error('Обсуждение на Shikimori не найдено.')
      return found
    })
    return this.cached('shiki/' + topic + '/' + page, 2 * minute, async () => {
      const list = rows(await this.json('/api/comments?commentable_type=Topic&desc=1&limit=20&commentable_id=' + topic + '&page=' + (page + 1)))
      return { items: parseShikiComments(list.slice(0, 20)), more: list.length > 20 }
    })
  }
  personReviews(id: number) {
    if (!positiveId(id)) throw Error('Неверный запрос.')
    return this.requests.api('/users/' + id + '/reviews?limit=50', this.token(), parseYummyReviews, minute)
  }
  latestReviews() {
    return this.requests.api('/reviews?sort=new&limit=6', this.token(), parseYummyReviews, 5 * minute)
  }
  async reviews(source: 'yummy' | 'shikimori', id: number): Promise<Page<Review>> {
    if (!positiveId(id)) throw Error('Неверный запрос.')
    if (source === 'yummy') {
      const items = await this.requests.api('/anime/' + id + '/reviews?sort=top&limit=20', this.token(), parseYummyReviews, 10 * minute)
      return { items, more: false }
    }
    return this.cached('shiki-reviews/' + id, 30 * minute, async () => {
      const url = await this.cached('shiki-url/' + id, 24 * hour, async () => {
        const path = stringValue(obj(await this.json('/api/animes/' + id)).url)
        if (!/^\/animes\/[\w-]+$/.test(path)) throw Error('Отзывы на Shikimori не найдены.')
        return path
      })
      const html = await this.requests.request(shiki + url + '/reviews', { headers: { 'User-Agent': 'manpu-desktop' } }, (r) => r.text(), 12000)
      return { items: parseShikiReviews(html), more: false }
    })
  }
}
