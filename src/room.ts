import type { Card, MemberState, RoomView } from './model.ts'

// One shared timeline for everybody in the room. The host keeps it, the others follow it.
export type Line = { seq: number; paused: boolean; hold: boolean; pos: number; at: number }
export type Source = { card: Card; episode: string; voiceKey?: string; player?: string }
export type Act = { kind: 'play' | 'pause' | 'seek' | 'episode'; pos: number; episode?: string }
export type Sample = { episode: string; time: number; duration: number; paused: boolean; ready: number; seeking: boolean; started: boolean; ended: boolean; rate: number }
export type Steer = { seek?: number; paused?: boolean; rate?: number }
export type Member = { id: number; name: string; avatar: string; state: MemberState; since: number; key?: string }
export type Shared = { t: 'room'; id: string; max: number; everyone: boolean; you: number; source: Source; line: Line; now: number; members: { id: number; name: string; avatar: string; state: MemberState }[]; note?: { n: number; text: string } }
export type Pulse = { t: 'pulse'; room: string; at: number; state: MemberState }
export type Beat = { t: 'beat'; room: string; echo: number; now: number }

export const posAt = (line: Line, now: number) => (line.paused || line.hold ? line.pos : line.pos + Math.max(0, now - line.at) / 1000)
export const clockText = (n: number) => {
  const s = Math.floor(Math.max(0, n)), pad = (v: number) => String(v).padStart(2, '0')
  return (s >= 3600 ? Math.floor(s / 3600) + ':' : '') + pad(Math.floor(s / 60) % 60) + ':' + pad(s % 60)
}
const PATIENCE = 25000, GRACE = 800

export type Hooks = {
  // Tells the others. Without a key it goes to everyone who is connected to us.
  send: (message: object, key?: string) => void
  changed: () => void
  // Somebody opened another episode or title.
  source: (source: Source, sameTitle: boolean) => void
}
export class Room {
  members: Member[]
  line: Line = { seq: 0, paused: true, hold: false, pos: 0, at: Date.now() }
  everyone = true
  note?: { n: number; text: string }
  me = 1
  away = true
  private offset = 0
  private trips: { trip: number; offset: number }[] = []
  private armed = false
  private prev?: { time: number; paused: boolean; now: number }
  private misses = 0
  private lastTime = -1
  private calm = 0
  private stuck = 0
  private wasDone = false
  private rested = false
  private lastSeek = 0
  private seeks = 0
  private mute = 0
  private told = 0
  private counter = 1
  private heldAt = 0
  private freed = 0
  readonly id: string
  readonly mine: boolean
  source: Source
  max: number
  private hooks: Hooks
  constructor(id: string, mine: boolean, name: string, source: Source, max: number, hooks: Hooks, avatar = '') {
    this.id = id
    this.mine = mine
    this.source = source
    this.max = max
    this.hooks = hooks
    this.members = [{ id: 1, name, avatar, state: 'away', since: Date.now() }]
  }
  // The host's clock. Every guest keeps the difference to its own one.
  clock(now = Date.now()) {
    return now + this.offset
  }
  get self() {
    return this.members.find((m) => m.id === this.me)
  }
  get free() {
    return this.mine || this.everyone
  }
  expected(now = Date.now()) {
    return posAt(this.line, this.clock(now))
  }
  view(): RoomView {
    const waiting = this.line.hold && !this.line.paused ? this.members.filter((m) => m.state === 'loading').map((m) => m.name) : []
    return { id: this.id, mine: this.mine, max: this.max, everyone: this.everyone, free: this.free, away: this.away, paused: this.line.paused, waiting,
      card: this.source.card, episode: this.source.episode, note: this.note,
      members: this.members.map((m) => ({ id: m.id, name: m.name, avatar: m.avatar, state: m.state, host: m.id === 1, me: m.id === this.me })) }
  }

  // Host
  private share(key?: string) {
    if (!this.mine) return
    for (const m of this.members) {
      if (!m.key || (key && key !== m.key)) continue
      const message: Shared = { t: 'room', id: this.id, max: this.max, everyone: this.everyone, you: m.id, source: this.source, line: this.line, now: Date.now(), note: this.note,
        members: this.members.map(({ id, name, avatar, state }) => ({ id, name, avatar, state })) }
      this.hooks.send(message, m.key)
    }
    if (!key) this.hooks.changed()
  }
  private say(text: string) {
    this.note = { n: (this.note?.n ?? 0) + 1, text }
  }
  private set(patch: Partial<Line>, now = Date.now()) {
    // Our own player has not followed the new line yet, so its state is not a wish of the person.
    this.armed = false
    this.prev = undefined
    this.misses = 0
    this.line = { ...this.line, pos: posAt(this.line, now), at: now, ...patch, seq: this.line.seq + 1 }
  }
  join(key: string, name: string, avatar = '') {
    if (!this.mine) return false
    const known = this.members.find((m) => m.key === key)
    if (!known && this.members.length >= this.max) return false
    if (known) Object.assign(known, { name, avatar, state: 'loading', since: Date.now() })
    else this.members.push({ id: ++this.counter, name, avatar, key, state: 'loading', since: Date.now() })
    this.say(name + ' в комнате')
    this.share()
    return true
  }
  // The account answered later than the room was opened, or its picture was changed.
  face(key: string | undefined, name: string, avatar: string) {
    const m = this.mine ? this.members.find((x) => x.key === key) : undefined
    if (!m || (m.name === name && m.avatar === avatar)) return
    Object.assign(m, { name, avatar })
    this.share()
  }
  drop(key: string) {
    const m = this.members.find((x) => x.key === key)
    if (!m) return
    this.members = this.members.filter((x) => x !== m)
    this.say(m.name + ' больше не в комнате')
    this.share()
  }
  setup(patch: { max?: number; everyone?: boolean }) {
    if (!this.mine) return
    if (patch.max && patch.max >= Math.max(2, this.members.length) && patch.max <= 4) this.max = patch.max
    if (typeof patch.everyone === 'boolean') this.everyone = patch.everyone
    this.share()
  }
  pulse(key: string, message: Pulse) {
    const m = this.members.find((x) => x.key === key)
    if (!m) return
    this.hooks.send({ t: 'beat', room: this.id, echo: message.at, now: Date.now() } satisfies Beat, key)
    this.mark(m, message.state)
  }
  private mark(m: Member, state: MemberState, now = Date.now()) {
    if (m.state === state || (m.state === 'late' && state === 'loading')) return
    m.state = state
    m.since = now
    if (this.mine) {
      this.tick(now)
      this.share()
    } else this.hooks.changed()
  }
  // Nobody runs ahead while someone's video is still loading, but one slow line does not stop the evening.
  tick(now = Date.now()) {
    if (!this.mine) return
    const slow = this.members.filter((m) => m.state === 'loading')
    if (this.line.hold) {
      if (slow.length && now - this.heldAt < PATIENCE) return
      for (const m of slow) m.state = 'late'
      this.freed = now
      this.set({ hold: false }, now)
      this.share()
    } else if (!this.line.paused && slow.some((m) => now - m.since > GRACE)) {
      // Waits that follow one another count as one, or a bad line would stop everybody again and again.
      this.heldAt = now - this.freed < 12000 ? now - (this.freed - this.heldAt) : now
      this.set({ hold: true }, now)
      this.share()
    }
  }
  private apply(act: Act, name: string, now = Date.now()) {
    if (act.kind === 'episode') return
    this.set({ pos: act.pos, ...(act.kind === 'seek' ? {} : { paused: act.kind === 'pause' }), ...(act.kind === 'pause' ? { hold: false } : {}) }, now)
    this.say((act.kind === 'pause' ? 'Пауза: ' : act.kind === 'play' ? 'Дальше: ' : 'Перемотка на ' + clockText(act.pos) + ': ') + name)
    this.share()
  }
  // Tells which episode a guest asked for, the player then opens it.
  act(key: string, act: Act): string | undefined {
    const m = this.members.find((x) => x.key === key)
    if (!this.mine || !m) return
    if (!this.everyone || this.away) return void this.share(key)
    if (act.kind === 'episode') {
      this.say('Серия ' + act.episode + ': ' + m.name)
      return act.episode
    }
    this.apply(act, m.name)
  }

  // Guest
  receive(message: Shared) {
    const old = this.source, first = !this.line.seq, line = this.line
    this.me = message.you
    this.max = message.max
    this.everyone = message.everyone
    this.members = message.members.map((m) => ({ ...m, since: 0 }))
    this.source = message.source
    this.note = message.note
    if (message.line.seq !== line.seq) {
      this.line = message.line
      this.armed = false
      this.mute = 0
      this.prev = undefined
    }
    if (!this.trips.length) this.offset = message.now - Date.now()
    const same = old.card.slug === this.source.card.slug
    if (first || !same || old.episode !== this.source.episode) this.hooks.source(this.source, same && !first)
    this.hooks.changed()
  }
  beat(message: Beat, now = Date.now()) {
    const trip = now - message.echo
    if (trip < 0 || trip > 10000) return
    this.trips = [...this.trips, { trip, offset: message.now + trip / 2 - now }].slice(-12)
    this.offset = this.trips.reduce((a, b) => (b.trip < a.trip ? b : a)).offset
  }

  // The player asks before it leaves the common episode.
  pick(episode: string) {
    if (this.mine || episode === this.source.episode) return true
    if (this.free) this.hooks.send({ t: 'act', room: this.id, kind: 'episode', pos: 0, episode })
    return false
  }
  // The player opened something. Answers with the place to start from.
  opened(source: Source, resume: number, now = Date.now()) {
    this.away = false
    this.armed = false
    this.prev = undefined
    this.stuck = 0
    this.lastTime = -1
    this.calm = 0
    this.seeks = 0
    this.wasDone = false
    const same = source.card.slug === this.source.card.slug && source.episode === this.source.episode && this.line.seq > 0
    if (this.mine && !same) {
      this.source = source
      this.rested = false
      this.line = { seq: this.line.seq + 1, paused: false, hold: true, pos: resume, at: now }
      this.heldAt = now
      for (const m of this.members) if (m.state !== 'away' || m.id === 1) Object.assign(m, { state: 'loading', since: now })
      this.share()
      return resume
    }
    // The host is back from the catalogue, so the common pause ends with a common start.
    if (this.mine && this.rested) {
      this.set({ paused: false, hold: true }, now)
      this.heldAt = now
      this.share()
    }
    this.rested = false
    if (this.self) this.mark(this.self, 'loading', now)
    this.report(now, true)
    return this.expected(now)
  }
  // The player was closed or gave up.
  left(state: 'away' | 'failed', now = Date.now()) {
    this.away = state === 'away'
    this.prev = undefined
    this.armed = false
    if (this.mine && this.away && !this.line.paused) {
      this.rested = true
      this.set({ paused: true, hold: false }, now)
      this.say('Пауза: ' + this.members[0].name + ' выбирает, что смотреть')
    }
    if (this.self) this.mark(this.self, state, now)
    this.report(now, true)
  }
  private report(now: number, force = false) {
    if (this.mine || (!force && now - this.told < 1000)) return
    this.told = now
    this.hooks.send({ t: 'pulse', room: this.id, at: now, state: this.self?.state ?? 'away' } satisfies Pulse)
  }
  private propose(kind: 'play' | 'pause' | 'seek', pos: number, now: number) {
    this.armed = false
    this.prev = undefined
    if (this.mine) return this.apply({ kind, pos }, this.members[0].name, now)
    // Until the host answers, our own player is left alone.
    this.mute = now + 2500
    this.hooks.send({ t: 'act', room: this.id, kind, pos })
  }
  // Called twice a second with what the player really does. Answers with what it should do instead.
  sample(s: Sample, now = Date.now()): Steer | undefined {
    const me = this.self
    if (!me || s.episode !== this.source.episode) return
    this.away = false
    const state = (value: MemberState) => {
      const before = me.state
      this.mark(me, value, now)
      this.report(now, before !== value)
    }
    if (s.ended) {
      this.wasDone = true
      this.prev = undefined
      state('done')
      return
    }
    if (!s.started || s.ready < 1 || s.seeking) {
      if (!this.stuck) this.stuck = now
      if (!s.started) {
        this.armed = false
        this.prev = undefined
        this.lastTime = -1
      }
      if (now - this.stuck > 700 || !s.started) state('loading')
      else this.report(now)
      return
    }
    const prev = this.prev
    const still = !s.paused && s.time === this.lastTime, was = this.lastTime
    this.lastTime = s.time
    // A paused video with a single frame may still be loading, yet some players never show more than that.
    const poor = s.paused && s.ready < 3 && !(s.ready === 2 && this.stuck && now - this.stuck > 8000)
    if (still || poor) {
      if (!this.stuck) this.stuck = now
      if (now - this.stuck > 1100 || me.state === 'loading') state('loading')
      else this.report(now)
    } else {
      if (s.ready !== 2) this.stuck = 0
      state('ready')
    }
    if (now < this.mute) return
    // Some players start or stop by themselves right after opening. That is not a wish of the person.
    if (!this.calm) this.calm = now + 3000
    const want = this.line.paused || this.line.hold, target = this.expected(now)
    if (this.wasDone) {
      this.wasDone = false
      if (this.free && target - s.time > 5) return void this.propose('seek', s.time, now)
    }
    // A long jump away from both the old place and the common one is always somebody's hand, even while the player is still catching up.
    if (this.free && !this.armed && now >= this.calm && was > 0 && Math.abs(s.time - was) > 6 && Math.abs(s.time - target) > 6) return void this.propose('seek', s.time, now)
    if (this.armed && prev && now >= this.calm) {
      const passed = (now - prev.now) / 1000, moved = s.time - prev.time
      const jumped = moved < -0.7 || moved > (prev.paused && s.paused ? 0.7 : passed * 1.15 + 1.2)
      const flipped = s.paused !== want && !(this.line.hold && !s.paused) && (s.ready >= 3 || ++this.misses > 1)
      if ((jumped || flipped) && this.free) {
        this.misses = 0
        return void this.propose(jumped ? 'seek' : s.paused ? 'pause' : 'play', s.time, now)
      }
      if (s.paused === want) this.misses = 0
      else if (!flipped && !this.line.hold && this.free) return
    }
    const steer: Steer = {}, drift = s.time - target
    if (s.paused !== want) {
      steer.paused = want
      if (this.stuck) this.stuck = now
    }
    // Past the end of our own file there is nothing to catch up with.
    if (s.duration > 0 && target > s.duration - 3) {
      this.prev = { time: s.time, paused: s.paused, now }
      return steer.paused === undefined ? undefined : steer
    }
    // Jumping while the video is stuck would only make it load again.
    if (still) {
      this.prev = { time: s.time, paused: s.paused, now }
      return steer.paused === undefined ? undefined : steer
    }
    const off = Math.abs(drift), limit = want ? 0.25 : this.seeks > 3 ? 5 : 2
    if (off > limit && now - this.lastSeek > 3000) {
      this.seeks = now - this.lastSeek > 60000 ? 1 : this.seeks + 1
      this.lastSeek = now
      steer.seek = want ? target : target + 0.3
    }
    // Small gaps close by themselves with a slightly different speed, the pitch stays the same.
    const pull = off > 0.7 ? 0.1 : 0.06
    const rate = want || off > limit ? 1 : off > 0.4 || (s.rate !== 1 && off > 0.12) ? (drift > 0 ? 1 - pull : 1 + pull) : 1
    if (Math.abs(s.rate - rate) > 0.005) steer.rate = rate
    const moving = steer.seek !== undefined || steer.paused !== undefined
    this.armed = !moving && off < 2.5
    this.prev = moving ? undefined : { time: s.time, paused: s.paused, now }
    return moving || steer.rate !== undefined ? steer : undefined
  }
}
