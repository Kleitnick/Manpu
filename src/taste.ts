import type { Card, Detail, Taste, TasteSeed } from './model.ts'
import type { Library } from './store.ts'
import { apiCard } from './catalog.ts'
import { mapped, numberValue, obj, positiveId, stringValue } from './values.ts'

// Advice made on this computer from what the person has watched, loved and marked. Nothing about them is sent anywhere:
// the site is only asked which titles are similar to a given one.
export type Near = Card & { shikimori?: number; score: number; votes: number }
export const parseNear = (raw: unknown): Near[] => mapped(raw, (r) => { const card = apiCard(r), d = obj(r); return card && { ...card, shikimori: positiveId(obj(d.remote_ids).shikimori_id) || undefined, score: numberValue(obj(d.rating).average), votes: numberValue(obj(d.rating).counters) } })
export type Row = { shikimori: number; score: number; state: 'done' | 'now' | 'later' | 'dropped' }
export const shikiRow = (v: unknown): Row | undefined => {
  const d = obj(v), id = positiveId(d.target_id), state = ({ completed: 'done', rewatching: 'done', watching: 'now', planned: 'later', on_hold: 'later', dropped: 'dropped' } as const)[stringValue(d.status) as 'completed']
  return id && state ? { shikimori: id, score: numberValue(d.score), state } : undefined
}
export type Site = {
  near(id: number, people: boolean): Promise<Near[]>
  detail(slug: string): Promise<Detail>
  byShikimori(ids: number[]): Promise<Near[]>
  lists(): Promise<{ card: Card; list: number }[]>
  outside(): Row[]
}
// Parts of one story share the beginning of the name.
export const story = (title: string) => title.toLowerCase().replace(/ё/g, 'е').replace(/[^a-zа-я0-9 ]/g, ' ').split(/\s+/).filter((w) => w.length > 2 && !/^(tv|тв|сезон|фильм|часть|ova|the)$/.test(w)).slice(0, 2).join(' ')

export async function makeTaste(store: Pick<Library, 'seen' | 'history' | 'entries'>, site: Site, off: string[]): Promise<Taste> {
  const day = 86_400_000, now = Date.now(), seen = store.seen(), weight = new Map<string, { card: Card; w: number; why: string }>(), closed = new Set<string>(), ids = new Set<number>()
  const add = (card: Card, w: number, why: string) => { const old = weight.get(card.slug); if (!old || old.w < w) weight.set(card.slug, { card: old?.card.image ? old.card : card, w, why }) }
  const history = new Map(store.history().map((h) => [h.slug, h]))
  for (const e of store.entries()) {
    const n = seen[e.card.slug]?.episodes.length ?? 0, total = seen[e.card.slug]?.total ?? 0, part = total ? n / total : Math.min(0.5, n / 12)
    closed.add(e.card.slug)
    if (e.favorite) add(e.card, 3, 'на полке')
    // Left after an episode or two long ago is not a taste.
    if (part >= 0.9) add(e.card, 2.2, 'досмотрено')
    else if (part > 0.2 || (e.progress && now - e.progress.at < 30 * day)) add(e.card, 1.2 + part, 'смотрите')
  }
  for (const h of history.values()) { closed.add(h.slug); if (h.card && h.seen && h.total && h.seen / h.total >= 0.9) add(h.card, 2, 'досмотрено') }
  for (const { card, list } of await site.lists().catch(() => [])) {
    if (list !== 1) closed.add(card.slug)
    if (list === 4) add(card, 3.4, 'любимое')
    else if (list === 2) add(card, 1.6, 'просмотрено')
    else if (list === 0) add(card, 1.4, 'смотрите')
    else if (list === 3) weight.delete(card.slug)
  }
  const outside = site.outside()
  for (const r of outside) if (r.state !== 'later') ids.add(r.shikimori)
  const best = outside.filter((r) => r.state !== 'dropped' && r.state !== 'later' && (r.score >= 8 || (!r.score && r.state === 'now'))).sort((a, b) => b.score - a.score).slice(0, 24)
  if (best.length) for (const c of await site.byShikimori(best.map((r) => r.shikimori)).catch(() => [])) { const r = best.find((x) => x.shikimori === c.shikimori); closed.add(c.slug); add(c, r?.score ? 1 + (r.score - 7) * 0.9 : 1.3, r?.score ? 'оценка ' + r.score : 'смотрите') }

  const all = [...weight.values()].sort((a, b) => b.w - a.w), seeds: TasteSeed[] = all.slice(0, 24).map((s) => ({ card: s.card, why: s.why, on: !off.includes(s.card.slug) }))
  const chosen = all.filter((s) => !off.includes(s.card.slug)).slice(0, 12)
  if (!chosen.length) return { seeds, items: [], next: [] }
  const details = await Promise.all(chosen.map((s) => site.detail(s.card.slug).catch(() => undefined)))
  const points = new Map<string, { card: Near; n: number; from: Map<string, number> }>(), known = new Set([...closed].map((slug) => story(history.get(slug)?.card?.title ?? weight.get(slug)?.card.title ?? '')).filter(Boolean))
  const genres = new Map<string, number>()
  await Promise.all(chosen.map(async (s, i) => {
    const d = details[i]
    for (const g of d?.genres ?? []) genres.set(g, (genres.get(g) ?? 0) + s.w)
    if (!d?.id) return
    const lists = await Promise.all([site.near(d.id, true).catch(() => []), site.near(d.id, false).catch(() => [])])
    lists.forEach((list, kind) => list.forEach((c, rank) => {
      // Jokes that people advise for fun have few votes, and weak titles are nobody's taste.
      if (c.votes < 250 || (c.score && c.score < 6.8)) return
      if (closed.has(c.slug) || (c.shikimori && ids.has(c.shikimori))) return
      const n = s.w * (kind ? 1 : 1.5) * (6 / (6 + rank)), old = points.get(c.slug) ?? { card: c, n: 0, from: new Map<string, number>() }
      old.n += n
      old.from.set(s.card.title, (old.from.get(s.card.title) ?? 0) + n)
      points.set(c.slug, old)
    }))
  }))
  const items: Taste['items'] = [], stories = new Set<string>()
  for (const p of [...points.values()].map((p) => ({ ...p, n: p.n + Math.max(0, p.card.score - 7) * 0.8 + (p.from.size - 1) * 0.6 })).sort((a, b) => b.n - a.n)) {
    const key = story(p.card.title)
    // Other parts of a story that is already known stand apart, and one story takes one place.
    if (known.has(key) || stories.has(key) || (!key.includes(' ') && [...known].some((k) => k.startsWith(key + ' ')))) continue
    stories.add(key)
    const { shikimori: _s, score: _n, votes: _v, ...card } = p.card
    items.push({ card, because: [...p.from].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([t]) => t) })
    if (items.length >= 60) break
  }
  const next: Card[] = []
  chosen.forEach((s, i) => {
    const order = details[i]?.viewingOrder ?? [], at = order.findIndex((r) => r.slug === s.card.slug), then = at < 0 ? undefined : order.slice(at + 1).find((r) => !closed.has(r.slug))
    if (then && !next.some((c) => c.slug === then.slug)) next.push(then)
  })
  return { seeds, items, next: next.slice(0, 12), genres: [...genres].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([g]) => g) }
}
