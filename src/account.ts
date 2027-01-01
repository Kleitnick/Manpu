import { apiCard } from './catalog.ts'
import { pictureUrl } from './community.ts'
import type { Account, Card, ListId, Liked, Notice, Person, Vote } from './model.ts'
import type { Library } from './store.ts'
import { mapped, numberValue, obj, positiveId, stringValue } from './values.ts'
import { blocks } from './community.ts'

const origin = 'https://api.yani.tv'
const day = 86_400_000
// YummyID opens these services itself. Everything typed stays on their own pages.
const allowed = ['yummyid.me', 'yummyani.me', 'vk.com', 'vk.ru', 'telegram.org', 'discord.com', 'shikimori.io', 'shikimori.one']
export function signInHost(url: string) {
  try {
    const u = new URL(url)
    if (u.protocol === 'https:' && !u.username && !u.password && !u.port && allowed.some((h) => u.hostname === h || u.hostname.endsWith('.' + h))) return u.hostname
  } catch {}
}
export function sessionToken(raw: unknown) {
  const d = obj(raw), token = stringValue(d.token)
  return d.state === 'signed_in' && /^[\x21-\x7e]{8,4096}$/.test(token) ? token : ''
}
export type Vault = { seal(text: string): string | undefined; open(text: string): string | undefined }
type Saved = { sealed: string; at: number }

export function parsePerson(raw: unknown): Person {
  const d = obj(raw), id = positiveId(d.id), nickname = stringValue(d.nickname)
  if (!id || !nickname) throw Error('Профиль не найден.')
  const counts: Record<string, number> = {}
  for (const [k, v] of Object.entries(obj(d.counts))) if (/^[0-6]$/.test(k)) counts[k] = numberValue(v)
  const time = obj(d.watches).sum
  return { id, nickname, about: stringValue(d.about), avatar: pictureUrl(stringValue(obj(d.avatars).full) || stringValue(obj(d.avatars).big)),
    banner: pictureUrl(stringValue(obj(d.banner).full)), lastOnline: numberValue(d.last_online), registered: numberValue(d.register_date), counts,
    daysOnline: numberValue(d.days_online), friends: numberValue(obj(d.friends).friends), comments: numberValue(d.comments_count),
    reviews: numberValue(obj(d.reviews_count).approved), posts: numberValue(obj(d.posts_count).approved),
    watchedSeconds: Array.isArray(time) ? time.reduce((n: number, x) => n + numberValue(obj(x).spent_time), 0) : 0 }
}

export function parseWatched(raw: unknown) {
  const list = Array.isArray(raw) ? raw : Object.values(obj(raw)).find(Array.isArray) ?? []
  return { size: list.length, items: mapped(list, (item) => {
    const d = obj(item), slug = stringValue(d.anime_url), episode = stringValue(d.ep_title).match(/\d+(?:\.\d+)?/)?.[0]
    const time = numberValue(d.end_time), length = numberValue(d.duration)
    if (!episode || !/^[\w-]{1,200}$/.test(slug) || (length > 0 && time > 0 && time < length * 0.8)) return
    const at = [d.date, d.watched_at, d.updated_at, d.created_at].map((v) => (typeof v === 'string' ? Date.parse(v) / 1000 : numberValue(v))).find((n) => n > 1e9 && n < 4e9)
    return { slug, episode, ...(at ? { at: Math.floor(at * 1000) } : {}) }
  }) }
}
// The person signs in on the official YummyID page, so no password reaches this app. Only the main process sees the token.
export class AccountService {
  private token = ''
  private at = 0
  private person?: Person
  private store: Library
  private fetcher: typeof fetch
  private vault: Vault
  private app: () => string
  private renew: () => Promise<string>
  constructor(fetcher: typeof fetch, store: Library, vault: Vault, app: () => string, renew: () => Promise<string> = async () => '') {
    this.renew = renew
    this.fetcher = fetcher
    this.store = store
    this.vault = vault
    this.app = app
    const saved = store.get<Saved | null>('session')?.value
    if (saved) {
      this.token = vault.open(saved.sealed) ?? ''
      this.at = saved.at
    }
  }
  private remember(token: string) {
    this.token = token
    this.at = Date.now()
    const sealed = token && this.vault.seal(token)
    this.store.set('session', sealed ? { sealed, at: this.at } : null)
  }
  private async call(path: string, method = 'GET', body?: unknown, again = true): Promise<unknown> {
    const res = await this.fetcher(origin + path, {
      method, redirect: 'error', cache: 'no-store', credentials: 'omit', signal: AbortSignal.timeout(10000),
      headers: { Lang: 'ru', Accept: 'application/json', ...(this.app() ? { 'X-Application': this.app() } : {}),
        ...(this.token ? { Authorization: 'Yummy ' + this.token } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })
    const data = obj(await res.json().catch(() => ({})))
    if (res.ok && !data.error) return data.response
    if (res.status === 429) throw Error('Слишком много попыток. Повторите позже.')
    if (res.status === 401 && this.token) {
      const fresh = again ? await this.renew() : ''
      if (fresh && fresh !== this.token) {
        this.remember(fresh)
        return this.call(path, method, body, false)
      }
      this.remember('')
      this.person = undefined
      throw Error('Сессия закончилась. Войдите снова.')
    }
    throw Error(stringValue(data.error).slice(0, 200) || 'Сайт ответил ошибкой ' + res.status + '.')
  }
  async accept(token: string): Promise<Account> {
    if (!token) throw Error('Сайт не выдал сессию.')
    this.remember(token)
    return this.current()
  }
  async logout(): Promise<Account> {
    if (this.token) await this.call('/profile/logout', 'POST').catch(() => {})
    this.remember('')
    this.person = undefined
    return {}
  }
  async current(): Promise<Account> {
    if (!this.token) return {}
    if (Date.now() - this.at > 2 * day) {
      const token = (await this.renew()) || stringValue(obj(await this.call('/profile/token').catch(() => ({}))).token)
      if (token) this.remember(token)
    }
    const raw = await this.call('/profile'), own = parsePerson(raw)
    this.person = await this.user(own.id).catch(() => own)
    return { person: this.person, unread: numberValue(obj(obj(raw).notifications).count) }
  }
  async user(id: number) {
    if (!positiveId(id)) throw Error('Профиль не найден.')
    return parsePerson(await this.call('/users/id' + id + '?need_counts=true'))
  }
  async list(id: number, list: number): Promise<Card[]> {
    if (!positiveId(id) || !Number.isInteger(list) || list < 0 || list > 6) throw Error('Список не найден.')
    return mapped(await this.call('/users/' + id + '/lists/' + list), apiCard)
  }
  // What friends see. The nickname is kept, so it is there before the site answers.
  get me() {
    if (!this.token) return
    if (this.person) this.store.set('me', { name: this.person.nickname, avatar: this.person.avatar })
    return this.store.get<{ name: string; avatar: string }>('me')?.value
  }
  get signed() {
    return !!this.token
  }
  read = (path: string) => this.call(path)
  async vote(kind: Liked['kind'], id: string, vote: Vote) {
    this.need()
    const n = positiveId(Number(id.match(/^yummy:(\d{1,12})$/)?.[1]))
    if (!n || !['comment', 'review'].includes(kind) || ![-1, 0, 1].includes(vote)) throw Error('Здесь оценить нельзя.')
    const d = obj(await this.call('/' + kind + 's/' + n + '/vote', vote ? 'PUT' : 'DELETE', vote ? { action: vote } : undefined))
    return { likes: numberValue(d.likes), dislikes: numberValue(d.dislikes) }
  }
  // Newest first. The caller stops when a page brings nothing new.
  async watched(page: number) {
    this.need()
    return parseWatched(await this.call('/video/watch-history?limit=100&offset=' + page * 100))
  }
  private need() {
    if (!this.token) throw Error('Сначала войдите в аккаунт.')
  }
  async state(anime: number): Promise<ListId | null> {
    if (!this.token || !positiveId(anime)) return null
    const list = obj(obj(await this.call('/anime/' + anime + '/list')).list), id = list.id
    return typeof id === 'number' && [0, 1, 2, 3, 5].includes(id) ? (id as ListId) : null
  }
  async setState(anime: number, list: ListId | null) {
    this.need()
    if (!positiveId(anime) || (list !== null && ![0, 1, 2, 3, 5].includes(list))) throw Error('Неверный список.')
    await this.call('/anime/' + anime + '/list', list === null ? 'DELETE' : 'PUT', list === null ? undefined : { list })
    return list
  }
  async notices(): Promise<Notice[]> {
    this.need()
    const text = (v: unknown) => blocks(stringValue(v)).map((b) => (b.t === 'img' ? '' : b.s)).join(' ').trim()
    return mapped(await this.call('/profile/notifications?limit=40'), (item) => {
      const d = obj(item), id = positiveId(d.id)
      if (!id) return
      return { id, title: text(d.title_html), text: text(d.text_html), date: numberValue(d.date), viewed: d.viewed === true,
        slug: stringValue(d.click_uri).match(/\/catalog\/item\/([\w-]+)/)?.[1] }
    })
  }
  async readNotices() {
    this.need()
    await this.call('/profile/notifications/read', 'POST')
  }
  async ping(hash: string) {
    if (this.token) await this.call('/profile/online', 'POST', { hash })
  }
}
