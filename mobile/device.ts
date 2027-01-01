// Tells where the page is open. On iPhone and iPad the program lives only as an icon on the Home Screen.
export type Place = 'app' | 'install'
export type Device = { place: Place; pad: boolean; ios: 18 | 26 | 27; browser: 'safari' | 'other' | 'inside' }
export function readDevice(n: { userAgent: string; platform?: string; maxTouchPoints?: number }, standalone: boolean): Device {
  const ua = n.userAgent
  // An iPad calls itself a Mac, only its touch screen gives it away.
  const pad = /iPad/.test(ua) || (/Macintosh/.test(ua) && (n.maxTouchPoints ?? 0) > 1), apple = pad || /iPhone|iPod/.test(ua)
  // Since version 26 the number of the system in this line is frozen, the number of Safari is the true one.
  const v = Number(ua.match(/Version\/(\d+)/)?.[1] ?? ua.match(/OS (\d+)_/)?.[1] ?? 0), other = /CriOS|FxiOS|EdgiOS|OPiOS|OPT\/|YaBrowser|DuckDuckGo|Brave/.test(ua)
  // Messengers open links in a window of their own, which cannot add anything to the Home Screen.
  const inside = !other && (!/Safari\//.test(ua) || /Telegram|Instagram|FBAN|FBAV|VKAndroidApp|VKClient|TikTok|musical_ly|Line\//i.test(ua))
  return { place: apple && !standalone ? 'install' : 'app', pad, ios: v >= 27 ? 27 : v >= 26 ? 26 : 18, browser: inside ? 'inside' : other ? 'other' : 'safari' }
}
// What a person has collected in the browser. The icon on the Home Screen has a memory of its own, so the shelf goes there by hand.
const ours = (key: string) => key.startsWith('manpu/') || ['prefs', 'taste-off', 'tied'].includes(key)
type Box = Pick<Storage, 'getItem' | 'setItem'> & { readonly length: number; key(i: number): string | null }
export function packShelf(box: Box) {
  const all: Record<string, string> = {}
  for (let i = 0; i < box.length; i++) { const k = box.key(i)!; if (ours(k)) all[k] = box.getItem(k)! }
  const some = [all['manpu/entries'], all['manpu/comics'], all['manpu/marks']].some((v) => v && v !== '[]')
  return some ? 'МАНПУ1' + JSON.stringify(all) : ''
}
export function openShelf(text: string, box: Box) {
  const at = text.indexOf('МАНПУ1{')
  if (at < 0) return false
  try {
    const all = JSON.parse(text.slice(at + 6)) as Record<string, unknown>
    const list = Object.entries(all).filter((e): e is [string, string] => ours(e[0]) && typeof e[1] === 'string')
    // Everything must be readable before anything is written.
    for (const [, v] of list) JSON.parse(v)
    for (const [k, v] of list) box.setItem(k, v)
    return list.length > 0
  } catch { return false }
}
