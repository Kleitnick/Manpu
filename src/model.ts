export type Section = 'top' | 'movies' | 'ongoing' | 'latest' | 'search'
export type Card = { slug: string; title: string; image: string; rating: string; id?: number; year?: string; kind?: string }
export type Episodes = { count: number; aired: number; nextDate: number; prevDate: number }
export type ScheduleItem = Card & { episodes: Episodes }
export type Screenshot = { id: number; episode: string; time: number; small: string; full: string }
export type Related = Card & { index: number; note: string; year?: string; kind?: string }
export type Genre = { id: number; title: string; alias: string; groupId: number }
export type Feed = {
  newVideos: (Card & { episode: string; voice: string; player: string; date: number; videoId: number })[]
  topCarousel: { items: Card[]; year: number; season: number }
  announcements: Card[]
}
export type Filters = {
  q?: string
  genres?: number[]
  excludeGenres?: number[]
  studioIds?: number[]
  directorIds?: number[]
  minAge?: number[]
  types?: ('tv' | 'movie' | 'shortfilm' | 'ova' | 'special' | 'shorttv' | 'ona')[]
  status?: ('released' | 'ongoing' | 'announcement')[]
  season?: ('winter' | 'spring' | 'summer' | 'autumn')[]
  translates?: ('dubbing' | 'multivoice' | 'single' | 'duet' | 'subtitles')[]
  fromYear?: number
  toYear?: number
  minRating?: number
  maxRating?: number
  epFrom?: number
  epTo?: number
  sort?: 'title' | 'year' | 'rating' | 'rating_counters' | 'views' | 'top' | 'random' | 'id'
  sortForward?: boolean
  limit?: number
  offset?: number
}
export type Detail = Card & {
  description?: string
  // Seconds in one episode
  length?: number
  year?: string
  genres?: string[]
  episodes?: string
  kind?: string
  alt?: string
  ratings?: Record<string, number>
  studios?: string[]
  episodeInfo?: Episodes
  blockedIn?: string[]
  screenshots?: Screenshot[]
  viewingOrder?: Related[]
  status?: string
  shikimori?: number
}
export type SkipKind = 'opening' | 'ending'
export type Skip = { time: number; length: number }
export type Episode = {
  videoId: number
  number: string
  host: string
  known: boolean
  duration: number
  skips: Partial<Record<SkipKind, Skip>>
}
export type VoiceKind = 'voice' | 'dub' | 'subtitles'
export type VideoMatrix = {
  key: string
  name: string
  kind: VoiceKind
  players: { id: number; name: string; episodes: Episode[] }[]
}[]
export type Choice = { episode: string; voiceKey: string; player: string }
export type Progress = { episode: string; voice: string; voiceKey?: string; player?: string; position: number; at: number }
export type Command = 'next' | 'prev' | 'full' | 'back' | 'pause' | 'skip' | 'cancelNext' | 'mini'
export type Entry = { card: Card; favorite: boolean; progress?: Progress }
// Episodes that were watched, by the page name of the title.
export type Seen = Record<string, { episodes: string[]; total: number }>
export type Config = {
  mode: 'system' | 'direct' | 'http' | 'socks5'
  address: string
  strict: boolean
  token: string
  playerOrder: string[]
  autoSkip: boolean
  autoNext: boolean
  presence: boolean
  // How much the graphics card improves the picture, and whether Kodik and Alloha wear our buttons.
  picture: 'off' | 'auto' | 'light' | 'strong'
  skin: boolean
  version: 2
}
export const providers = ['Yummy', 'Kodik', 'Alloha', 'CVH']
export const defaults: Config = {
  mode: 'system', address: '', strict: false, token: '', playerOrder: [...providers],
  autoSkip: false, autoNext: true, presence: false, picture: 'auto', skin: true, version: 2,
}
export const sites = ['old.yummyani.me', 'old.yummy-ani.me', 'ru.yummyani.me', 'new.yummy-ani.me']
export const isOld = (h: string) => h.startsWith('old.')
export const slugOK = (s: unknown): s is string =>
  typeof s === 'string' && /^[a-z0-9][a-z0-9_-]{0,255}$/i.test(s)
export function linkSlug(text: string) {
  try {
    const u = new URL(text)
    if (
      u.protocol !== 'https:' ||
      ![...sites, 'yummyani.me', 'yummy-ani.me'].includes(u.host) ||
      u.username ||
      u.password
    )
      return
    const slug = u.pathname.match(/^\/catalog\/item\/([^/]+)\/?$/)?.[1]
    if (slugOK(slug)) return slug
  } catch {}
}
export function normalizeConfig(c: Config): Config {
  if (!['system', 'direct', 'http', 'socks5'].includes(c.mode)) throw Error('Выберите режим сети.')
  const address = c.address.trim()
  if (['http', 'socks5'].includes(c.mode)) {
    const parts = address.match(/^([a-z0-9.-]+|\[[0-9a-f:]+\]):(\d{1,5})$/i)
    if (!parts || Number(parts[2]) < 1 || Number(parts[2]) > 65535)
      throw Error('Нужны адрес и порт, например 127.0.0.1:1080.')
    try {
      new URL('http://' + address)
    } catch {
      throw Error('Проверьте адрес прокси.')
    }
  }
  if (!/^[\x21-\x7e]{0,1024}$/.test(c.token.trim())) throw Error('Проверьте публичный токен приложения.')
  return {
    mode: c.mode,
    address,
    strict: c.strict === true,
    token: c.token.trim(),
    playerOrder: [...new Set([...(Array.isArray(c.playerOrder) ? c.playerOrder.filter(p => providers.includes(p)) : []), ...providers])],
    autoSkip: c.autoSkip === true,
    autoNext: c.autoNext !== false,
    presence: c.presence === true,
    picture: ['off', 'auto', 'light', 'strong'].includes(c.picture) ? c.picture : 'auto',
    skin: c.skin !== false,
    version: 2,
  }
}
export function proxy(c: Config) {
  if (c.mode === 'system' || c.mode === 'direct') return { mode: c.mode } as const
  return { mode: 'fixed_servers', proxyRules: c.mode + '://' + c.address } as const
}
export type Catalog = { items: Card[]; host: string; cached?: number; more: boolean }
export type Check = { name: string; ok: boolean; info: string }
export type Stream = {
  picture?: { on: boolean; level: Config['picture']; compare: boolean; ms: number; from: string; to: string; error: string }
  slug: string
  host: string
  player?: string
  origin?: string
  voiceKey?: string
  videoId?: number
  pendingHost?: string
  failures?: { player: string; reason: string }[]
  notice?: string
  skip?: SkipKind
  nextIn?: number
  mini?: boolean
  voice?: string
  episode?: string
  state: 'loading' | 'ready' | 'playing' | 'waiting' | 'confirm' | 'error' | 'empty'
  message?: string
  blocked: number
  position?: number
  duration?: number
  size?: number
}
export type Block = { t: 'p' | 'h' | 'q' | 'li' | 'img' | 'spoiler'; s: string }
export type NewsSource = 'yummy' | 'shikimori' | 'kg' | 'animag'
export type News = {
  id: string
  source: NewsSource
  title: string
  excerpt: string
  image: string
  date: number
  author: string
  link: string
  comments: number
  full: boolean
  category?: string
}
export type Article = News & { blocks: Block[]; titles: Card[] }
export type NewsPage = { items: News[]; failed: NewsSource[]; more: boolean }
export type Page<T> = { items: T[]; more: boolean }
export type Comment = {
  id: string
  source: 'yummy' | 'shikimori'
  userId?: number
  name: string
  avatar: string
  blocks: Block[]
  date: number
  likes: number
  dislikes: number
  replies: number
  vote?: Vote
  // What the comment was written about.
  anime?: Card
  article?: { id: string; title: string }
}
export type Vote = -1 | 0 | 1
export type Liked = { at: number; kind: 'comment' | 'review'; item: Comment | Review }
export type Review = Omit<Comment, 'replies'> & {
  score?: number
  opinion?: 'positive' | 'negative' | 'neutral'
  link: string
  anime?: Card
}
export type TalkKind = 'anime' | 'post' | 'user' | 'shiki-anime' | 'shiki-topic'
// mail opens the plain YummyID form. The others press the matching button on it.
export const signInWays = ['mail', 'vk', 'tg', 'discord', 'shiki', 'passkey', 'register', 'reset'] as const
export type SignInWay = (typeof signInWays)[number]
export type ListId = 0 | 1 | 2 | 3 | 5
export const listNames: Record<ListId, string> = { 0: 'Смотрю', 1: 'В планах', 2: 'Просмотрено', 3: 'Брошено', 5: 'Отложено' }
export type Person = {
  id: number
  nickname: string
  about: string
  avatar: string
  banner: string
  lastOnline: number
  registered: number
  counts: Record<string, number>
  daysOnline: number
  friends: number
  comments: number
  reviews: number
  posts: number
  watchedSeconds: number
}
export type Account = { person?: Person; unread?: number }
export type Notice = { id: number; title: string; text: string; date: number; viewed: boolean; slug?: string }
// Friends live on their own computers. There is no server between them.
export type Privacy = {
  on: boolean
  // Watching together needs a person: the YummyAnime account or a ghost without friends and traces.
  who?: 'account' | 'ghost'
  name: string
  avatar: string
  online: boolean
  now: boolean
  stats: boolean
  titles: boolean
  invites: boolean
  requests: boolean
  hidden: Card[]
}
export type SharedTitle = { card: Card; seen: number; total: number; at: number }
export type SharedStats = { episodes?: number; titles?: number; finished?: number; list?: SharedTitle[] }
export type Friend = {
  id: string
  name: string
  avatar: string
  rel: 'friend' | 'sent' | 'asks'
  link: boolean
  online: boolean
  open: boolean
  shy: boolean
  lastSeen: number
  now?: { card: Card; episode: string; room?: { size: number; max: number } }
  stats?: Omit<SharedStats, 'list'> & { listed: boolean; at: number }
}
export type Social = {
  state: 'off' | 'starting' | 'on' | 'error'
  error?: string
  // Nobody has entered yet, neither with the account nor as a ghost.
  gate: boolean
  code: string
  // Opens our room to whoever holds it. It lives as long as the room.
  invite: string
  entering: boolean
  privacy: Privacy
  friends: Friend[]
  invites: { from: string; name: string; avatar: string; room: string; card: Card; episode: string }[]
  knocks: { from: string; name: string; avatar: string }[]
  // Friends whom we called or asked and who have not answered yet.
  called: string[]
}
export type MemberState = 'loading' | 'ready' | 'late' | 'done' | 'away' | 'failed'
export type RoomView = {
  id: string
  mine: boolean
  max: number
  everyone: boolean
  free: boolean
  away: boolean
  paused: boolean
  waiting: string[]
  card: Card
  episode: string
  note?: { n: number; text: string }
  members: { id: number; name: string; avatar: string; state: MemberState; host: boolean; me: boolean }[]
}
export type SocialAct =
  | { do: 'privacy'; privacy: Privacy }
  | { do: 'enter'; who: 'account' | 'ghost' }
  // A friend code or an invitation to a room, whichever was pasted.
  | { do: 'code'; code: string }
  | { do: 'kick'; member: number }
  | { do: 'accept' | 'decline' | 'remove' | 'call' | 'knock' | 'letIn' | 'refuse' | 'join' | 'ignore'; id: string }
  | { do: 'shy'; id: string; on: boolean }
  | { do: 'leave' | 'return' }
  | { do: 'room'; max?: number; everyone?: boolean }
export type Watcher = { id: string; name: string; seen: number; total: number }
export type Comic = Card & { key: string; alt: string; status: string; shikimori?: number; genres: string[]; strip: boolean }
export type Chapter = { id: string; number: string; volume: string; title: string; pages: number; at: number; group: string }
export type ComicDetail = Comic & { description: string; authors: string[]; chapters: Chapter[] }
export type ComicNews = { comic: Comic; chapter: Chapter }
export type ComicFilters = { q?: string; genre?: string; kind?: string; sort?: 'popular' | 'rating' | 'fresh' | 'created'; offset?: number }
export type Reading = { chapter: string; number: string; page: number; pages: number; at: number }
export type ShelfComic = { comic: Comic; favorite: boolean; now?: Reading; read: string[]; when?: Record<string, number>; at: number }
export type ComicAct = { do: 'favorite' } | { do: 'page'; now: Reading } | { do: 'read'; chapters: string[]; on: boolean } | { do: 'forget' }
export type Recap = { month: string; sample: boolean; episodes: number; came: number; minutes: number; titles: { card: Card; episodes: number; minutes: number; done: boolean }[]; genres: { name: string; share: number }[]; days: number[]; bestDay?: { day: number; episodes: number }; part?: 'night' | 'morning' | 'day' | 'evening'; voice?: string; chapters: number; comic?: string }
export type PlaceKey = 'shikimori' | 'aniliberty'
export type Place = { key: PlaceKey; name: string; person?: { name: string; avatar: string; titles: number } }
export type TasteSeed = { card: Card; why: string; on: boolean }
export type Taste = { seeds: TasteSeed[]; items: { card: Card; because: string[] }[]; next: Card[]; genres?: string[] }
export interface API {
  places(): Promise<Place[]>
  recapMonths(): Promise<Record<string, number>>
  recap(month: string): Promise<Recap>
  savePicture(png: ArrayBuffer, name: string): Promise<boolean>
  placeEnter(key: PlaceKey, how: 'login' | 'register'): Promise<Place[]>
  placeLeave(key: PlaceKey): Promise<Place[]>
  taste(off: string[]): Promise<Taste>
  comics(f: ComicFilters): Promise<{ items: Comic[]; more: boolean }>
  comicCounts(ids: string[]): Promise<Record<string, number>>
  comicGenres(): Promise<string[]>
  comicNews(): Promise<ComicNews[]>
  comic(id: string): Promise<ComicDetail>
  comicOf(anime: number): Promise<Comic | null>
  comicPages(chapter: string): Promise<number>
  comicShelf(): Promise<ShelfComic[]>
  comicAct(comic: Comic, act: ComicAct): Promise<ShelfComic[]>
  backdrops(kind: 'anime' | 'manga', shikimori: number): Promise<string[]>
  social(): Promise<Social>
  socialAct(act: SocialAct): Promise<Social>
  copyCode(what: 'friend' | 'invite'): Promise<void>
  copyPicture(png: string): Promise<void>
  friendTitles(id: string): Promise<SharedTitle[]>
  watchers(slug: string): Promise<Watcher[]>
  onSocial(fn: (s: Social) => void): () => void
  onRoom(fn: (r: RoomView | undefined) => void): () => void
  onOpen(fn: (c: Card) => void): () => void
  onSay(fn: (text: string) => void): () => void
  onDoor(fn: () => void): () => void
  news(page?: number): Promise<NewsPage>
  article(id: string): Promise<Article>
  talk(kind: TalkKind, id: number, page?: number, best?: boolean): Promise<Page<Comment>>
  personReviews(id: number): Promise<Review[]>
  vote(kind: Liked['kind'], item: Comment | Review, vote: Vote): Promise<{ likes: number; dislikes: number }>
  liked(): Promise<Liked[]>
  seen(): Promise<Seen>
  markSeen(slug: string, episodes: string[], on: boolean, total?: number): Promise<Seen>
  latestReviews(): Promise<Review[]>
  reviews(source: 'yummy' | 'shikimori', id: number): Promise<Page<Review>>
  account(): Promise<Account>
  signIn(way: SignInWay): Promise<Account>
  logout(): Promise<Account>
  person(id: number): Promise<Person>
  personList(id: number, list: number): Promise<Card[]>
  listState(anime: number): Promise<ListId | null>
  setListState(anime: number, list: ListId | null): Promise<ListId | null>
  notices(): Promise<Notice[]>
  readNotices(): Promise<void>
  openLink(url: string): Promise<void>
  inset(top: number, right: number): Promise<void>
  init(): Promise<{ config: Config; entries: Entry[] }>
  list(section: Section, query: string, page: number): Promise<Catalog>
  detail(slug: string): Promise<Detail>
  feed(fresh?: boolean): Promise<Feed>
  schedule(): Promise<ScheduleItem[]>
  genres(): Promise<Genre[]>
  catalog(filters: Filters): Promise<Catalog>
  random(filters: Filters): Promise<Card | null>
  videos(slug: string): Promise<VideoMatrix>
  screenshots(slug: string): Promise<Screenshot[]>
  viewingOrder(slug: string): Promise<Related[]>
  favorite(card: Card): Promise<Entry[]>
  forget(slug: string): Promise<Entry[]>
  save(c: Config): Promise<Config>
  check(): Promise<Check[]>
  play(card: Card, mirror?: boolean, videoId?: number): Promise<void>
  selectVideo(videoId: number): Promise<void>
  confirmHost(host: string, allow: boolean): Promise<void>
  stop(): Promise<Entry[]>
  show(show: boolean): Promise<void>
  command(action: Command): Promise<void>
  onStatus(fn: (s: Stream) => void): () => void
  onBack(fn: () => void): () => void
  onSeen(fn: (s: Seen) => void): () => void
  onConfig(fn: (c: Config) => void): () => void
  picture(level: Config['picture'], compare?: boolean): Promise<void>
}
