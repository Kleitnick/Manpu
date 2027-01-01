import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import test from 'node:test'
import assert from 'node:assert/strict'
import { blocks, commentBlocks, outsideLink, parseRss, parseShikiReviews, parseTopic, parseYummyComments, pictureUrl } from '../src/community.ts'
import { AccountService, parseWatched, sessionToken, signInHost } from '../src/account.ts'
Object.assign(globalThis, { matchMedia: () => ({ matches: false }) })
const { normalizePrefs } = await import('../ui/prefs.ts')
import { Library } from '../src/store.ts'

test('Remote markup becomes plain blocks, scripts and foreign pictures disappear', () => {
  const list = blocks('<h2>Тема</h2><p>Раз <b>два</b><script>alert(1)</script></p><img src="//static.yani.tv/a.avif"><img src="https://evil.test/x.png"><iframe src="https://evil.test"></iframe><div class="b-spoiler">Финал</div>')
  assert.deepEqual(list, [{ t: 'h', s: 'Тема' }, { t: 'p', s: 'Раз два' }, { t: 'img', s: 'https://static.yani.tv/a.avif' }, { t: 'spoiler', s: 'Финал' }])
  assert.deepEqual(commentBlocks('[spoiler]Тайна[/spoiler]\nОтвет'), [{ t: 'spoiler', s: 'Тайна' }, { t: 'p', s: 'Ответ' }])
})
test('Pictures and outside links are limited to known https hosts', () => {
  assert.equal(pictureUrl('https://shikimori.io/api/x'), '')
  assert.equal(pictureUrl(''), '')
  assert.equal(pictureUrl('http://static.yani.tv/a.png'), '')
  assert.equal(pictureUrl('https://static.yani.tv.evil.test/a.png'), '')
  assert.equal(outsideLink('javascript:alert(1)'), undefined)
  assert.equal(outsideLink('https://kg-portal.ru.evil.test/'), undefined)
  assert.equal(outsideLink('https://kg-portal.ru/comments/1/'), 'https://kg-portal.ru/comments/1/')
})
test('RSS keeps title, date and a safe link', () => {
  const [item, ...rest] = parseRss('<item><title>Окно &quot;Синкая&quot;</title><link>https://kg-portal.ru/comments/1/</link><description><![CDATA[<p><img src="x"></p>Новый фильм]]></description><pubDate>Tue, 22 Dec 2026 20:22:00 +0300</pubDate></item><item><title>Чужое</title><link>https://evil.test/</link></item>', 'kg')
  assert.equal(rest.length, 0)
  assert.equal(item.title, 'Окно "Синкая"')
  assert.equal(item.excerpt, 'Новый фильм')
  assert.equal(item.date, Date.parse('2026-12-22T17:22:00Z') / 1000)
})
test('Comments, topics and reviews follow the shapes of their sites', () => {
  const comments = parseYummyComments({ comments: [{ id: 1, text: 'Привет', name: 'А', user_id: 5, time: 9, likes: 2, avatars: {} }, { id: 2, text: 'x', deleted_at: 7 }] })
  assert.deepEqual(comments.map((c) => [c.id, c.name, c.likes, c.userId]), [['yummy:1', 'А', 2, 5]])
  const topic = parseTopic({ id: 3, topic_title: 'Трейлер', html_body: 'Текст', html_footer: '', created_at: '2026-12-27T14:44:26+03:00', linked: { image: { original: '/system/animes/original/1.jpg' } } })
  assert.equal(topic?.image, 'https://shikimori.io/system/animes/original/1.jpg')
  const [review] = parseShikiReviews('<article class="b-topic b-review-topic" data-url="https://shikimori.io/animes/1/reviews/2" data-user_nickname="Б"><div class="review-info"><div class="opinion negative"></div><div class="score score-4"></div></div><time datetime="2026-12-21T00:00:00Z"></time><div class="body"><p>Скучно</p></div></article>')
  assert.deepEqual([review.name, review.opinion, review.score, review.blocks], ['Б', 'negative', 4, [{ t: 'p', s: 'Скучно' }]])
})
test('A signed-in session is stored sealed, renewed once and forgotten when it ends', async () => {
  const store = new Library(':memory:'), seen: { url: string; auth: string }[] = []
  let good = 'first-token', fresh = 'second-token'
  const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status })
  const fetcher = (async (url: string, init: RequestInit) => {
    const auth = (init.headers as Record<string, string>).Authorization
    seen.push({ url, auth })
    return auth === 'Yummy ' + good ? reply(200, { response: { id: 7, nickname: 'Зритель', notifications: { count: 3 } } }) : reply(401, { error: 'нет' })
  }) as unknown as typeof fetch
  const vault = { seal: (s: string) => 'sealed:' + s.length, open: () => undefined }
  const service = new AccountService(fetcher, store, vault, () => '', async () => fresh)
  const account = await service.accept('first-token')
  assert.equal(account.person?.nickname, 'Зритель')
  assert.equal(account.unread, 3)
  good = 'second-token'
  assert.equal((await service.current()).person?.id, 7)
  assert.ok(seen.every((s) => s.url.startsWith('https://api.yani.tv/')))
  assert.ok(!JSON.stringify(store.db.prepare('SELECT * FROM kv').all()).includes('-token'))
  good = 'none'
  fresh = ''
  await assert.rejects(service.notices(), /Сессия закончилась/)
  assert.deepEqual(await service.current(), {})
})
test('Saved looks survive unknown sections and always keep the main page', () => {
  const p = normalizePrefs({ theme: 'dark', place: 'x', menu: [{ key: 'shelf', on: false }, { key: 'home', on: false }, { key: 'evil', on: true }, { key: 'shelf', on: true }] })
  assert.equal(normalizePrefs({ look: 5, theme: 'light', place: 'left' }).place, 'top')
  assert.equal(normalizePrefs({ look: 7, place: 'left' }).place, 'left')
  assert.ok(!('theme' in p))
  assert.deepEqual([p.motion, normalizePrefs({ motion: false }).motion], [true, false])
  assert.deepEqual(p.menu.filter((m) => ['shelf', 'home'].includes(m.key)), [{ key: 'shelf', on: false }, { key: 'home', on: true }])
  // A section added by a new version stands beside its neighbour, not at the end of the user's list.
  const old = normalizePrefs({ look: 7, menu: ['home', 'shelf', 'catalog', 'news', 'schedule', 'omikuji', 'friends'].map((key) => ({ key, on: true })) }).menu.map((m) => m.key)
  assert.deepEqual(old, ['home', 'shelf', 'catalog', 'manga', 'news', 'schedule', 'omikuji', 'friends'])
  assert.equal(p.menu.length, 8)
  assert.equal(p.blocks.length, 9)
})
test('Lists cannot be changed without an account', async () => {
  const service = new AccountService((() => assert.fail('no request expected')) as unknown as typeof fetch, new Library(':memory:'), { seal: () => undefined, open: () => undefined }, () => '')
  await assert.rejects(service.setState(1, 0), /войдите/)
  assert.equal(await service.state(1), null)
})
test('Sign-in stays on known services and accepts only a finished session', () => {
  for (const url of ['https://auth.yummyid.me/login', 'https://id.vk.ru/auth', 'https://oauth.telegram.org/auth', 'https://discord.com/login']) assert.ok(signInHost(url), url)
  for (const url of ['http://vk.com/', 'https://vk.com.evil.test/', 'https://evilvk.com/', 'https://user@vk.com/', 'javascript:1']) assert.equal(signInHost(url), undefined, url)
  assert.equal(sessionToken({ state: 'signed_in', token: 'abcdefgh1' }), 'abcdefgh1')
  assert.equal(sessionToken({ state: 'signed_out', token: 'abcdefgh1' }), '')
  assert.equal(sessionToken({ error: 'x' }), '')
})
test('Watched episodes are counted once, and old history is carried over a single time', () => {
  const store = new Library(':memory:')
  store.watch({ slug: 'a', title: 'А', image: '', rating: '' }, { episode: '4', voice: '', position: 9, at: 1 })
  assert.deepEqual(store.seen(), {})
  store.db.exec('DROP TABLE seen')
  // The constructor is what upgrades a library of 0.5, so its work is repeated on the same file.
  const file = join(mkdtempSync(join(tmpdir(), 'manpu-')), 'x.sqlite')
  const before = new Library(file)
  before.watch({ slug: 'a', title: 'А', image: '', rating: '' }, { episode: '4', voice: '', position: 9, at: 1 })
  before.db.exec('DROP TABLE seen')
  before.db.close()
  const after = new Library(file)
  assert.deepEqual(after.seen().a.episodes, ['1', '2', '3'])
  assert.equal(after.mark('a', ['3', '4', '10'], true, 12), true)
  assert.equal(after.mark('a', ['4'], true), false)
  assert.deepEqual(after.seen().a, { episodes: ['1', '2', '3', '4', '10'], total: 12 })
  after.mark('a', ['1', '2', '3', '4', '10'], false)
  after.db.close()
  const again = new Library(file)
  assert.deepEqual(again.seen(), {})
  again.db.close()
  rmSync(dirname(file), { recursive: true, force: true })
})
test('Watch history of the site is read with care', () => {
  const row = { anime_url: 'mob', ep_title: '7 серия', end_time: 1300, duration: 1400 }
  assert.deepEqual(parseWatched([row, { ...row, end_time: 100 }, { ...row, anime_url: '../x' }, { ...row, ep_title: '' }, null]), { size: 5, items: [{ slug: 'mob', episode: '7' }] })
  assert.deepEqual(parseWatched(null), { size: 0, items: [] })
})
test('A comment remembers its title, and only site comments can be rated', async () => {
  const data = (url: string) => ({ comments: [{ id: 3, text: 'Да', name: 'А', object_id: 9, vote: 1, item_data: { title: 'Моб', url, posters: {} } }] })
  const [a] = parseYummyComments(data('/catalog/item/mob'))
  assert.deepEqual([a.anime?.slug, a.anime?.id, a.vote], ['mob', 9, 1])
  assert.deepEqual(parseYummyComments(data('/posts/12'))[0].article, { id: 'yummy:12', title: 'Моб' })
  assert.deepEqual(parseYummyComments(data('/reviews/12'))[0].article, { id: '', title: 'Моб' })
  assert.deepEqual(commentBlocks('[ник]Моб[/ник] да'), [{ t: 'p', s: '@Моб да' }])
  const sent: string[] = [], store = new Library(':memory:')
  store.set('session', { sealed: 'good-token', at: Date.now() })
  const service = new AccountService((async (url: string, init: RequestInit) => {
    sent.push(init.method + ' ' + url + ' ' + (init.body ?? ''))
    return Response.json({ response: { likes: 5, dislikes: 1 } })
  }) as unknown as typeof fetch, store, { seal: (s) => s, open: (s) => s }, () => '')
  assert.deepEqual(await service.vote('comment', 'yummy:3', 1), { likes: 5, dislikes: 1 })
  await service.vote('review', 'yummy:8', 0)
  assert.deepEqual(sent, ['PUT https://api.yani.tv/comments/3/vote {"action":1}', 'DELETE https://api.yani.tv/reviews/8/vote '])
  await assert.rejects(service.vote('comment', 'shikimori:3', 1), /нельзя/)
  assert.equal(sent.length, 2)
})
