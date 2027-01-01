import type { Card, Comic, ComicAct, Entry, Progress, Seen, ShelfComic } from '../src/model.ts'
import { updateComic } from '../src/comic-shelf.ts'

type Mark = { slug: string; episode: string; at: number }
export class PhoneLibrary {
  private cache = new Map<string, { value: unknown; stamp: number }>()
  private storage: Pick<Storage, 'getItem' | 'setItem'>
  constructor(storage: Pick<Storage, 'getItem' | 'setItem'>) { this.storage = storage }
  read<T>(key: string, fallback: T): T {
    const raw = this.storage.getItem('manpu/' + key)
    return raw ? JSON.parse(raw) : fallback
  }
  write<T>(key: string, value: T): T {
    this.storage.setItem('manpu/' + key, JSON.stringify(value))
    return value
  }
  // API cache lives only in memory. Keep the device quota for the library.
  get<T>(key: string) { return this.cache.get(key) as { value: T; stamp: number } | undefined }
  set(key: string, value: unknown) {
    this.cache.set(key, { value, stamp: Date.now() })
    if (this.cache.size > 120) this.cache.delete(this.cache.keys().next().value!)
  }
  entries() { return this.read<Entry[]>('entries', []) }
  comics() { return this.read<ShelfComic[]>('comics', []) }
  comic(comic: Comic, act: ComicAct) {
    const items = this.comics(), updated = updateComic(comic, act, items.find(c => c.comic.key === comic.key))
    const rest = items.filter(c => c.comic.key !== comic.key)
    return this.write('comics', updated ? [updated, ...rest] : rest)
  }
  change(card: Card, action: 'favorite' | 'forget' | Progress) {
    const entries = this.entries(), old = entries.find(e => e.card.slug === card.slug)
    const favorite = action === 'favorite' ? !old?.favorite : !!old?.favorite
    const progress = action === 'forget' ? undefined : action === 'favorite' ? old?.progress : action
    const rest = entries.filter(e => e.card.slug !== card.slug)
    return this.write('entries', favorite || progress ? [{ card, favorite, progress }, ...rest] : rest)
  }
  marks() { return this.read<Mark[]>('marks', []) }
  seen() {
    const result: Seen = Object.create(null)
    for (const { slug, episode } of this.marks())
      (result[slug] ??= { episodes: [], total: this.read('total/' + slug, 0) }).episodes.push(episode)
    return result
  }
  mark(slug: string, numbers: string[], on: boolean, total?: number) {
    const marks = this.marks(), episodes = new Set(numbers)
    if (total) this.write('total/' + slug, total)
    for (const row of marks) if (row.slug === slug && on) episodes.delete(row.episode)
    this.write('marks', on ? marks.concat([...episodes].map(episode => ({ slug, episode, at: Date.now() })))
      : marks.filter(m => m.slug !== slug || !episodes.has(m.episode)))
    return this.seen()
  }
  history() {
    const seen = this.seen(), last = new Map<string, number>()
    for (const mark of this.marks()) last.set(mark.slug, mark.at)
    return this.entries().map(({ card, progress }) => ({
      slug: card.slug, card, at: Math.max(last.get(card.slug) ?? 0, progress?.at ?? 0),
      seen: seen[card.slug]?.episodes.length ?? 0, total: seen[card.slug]?.total ?? 0,
    }))
  }
}
