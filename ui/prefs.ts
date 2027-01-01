// Looks of the app. They belong to this computer and never leave it.
export const menuNames = { home: 'Главная', news: 'Новости', schedule: 'Программа', catalog: 'Каталог', manga: 'Манга', omikuji: 'Омикудзи', shelf: 'Полка', friends: 'Друзья' }
export const blockNames = { front: 'Большой кадр и лента серий', resume: 'Продолжить', taste: 'На ваш вкус', popular: 'Сейчас смотрят', news: 'Новости', today: 'Сегодня выйдут', reviews: 'Говорят зрители', films: 'Фильмы на вечер', manga: 'Новые главы манги' }
export type MenuKey = keyof typeof menuNames
export type BlockKey = keyof typeof blockNames
export type Item<K> = { key: K; on: boolean }
export type Prefs = { look: 7; motion: boolean; place: 'top' | 'left'; menu: Item<MenuKey>[]; blocks: Item<BlockKey>[] }

function list<K extends string>(names: Record<K, string>, raw: unknown): Item<K>[] {
  const known = Object.keys(names) as K[], out: Item<K>[] = []
  if (Array.isArray(raw)) for (const r of raw) if (known.includes(r?.key) && !out.some((o) => o.key === r.key)) out.push({ key: r.key, on: r.on !== false })
  // A new section takes its own place and does not go to the end of a saved list.
  known.forEach((key, i) => { if (!out.some((o) => o.key === key)) out.splice(i ? out.findIndex((o) => o.key === known[i - 1]) + 1 : 0, 0, { key, on: true }) })
  return out
}
export function normalizePrefs(raw: any): Prefs {
  const menu = list(menuNames, raw?.menu)
  // Earlier versions saved their own defaults on every start, so they do not count as a choice of the user.
  const place = raw?.look === 7 && raw.place === 'left' ? 'left' : 'top'
  // Without the main page there would be no way back from other screens.
  return { look: 7, motion: raw?.motion !== false, place, menu: menu.map((m) => (m.key === 'home' ? { ...m, on: true } : m)), blocks: list(blockNames, raw?.blocks) }
}
export function loadPrefs(): Prefs {
  try {
    return normalizePrefs(JSON.parse(localStorage.getItem('prefs') || '{}'))
  } catch {
    return normalizePrefs({})
  }
}
export function applyPrefs(p: Prefs) {
  document.documentElement.classList.toggle('still', !p.motion)
  try {
    localStorage.setItem('prefs', JSON.stringify(p))
  } catch {}
}
