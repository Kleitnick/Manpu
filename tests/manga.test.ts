import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import assert from 'node:assert/strict'
import { Manga, oneEach, parseChapter, parseComic, plain } from '../src/manga.ts'
import { Requests } from '../src/http.ts'
import { Library } from '../src/store.ts'
import { pictureUrl } from '../src/community.ts'
import type { Chapter } from '../src/model.ts'

const id = (n: number) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0')
const raw = (extra = {}) => ({ id: id(1), type: 'manga', attributes: { title: { 'ja-ro': 'Desu Nooto' }, altTitles: [{ en: 'Death Note' }, { ru: 'Тетрадь смерти' }], originalLanguage: 'ja', year: 2003, status: 'completed', links: { mal: '21' }, tags: [{ attributes: { name: { en: 'Thriller' } } }], ...extra }, relationships: [{ type: 'cover_art', attributes: { fileName: 'a.jpg' } }] })
const chapter = (n: number, extra = {}) => ({ id: id(n), attributes: { chapter: String(n), pages: 10, readableAt: '2026-12-31T21:13:26+00:00', ...extra }, relationships: [{ type: 'scanlation_group', attributes: { name: 'Команда' } }] })
const withStore = async (fn: (s: Library) => Promise<void> | void) => { const dir = mkdtempSync(join(tmpdir(), 'manpu-')), s = new Library(join(dir, 'a.sqlite')); try { await fn(s) } finally { s.db.close(); rmSync(dir, { recursive: true }) } }

test('A manga takes its Russian name, cover and number on Shikimori', () => {
  const c = parseComic(raw())!
  assert.deepEqual([c.title, c.alt, c.kind, c.status, c.shikimori, c.genres], ['Тетрадь смерти', 'Desu Nooto', 'Манга', 'завершена', 21, ['Триллер']])
  assert.ok(pictureUrl(c.image.replace('pic:', 'https:')))
  assert.equal(parseComic({ id: '../etc', attributes: {} }), undefined)
  assert.equal(pictureUrl('https://uploads.mangadex.org/data/x.png'), '')
})
test('Chapters that cannot be read here are left out', () => {
  assert.equal(parseChapter(chapter(1))?.group, 'Команда')
  for (const bad of [{ externalUrl: 'https://a.test' }, { pages: 0 }, { isUnavailable: true }]) assert.equal(parseChapter(chapter(1, bad)), undefined)
})
test('One chapter stays from several translations, in the order of numbers', () => {
  const c = (n: string, group: string, i: number): Chapter => ({ id: id(i), number: n, volume: '', title: '', pages: 1, at: 0, group })
  const list = oneEach([c('10', 'A', 1), c('2', 'B', 2), c('2', 'A', 3), c('2.5', 'A', 4), c('', 'B', 5)])
  assert.deepEqual(list.map((x) => [x.number, x.group]), [['', 'B'], ['2', 'A'], ['2.5', 'A'], ['10', 'A']])
})
test('Descriptions lose links and marks', () => {
  assert.equal(plain('**Лайт** нашёл [тетрадь](https://a.test).\n\n---\n**Links:**\n- [x](y)'), 'Лайт нашёл тетрадь.')
  assert.equal(plain('[character=80]Лайт Ягами[/character] — выпускник'), 'Лайт Ягами — выпускник')
})
test('The manga shelf keeps the place and the finished chapters', () => withStore((s) => {
  const comic = parseComic(raw())!, now = (page: number) => ({ chapter: id(5), number: '5', page, pages: 3, at: 1 })
  assert.deepEqual(s.comic(comic, { do: 'page', now: now(1) })[0].read, [])
  assert.deepEqual(s.comic(comic, { do: 'page', now: now(2) })[0].read, ['5'])
  assert.equal(s.comic(comic, { do: 'favorite' })[0].favorite, true)
  s.comic(comic, { do: 'read', chapters: ['5'], on: false })
  s.comic(comic, { do: 'forget' })
  assert.deepEqual(s.comic(comic, { do: 'favorite' }), [])
}))
test('A dead page server is replaced, foreign addresses are refused', () => withStore(async (s) => {
  let homes = 0, base = 'https://a.mangadex.network'
  const asked: string[] = []
  const fetcher = (async (u: string) => {
    asked.push(u)
    if (u.includes('/at-home/')) { homes++; return Response.json({ baseUrl: homes > 1 ? base.replace('a.', 'b.') : base, chapter: { hash: 'ab12', data: ['1.png'], dataSaver: ['1.jpg'] } }) }
    if (u.startsWith('https://a.')) return new Response('', { status: 404 })
    return new Response('x', { headers: { 'content-type': 'image/png' } })
  }) as typeof fetch
  const q = () => new Requests(fetcher, s, async () => {})
  const m = new Manga(q(), q(), s)
  assert.equal((await m.page(id(1), 0)).status, 200)
  assert.deepEqual([homes, asked.at(-1)], [2, 'https://b.mangadex.network/data/ab12/1.png'])
  assert.equal((await m.page(id(1), 7)).status, 404)
  base = 'https://evil.test'
  homes = 0
  await assert.rejects(new Manga(q(), q(), s).pages(id(2)))
}))
