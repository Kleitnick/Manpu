import { obj, positiveId, stringValue, numberValue } from './values.ts'
import { parseHTML } from 'linkedom'
import { isOld, slugOK, type Card, type Detail, type Section } from './model.ts'
export const clean = (s?: string | null) => s?.replace(/\s+/g, ' ').trim() || ''
export function imageUrl(src: string) {
  try {
    const u = new URL(src, 'https://static.yani.tv')
    if (
      u.protocol === 'https:' &&
      u.host === 'static.yani.tv' && !u.username && !u.password &&
      /^\/posters\/[\w/-]+\.(avif|webp|jpg|jpeg|png)$/i.test(u.pathname)
    )
      return u.origin + u.pathname
  } catch {}
  return ''
}
export function listPath(section: Section, page: number, host: string) {
  const suffix = page > 1 ? '?page=' + page : ''
  if (section === 'movies') return '/catalog/top?sort=films'
  if (section === 'top') return '/catalog/top'
  if (section === 'ongoing') return '/catalog/ongoing' + suffix
  if (section === 'latest') return (isOld(host) ? '/catalog' : '/catalog/media') + suffix
  throw Error('Нет раздела')
}
export function parseCards(html: string): Card[] {
  const { document: d } = parseHTML(html)
  const items = new Map<string, Card>()
  for (const node of d.querySelectorAll('.anime-column,.virtuoso-grid-item')) {
    const link = node.querySelector('a[href^="/catalog/item/"]')
    const slug = link?.getAttribute('href')?.split('/')[3]
    if (!slugOK(slug) || items.has(slug)) continue
    const title = clean(
      node.querySelector('.anime-title')?.textContent ||
        link?.getAttribute('aria-label') ||
        node.querySelector('.rating-info')?.getAttribute('title'),
    )
    const image = imageUrl(node.querySelector('img')?.getAttribute('src') || '')
    const rating =
      clean(node.querySelector('.main-rating, [data-value]')?.textContent).match(
        /^\d+(?:[.,]\d+)?/,
      )?.[0] || ''
    const id =
      Number(
        node.getAttribute('data-anime-id') || node.querySelector('[data-id]')?.getAttribute('data-id'),
      ) || undefined
    if (title) items.set(slug, { title, image, rating, slug, id })
  }
  return [...items.values()]
}
export function parseDetail(html: string, slug: string): Detail {
  const { document: d } = parseHTML(html)
  const title = clean(d.querySelector('h1')?.textContent)
  const image = imageUrl(
    d.querySelector('.poster-block img,img[src*="/posters/"]')?.getAttribute('src') || '',
  )
  if (!title || !d.querySelector('.anime-content-page,meta[property="og:description"]'))
    throw Error('Не найдена карточка')
  const rows = [...d.querySelectorAll('.content-main-info>li')]
  const row = (label: string) => rows.find((l) => clean(l.textContent).startsWith(label))
  const value = (label: string) => clean(row(label)?.textContent).split(':').slice(1).join(':').trim()
  const genres = [...(row('Жанры')?.querySelectorAll('li') || [])]
    .map((e) => clean(e.textContent))
    .filter(Boolean)
  const description =
    [...d.querySelectorAll('p[itemprop=description]')]
      .map((e) => clean(e.textContent))
      .filter(Boolean)
      .join('\n\n') || clean(d.querySelector('meta[property="og:description"]')?.getAttribute('content'))
  const rating = d.querySelector('meta[itemprop=ratingValue]')?.getAttribute('content') || ''
  const id = Number(d.querySelector('[itemprop=aggregateRating]')?.getAttribute('data-id')) || undefined
  return {
    slug,
    title,
    image,
    id,
    rating,
    genres,
    description,
    kind: value('Тип'),
    year: value('Год выхода').match(/\d{4}/)?.[0],
    episodes: value('Количество серий'),
    alt: clean(d.querySelector('.alt-names-list li')?.textContent),
  }
}
export function apiCard(raw: unknown): Card | undefined {
  const item = obj(raw), poster = obj(item.poster)
  const title = stringValue(item.title), id = positiveId(item.anime_id)
  if (!slugOK(item.anime_url) || !title || !id) return
  const rating = numberValue(obj(item.rating).average) || numberValue(item.rating)
  const year = positiveId(item.year), kind = stringValue(obj(item.type).name)
  return {
    slug: item.anime_url, title, id, ...(year ? { year: String(year) } : {}), ...(kind ? { kind } : {}),
    rating: rating > 0 && rating <= 10 ? String(Math.round(rating * 100) / 100) : '',
    image: [poster.huge,poster.big,poster.fullsize,poster.full].map(v=>imageUrl(stringValue(v))).find(Boolean) || '',
  }
}
export function screenshotUrl(src: unknown) {
  try {
    const u = new URL(stringValue(src))
    if (u.protocol === 'https:' && u.host==='z.tut-video.net' && !u.username && !u.password &&
      /^\/data\/\d+\/\d+(?:\.\d+)?\/frames\/[\w-]+\/[\w-]+\.(?:avif|webp|jpe?g|png)$/i.test(u.pathname))
      return u.origin + u.pathname
  } catch {}
  return ''
}
