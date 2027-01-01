import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { apiCard, parseCards, parseDetail, imageUrl, listPath } from '../src/catalog.ts'
import { linkSlug, defaults, normalizeConfig, proxy, slugOK } from '../src/model.ts'
import { engineFrom, allowedPage, cancelRequest, isYummy } from '../src/filter.ts'
import { Library } from '../src/store.ts'
const card = {
  slug: 'vinland',
  title: 'Винланд',
  rating: '9.1',
  image: 'https://static.yani.tv/posters/full/123.jpg',
  id: 10,
}
test('Both YummyAnime catalog layouts return consistent, unique records', () => {
  const html =
    '<div class="anime-column" data-anime-id="10"><a href="/catalog/item/vinland"><img src="//static.yani.tv/posters/full/123.jpg"></a><a class="anime-title"> Винланд </a><span class="main-rating">9.1</span></div>'
  assert.deepEqual(parseCards(html + html), [card])
  assert.deepEqual(
    parseCards(
      '<div class="virtuoso-grid-item"><div data-id="10"><a href="/catalog/item/vinland" aria-label="Винланд"><img src="//static.yani.tv/posters/full/123.jpg"><div data-value="9">9.1</div></a></div></div>',
    ),
    [card],
  )
  assert.deepEqual(parseCards('<title>Just a moment...</title>'), [])
})
test('Detail extraction separates type, year, status and synopsis', () => {
  const d = parseDetail(
    '<div class="anime-content-page"><h1> Винланд </h1><p itemprop="description">Описание</p><ul class="content-main-info"><li>Год выхода: Лето 2019</li><li>Тип: Сериал</li><li>Количество серий: 24</li></ul></div>',
    'vinland',
  )
  assert.equal(d.year, '2019')
  assert.equal(d.kind, 'Сериал')
  assert.equal(d.episodes, '24')
  assert.equal(d.description, 'Описание')
  assert.throws(() => parseDetail('<h1>Проверка</h1>', 'vinland'))
})
test('Search API mapping and pagination', () => {
  assert.deepEqual(
    apiCard({
      anime_id: 10,
      title: card.title,
      anime_url: 'vinland',
      poster: { big: card.image },
      rating: { average: 9.1 },
    }),
    card,
  )
  assert.equal(listPath('latest', 2, 'old.yummyani.me'), '/catalog?page=2')
  assert.equal(listPath('movies', 1, 'old.yummyani.me'), '/catalog/top?sort=films')
})
test('Only explicit site URLs and trusted poster paths are accepted', () => {
  assert.equal(linkSlug('https://old.yummy-ani.me/catalog/item/test-2?foo=1'), 'test-2')
  assert.equal(linkSlug('https://other.invalid/catalog/item/test-2'), undefined)
  assert.equal(imageUrl('https://static.yani.tv/elsewhere.jpg'), '')
  assert.equal(imageUrl('https://example.org/posters/full/123.jpg'), '')
  assert.equal(slugOK('../title'), false)
  assert.equal(allowedPage('https://old.yummyani.me/search?word=one'), true)
  assert.equal(allowedPage('https://old.yummyani.me.other.invalid/catalog/item/a'), false)
  assert.equal(allowedPage('file:///etc/hosts'), false)
})
test('A selected proxy has no direct fallback', () => {
  const custom = normalizeConfig({ ...defaults, mode: 'socks5', address: '127.0.0.1:1080' })
  assert.deepEqual(proxy(custom), { mode: 'fixed_servers', proxyRules: 'socks5://127.0.0.1:1080' })
  assert.deepEqual(proxy(defaults), { mode: 'system' })
  for (const address of [
    'host:90000',
    '127.0.0.1:0',
    'wrong',
    'user:pass@host:80',
    'localhost:80,direct://',
  ])
    assert.throws(() => normalizeConfig({ ...defaults, mode: 'http', address }))
})
test('Only the selected host can load a subframe and the filter always runs',()=>{
  const engine=engineFrom('||example-ad.org^')
  const src='https://old.yummyani.me/'
  assert.equal(isYummy('notyummyplayer.me'),false)
  const frame=(url:string,approved?:string,strict=false)=>cancelRequest(engine,{...defaults,strict},approved,url,'subFrame',src)
  assert.equal(frame('https://yummyplayer.me/','yummyplayer.me',true),false)
  assert.equal(frame('https://other.test','other.test',true),true)
  assert.equal(frame('https://other.test/'),true)
  assert.equal(frame('https://player.cdnvideohub.com/s2/frame/','ru.yummyani.me'),false)
  assert.equal(frame('https://player.cdnvideohub.com/s2/frame/','kodikplayer.com'),true)
  assert.equal(frame('https://player.cdnvideohub.com/s2/frame/','ru.yummyani.me',true),true)
  assert.equal(frame('https://other.test/','ru.yummyani.me'),true)
  assert.equal(frame('http://other.test/','other.test'),true)
  assert.equal(frame('https://other.test/','other.test'),false)
  assert.equal(frame('https://newassets.hcaptcha.com/'),false)
  assert.equal(frame('https://example-ad.org/banner','example-ad.org'),true)
})
test('Included filter snapshots compile and leave site assets accessible', () => {
  const engine = engineFrom(
    ['easylist', 'russian'].map((k) => readFileSync('filters/' + k + '.txt', 'utf8')).join('\n'),
  )
  assert.equal(
    cancelRequest(
      engine,
      defaults,
      undefined,
      'https://static.yani.tv/posters/big/123.webp',
      'image',
      'https://old.yummyani.me',
    ),
    false,
  )
  assert.equal(
    cancelRequest(
      engine,
      defaults,
      undefined,
      'https://googleads.g.doubleclick.net/pagead/ad',
      'script',
      'https://old.yummyani.me',
    ),
    true,
  )
})
test('Watch progress survives favorite changes and clearing history preserves saved cards', () => {
  const store = new Library(':memory:')
  store.toggle(card)
  const p = { at: 10, episode: '2', voice: 'Озвучка', position: 72 }
  store.watch(card, p)
  assert.deepEqual(store.toggle(card)[0].progress, p)
  store.toggle(card)
  assert.equal(store.forget(card.slug)[0].favorite, true)
  assert.equal(store.entries()[0].progress, undefined)
  store.toggle(card)
  assert.equal(store.entries().length, 0)
  store.set('test', { ok: true })
  assert.equal(store.get<{ ok: boolean }>('test')?.value.ok, true)
  store.db.close()
})
