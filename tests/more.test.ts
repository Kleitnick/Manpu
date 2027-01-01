import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import assert from 'node:assert/strict'
import { Library } from '../src/store.ts'
import { bursts, makeRecap, recapMonths } from '../src/recap.ts'
import { makeTaste, parseNear, shikiRow, story, type Near, type Site } from '../src/taste.ts'
import { inWords, long, say } from '../src/words.ts'
import { cancelRequest, engineFrom } from '../src/filter.ts'
import { parseWatched } from '../src/account.ts'
import { Requests } from '../src/http.ts'
import { defaults, normalizeConfig, type Card, type Detail } from '../src/model.ts'

const withStore = async (fn: (s: Library) => Promise<void> | void) => { const dir = mkdtempSync(join(tmpdir(), 'manpu-')), s = new Library(join(dir, 'a.sqlite')); try { await fn(s) } finally { s.db.close(); rmSync(dir, { recursive: true }) } }
const card = (slug: string, title = slug): Card => ({ slug, title, image: 'https://static.yani.tv/posters/big/1.webp', rating: '8' })
const put = (s: Library, slug: string, episode: string, at: number) => s.db.prepare('INSERT INTO seen VALUES(?,?,?)').run(slug, episode, at)

test('Numbers are said in words with the right endings', () => {
  assert.deepEqual([inWords(21, true), inWords(38), inWords(112), inWords(2, true)], ['двадцать одна', 'тридцать восемь', 'сто двенадцать', 'две'])
  assert.deepEqual([say(91, 'серия', 'серии', 'серий', true), say(13, 'серия', 'серии', 'серий', true), long(61), long(30)], ['девяносто одна серия', 'тринадцать серий', 'один час', 'тридцать минут'])
})
test('A list that came at once is told apart from evenings of watching', () => {
  const rows = [...Array.from({ length: 6 }, (_, i) => ({ slug: 'a', episode: String(i), at: 1000 + i })), { slug: 'b', episode: '1', at: 9e6 }, { slug: 'b', episode: '2', at: 9e6 + 1.4e6 }]
  assert.deepEqual([bursts(rows).size, [...bursts(rows)].every((r) => r.slug === 'a')], [6, true])
})
test('A month is counted from its own days, an empty one shows the whole library', () => withStore(async (s) => {
  const at = (d: number, h: number) => new Date(2026, 11, d, h).getTime()
  put(s, 'x', '1', at(3, 23)); put(s, 'x', '2', at(3, 22)); put(s, 'y', '1', at(9, 21)); put(s, 'y', '2', new Date(2026, 10, 5, 12).getTime())
  const detail = async (slug: string) => ({ ...card(slug), length: 1440, episodes: slug === 'x' ? '2' : '12', genres: slug === 'x' ? ['Драма'] : ['Комедия'] }) as Detail
  const r = await makeRecap(s, detail, '2026-12')
  assert.deepEqual([r.episodes, r.minutes, r.titles[0].card.slug, r.titles[0].done, r.genres[0].name, r.part, r.bestDay], [3, 72, 'x', true, 'Драма', 'evening', { day: 3, episodes: 2 }])
  assert.deepEqual(recapMonths(s), { '2026-12': 3, '2026-11': 1 })
  const empty = await makeRecap(s, detail, '2026-05')
  assert.deepEqual([empty.sample, empty.episodes], [true, 4])
}))
test('Advice leaves out what is known, jokes and other parts of the same story', () => withStore(async (s) => {
  s.toggle(card('love', 'Тетрадь смерти')); s.toggle(card('seen', 'Монстр'))
  const near = (slug: string, title: string, more: Partial<Near> = {}): Near => ({ ...card(slug, title), score: 8.5, votes: 5000, ...more })
  const site: Site = {
    near: async (_id, people) => (people ? [near('joke', 'Шутка', { votes: 40 })] : [near('seen', 'Монстр'), near('part', 'Тетрадь смерти: Перезапись'), near('good', 'Код Гиас'), near('good2', 'Код Гиас 2'), near('weak', 'Слабое', { score: 5 }), near('there', 'Берсерк', { shikimori: 33 })]),
    detail: async (slug) => ({ ...card(slug), id: 1, genres: ['Триллер'], viewingOrder: [{ ...card(slug), index: 1, note: '' }, { ...card('next', 'Продолжение'), index: 2, note: '' }] }) as Detail,
    byShikimori: async () => [], lists: async () => [], outside: () => [{ shikimori: 33, score: 9, state: 'done' }],
  }
  const t = await makeTaste(s, site, [])
  assert.deepEqual([t.items.map((i) => i.card.slug), t.next.map((c) => c.slug), t.seeds.length], [['good'], ['next'], 2])
  assert.deepEqual((await makeTaste(s, site, ['love', 'seen'])).items, [])
  assert.equal(story('Код Гиас: Восставший Лелуш R2'), story('Код Гиас — Фильм'))
}))
test('Marks of other sites are read, broken ones are skipped', () => {
  assert.deepEqual(shikiRow({ target_id: 5, status: 'completed', score: 9 }), { shikimori: 5, score: 9, state: 'done' })
  assert.equal(shikiRow({ target_id: 0, status: 'completed' }), undefined)
  assert.equal(shikiRow({ target_id: 5, status: 'странное' }), undefined)
  assert.equal(parseNear([{ title: 'А', anime_url: 'a', anime_id: 4, poster: { big: '//static.yani.tv/posters/big/1.webp' }, remote_ids: { shikimori_id: 7 }, rating: { average: 8, counters: 300 } }])[0].shikimori, 7)
})
test('A dot after the name of a host does not open the way for ads', () => {
  const engine = engineFrom('||ya.ru/adfox^'), ask = (url: string) => cancelRequest(engine, defaults, 'ru.yummyani.me', url, 'xhr', 'https://ru.yummyani.me/')
  assert.deepEqual([ask('https://ya.ru/adfox/1/getCode'), ask('https://ya.ru./adfox/1/getCode'), ask('https://vd349.okcdn.ru/video')], [true, true, false])
})
test('The day of watching comes from the site when it tells it', () => {
  const [a, b] = parseWatched([{ anime_url: 'x', ep_title: 'Серия 3', date: 1767000000 }, { anime_url: 'x', ep_title: '4' }]).items
  assert.deepEqual([a, b], [{ slug: 'x', episode: '3', at: 1767000000000 }, { slug: 'x', episode: '4' }])
})
test('On a bad line the known answer is shown and the new one is kept for later', () => withStore(async (s) => {
  let slow = false
  const fetcher = (async () => { if (slow) await new Promise((r) => setTimeout(r, 60)); return Response.json({ response: slow ? 2 : 1 }) }) as typeof fetch
  const q = new Requests(fetcher, s, (ms) => new Promise((r) => setTimeout(r, Math.min(ms, 15))))
  assert.equal(await q.api('/x', '', (v) => v, 1), 1)
  await new Promise((r) => setTimeout(r, 8))
  slow = true
  assert.equal(await q.api('/x', '', (v) => v, 1), 1)
  await new Promise((r) => setTimeout(r, 90))
  assert.equal(s.get('api2//x')?.value, 2)
}))
test('New settings have safe values', () => {
  assert.deepEqual([normalizeConfig({ ...defaults, picture: 'x' as 'auto' }).picture, normalizeConfig({ ...defaults, skin: undefined as unknown as boolean }).skin], ['auto', true])
})
