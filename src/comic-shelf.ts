import type { Comic, ComicAct, ShelfComic } from './model.ts'

export function updateComic(comic: Comic, act: ComicAct, old?: ShelfComic) {
    const row: ShelfComic = { favorite: false, read: [], at: Date.now(), ...old, comic: { ...old?.comic, ...comic } }
    if (act.do === 'favorite') { row.favorite = !row.favorite; if (!old) row.at = Date.now() }
    else if (act.do === 'page') { row.now = act.now; row.at = Date.now(); if (act.now.page >= act.now.pages - 1) row.when = { [act.now.number || act.now.chapter]: Date.now(), ...row.when }, row.read = [...new Set([...row.read, act.now.number || act.now.chapter])] }
    else if (act.do === 'read') { const set = new Set(row.read); for (const c of act.chapters) act.on ? set.add(c) : set.delete(c); row.read = [...set] }
    else row.now = undefined
    return row.favorite || row.now || row.read.length ? row : undefined
}
