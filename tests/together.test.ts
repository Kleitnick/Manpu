import test from 'node:test'
import assert from 'node:assert/strict'
import { cardOf, codeOf, Friends, inviteOf, keyOf, ticketOf, nameOf, normalizePrivacy, roomOf, statsFor, type Port } from '../src/friends.ts'
import type { Events, Link, Wire } from '../src/link.ts'
import type { RoomView, Social } from '../src/model.ts'
import { posAt, Room, type Sample, type Source } from '../src/room.ts'
import { Library } from '../src/store.ts'

const card = (slug: string) => ({ slug, title: 'Аниме ' + slug, image: 'https://static.yani.tv/posters/big/1.webp', rating: '9' })
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const until = async (ok: () => unknown, what: string) => {
  for (let i = 0; i < 300; i++) {
    if (ok()) return
    await sleep(10)
  }
  assert.fail('Не дождались: ' + what)
}
// A small town with cables instead of the internet.
class Town {
  homes = new Map<string, TownLink>()
}
class TownLink implements Link {
  key: string
  town: Town
  events?: Events
  heard: { t: string }[] = []
  wires = new Set<Wire>()
  constructor(town: Town, key: string) {
    this.town = town
    this.key = key
  }
  async start(_: Buffer, events: Events) {
    this.events = events
    this.town.homes.set(this.key, this)
  }
  async dial(key: string) {
    const other = this.town.homes.get(key)
    await sleep(1)
    if (!other?.events?.allow(this.key) || !this.events) return
    const ends: Wire[] = []
    const end = (from: TownLink, to: TownLink, i: number): Wire => ({ key: to.key, ours: !i,
      send: (m) => { const text = JSON.stringify(m); setTimeout(() => { if (open) { to.heard.push(JSON.parse(text)); to.events?.message(ends[1 - i], JSON.parse(text)) } }, 2) },
      close: () => setTimeout(() => { if (open) { open = false; to.wires.delete(ends[1 - i]); from.wires.delete(ends[i]); this.events?.close(ends[0]); other.events?.close(ends[1]) } }, 6) })
    let open = true
    ends.push(end(this, other, 0), end(other, this, 1))
    this.wires.add(ends[0])
    other.wires.add(ends[1])
    this.events.open(ends[0])
    other.events.open(ends[1])
  }
  async stop() {
    for (const w of this.wires) w.close()
    this.town.homes.delete(this.key)
  }
}
async function person(town: Town, n: number, name: string, db = new Library(':memory:'), enter: 'account' | 'ghost' | '' = 'account') {
  const link = new TownLink(town, String(n).repeat(64).slice(0, 64)), site = { name, avatar: '' }, doors = { n: 0 }, said: string[] = [], opened: Source[] = []
  let social!: Social, room: RoomView | undefined, now: ReturnType<Port['now']>
  const friends: Friends = new Friends(db, link, { seal: (s) => s, open: (s) => s }, {
    now: () => now, open: (s) => { opened.push(s); now = { source: s, pos: 0, paused: false }; friends.follow(s.card.slug)?.opened(s, 0) },
    person: () => (site.name ? site : undefined), door: () => { doors.n++ },
    detail: async (slug) => card(slug), social: (s) => { social = s }, room: (r) => { room = r }, say: (t) => said.push(t), ring() {},
  })
  if (enter) await friends.act({ do: 'enter', who: enter })
  return { site, doors, friends, link, db, said, opened, get social() { return social }, get room() { return room }, set now(v: ReturnType<Port['now']>) { now = v }, get now() { return now }, code: codeOf(link.key), key: link.key }
}
async function pair(town: Town) {
  const a = await person(town, 1, 'Аня'), b = await person(town, 2, 'Макс')
  await a.friends.act({ do: 'code', code: b.code })
  await until(() => b.social.friends[0]?.rel === 'asks', 'заявка')
  await b.friends.act({ do: 'accept', id: a.key })
  return { a, b }
}
const online = (p: { social: Social }, key: string) => p.social.friends.find((f) => f.id === key)?.online

test('A friend code survives copying and refuses mistakes', () => {
  const key = 'ab'.repeat(32), code = codeOf(key)
  assert.equal(code.length, 56)
  assert.equal(keyOf('  ' + code.toUpperCase().replace(/(.{8})/g, '$1 ') + '\n'), key)
  assert.equal(keyOf(code.slice(0, -1) + (code.endsWith('y') ? 'b' : 'y')), undefined)
  assert.equal(keyOf(code.slice(1)), undefined)
  assert.equal(keyOf({}), undefined)
})
test('Whatever a friend sends is cleaned before use', () => {
  assert.equal(cardOf({ slug: '../x', title: 'a' }), undefined)
  assert.equal(cardOf({ slug: 'x', title: 'a', image: 'javascript:1' })?.image, '')
  assert.equal(nameOf('  Имя\u202e\n\u0000 друга ' + 'а'.repeat(99)).length, 32)
  assert.equal(roomOf({ id: 'r', members: [] }), undefined)
  const room = roomOf({ id: 'r', max: 99, members: Array(9).fill({ id: 1, name: 'А', state: 'hack' }), source: { card: card('x'), episode: '2' }, line: { pos: -5, seq: 'x' } })!
  assert.equal(room.max, 4)
  assert.equal(room.members.length, 4)
  assert.equal(room.members[0].state, 'away')
  assert.equal(room.line.pos, 0)
})
test('Privacy cuts statistics before they are sent', () => {
  const rows = [{ slug: 'a', seen: 12, total: 12, at: 2, card: card('a') }, { slug: 'b', seen: 3, total: 24, at: 1, card: card('b') }, { slug: 'c', seen: 1, total: 0, at: 0 }]
  const p = normalizePrivacy({})
  assert.deepEqual(statsFor(rows, p, false).episodes, 16)
  assert.deepEqual(statsFor(rows, p, false).list!.length, 2)
  assert.deepEqual(statsFor(rows, { ...p, hidden: [card('a')] }, false), { episodes: 4, titles: 2, finished: 0, list: [{ card: card('b'), seen: 3, total: 24, at: 1 }] })
  assert.deepEqual(statsFor(rows, { ...p, stats: false }, false).episodes, undefined)
  assert.deepEqual(statsFor(rows, { ...p, titles: false }, false).list, undefined)
  assert.deepEqual(statsFor(rows, p, true), {})
})
test('Titles removed from the history are not shown to friends until they are watched again', () => {
  const db = new Library(':memory:'), progress = { episode: '2', voice: 'x', position: 5, at: 10 }
  db.watch(card('a'), progress)
  db.mark('a', ['1', '2'], true, 12)
  assert.deepEqual(db.history().map((r) => [r.slug, r.seen, r.total, r.card?.title]), [['a', 2, 12, 'Аниме a']])
  db.forget('a')
  assert.deepEqual(db.history(), [])
  db.watch(card('a'), progress)
  assert.equal(db.history().length, 1)
  db.db.close()
})
test('Friends meet, see allowed things only, and part', async () => {
  const town = new Town(), { a, b } = await pair(town)
  try {
    b.db.mark('naruto', ['1', '2'], true, 220)
    b.db.watch(card('naruto'), { episode: '2', voice: 'x', position: 5, at: 10 })
    await until(() => online(a, b.key) && online(b, a.key), 'друзья в сети')
    assert.equal(a.social.friends[0].name, 'Макс')
    await b.friends.act({ do: 'privacy', privacy: { ...b.social.privacy, stats: false } })
    await until(() => a.friends.watchers('naruto').length, 'кто смотрел')
    assert.deepEqual(a.friends.watchers('naruto'), [{ id: b.key, name: 'Макс', seen: 2, total: 220 }])
    await until(() => a.social.friends[0].stats?.episodes === undefined, 'счёт скрыт')
    await b.friends.act({ do: 'shy', id: a.key, on: true })
    await until(() => !a.friends.watchers('naruto').length, 'статистика скрыта и стёрта у друга')
    assert.ok(!a.link.heard.slice(-1).some((m) => JSON.stringify(m).includes('naruto')))
    await b.friends.act({ do: 'privacy', privacy: { ...b.social.privacy, online: false } })
    await until(() => online(a, b.key) === false, 'невидимка')
    await b.friends.act({ do: 'remove', id: a.key })
    await until(() => !a.social.friends.length && !b.social.friends.length, 'расстались')
  } finally {
    await Promise.all([a.friends.stop(), b.friends.stop()])
  }
})
test('A failed start is repeated without the person', async () => {
  const town = new Town(), db = new Library(':memory:'), link = new TownLink(town, '7'.repeat(64)), real = link.start.bind(link)
  let tries = 0
  link.start = async (seed, events) => { if (++tries < 3) throw Error('нет сети'); await real(seed, events) }
  const friends = new Friends(db, link, { seal: (s) => s, open: (s) => s }, { now: () => undefined, person: () => ({ name: 'Аня', avatar: '' }), door() {}, open() {}, detail: async (s) => card(s), social() {}, room() {}, say() {}, ring() {} })
  friends.retry = 10
  await friends.act({ do: 'enter', who: 'account' })
  assert.equal(friends.view().state, 'error')
  await until(() => friends.view().state === 'on', 'вышла на связь сама')
  await friends.stop()
})
test('Strangers get nothing, declined requests stay away', async () => {
  const town = new Town(), a = await person(town, 1, 'Аня'), b = await person(town, 2, 'Чужой')
  try {
    await b.friends.act({ do: 'code', code: a.code })
    await until(() => a.social.friends.length, 'заявка')
    b.link.wires.forEach((w) => w.send({ t: 'call', room: 'x', card: card('a'), episode: '1' }))
    await sleep(20)
    assert.equal(a.social.invites.length, 0)
    assert.ok(b.link.heard.every((m) => ['hello', 'wait'].includes(m.t)), 'чужому ушло лишнее')
    await a.friends.act({ do: 'decline', id: b.key })
    await sleep(20)
    await b.link.dial(a.key)
    assert.equal(b.link.wires.size, 0)
    await a.friends.act({ do: 'privacy', privacy: { ...a.social.privacy, requests: false } })
    const c = await person(town, 3, 'Третий')
    await c.friends.act({ do: 'code', code: a.code })
    await sleep(40)
    assert.equal(a.social.friends.length, 0)
    await c.friends.stop()
  } finally {
    await Promise.all([a.friends.stop(), b.friends.stop()])
  }
})
test('A call opens a common room, a knock is let in by the host, a full room is closed', async () => {
  const town = new Town(), { a, b } = await pair(town), c = await person(town, 3, 'Лена')
  try {
    await a.friends.act({ do: 'code', code: c.code })
    await until(() => c.social.friends[0]?.rel === 'asks', 'вторая заявка')
    await c.friends.act({ do: 'accept', id: a.key })
    await until(() => online(a, b.key) && online(a, c.key) && online(b, a.key), 'все в сети')
    await assert.rejects(a.friends.act({ do: 'call', id: b.key }), /включите серию/)
    a.now = { source: { card: card('a'), episode: '3' }, pos: 100, paused: false }
    await a.friends.act({ do: 'call', id: b.key })
    await a.friends.act({ do: 'room', max: 2 })
    await until(() => b.social.invites.length, 'приглашение')
    await b.friends.act({ do: 'join', id: a.key })
    await until(() => b.room?.members.length === 2 && a.room?.members.length === 2, 'вошёл')
    assert.equal(b.opened[0].episode, '3')
    // Pictures that arrive in the middle of a film reach everybody.
    const face = 'https://static.yani.tv/users/big/2.webp'
    await a.friends.person({ name: 'Аня', avatar: face + '?a' })
    await b.friends.person({ name: 'Макс', avatar: face + '?b' })
    await until(() => [a, b].every((p) => p.room?.members.map((m) => m.avatar.slice(-2)).join() === '?a,?b'), 'лица в комнате')
    assert.ok(Math.abs(b.friends.room!.expected() - a.friends.room!.expected()) < 0.2)
    await assert.rejects(a.friends.act({ do: 'letIn', id: c.key }), /нет свободных мест/)
    await a.friends.act({ do: 'room', max: 4 })
    await c.friends.act({ do: 'knock', id: a.key })
    await until(() => a.social.knocks.length, 'стук')
    await a.friends.act({ do: 'letIn', id: c.key })
    await until(() => c.room?.members.length === 3 && b.room?.members.length === 3, 'впустили')
    // An uninvited person cannot walk in by knowing the room.
    b.friends.room!.pick('5')
    await until(() => a.opened.some((s) => s.episode === '5'), 'гость выбрал серию')
    await until(() => b.opened.at(-1)?.episode === '5' && c.opened.at(-1)?.episode === '5', 'серия у всех')
    await c.friends.act({ do: 'leave' })
    await until(() => a.room?.members.length === 2 && !c.room, 'вышла')
    await a.friends.act({ do: 'leave' })
    await until(() => !b.room, 'закрыто')
  } finally {
    await Promise.all([a, b, c].map((p) => p.friends.stop()))
  }
})

test('An invitation survives copying, a friend code is not one', () => {
  const key = '0f'.repeat(32), secret = '00'.repeat(7) + 'a1', link = inviteOf(key, secret)
  assert.deepEqual(ticketOf(' ' + link + ' '), { key, secret })
  assert.deepEqual(ticketOf(link.replace('manpu://join/', '')), { key, secret })
  assert.equal(ticketOf(codeOf(key)), undefined)
  assert.equal(ticketOf(link.slice(0, -2)), undefined)
  assert.equal(keyOf(link), undefined)
})
test('Nobody goes on line before entering, leaving the account ends it', async () => {
  const town = new Town(), a = await person(town, 1, 'Аня', undefined, ''), b = await person(town, 2, '', undefined, '')
  assert.equal(a.friends.view().gate, true)
  await a.friends.start()
  assert.equal(town.homes.size, 0)
  await assert.rejects(b.friends.act({ do: 'enter', who: 'account' }), /войдите в аккаунт/)
  await a.friends.act({ do: 'enter', who: 'account' })
  assert.equal(a.social.state, 'on')
  await a.friends.person({ name: 'Анна', avatar: 'https://static.yani.tv/a.png' })
  assert.deepEqual([a.social.privacy.name, a.social.privacy.avatar], ['Анна', 'https://static.yani.tv/a.png'])
  await a.friends.person(undefined, true)
  assert.deepEqual([a.social.gate, a.social.state, town.homes.size], [true, 'off', 0])
  b.friends.outside(inviteOf('ab'.repeat(32), '11'.repeat(8)))
  assert.equal(b.doors.n, 1)
})
test('A ghost comes with an invitation, sees no friends and can be sent away', async () => {
  const town = new Town(), { a, b } = await pair(town), g = await person(town, 5, '', undefined, 'ghost')
  try {
    await until(() => online(a, b.key), 'друзья в сети')
    assert.match(g.social.privacy.name, /^Призрак \d{3}$/)
    assert.equal(g.social.code, '')
    await assert.rejects(g.friends.act({ do: 'code', code: a.code }), /У призрака нет друзей/)
    // Before anything is on the screen the door is closed.
    await g.friends.act({ do: 'code', code: a.social.invite })
    await sleep(60)
    assert.equal(g.room, undefined)
    g.friends.leave()
    a.now = { source: { card: card('a'), episode: '3' }, pos: 100, paused: false }
    const wrong = inviteOf(a.key, '22'.repeat(8))
    await g.friends.act({ do: 'code', code: wrong })
    await until(() => !g.social.entering, 'отказ по чужому приглашению')
    assert.equal(a.room, undefined)
    assert.ok(g.link.heard.every((m) => !JSON.stringify(m).includes('Аня')), 'имя ушло чужому')
    const invite = a.social.invite
    await sleep(20)
    await g.friends.act({ do: 'code', code: invite })
    await until(() => g.room?.members.length === 2 && a.room?.members.length === 2, 'призрак вошёл')
    assert.equal(g.opened.at(-1)!.episode, '3')
    assert.ok(!a.social.friends.some((f) => f.name.startsWith('Призрак')))
    await a.friends.act({ do: 'kick', member: 2 })
    await until(() => !g.room && a.room?.members.length === 1, 'вывели')
    await sleep(20)
    await g.friends.act({ do: 'code', code: invite })
    await sleep(80)
    assert.equal(g.room, undefined)
    await a.friends.act({ do: 'leave' })
    assert.notEqual(a.friends.view().invite, invite)
    // A friend who becomes a ghost disappears for the others.
    await b.friends.act({ do: 'enter', who: 'ghost' })
    await until(() => !a.social.friends[0].link, 'друг пропал')
    assert.deepEqual([b.social.friends.length, b.friends.watchers('a').length], [0, 0])
    await b.friends.act({ do: 'enter', who: 'account' })
    assert.equal(b.friends.view().friends.length, 1)
  } finally {
    await Promise.all([a, b, g].map((p) => p.friends.stop()))
  }
})

// Two or four players on a made up clock, each with its own delay, clock error and loading time.
class Screen {
  time = 0
  paused = true
  rate = 1
  buffer = 0
  jumps = 0
  room!: Room
  episode = '1'
  sample(now: number): Sample {
    return { episode: this.episode, time: this.time, duration: 1400, paused: this.paused, ready: this.buffer > 0 ? 2 : 4, seeking: false, started: true, ended: false, rate: this.rate }
  }
  step(ms: number) {
    if (this.buffer > 0) this.buffer -= ms
    else if (!this.paused) this.time += (ms / 1000) * this.rate
  }
}
function world(n: number, delay: number, skew: number) {
  let now = 1.8e12
  const mail: { at: number; run: () => void }[] = [], source: Source = { card: card('a'), episode: '1' }
  const screens = Array.from({ length: n }, () => new Screen())
  const later = (run: () => void) => mail.push({ at: now + delay, run })
  const host = new Room('r', true, 'Аня', source, 4, { changed() {}, source() {}, send: (m, key) => later(() => {
    const s = screens[Number(key)], own = now + Number(key) * skew
    if ((m as { t: string }).t === 'beat') s.room.beat(m as never, own)
    else s.room.receive(JSON.parse(JSON.stringify(m)))
  }) })
  screens[0].room = host
  for (let i = 1; i < n; i++) screens[i].room = new Room('r', false, 'Гость ' + i, source, 4, { changed() {}, source: (s) => screens[i].room.opened(s, 0, now + i * skew), send: (m) => later(() => {
    const x = m as { t: string }
    if (x.t === 'pulse') host.pulse(String(i), m as never)
    if (x.t === 'act') host.act(String(i), m as never)
  }) })
  const real = Date.now
  const run = (seconds: number) => {
    for (const end = now + seconds * 1000; now < end; now += 50) {
      Date.now = () => now
      for (const m of mail.splice(0)) m.at <= now ? m.run() : mail.push(m)
      if (now % 500 === 0) host.tick(now)
      screens.forEach((s, i) => {
        s.step(50)
        if (now % 450 !== (i * 100) % 450) return
        const own = now + (i ? i * skew : 0), steer = s.room.sample(s.sample(own), own)
        if (steer?.rate !== undefined) s.rate = steer.rate
        if (steer?.seek !== undefined) { s.time = steer.seek; s.jumps++; s.buffer = Math.max(s.buffer, 300) }
        if (steer?.paused !== undefined) s.paused = steer.paused
      })
    }
    Date.now = real
  }
  Date.now = () => now
  host.opened(source, 0, now)
  host.line = { ...host.line, seq: 1 }
  for (let i = 1; i < n; i++) host.join(String(i), 'Гость ' + i)
  Date.now = real
  const spread = () => Math.max(...screens.map((s) => s.time)) - Math.min(...screens.map((s) => s.time))
  return { screens, host, run, spread }
}
for (const [n, delay, skew] of [[2, 40, 0], [4, 150, 90000], [4, 300, -3600000]] as const)
  test(`${n} people with ${delay} ms between them and wrong clocks watch the same second`, () => {
    const w = world(n, delay, skew)
    w.screens[1].buffer = 6000
    w.run(5)
    assert.ok(w.screens[0].time < 1, 'никто не убежал вперёд, пока один грузится: ' + w.screens[0].time)
    w.run(12)
    assert.ok(w.screens.every((s) => !s.paused && s.time > 6), 'все пошли')
    assert.ok(w.spread() < 0.7, 'разбег ' + w.spread())
    // A guest pauses in the own player.
    w.screens[1].paused = true
    w.run(3)
    assert.ok(w.screens.every((s) => s.paused), 'пауза у всех')
    assert.ok(w.spread() < 0.7, 'место паузы ' + w.spread())
    assert.match(w.host.note!.text, /Пауза: Гость 1/)
    w.screens.at(-1)!.paused = false
    w.run(4)
    assert.ok(w.screens.every((s) => !s.paused), 'все продолжили')
    // The host rewinds far ahead, then a guest goes back.
    w.screens[0].time = 700
    w.run(6)
    assert.ok(w.screens.every((s) => s.time > 700 && s.time < 712), w.screens.map((s) => s.time).join())
    w.screens[1].time = 90
    w.run(6)
    assert.ok(w.screens.every((s) => s.time > 90 && s.time < 100), w.screens.map((s) => s.time).join())
    const jumps = w.screens.map((s) => s.jumps)
    w.run(120)
    assert.ok(w.spread() < 0.7, 'через две минуты ' + w.spread())
    assert.deepEqual(w.screens.map((s) => s.jumps), jumps, 'лишних перемоток нет')
    assert.ok(w.screens.every((s) => s.rate === 1), 'обычная скорость')
  })
test('A short stall is caught up smoothly, a long one stops everybody, a dead line is not waited for', () => {
  const w = world(3, 80, 5000)
  w.run(8)
  const jumps = w.screens.map((s) => s.jumps)
  w.screens[2].buffer = 1200
  w.run(40)
  assert.ok(w.spread() < 0.6, 'догнал ' + w.spread())
  assert.deepEqual(w.screens.map((s) => s.jumps), jumps)
  const at = w.screens[0].time
  w.screens[2].buffer = 9000
  w.run(7)
  assert.ok(w.screens[0].time - at < 5, 'остальные ждут, ушли на ' + (w.screens[0].time - at))
  assert.deepEqual(w.host.view().waiting, ['Гость 2'])
  w.run(12)
  assert.ok(w.spread() < 0.7 && !w.screens[0].paused)
  w.screens[2].buffer = 1e9
  w.run(45)
  assert.ok(w.screens[0].time - at > 20 && !w.screens[0].paused, 'двое смотрят дальше')
  assert.equal(w.host.members[2].state, 'late')
})
test('A newcomer whose player starts by itself does not end the common pause', () => {
  const w = world(2, 60, 0)
  w.run(8)
  w.screens[0].paused = true
  w.run(3)
  const at = w.screens[0].time
  w.screens[1].room.opened(w.host.source, 0, 1.8e12 + 11000)
  for (let i = 0; i < 3; i++) {
    w.screens[1].paused = false
    w.run(0.9)
  }
  w.run(3)
  assert.ok(w.screens.every((s) => s.paused) && w.screens[0].time === at)
  w.screens[1].paused = false
  w.run(3)
  assert.ok(w.screens.every((s) => !s.paused), 'позже гость может продолжить сам')
})
test('Nobody can run ahead while the others are still loading', () => {
  const w = world(2, 60, 0)
  w.run(8)
  w.screens[0].buffer = 12000
  w.run(5)
  assert.ok(w.host.line.hold && w.screens[1].paused)
  const at = w.screens[1].time
  w.screens[1].paused = false
  w.run(3)
  assert.ok(w.screens[1].paused && w.screens[1].time - at < 1, 'ушёл на ' + (w.screens[1].time - at))
})
test('When only the host is in charge, a guest is brought back', () => {
  const w = world(2, 60, 0)
  w.run(6)
  w.host.setup({ everyone: false })
  w.run(1)
  w.screens[1].paused = true
  w.run(3)
  assert.ok(!w.screens[0].paused && !w.screens[1].paused)
  w.screens[1].time += 300
  w.run(5)
  assert.ok(w.spread() < 0.8)
  assert.equal(w.screens[1].room.pick('4'), false)
  assert.equal(posAt({ seq: 1, paused: false, hold: false, pos: 5, at: 1000 }, 3000), 7)
})
