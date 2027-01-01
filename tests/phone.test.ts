import test from 'node:test'
import assert from 'node:assert/strict'
import { PhoneLibrary } from '../mobile/library.ts'

function device() {
  const values = new Map<string, string>()
  return { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value) } }
}
const card = { slug: 'test-title', title: 'Тест', image: '', rating: '' }

test('Phone shelf survives restart, forgetting playback preserves favorites', () => {
  const store = device()
  const db = new PhoneLibrary(store)
  db.change(card, 'favorite')
  db.change(card, { episode: '2', voice: 'Тест', position: 0, at: 1 })
  const next = new PhoneLibrary(store)
  assert.equal(next.entries()[0].progress?.episode, '2')
  assert.equal(next.change(card, 'forget')[0].favorite, true)
  assert.equal(next.entries()[0].progress, undefined)
  assert.deepEqual(next.change(card, 'favorite'), [])
})

test('Phone episode marks do not duplicate or leak to a second device', () => {
  const db = new PhoneLibrary(device())
  db.mark(card.slug, ['1', '2'], true, 4)
  db.mark(card.slug, ['2', '3'], true)
  assert.deepEqual(db.mark(card.slug, ['1'], false)[card.slug], { episodes: ['2', '3'], total: 4 })
  assert.equal(new PhoneLibrary(device()).marks().length, 0)
})

test('Phone API cache is ephemeral, including signed player URLs', () => {
  const store = device()
  const db = new PhoneLibrary(store)
  db.set('video', 'temporary')
  assert.equal(db.get('video')?.value, 'temporary')
  assert.equal(new PhoneLibrary(store).get('video'), undefined)
})
