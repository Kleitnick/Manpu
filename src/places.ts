import { BrowserWindow, type Session, type WebContents } from 'electron'
import type { Library } from './store.ts'
import type { Place, PlaceKey } from './model.ts'
import { mapped, numberValue, obj, positiveId, stringValue } from './values.ts'
import { shikiRow, type Row } from './taste.ts'
import { pictureUrl } from './community.ts'

// Accounts on other sites. A person signs in or signs up on the page of the site itself, the program only asks that page who came in
// and which titles are in their lists. Passwords never reach it.
type Saved = { id: string; name: string; avatar: string; at: number; rows: Row[] }
type Site = { name: string; home: string; login: string; register: string; hosts: string[]; who: string; parse: (v: unknown) => Omit<Saved, 'rows' | 'at'> | undefined; rows: (id: string, ask: (path: string) => Promise<unknown>) => Promise<Row[]> }
// The big services a person may sign in through.
const helpers = ['vk.com', 'vk.ru', 'id.vk.com', 'id.vk.ru', 'telegram.org', 'discord.com', 'google.com', 'yandex.ru', 'patreon.com']
const libertyKinds = { WATCHED: 'done', WATCHING: 'now', PLANNED: 'later', POSTPONED: 'later', ABANDONED: 'dropped' } as const
const sites: Record<PlaceKey, Site> = {
  shikimori: {
    name: 'Shikimori', home: 'https://shikimori.io', login: '/users/sign_in', register: '/users/sign_up', hosts: ['shikimori.io', 'shikimori.one'], who: '/api/users/whoami',
    parse: (v) => { const d = obj(v), id = positiveId(d.id), name = stringValue(d.nickname); return id && name ? { id: String(id), name, avatar: pictureUrl(stringValue(obj(d.image).x160) || stringValue(d.avatar), 'https://shikimori.io') } : undefined },
    async rows(id, ask) {
      const all: Row[] = []
      for (let page = 1; page <= 10; page++) {
        const list = await ask('/api/v2/user_rates?user_id=' + id + '&target_type=Anime&limit=1000&page=' + page)
        all.push(...mapped(list, shikiRow))
        if (!Array.isArray(list) || list.length < 1000) break
      }
      return all
    },
  },
  aniliberty: {
    name: 'AniLiberty', home: 'https://aniliberty.top', login: '/auth/login', register: '/auth/registration', hosts: ['aniliberty.top', 'anilibria.top'], who: '/api/v1/accounts/users/me/profile',
    parse: (v) => { const d = obj(v), id = positiveId(d.id), name = stringValue(d.nickname) || stringValue(d.login); return id && name ? { id: String(id), name, avatar: '' } : undefined },
    async rows(_id, ask) {
      const all = new Map<number, Row>()
      const read = async (path: string, state: Row['state'], score = 0) => {
        for (let page = 1; page <= 20; page++) {
          const d = obj(await ask(path + (path.includes('?') ? '&' : '?') + 'limit=50&page=' + page)), list = Array.isArray(d.data) ? d.data : []
          for (const r of list) { const id = positiveId(obj(obj(r).shikimori).id); if (id) all.set(id, { shikimori: id, score: Math.max(score, all.get(id)?.score ?? 0), state: score && all.has(id) ? all.get(id)!.state : state }) }
          if (list.length < 50) break
        }
      }
      for (const [kind, state] of Object.entries(libertyKinds)) await read('/api/v1/accounts/users/me/collections/releases?type_of_collection=' + kind, state).catch(() => {})
      // A favourite has no mark there, but it clearly says "I like it".
      await read('/api/v1/accounts/users/me/favorites/releases', 'done', 9).catch(() => {})
      return [...all.values()]
    },
  },
}
export const placeKeys = Object.keys(sites) as PlaceKey[]
export function placeHost(key: PlaceKey, url: string) {
  try {
    const u = new URL(url)
    if (u.protocol === 'https:' && !u.username && !u.password && !u.port && [...sites[key].hosts, ...helpers].some((h) => u.hostname === h || u.hostname.endsWith('.' + h))) return u.hostname
  } catch {}
}
export class Places {
  private window?: BrowserWindow
  private store: Library
  private session: (key: PlaceKey) => Session
  private parent: () => BrowserWindow
  constructor(store: Library, session: (key: PlaceKey) => Session, parent: () => BrowserWindow) {
    this.store = store
    this.session = session
    this.parent = parent
  }
  private saved = (key: PlaceKey) => this.store.get<Saved | null>('place/' + key)?.value ?? undefined
  list(): Place[] {
    return placeKeys.map((key) => { const s = this.saved(key); return { key, name: sites[key].name, ...(s ? { person: { name: s.name, avatar: s.avatar, titles: s.rows.length } } : {}) } })
  }
  rows() {
    return placeKeys.flatMap((key) => this.saved(key)?.rows ?? [])
  }
  private check(key: PlaceKey) { if (!placeKeys.includes(key)) throw Error('Неизвестный сайт.') }
  private make(key: PlaceKey, show: boolean) {
    const secure = { sandbox: true, contextIsolation: true, nodeIntegration: false, webSecurity: true, session: this.session(key) }
    const window = new BrowserWindow({ width: 560, height: 800, show, title: 'Вход: ' + sites[key].name, autoHideMenuBar: true, minimizable: false, ...(show ? { parent: this.parent() } : {}), webPreferences: secure })
    const guard = (w: WebContents, own: BrowserWindow) => {
      // The person always sees whose page asks for the password.
      const name = () => { if (!own.isDestroyed()) own.setTitle('Вход: ' + (placeHost(key, w.getURL()) ?? sites[key].name)) }
      w.on('will-navigate', (e) => { if (!placeHost(key, e.url)) e.preventDefault() })
      w.on('page-title-updated', (e) => { e.preventDefault(); name() })
      w.on('did-navigate', name)
      w.setWindowOpenHandler(({ url }) => url === 'about:blank' || placeHost(key, url) ? { action: 'allow', overrideBrowserWindowOptions: { width: 560, height: 700, parent: own, autoHideMenuBar: true, webPreferences: secure } } : { action: 'deny' })
      w.on('did-create-window', (child) => guard(child.webContents, child))
    }
    guard(window.webContents, window)
    return window
  }
  // Questions go from the page of the site, with the session it keeps itself.
  private async ask(key: PlaceKey, w: WebContents, path: string) {
    const host = new URL(w.getURL()).hostname
    if (!sites[key].hosts.some((h) => host === h || host.endsWith('.' + h))) return null
    return w.executeJavaScriptInIsolatedWorld(78, [{ code: `fetch(${JSON.stringify(path)},{credentials:'same-origin',headers:{Accept:'application/json'}}).then(r=>r.ok?r.json():null).catch(()=>null)` }])
  }
  private async take(key: PlaceKey, w: WebContents, who: Omit<Saved, 'rows' | 'at'>) {
    const rows = await sites[key].rows(who.id, (path) => this.ask(key, w, path))
    this.store.set('place/' + key, { ...who, rows, at: Date.now() } satisfies Saved)
  }
  async enter(key: PlaceKey, how: 'login' | 'register'): Promise<Place[]> {
    this.check(key)
    this.window?.destroy()
    const site = sites[key], window = this.make(key, true), w = window.webContents
    this.window = window
    return new Promise((resolve, reject) => {
      let done = false, busy = false
      const finish = (error = '') => {
        if (done) return
        done = true
        clearInterval(timer)
        if (this.window === window) this.window = undefined
        if (!window.isDestroyed()) window.destroy()
        if (error) reject(Error(error))
        else resolve(this.list())
      }
      // These sites change pages without loading them, so the page is simply asked from time to time.
      const timer = setInterval(async () => {
        if (busy || done || window.isDestroyed() || w.isLoadingMainFrame()) return
        busy = true
        try {
          const who = site.parse(await this.ask(key, w, site.who))
          if (who && !done) { window.hide(); await this.take(key, w, who); finish() }
        } catch {}
        busy = false
      }, 1500)
      window.on('closed', () => finish('Окно входа закрыто.'))
      w.on('did-fail-load', (_e, code, _t, _u, main) => { if (main && code !== -3) finish('Страница входа не открылась. Проверьте подключение.') })
      w.loadURL(site.home + (how === 'register' ? site.register : site.login)).catch(() => {})
    })
  }
  // Lists grow on the sites too, so once a day they are read again behind the scenes.
  async renew() {
    for (const key of placeKeys) {
      const s = this.saved(key)
      if (!s || Date.now() - s.at < 86_400_000) continue
      const window = this.make(key, false)
      try {
        await window.loadURL(sites[key].home + sites[key].login)
        const who = sites[key].parse(await this.ask(key, window.webContents, sites[key].who))
        if (who) await this.take(key, window.webContents, who)
      } catch {} finally { window.destroy() }
    }
  }
  async leave(key: PlaceKey) {
    this.check(key)
    this.store.drop('place/' + key)
    await this.session(key).clearStorageData()
    return this.list()
  }
}
