import { createHash, randomBytes, randomUUID } from 'node:crypto'
import type { Card, Friend, MemberState, Privacy, RoomView, SharedStats, SharedTitle, Social, SocialAct, Watcher } from './model.ts'
import { slugOK } from './model.ts'
import type { Link, Wire } from './link.ts'
import { pictureUrl } from './community.ts'
import { Room, type Act, type Shared, type Source } from './room.ts'
import type { Library } from './store.ts'
import { numberValue, obj, positiveId, stringValue } from './values.ts'
import { episodeNumber } from './video.ts'

const letters = 'ybndrfg8ejkmcpqxot1uwisza345h769'
const check = (key: Buffer) => createHash('sha256').update('manpu').update(key).digest().subarray(0, 3)
// The code is the whole address of a person: 32 bytes of the key and 3 bytes that catch a bad copy.
export function codeOf(key: string) {
  const raw = Buffer.from(key, 'hex'), all = Buffer.concat([raw, check(raw)])
  let bits = 0n, out = ''
  for (const b of all) bits = (bits << 8n) | BigInt(b)
  for (let i = BigInt(Math.ceil((all.length * 8) / 5) - 1); i >= 0n; i--) out += letters[Number((bits >> (i * 5n)) & 31n)]
  return out
}
function read(code: unknown, size: number) {
  const text = stringValue(code).toLowerCase().replace(/[\s-]/g, ''), bytes = size + 3
  if (text.length !== Math.ceil((bytes * 8) / 5) || [...text].some((c) => !letters.includes(c))) return
  let bits = 0n
  for (const c of text) bits = (bits << 5n) | BigInt(letters.indexOf(c))
  const hex = bits.toString(16).padStart(bytes * 2, '0')
  if (hex.length !== bytes * 2) return
  const all = Buffer.from(hex, 'hex'), raw = all.subarray(0, size)
  return check(raw).equals(all.subarray(size)) ? raw.toString('hex') : undefined
}
export const keyOf = (code: unknown) => read(code, 32)
// An invitation is the address of the host and the secret of one room.
export const scheme = 'manpu://join/'
export const inviteOf = (key: string, secret: string) => scheme + codeOf(key + secret)
export function ticketOf(link: unknown) {
  const text = stringValue(link).trim(), raw = read(text.replace(/^manpu:\/*(?:join\/)?/i, '').replace(/\/$/, ''), 40)
  return raw ? { key: raw.slice(0, 64), secret: raw.slice(64) } : undefined
}
export const nameOf = (value: unknown) => stringValue(value).replace(/[\p{C}\s]+/gu, ' ').trim().slice(0, 32)
const faceOf = (value: unknown) => (stringValue(value) ? pictureUrl(stringValue(value)) : '')
export function cardOf(value: unknown): Card | undefined {
  const c = obj(value), title = stringValue(c.title).slice(0, 300), image = stringValue(c.image)
  if (!slugOK(c.slug) || !title) return
  return { slug: c.slug, title, image: /^https:\/\/[^\s]{1,500}$/.test(image) ? image : '', rating: '', ...(positiveId(c.id) ? { id: positiveId(c.id) } : {}) }
}
export const closed: Privacy = { on: false, name: '', avatar: '', online: true, now: true, stats: true, titles: true, invites: true, requests: true, hidden: [] }
export function normalizePrivacy(value: unknown): Privacy {
  const p = obj(value), yes = (k: keyof Privacy) => p[k] !== false
  const hidden = (Array.isArray(p.hidden) ? p.hidden : []).map(cardOf).filter((c): c is Card => !!c)
  const who = p.who === 'account' || p.who === 'ghost' ? p.who : undefined
  return { on: p.on === true, ...(who ? { who } : {}), name: nameOf(p.name), avatar: pictureUrl(stringValue(p.avatar)), online: yes('online'), now: yes('now'), stats: yes('stats'), titles: yes('titles'), invites: yes('invites'), requests: yes('requests'),
    hidden: hidden.filter((c, i) => hidden.findIndex((x) => x.slug === c.slug) === i).slice(0, 1000) }
}
const count = (value: unknown, most = 1e6) => Math.min(most, Math.max(0, Math.floor(numberValue(value))))
export function statsOf(value: unknown): SharedStats {
  const s = obj(value)
  const list = Array.isArray(s.list) ? s.list.slice(0, 400).flatMap((row) => {
    const r = obj(row), card = cardOf(r.card)
    return card ? [{ card, seen: count(r.seen), total: count(r.total), at: count(r.at, 1e14) }] : []
  }) : undefined
  return { ...(typeof s.episodes === 'number' ? { episodes: count(s.episodes), titles: count(s.titles), finished: count(s.finished) } : {}), ...(list ? { list } : {}) }
}
// Everything that leaves this computer passes through here, so a switched off line is never sent at all.
export function statsFor(rows: ReturnType<Library['history']>, privacy: Privacy, shy: boolean): SharedStats {
  if (shy) return {}
  const hidden = new Set(privacy.hidden.map((c) => c.slug)), open = rows.filter((r) => !hidden.has(r.slug))
  return {
    ...(privacy.stats ? { episodes: open.reduce((n, r) => n + r.seen, 0), titles: open.length, finished: open.filter((r) => r.total && r.seen >= r.total).length } : {}),
    ...(privacy.titles ? { list: open.flatMap((r) => (r.card ? [{ card: r.card, seen: r.seen, total: r.total, at: r.at }] : [])).slice(0, 300) } : {}),
  }
}
export function sourceOf(value: unknown): Source | undefined {
  const s = obj(value), card = cardOf(s.card), episode = episodeNumber(s.episode).slice(0, 12)
  if (card && episode) return { card, episode, voiceKey: stringValue(s.voiceKey).slice(0, 300) || undefined, player: stringValue(s.player).slice(0, 40) || undefined }
}
const states: MemberState[] = ['loading', 'ready', 'late', 'done', 'away', 'failed']
const stateOf = (value: unknown) => states.find((s) => s === value) ?? 'away'
export function roomOf(value: unknown): Shared | undefined {
  const r = obj(value), source = sourceOf(r.source), line = obj(r.line), note = obj(r.note)
  const members = (Array.isArray(r.members) ? r.members : []).slice(0, 4).map((m) => ({ id: count(obj(m).id), name: nameOf(obj(m).name) || 'Без имени', avatar: faceOf(obj(m).avatar), state: stateOf(obj(m).state) }))
  if (!source || !members.length || typeof r.id !== 'string') return
  return { t: 'room', id: r.id, max: Math.min(4, Math.max(2, count(r.max))), everyone: r.everyone !== false, you: count(r.you), source, now: numberValue(r.now), members,
    line: { seq: count(line.seq), paused: line.paused === true, hold: line.hold === true, pos: Math.min(1e6, Math.max(0, numberValue(line.pos))), at: numberValue(line.at) },
    ...(note.text ? { note: { n: count(note.n), text: stringValue(note.text).slice(0, 120) } } : {}) }
}

type Row = { id: string; name: string; avatar?: string; rel: Friend['rel']; shy: boolean; lastSeen: number; told?: boolean }
type Peer = { wires: Set<Wire>; greeted: boolean; online: boolean; open: boolean; now?: Friend['now']; sentState?: string; sentStats?: string }
type Saved = { rows: Row[]; declined: string[]; owed: string[] }
export type Port = {
  // What the player shows at this moment.
  now(): { source: Source; pos: number; paused: boolean } | undefined
  open(source: Source): void
  detail(slug: string): Promise<Card>
  // The account of the site, if somebody is signed in here.
  person(): { name: string; avatar: string } | undefined
  // The window should show the choice between the account and a ghost.
  door(): void
  social(s: Social): void
  room(r: RoomView | undefined): void
  say(text: string): void
  // Somebody is waiting for an answer, the card with buttons is already on the screen.
  ring(): void
}

export class Friends {
  retry = 15000
  room?: Room
  private saved: Saved
  private privacy: Privacy
  private state: Social['state'] = 'off'
  private error?: string
  private peers = new Map<string, Peer>()
  private invites = new Map<string, Social['invites'][number] & { at: number }>()
  private knocks = new Map<string, number>()
  private called = new Map<string, number>()
  private guests = new Set<string>()
  private host?: { key: string; room: string; lost: number; joined: boolean; secret?: string; at: number }
  // People who came with an invitation and are not in the list of friends.
  private visitors = new Map<string, { name: string; avatar: string }>()
  private banned = new Set<string>()
  private secret = randomBytes(8).toString('hex')
  private waiting = ''
  private turns = new Map<string, { at: number; wait: number; busy: boolean }>()
  private stats = new Map<string, SharedStats & { at: number }>()
  private timers: NodeJS.Timeout[] = []
  private pushed = ''
  private run = 0
  private again?: NodeJS.Timeout
  private cardAt = 0
  private missing = new Set<string>()
  private store: Library
  private link: Link
  private vault: { seal(s: string): string | undefined; open(s: string): string | undefined }
  private port: Port
  constructor(store: Library, link: Link, vault: { seal(s: string): string | undefined; open(s: string): string | undefined }, port: Port) {
    this.store = store
    this.link = link
    this.vault = vault
    this.port = port
    this.saved = { rows: [], declined: [], owed: [], ...store.get<Saved>('friends')?.value }
    this.privacy = normalizePrivacy(store.get('privacy')?.value ?? closed)
    // Before 1.1 a name was enough. Whoever is signed in goes on as before.
    if (this.privacy.on && !this.privacy.who && port.person()) this.privacy.who = 'account'
    for (const row of this.saved.rows) {
      const s = store.get<SharedStats>('friend/' + row.id)
      if (s) this.stats.set(row.id, { ...statsOf(s.value), at: s.stamp })
    }
  }

  // Life of the connection
  async start() {
    if (this.gate || this.state === 'on' || this.state === 'starting') return
    const run = ++this.run
    clearTimeout(this.again)
    this.state = 'starting'
    this.error = undefined
    this.push()
    try {
      await this.link.start(this.seed(), { allow: (k) => this.allow(k), open: (w) => this.opened(w), message: (w, d) => this.message(w, d), close: (w) => this.lost(w) })
      if (run !== this.run) return
      this.state = 'on'
      this.timers = [setInterval(() => this.tick(), 500), setInterval(() => this.dial(), 4000), setInterval(() => this.tell(), 5000)]
      this.dial()
      if (this.waiting) {
        const code = this.waiting
        this.waiting = ''
        try {
          this.byTicket(code)
        } catch (e) {
          this.port.say(e instanceof Error ? e.message : String(e))
        }
      }
    } catch (e) {
      if (run !== this.run) return
      this.state = 'error'
      this.error = 'Не удалось выйти на связь. Проверьте интернет, приложение попробует снова само.'
      await this.link.stop().catch(() => {})
      if (run !== this.run) return
      this.again = setTimeout(() => void this.start(), this.retry)
    }
    this.push()
  }
  async stop() {
    this.run++
    clearTimeout(this.again)
    this.leave()
    for (const t of this.timers) clearInterval(t)
    this.timers = []
    this.state = 'off'
    this.invites.clear()
    this.knocks.clear()
    this.called.clear()
    this.peers.clear()
    this.turns.clear()
    this.visitors.clear()
    this.push()
    await this.link.stop()
  }
  private get gate() {
    return !this.privacy.on || !this.privacy.who || (this.privacy.who === 'account' && !this.port.person() && !this.privacy.name)
  }
  private get ghost() {
    return this.privacy.who === 'ghost'
  }
  // A ghost has no friends here, the saved ones neither see it nor are called.
  private get rows() {
    return this.ghost ? [] : this.saved.rows
  }
  // The account was opened, changed or left.
  async person(p: { name: string; avatar: string } | undefined, left = false) {
    if (this.privacy.who !== 'account') return
    if (left) {
      this.privacy = { ...this.privacy, on: false, who: undefined, name: '', avatar: '' }
      this.store.set('privacy', this.privacy)
      return this.stop()
    }
    if (!p || (p.name === this.privacy.name && p.avatar === this.privacy.avatar)) return
    this.privacy = normalizePrivacy({ ...this.privacy, ...p })
    this.store.set('privacy', this.privacy)
    for (const r of this.rows) if (r.rel === 'friend') this.send(r.id, this.hi('friend'))
    if (this.room?.mine) this.room.face(undefined, this.privacy.name, this.privacy.avatar)
    else if (this.host?.joined) this.send(this.host.key, { t: 'face', room: this.host.room, name: this.privacy.name, avatar: this.privacy.avatar })
    this.push()
  }
  private hi(rel: string) {
    return { t: 'hello', v: 1, name: this.privacy.name, avatar: this.privacy.avatar, rel }
  }
  private seed() {
    // Every visit of a ghost has a new address, so nothing ties it to the account or to the visit before.
    if (this.ghost) return randomBytes(32)
    const saved = this.store.get<string>('friend-key')?.value, open = saved && this.vault.open(saved)
    if (open) return Buffer.from(open, 'hex')
    // A key that cannot be read must not be replaced silently, friends know the person by it.
    if (saved) throw Error('Ключ не читается')
    const seed = randomBytes(32), sealed = this.vault.seal(seed.toString('hex'))
    if (!sealed) throw Error('Ключ не сохранить')
    this.store.set('friend-key', sealed)
    return seed
  }
  private keep() {
    this.store.set('friends', this.saved)
    this.push()
  }
  private row(id: string) {
    return this.rows.find((r) => r.id === id)
  }
  private friend(id: string) {
    const row = this.row(id)
    if (row?.rel !== 'friend') throw Error('Этого друга уже нет в списке.')
    return row
  }
  view(): Social {
    const old = Date.now() - 120000
    return {
      state: this.state, error: this.error, gate: this.gate, code: this.state === 'on' && !this.ghost ? codeOf(this.link.key) : '',
      invite: this.state === 'on' && (!this.room || this.room.mine) ? inviteOf(this.link.key, this.secret) : '',
      entering: !!this.host && !this.host.joined, privacy: this.privacy,
      friends: this.rows.map(({ id, name, avatar = '', rel, shy, lastSeen }) => {
        const p = this.peers.get(id), s = this.stats.get(id), link = !!p?.greeted && p.wires.size > 0
        return { id, name, avatar, rel, shy, lastSeen, link, online: link && p.online, open: link && p.open, now: link ? p.now : undefined,
          stats: s && rel === 'friend' ? { episodes: s.episodes, titles: s.titles, finished: s.finished, listed: !!s.list, at: s.at } : undefined }
      }).sort((a, b) => Number(b.online) - Number(a.online) || a.name.localeCompare(b.name, 'ru')),
      invites: [...this.invites.values()].map(({ at: _, ...i }) => i),
      knocks: [...this.knocks.keys()].map((from) => ({ from, name: this.row(from)?.name ?? '', avatar: this.row(from)?.avatar ?? '' })),
      called: [...this.called].filter(([, at]) => at > old).map(([id]) => id),
    }
  }
  private push() {
    const next = this.view(), text = JSON.stringify(next)
    if (text === this.pushed) return
    this.pushed = text
    this.port.social(next)
  }
  titles(id: string): SharedTitle[] {
    return this.stats.get(id)?.list ?? []
  }
  watchers(slug: string): Watcher[] {
    return this.rows.flatMap((r) => {
      const t = r.rel === 'friend' && this.stats.get(r.id)?.list?.find((x) => x.card.slug === slug)
      return t ? [{ id: r.id, name: r.name, seen: t.seen, total: t.total }] : []
    })
  }

  // Doors
  private allow(key: string) {
    if (this.banned.has(key)) return false
    // While something is on the screen, a stranger may come with an invitation. The secret is checked in the greeting.
    if (this.row(key) || this.host?.key === key || (this.room ? this.room.mine : !!this.port.now())) return true
    if (this.ghost) return false
    if (this.saved.owed.includes(key)) return true
    return this.privacy.requests && !this.saved.declined.includes(key) && this.saved.rows.filter((r) => r.rel === 'asks').length < 30
  }
  private peer(key: string) {
    let p = this.peers.get(key)
    if (!p) this.peers.set(key, (p = { wires: new Set(), greeted: false, online: false, open: false }))
    return p
  }
  private send(key: string, message: object) {
    const [wire] = this.peers.get(key)?.wires ?? []
    wire?.send(message)
    return !!wire
  }
  private dial() {
    const now = Date.now()
    let free = 4 - [...this.turns.values()].filter((t) => t.busy).length
    const host = this.host
    if (host && this.row(host.key)?.rel !== 'friend' && !this.peers.get(host.key)?.wires.size) {
      const turn = this.turns.get(host.key)
      if (!turn?.busy) {
        const next = { at: 0, wait: 15000, busy: true }
        this.turns.set(host.key, next)
        free--
        void this.link.dial(host.key).then(() => { next.busy = false })
      }
    }
    for (const row of this.rows) {
      if (row.rel === 'asks' || this.peers.get(row.id)?.wires.size) continue
      const turn = this.turns.get(row.id) ?? { at: 0, wait: 15000, busy: false }
      if (turn.busy || turn.at > now || free-- <= 0) continue
      this.turns.set(row.id, turn)
      turn.busy = true
      void this.link.dial(row.id).then(() => {
        turn.busy = false
        turn.at = Date.now() + (row.rel === 'sent' && row.told ? 600000 : turn.wait)
        turn.wait = Math.min(120000, turn.wait * 2)
      })
    }
  }
  private hurry(key: string) {
    this.turns.delete(key)
    if (this.state === 'on') this.dial()
  }
  private opened(wire: Wire) {
    const p = this.peer(wire.key)
    p.wires.add(wire)
    // Both sides may call at once. One of them, always the same, closes the spare line.
    if (p.wires.size > 1 && this.link.key < wire.key) {
      p.wires.delete(wire)
      wire.close()
      return
    }
    const rel = this.row(wire.key)?.rel, host = this.host?.key === wire.key ? this.host : undefined
    // Without an invitation a stranger learns nothing about us, not even the name.
    if (host?.secret && rel !== 'friend') wire.send({ ...this.hi('guest'), secret: host.secret })
    else if (rel) wire.send(this.hi(rel))
    else wire.send({ t: 'hello', v: 1, name: '', rel: 'none' })
  }
  private lost(wire: Wire) {
    const p = this.peers.get(wire.key)
    if (!p?.wires.delete(wire)) return
    p.sentState = p.sentStats = undefined
    if (p.wires.size) return this.tell()
    this.peers.delete(wire.key)
    this.visitors.delete(wire.key)
    const row = this.row(wire.key)
    if (row?.rel === 'friend' && p.greeted) {
      row.lastSeen = Date.now()
      this.store.set('friends', this.saved)
    }
    this.hurryLater(wire.key)
    this.invites.delete(wire.key)
    this.knocks.delete(wire.key)
    this.room?.mine && this.room.drop(wire.key)
    if (this.host?.key === wire.key && this.host.joined && !this.host.lost) {
      this.host.lost = Date.now()
      this.port.say('Связь с комнатой пропала, подключаемся снова')
      this.hurry(wire.key)
    }
    this.push()
  }
  private hurryLater(key: string) {
    this.turns.set(key, { at: Date.now() + 3000, wait: 15000, busy: false })
  }
  // What friends may know right now.
  private tell() {
    const now = this.port.now(), hidden = now && this.privacy.hidden.some((c) => c.slug === now.source.card.slug)
    let rows: ReturnType<Library['history']> | undefined
    for (const row of this.rows) {
      const p = this.peers.get(row.id)
      if (row.rel !== 'friend' || !p?.greeted) continue
      const seen = this.privacy.online && this.privacy.now && !row.shy && !hidden && now
      const state = { t: 'state', online: this.privacy.online, open: this.privacy.invites,
        ...(seen ? { now: { card: seen.source.card, episode: seen.source.episode, ...(this.room ? { room: { size: this.room.members.length, max: this.room.max } } : {}) } } : {}) }
      const text = JSON.stringify(state)
      if (text !== p.sentState && this.send(row.id, state)) p.sentState = text
      const stats = statsFor((rows ??= this.store.history()), this.privacy, row.shy), all = JSON.stringify(stats)
      if (all !== p.sentStats && this.send(row.id, { t: 'stats', stats })) p.sentStats = all
    }
    if (rows) void this.name(rows)
  }
  // Marks that came from the site have no title or cover yet. They are looked up slowly, one at a time.
  private async name(rows: ReturnType<Library['history']>) {
    if (!this.privacy.titles || this.cardAt > Date.now()) return
    const row = rows.find((r) => !r.card && !this.missing.has(r.slug))
    if (!row) return
    this.cardAt = Date.now() + 15000
    this.missing.add(row.slug)
    try {
      const card = cardOf(await this.port.detail(row.slug))
      if (card) this.store.set('card/' + row.slug, card)
      this.cardAt = 0
    } catch {}
  }

  private message(wire: Wire, data: unknown) {
    const m = obj(data), key = wire.key, row = this.row(key), p = this.peer(key)
    if (m.t === 'hello') return this.hello(wire, nameOf(m.name) || 'Без имени', faceOf(m.avatar), stringValue(m.rel), stringValue(m.secret))
    // The door stays shut: a wrong or an old invitation.
    if (m.t === 'busy' && !p.greeted && this.host?.key === key) {
      this.refused(key, '')
      return this.push()
    }
    if (row?.rel !== 'friend' && p.greeted && (this.visitors.has(key) || this.host?.key === key)) {
      if (m.t === 'join') this.joined(key, m)
      else if (m.t === 'busy') this.refused(key, '')
      else this.inRoom(key, m)
      return this.push()
    }
    if (m.t === 'gone' && row && row.rel !== 'asks') return this.erase(key, row.name + ' больше не в друзьях')
    if (m.t === 'wait' && row?.rel === 'sent') {
      row.told = true
      return this.keep()
    }
    if (row?.rel !== 'friend' || !p.greeted) return
    if (m.t === 'state') {
      const now = obj(m.now), source = sourceOf(now), room = obj(now.room)
      const was = p.online
      p.online = m.online === true
      p.open = m.open === true
      p.now = p.online && source ? { card: source.card, episode: source.episode, ...(count(room.size) ? { room: { size: count(room.size, 4), max: count(room.max, 4) } } : {}) } : undefined
      if (was && !p.online) row.lastSeen = Date.now()
    } else if (m.t === 'stats') {
      const stats = statsOf(m.stats)
      this.stats.set(key, { ...stats, at: Date.now() })
      this.store.set('friend/' + key, stats)
    } else if (m.t === 'call') this.invited(key, row.name, m)
    else if (m.t === 'uncall') this.invites.delete(key)
    else if (m.t === 'knock') {
      if (!this.privacy.invites || !this.port.now() || (this.room && !this.room.mine)) this.send(key, { t: 'busy' })
      else if (!this.knocks.has(key)) {
        this.knocks.set(key, Date.now())
        this.port.ring()
      }
    } else if (m.t === 'busy') {
      this.refused(key, row.name)
    } else if (m.t === 'join') this.joined(key, m)
    else this.inRoom(key, m)
    this.push()
  }
  private refused(key: string, name: string) {
    if (this.called.delete(key)) this.port.say(name + ': сейчас не получится')
    if (this.host?.key !== key || this.host.joined) return
    if (this.host.secret) this.port.say('Войти не вышло: комната закрыта или в ней нет мест')
    this.host = undefined
  }
  private joined(key: string, m: Record<string, unknown>) {
    const person = this.visitors.get(key) ?? this.row(key), ticket = stringValue(m.secret) === this.secret
    if (person && !this.banned.has(key) && (ticket || (this.room?.mine && this.room.id === m.room && this.guests.has(key))) && (this.room || this.port.now())) {
      const room = this.open()
      if (room.mine && room.join(key, person.name, person.avatar)) {
        this.guests.add(key)
        this.called.delete(key)
        this.knocks.delete(key)
        return
      }
    }
    this.send(key, { t: 'busy' })
  }
  private hello(wire: Wire, name: string, avatar: string, rel: string, secret: string) {
    const key = wire.key, row = this.row(key), p = this.peer(key)
    // Somebody holds an invitation to our room.
    if (rel === 'guest' && row?.rel !== 'friend') {
      if (secret !== this.secret || this.banned.has(key) || (this.room ? !this.room.mine : !this.port.now())) {
        wire.send({ t: 'busy' })
        wire.close()
        return
      }
      this.visitors.set(key, { name, avatar })
      p.greeted = true
      wire.send(this.hi('host'))
      return
    }
    if (this.host?.key === key && this.host.secret && row?.rel !== 'friend') {
      if (rel !== 'host') return
      p.greeted = true
      this.send(key, { t: 'join', room: this.host.room, secret: this.host.secret })
      return this.push()
    }
    const bye = (t: 'wait' | 'gone') => {
      wire.send({ t })
      wire.close()
    }
    if (row?.rel === 'friend' || (row?.rel === 'sent' && (rel === 'friend' || rel === 'sent'))) {
      if (row.rel === 'sent') {
        row.rel = 'friend'
        this.port.say(name + ' теперь в друзьях')
        // The other side may have met us before it was accepted here.
        wire.send(this.hi('friend'))
      } else if (rel !== 'friend' && !p.greeted) wire.send(this.hi('friend'))
      row.name = name
      row.avatar = avatar
      row.lastSeen = Date.now()
      if (!p.greeted || rel !== 'friend') p.sentState = p.sentStats = undefined
      p.greeted = true
      this.keep()
      this.tell()
      if (this.host?.key === key && (this.host.lost || !this.host.joined)) this.send(key, { t: 'join', room: this.host.room, secret: this.host.secret })
      return
    }
    if (row?.rel === 'sent') return
    // Ghosts have no friends, and nobody should learn that this is one.
    if (this.ghost) return wire.close()
    if (rel === 'friend') {
      this.saved.owed = this.saved.owed.filter((k) => k !== key)
      this.store.set('friends', this.saved)
      return bye('gone')
    }
    if (rel === 'sent') {
      this.saved.owed = this.saved.owed.filter((k) => k !== key)
      if (row) Object.assign(row, { name, avatar })
      else if (this.privacy.requests && !this.saved.declined.includes(key)) {
        this.saved.rows.push({ id: key, name, avatar, rel: 'asks', shy: false, lastSeen: 0 })
        this.port.say(name + ' хочет добавить вас в друзья')
      }
      this.keep()
    }
    bye('wait')
  }
  private erase(key: string, text = '') {
    if (this.host?.key === key) this.leave()
    if (this.room?.mine) this.room.drop(key)
    this.guests.delete(key)
    this.saved.rows = this.saved.rows.filter((r) => r.id !== key)
    this.store.drop('friend/' + key)
    this.stats.delete(key)
    this.invites.delete(key)
    this.knocks.delete(key)
    this.called.delete(key)
    for (const w of this.peers.get(key)?.wires ?? []) w.close()
    this.peers.delete(key)
    this.turns.delete(key)
    if (text) this.port.say(text)
    this.keep()
  }

  // Rooms
  private invited(key: string, name: string, m: Record<string, unknown>) {
    const source = sourceOf(m), room = stringValue(m.room).slice(0, 60)
    if (!source || !room || !this.privacy.invites) return void this.send(key, { t: 'busy' })
    if (m.auto === true && this.called.has(key)) return this.enter(key, room)
    this.invites.set(key, { from: key, name, avatar: this.row(key)?.avatar ?? '', room, card: source.card, episode: source.episode, at: Date.now() })
    this.port.ring()
  }
  private byTicket(code: unknown) {
    const ticket = ticketOf(code)
    if (!ticket) return false
    if (ticket.key === this.link.key) throw Error('Это приглашение в вашу собственную комнату.')
    if (this.host?.key === ticket.key && this.host.joined) throw Error('Вы уже в этой комнате.')
    if (this.room) this.leave()
    this.host = { key: ticket.key, room: '', secret: ticket.secret, lost: 0, joined: false, at: Date.now() }
    if (this.row(ticket.key)?.rel === 'friend' && this.send(ticket.key, { t: 'join', room: '', secret: ticket.secret })) return true
    this.hurry(ticket.key)
    return true
  }
  // A link was opened outside of the window.
  outside(link: string) {
    if (!ticketOf(link)) return
    if (this.state === 'on') {
      try {
        this.byTicket(link)
      } catch (e) {
        this.port.say(e instanceof Error ? e.message : String(e))
      }
      return this.push()
    }
    this.waiting = link
    if (this.gate) this.port.door()
  }
  private enter(key: string, room: string) {
    if (this.room) this.leave()
    this.invites.delete(key)
    this.called.delete(key)
    this.host = { key, room, lost: 0, joined: false, at: Date.now() }
    if (!this.send(key, { t: 'join', room })) {
      this.host = undefined
      throw Error('Друг уже не в сети.')
    }
  }
  private open() {
    if (this.room) return this.room
    const now = this.port.now()
    if (!now) throw Error('Сначала включите серию, потом зовите друзей.')
    const room = new Room(randomUUID(), true, this.privacy.name, now.source, 4, {
      send: (message, key) => key && this.send(key, message), changed: () => this.show(), source: () => {},
    }, this.privacy.avatar)
    room.line = { seq: 1, paused: now.paused, hold: false, pos: now.pos, at: Date.now() }
    room.members[0].state = 'ready'
    room.away = false
    this.room = room
    this.show()
    return room
  }
  private call(key: string, auto: boolean) {
    this.friend(key)
    const room = this.open()
    if (!room.mine) throw Error('Звать может только тот, кто открыл комнату.')
    if (room.members.length >= room.max && !room.members.some((m) => m.key === key)) throw Error('В комнате нет свободных мест.')
    const { card, episode } = room.source
    if (!this.send(key, { t: 'call', room: room.id, card, episode, auto })) throw Error('Друг не в сети.')
    this.guests.add(key)
    this.called.set(key, Date.now())
  }
  leave() {
    const room = this.room, host = this.host
    this.room = undefined
    this.host = undefined
    if (room?.mine) for (const key of this.guests) this.send(key, { t: 'uncall' }) && this.send(key, { t: 'over', room: room.id })
    else if (host) this.send(host.key, { t: 'leave', room: host.room })
    this.guests.clear()
    // Old invitations end together with the room.
    if (room?.mine) this.secret = randomBytes(8).toString('hex')
    this.banned.clear()
    for (const key of [...this.visitors.keys(), ...(host && this.row(host.key)?.rel !== 'friend' ? [host.key] : [])]) for (const w of this.peers.get(key)?.wires ?? []) w.close()
    this.visitors.clear()
    if (room) this.show()
  }
  private show() {
    this.port.room(this.room?.view())
  }
  private inRoom(key: string, m: Record<string, unknown>) {
    const room = this.room
    if (room?.mine) {
      if (m.room !== room.id || !room.members.some((x) => x.key === key)) return
      if (m.t === 'leave') {
        this.guests.delete(key)
        return room.drop(key)
      }
      if (m.t === 'face') return room.face(key, nameOf(m.name) || 'Без имени', faceOf(m.avatar))
      if (m.t === 'pulse') return room.pulse(key, { t: 'pulse', room: room.id, at: numberValue(m.at), state: stateOf(m.state) })
      if (m.t !== 'act' || !['play', 'pause', 'seek', 'episode'].includes(String(m.kind))) return
      const episode = episodeNumber(m.episode).slice(0, 12)
      if (m.kind === 'episode' && !episode) return
      const next = room.act(key, { kind: m.kind as Act['kind'], pos: Math.min(1e6, Math.max(0, numberValue(m.pos))), episode })
      if (next) this.port.open({ ...room.source, episode: next })
      return
    }
    if (this.host?.key !== key) return
    if (m.t === 'over' && m.room === this.host.room) {
      this.port.say('Комната закрыта')
      this.host = undefined
      this.leave()
      return
    }
    if (m.t === 'beat' && room && m.room === room.id) return room.beat({ t: 'beat', room: room.id, echo: numberValue(m.echo), now: numberValue(m.now) })
    const shared = m.t === 'room' ? roomOf(m) : undefined
    // With an invitation the room is not known until its first message.
    if (shared && !this.host.room) this.host.room = shared.id
    if (!shared || shared.id !== this.host.room) return
    this.host.joined = true
    this.host.lost = 0
    if (!room) {
      this.room = new Room(shared.id, false, this.privacy.name, shared.source, shared.max, {
        send: (message) => this.host && this.send(this.host.key, message), changed: () => this.show(),
        source: (source, same) => {
          // Somebody who walked away is told about the new title and stays where they are.
          if (this.room?.line.seq && this.room.away && this.started) return void (same || this.port.say('В комнате включили «' + source.card.title + '»'))
          this.port.open(source)
        },
      }, this.privacy.avatar)
      this.started = false
    }
    this.room!.receive(shared)
    this.started = true
  }
  private started = false
  private tick() {
    const now = Date.now()
    this.room?.tick(now)
    if (this.host?.lost && now - this.host.lost > 60000) {
      this.host = undefined
      this.leave()
      this.port.say('Вернуться в комнату не вышло')
    }
    if (this.host && !this.host.joined && now - this.host.at > 45000) {
      this.host = undefined
      this.port.say('Не удалось связаться с комнатой. Возможно, её уже закрыли.')
    } else if (this.host && this.row(this.host.key)?.rel !== 'friend' && !this.peers.get(this.host.key)?.wires.size) this.dial()
    for (const [k, i] of this.invites) if (now - i.at > 300000) this.invites.delete(k)
    for (const [k, at] of this.knocks) if (now - at > 120000) this.knocks.delete(k)
    this.push()
  }
  // The player asks whether its title belongs to the common room.
  follow(slug: string) {
    return this.room && (this.room.mine || this.room.source.card.slug === slug) ? this.room : undefined
  }

  // Buttons
  async act(a: SocialAct): Promise<Social> {
    const id = 'id' in a ? String(a.id) : ''
    if (a.do === 'privacy') {
      const { who, name, avatar } = this.privacy, next = normalizePrivacy({ ...normalizePrivacy(a.privacy), who, name, avatar })
      this.privacy = next
      this.store.set('privacy', next)
      if (!next.on) await this.stop()
      else if (this.state === 'off' || this.state === 'error') await this.start()
      this.tell()
    } else if (a.do === 'enter') {
      const person = this.port.person()
      if (a.who === 'account' && !person) throw Error('Сначала войдите в аккаунт YummyAnime.')
      const me = a.who === 'account' ? person! : { name: 'Призрак ' + (100 + (randomBytes(2).readUInt16BE() % 900)), avatar: '' }
      if (this.privacy.on && this.privacy.who === a.who && this.state === 'on') return this.view()
      if (this.state !== 'off') await this.stop()
      this.privacy = normalizePrivacy({ ...this.privacy, on: true, who: a.who === 'account' ? 'account' : 'ghost', ...me })
      this.store.set('privacy', this.privacy)
      await this.start()
    } else if (a.do === 'kick') {
      const key = this.room?.mine && this.room.members.find((x) => x.id === a.member)?.key
      if (key) {
        this.banned.add(key)
        this.guests.delete(key)
        this.send(key, { t: 'over', room: this.room!.id })
        this.room!.drop(key)
      }
    } else if (a.do === 'leave') this.leave()
    else if (a.do === 'return') { if (this.room) this.port.open(this.room.source) }
    else if (a.do === 'room') this.room?.setup(a)
    else {
      if (this.state !== 'on') throw Error('Сначала включите друзей.')
      if (a.do === 'code') {
        if (this.byTicket(a.code)) {
          this.push()
          return this.view()
        }
        const key = keyOf(a.code)
        if (!key) throw Error('Код не подходит. Скопируйте его целиком.')
        if (this.ghost) throw Error('У призрака нет друзей. Войдите в аккаунт, чтобы добавить друга.')
        if (key === this.link.key) throw Error('Это ваш собственный код.')
        const row = this.row(key)
        if (row?.rel === 'asks') return this.act({ do: 'accept', id: key })
        if (row) throw Error(row.rel === 'friend' ? 'Уже в друзьях.' : 'Заявка уже отправлена.')
        if (this.saved.rows.length >= 100) throw Error('В списке уже сто человек.')
        this.saved.declined = this.saved.declined.filter((k) => k !== key)
        this.saved.owed = this.saved.owed.filter((k) => k !== key)
        this.saved.rows.push({ id: key, name: 'Заявка ' + codeOf(key).slice(0, 6), rel: 'sent', shy: false, lastSeen: 0 })
        this.keep()
        this.hurry(key)
      } else if (a.do === 'accept') {
        const row = this.row(id)
        if (row?.rel !== 'asks') throw Error('Заявки уже нет.')
        row.rel = 'friend'
        this.keep()
        this.hurry(id)
      } else if (a.do === 'decline') {
        if (this.row(id)?.rel !== 'asks') throw Error('Заявки уже нет.')
        this.saved.declined = [...this.saved.declined, id].slice(-500)
        this.erase(id)
      } else if (a.do === 'remove') {
        const row = this.row(id)
        if (row && !(this.peers.get(id)?.greeted && this.send(id, { t: 'gone' }))) this.saved.owed = [...this.saved.owed, id].slice(-500)
        this.erase(id)
      } else if (a.do === 'shy') {
        this.friend(id).shy = a.on === true
        this.keep()
        this.tell()
      } else if (a.do === 'call') this.call(id, false)
      else if (a.do === 'letIn') {
        this.call(id, true)
        this.knocks.delete(id)
      } else if (a.do === 'refuse') {
        this.knocks.delete(id)
        this.send(id, { t: 'busy' })
      } else if (a.do === 'knock') {
        if (!this.friend(id) || !this.send(id, { t: 'knock' })) throw Error('Друг не в сети.')
        this.called.set(id, Date.now())
      } else if (a.do === 'join') {
        const i = this.invites.get(id)
        if (!i) throw Error('Приглашение уже не действует.')
        this.enter(id, i.room)
      } else if (a.do === 'ignore') {
        this.invites.delete(id)
        this.send(id, { t: 'busy' })
      } else throw Error('Неверный запрос')
    }
    this.push()
    return this.view()
  }
}
