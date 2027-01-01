import { updateComic } from './comic-shelf.ts'
import { DatabaseSync } from 'node:sqlite'
import { defaults, normalizeConfig, type Comic, type ComicAct, type ShelfComic, type Entry, type Liked, type Progress, type Seen, type Card, type Config } from './model.ts'
export class Library {
  db: DatabaseSync
  constructor(path: string) {
    this.db = new DatabaseSync(path)
    this.db.exec(
      'PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS kv(k TEXT PRIMARY KEY, v TEXT, stamp INTEGER); CREATE TABLE IF NOT EXISTS shelf(slug TEXT PRIMARY KEY, card TEXT, favorite INTEGER DEFAULT 0, progress TEXT, touched INTEGER DEFAULT 0)',
    )
    const old = this.db.prepare("SELECT 1 FROM sqlite_master WHERE name='seen'").get()
    this.db.exec('CREATE TABLE IF NOT EXISTS seen(slug TEXT, episode TEXT, at INTEGER, PRIMARY KEY(slug, episode))')
    // Before 0.6 only the last episode was kept. Whole numbers before it count as watched.
    if (!old) for (const e of this.entries()) {
      const last = Number(e.progress?.episode)
      if (Number.isInteger(last) && last > 1 && last < 3000) this.mark(e.card.slug, Array.from({ length: last - 1 }, (_, i) => String(i + 1)), true)
    }
  }
  seen(): Seen {
    const all: Seen = {}
    for (const r of this.db.prepare('SELECT slug, episode FROM seen ORDER BY slug, CAST(episode AS REAL)').all()) (all[String(r.slug)] ??= { episodes: [], total: 0 }).episodes.push(String(r.episode))
    for (const r of this.db.prepare("SELECT k, v FROM kv WHERE k LIKE 'total/%'").all()) {
      const row = all[String(r.k).slice(6)]
      if (row) row.total = Number(r.v) || 0
    }
    return all
  }
  // Tells whether anything changed.
  mark(slug: string, episodes: string[], on: boolean, total = 0) {
    if (total > 0) this.set('total/' + slug, total)
    const run = this.db.prepare(on ? 'INSERT OR IGNORE INTO seen(slug, episode, at) VALUES(?,?,' + Date.now() + ')' : 'DELETE FROM seen WHERE slug=? AND episode=?')
    let changed = 0
    this.db.exec('BEGIN')
    try {
      for (const e of episodes) changed += Number(run.run(slug, e).changes)
    } finally {
      this.db.exec('COMMIT')
    }
    return changed > 0
  }
  liked() {
    return this.get<Liked[]>('liked')?.value ?? []
  }
  like(row: Liked | undefined, id: string) {
    this.set('liked', [...(row ? [row] : []), ...this.liked().filter((l) => l.item.id !== id)].slice(0, 500))
  }
  // Everything started or marked here, the newest first. Titles taken out of the history are left out.
  history() {
    const rows = new Map<string, { slug: string; seen: number; total: number; at: number; card?: Card }>()
    for (const r of this.db.prepare('SELECT slug, COUNT(*) AS n, MAX(at) AS at FROM seen GROUP BY slug').all()) rows.set(String(r.slug), { slug: String(r.slug), seen: Number(r.n), total: 0, at: Number(r.at) })
    for (const { card, progress } of this.entries()) {
      const row = rows.get(card.slug)
      if (row) Object.assign(row, { card, at: Math.max(row.at, progress?.at ?? 0) })
      else if (progress) rows.set(card.slug, { slug: card.slug, seen: 0, total: 0, at: progress.at, card })
    }
    for (const r of this.db.prepare("SELECT k, v FROM kv WHERE k LIKE 'total/%' OR k LIKE 'card/%' OR k LIKE 'forgot/%'").all()) {
      const [, kind, slug] = String(r.k).match(/^(\w+)\/(.*)$/)!, row = rows.get(slug)
      if (!row) continue
      if (kind === 'forgot') rows.delete(slug)
      else if (kind === 'total') row.total = Number(r.v) || 0
      else row.card ??= JSON.parse(String(r.v)) as Card
    }
    return [...rows.values()].sort((a, b) => b.at - a.at)
  }
  marks() {
    return this.db.prepare('SELECT slug, episode, at FROM seen').all().map((r) => ({ slug: String(r.slug), episode: String(r.episode), at: Number(r.at) }))
  }
  // The site knows when an episode was really watched, the day it came here says nothing.
  date(slug: string, episode: string, at: number) {
    this.db.prepare('UPDATE seen SET at=? WHERE slug=? AND episode=? AND at>?').run(at, slug, episode, at)
  }
  // Manga lives apart from anime, so neither spoils the numbers of the other.
  comics(): ShelfComic[] {
    return this.db.prepare("SELECT v FROM kv WHERE k LIKE 'comic/%'").all().map((r) => JSON.parse(String(r.v)) as ShelfComic).sort((a, b) => b.at - a.at)
  }
  comic(comic: Comic, act: ComicAct) {
    const key = 'comic/' + comic.key, row = updateComic(comic, act, this.get<ShelfComic>(key)?.value)
    if (row) this.set(key, row)
    else this.drop(key)
    return this.comics()
  }
  drop(key: string) {
    this.db.prepare('DELETE FROM kv WHERE k=?').run(key)
  }
  set(key: string, value: unknown) {
    this.db
      .prepare('INSERT OR REPLACE INTO kv VALUES (?,?,?)')
      .run(key, JSON.stringify(value), Date.now())
  }
  get<T>(key: string) {
    const row = this.db.prepare('SELECT * FROM kv WHERE k=?').get(key)
    if (row) return { value: JSON.parse(String(row.v)) as T, stamp: Number(row.stamp) }
  }
  config() {
    const saved = this.get<Partial<Config>>('options')?.value
    // 0.1.0 wrote strict=true even on first launch. Reset that default exactly once.
    const options = normalizeConfig({ ...defaults, ...saved, strict: saved?.version === 2 && saved.strict === true })
    if (saved && saved.version !== 2) this.set('options', options)
    return options
  }
  entries(): Entry[] {
    return this.db
      .prepare('SELECT * FROM shelf WHERE favorite=1 OR progress IS NOT NULL ORDER BY touched DESC')
      .all()
      .map((row) => ({
        card: JSON.parse(String(row.card)),
        favorite: !!row.favorite,
        progress: row.progress ? JSON.parse(String(row.progress)) : undefined,
      }))
  }
  toggle(card: Card) {
    this.db
      .prepare(
        'INSERT INTO shelf(slug,card,favorite,touched) VALUES(?,?,1,?) ON CONFLICT(slug) DO UPDATE SET favorite=1-favorite',
      )
      .run(card.slug, JSON.stringify(card), Date.now())
    return this.entries()
  }
  watch(card: Card, progress: Progress) {
    this.db
      .prepare(
        'INSERT INTO shelf(slug,card,progress,touched) VALUES(?,?,?,?) ON CONFLICT(slug) DO UPDATE SET progress=excluded.progress,touched=excluded.touched,card=excluded.card',
      )
      .run(card.slug, JSON.stringify(card), JSON.stringify(progress), progress.at)
    this.drop('forgot/' + card.slug)
  }
  forget(slug: string) {
    this.drop('choice/' + slug)
    this.set('forgot/' + slug, 1)
    this.db.prepare('UPDATE shelf SET progress=NULL WHERE slug=?').run(slug)
    this.db.exec('DELETE FROM shelf WHERE progress IS NULL AND favorite=0')
    return this.entries()
  }
}
