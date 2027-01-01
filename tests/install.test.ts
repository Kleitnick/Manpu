import test from 'node:test'
import assert from 'node:assert/strict'
import { openShelf, packShelf, readDevice } from '../mobile/device.ts'

const phone = (tail: string, os = '18_6') => `Mozilla/5.0 (iPhone; CPU iPhone OS ${os} like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) ${tail}`
const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15'
const read = (userAgent: string, maxTouchPoints = 5, alone = false) => { const d = readDevice({ userAgent, maxTouchPoints }, alone); return [d.place, d.pad, d.ios, d.browser] }

test('iPhone and iPad are asked to install, everybody else just watches', () => {
  assert.deepEqual(read(phone('Version/27.0 Mobile/15E148 Safari/604.1')), ['install', false, 27, 'safari'])
  assert.deepEqual(read(phone('Version/17.5 Mobile/15E148 Safari/604.1', '17_5')), ['install', false, 18, 'safari'])
  assert.deepEqual(read(mac), ['install', true, 26, 'safari'])
  assert.equal(read(mac, 0)[0], 'app')
  assert.equal(read('Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/142.0.0.0 Mobile Safari/537.36')[0], 'app')
})
test('The icon on the Home Screen opens the program itself', () => {
  assert.equal(read(phone('Mobile/15E148'), 5, true)[0], 'app')
  assert.equal(read(mac, 5, true)[0], 'app')
})
test('Other browsers and windows inside messengers are told apart', () => {
  assert.equal(read(phone('CriOS/142.0 Mobile/15E148 Safari/604.1'))[3], 'other')
  assert.equal(read(phone('Mobile/15E148'))[3], 'inside')
  assert.equal(read(phone('Version/26.0 Mobile/15E148 Safari/604.1 Telegram-iOS/12'))[3], 'inside')
})
const box = (start: Record<string, string> = {}) => { const m = new Map(Object.entries(start)); return { m, get length() { return m.size }, key: (i: number) => [...m.keys()][i] ?? null, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) } }
test('The shelf goes from Safari to the program whole, foreign text changes nothing', () => {
  const from = box({ 'manpu/entries': '[{"favorite":true}]', 'manpu/total/a': '12', 'front/feed': '{}', prefs: '{"motion":true}' }), to = box()
  assert.equal(packShelf(box({ 'manpu/entries': '[]' })), '')
  assert.ok(openShelf('  ' + packShelf(from), to))
  assert.deepEqual([...to.m.keys()].sort(), ['manpu/entries', 'manpu/total/a', 'prefs'])
  const clean = box()
  assert.equal(openShelf('МАНПУ1{"manpu/entries":"не json"}', clean), false)
  assert.equal(openShelf('просто текст', clean), false)
  assert.equal(clean.m.size, 0)
})
