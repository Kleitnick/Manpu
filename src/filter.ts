import { FiltersEngine, Request } from '@ghostery/adblocker'
import { embedUrl } from './video.ts'
import { sites } from './model.ts'
import type { Config } from './model.ts'
export const isYummy = (h: string) => h === 'yummyplayer.me'
export const captcha = (h: string) =>
  h === 'hcaptcha.com' || h.endsWith('.hcaptcha.com') || h === 'challenges.cloudflare.com'
// The CVH page on the site embeds its own video frame. No other nested host is allowed.
export const nestedHosts: Record<string, string> = { 'ru.yummyani.me': 'player.cdnvideohub.com' }
export const allowedPage = (url: string) => {
  try {
    const u = new URL(url)
    return (
      u.protocol === 'https:' &&
      sites.includes(u.host) &&
      !u.username &&
      !u.password &&
      /^\/(catalog\/item\/[\w-]+\/?|search\/?)$/.test(u.pathname)
    )
  } catch {
    return false
  }
}
export function engineFrom(list: string) {
  return FiltersEngine.parse(list, {
    loadCosmeticFilters: false,
    loadNetworkFilters: true,
    loadExtendedSelectors: false,
  })
}
export function cancelRequest(
  engine: FiltersEngine,
  cfg: Config,
  approvedHost: string | undefined,
  url: string,
  type: Electron.OnBeforeRequestListenerDetails['resourceType'],
  sourceUrl: string,
) {
  if (type === 'subFrame') {
    const target = embedUrl(url)
    if (!target) return true
    if (captcha(target.host)) return false
    if (!approvedHost || (cfg.strict && !isYummy(target.host))) return true
    if (target.host !== approvedHost && target.host !== nestedHosts[approvedHost]) return true
  }
  if (!url.startsWith('http:') && !url.startsWith('https:') && !url.startsWith('wss:')) return false
  // ya.ru. with a dot at the end is the same ya.ru. Players write it so to slip past the filters.
  url = url.replace(/^(https?:\/\/[^/?#:]+)\.(?=[/?#:]|$)/, '$1')
  const host = new URL(url).hostname
  if (type === 'mainFrame') return false
  if (captcha(host)) return false
  if (
    /(^|\.)(doubleclick\.net|googlesyndication\.com|adservice\.google\.com|mc\.yandex\.(ru|com)|an\.yandex\.ru|googletagmanager\.com)$/.test(
      host,
    )
  )
    return true
  return engine.match(Request.fromRawDetails({ url, type, sourceUrl })).match
}
