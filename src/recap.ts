import type { Card, Detail, Recap } from './model.ts'
import type { Library } from './store.ts'

const pad = (n: number) => String(n).padStart(2, '0')
const monthOf = (at: number) => { const d = new Date(at); return d.getFullYear() + '-' + pad(d.getMonth() + 1) }
type Row = { slug: string; episode: string; at: number }
// A list that came from the site or was marked by one press is not an evening of watching.
export function bursts(rows: Row[]) {
  const came = new Set<Row>(), sorted = [...rows].sort((a, b) => a.at - b.at)
  for (let i = 0; i < sorted.length; ) {
    let j = i + 1
    while (j < sorted.length && sorted[j].at - sorted[j - 1].at < 20_000) j++
    if (j - i >= 4) for (let k = i; k < j; k++) came.add(sorted[k])
    i = j
  }
  return came
}
export function recapMonths(store: Pick<Library, 'seen' | 'history' | 'entries' | 'marks' | 'comics'>) {
  const count = new Map<string, number>()
  for (const r of store.marks()) count.set(monthOf(r.at), (count.get(monthOf(r.at)) ?? 0) + 1)
  return Object.fromEntries(count)
}
// Everything is counted here from the person's own library. An empty month is shown on the whole library, as a sample.
export async function makeRecap(store: Pick<Library, 'seen' | 'history' | 'entries' | 'marks' | 'comics'>, detail: (slug: string) => Promise<Detail>, month: string): Promise<Recap> {
  const all = store.marks(), own = all.filter((r) => monthOf(r.at) === month), sample = !own.length, rows = sample ? all : own, came = bursts(rows), live = rows.filter((r) => !came.has(r))
  const by = new Map<string, number>()
  for (const r of rows) by.set(r.slug, (by.get(r.slug) ?? 0) + 1)
  const known = new Map(store.history().map((h) => [h.slug, h])), top = [...by].sort((a, b) => b[1] - a[1]).slice(0, 36)
  const details = await Promise.all(top.map(([slug]) => detail(slug).catch(() => undefined)))
  const titles: Recap['titles'] = [], genres = new Map<string, number>()
  top.forEach(([slug, episodes], i) => {
    const d = details[i], card: Card | undefined = d ? { slug: d.slug, title: d.title, image: d.image, rating: d.rating, id: d.id } : known.get(slug)?.card
    if (!card) return
    const minutes = Math.round(episodes * (d?.length ? d.length / 60 : 24)), total = Number(d?.episodes) || 0
    titles.push({ card, episodes, minutes, done: total > 0 && (store.seen()[slug]?.episodes.length ?? 0) >= total })
    for (const g of d?.genres?.slice(0, 5) ?? []) genres.set(g, (genres.get(g) ?? 0) + minutes)
  })
  const days = Array<number>(31).fill(0), parts = [0, 0, 0, 0]
  for (const r of live) { const d = new Date(r.at); days[d.getDate() - 1]++; parts[Math.floor(d.getHours() / 6)]++ }
  const best = days.indexOf(Math.max(...days)), sum = [...genres.values()].reduce((a, b) => a + b, 0) || 1
  const voices = new Map<string, number>()
  for (const e of store.entries()) if (e.progress?.voice && by.has(e.card.slug)) voices.set(e.progress.voice, (voices.get(e.progress.voice) ?? 0) + by.get(e.card.slug)!)
  const comics = store.comics().map((c) => ({ comic: c.comic, n: Object.values(c.when ?? {}).filter((at) => sample || monthOf(at) === month).length })).filter((c) => c.n).sort((a, b) => b.n - a.n)
  return {
    month, sample, episodes: rows.length, came: came.size, minutes: titles.reduce((n, t) => n + t.minutes, 0), titles,
    genres: [...genres].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([name, n]) => ({ name, share: n / sum })),
    days, bestDay: live.length ? { day: best + 1, episodes: days[best] } : undefined, part: live.length ? (['night', 'morning', 'day', 'evening'] as const)[parts.indexOf(Math.max(...parts))] : undefined,
    voice: [...voices].sort((a, b) => b[1] - a[1])[0]?.[0], chapters: comics.reduce((n, c) => n + c.n, 0), comic: comics[0]?.comic.title,
  }
}
