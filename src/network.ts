import { type Session, type WebContents } from 'electron'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { FiltersEngine } from '@ghostery/adblocker'
import { allowedPage, cancelRequest } from './filter.ts'
import { parseCards, parseDetail, listPath, screenshotUrl, imageUrl } from './catalog.ts'
import {
  sites,
  slugOK,
  linkSlug,
  proxy,
  type Card,
  type Config,
  type Catalog,
  type Detail,
  type Check,
  type Section, type Filters,
} from './model.ts'
import { Library } from './store.ts'
import { pictureUrl } from './community.ts'
import { parseFeed, parseSchedule, parseDetailApi, parseGenres, catalogPath, parseCatalog } from './api.ts'
import { parseNear } from './taste.ts'
import { Manga } from './manga.ts'
import { parseVideos } from './video.ts'
import { Requests, hour, minute } from './http.ts'
export { sleep } from './http.ts'
export const schemes = ['poster','frame','pic','manga'].map(scheme=>({scheme, privileges:{ standard:true, secure:true, supportFetchAPI:true, corsEnabled:true }}))
export const secure = {
  sandbox: true,
  contextIsolation: true,
  nodeIntegration: false,
  webSecurity: true,
  allowRunningInsecureContent: false,
  backgroundThrottling: false,
}
export function restrict(w: WebContents) {
  w.setWindowOpenHandler(() => ({ action: 'deny' }))
  w.on('will-navigate', (e, url) => {
    if (!allowedPage(url)) e.preventDefault()
  })
  w.on('will-redirect', (e, url, _i, main) => {
    if (main && !allowedPage(url)) e.preventDefault()
  })
  w.on('will-attach-webview', (e) => e.preventDefault())
}
export class Network {
  config: Config
  requests: Requests
  // Pictures have their own queue, so a wall of covers never holds back text and video lists.
  pictures: Requests
  faces: Requests
  // News sites can be slow. Their queue must not hold back the catalogue and players.
  talk: Requests
  manga: Manga
  remote = new Map<number, { blocked: number; provider?: string; error?: string; refused?: string }>()
  last = ''
  recentError = ''
  constructor(
    public ses: Session,
    public store: Library,
  ) {
    this.config = store.config()
    this.requests = new Requests((url,init)=>ses.fetch(String(url),init),store)
    this.pictures = new Requests((url,init)=>ses.fetch(String(url),init),store,undefined,10)
    // Faces are tiny and wait for nobody, big covers must not hold them back.
    this.faces = new Requests((url,init)=>ses.fetch(String(url),init),store,undefined,6)
    this.talk = new Requests((url,init)=>ses.fetch(String(url),init),store)
    this.manga = new Manga(new Requests((url,init)=>ses.fetch(String(url),init),store), new Requests((url,init)=>ses.fetch(String(url),init),store), store)
    const engine = FiltersEngine.deserialize(
      new Uint8Array(readFileSync(join(__dirname, 'filters.bin'))),
    )
    ses.setPermissionRequestHandler((_w, p, cb) => cb(p === 'fullscreen'))
    ses.setPermissionCheckHandler((_w, p) => p === 'fullscreen')
    ses.on('will-download', (e) => e.preventDefault())
    ses.webRequest.onBeforeRequest((d, cb) => {
      const state = this.remote.get(d.webContentsId || -1)
      if (!state) return cb({})
      if (d.resourceType === 'mainFrame') return cb({ cancel: !allowedPage(d.url) })
      const cancel = cancelRequest(
        engine,
        this.config,
        state.provider,
        d.url,
        d.resourceType,
        d.referrer || 'https://old.yummyani.me/',
      )
      if (cancel) {
        state.blocked++
        if(d.resourceType==='subFrame' && state.provider===new URL(d.url).hostname)state.refused='Фильтр отклонил страницу плеера'
      }
      cb({ cancel })
    })
    ses.webRequest.onCompleted(d=>{
      const state=this.remote.get(d.webContentsId || -1)
      if(state && d.resourceType==='subFrame' && state.provider===new URL(d.url).hostname && d.statusCode>=400){
        if(d.statusCode>=500 || d.statusCode===429)state.error='HTTP '+d.statusCode
        else state.refused='HTTP '+d.statusCode
      }
    })
    ses.webRequest.onErrorOccurred((d) => {
      if (
        !this.remote.has(d.webContentsId || -1) ||
        ['net::ERR_ABORTED', 'net::ERR_BLOCKED_BY_CLIENT'].includes(d.error)
      )
        return
      const state=this.remote.get(d.webContentsId || -1)!
      if (d.resourceType==='subFrame' && state.provider===new URL(d.url).hostname)
        state.error=d.error.replace('net::','')
      if (['media','xhr'].includes(d.resourceType))this.recentError=d.error.replace('net::','')
    })
    ses.webRequest.onBeforeSendHeaders((d, cb) => {
      d.requestHeaders['Accept-Language'] = 'ru-RU,ru;q=0.9,en;q=0.5'
      cb({ requestHeaders: d.requestHeaders })
    })
    ses.protocol.handle('manga', (req) => {
      const [, chapter, n] = new URL(req.url).pathname.split('/')
      return this.manga.page(chapter, Number(n))
    })
    for(const {scheme} of schemes) if(scheme!=='manga') ses.protocol.handle(scheme, async (req) => {
      const remote = req.url.replace(/^(poster|frame|pic):/, 'https:')
      const url = scheme==='poster' ? imageUrl(remote) : scheme==='pic' ? pictureUrl(remote) : screenshotUrl(remote)
      if (!url) return new Response(null, { status: 404 })
      const variants = scheme!=='poster' ? [url] : [
        // Cards take the small file, only the big scene needs the large one.
        ...(req.url.endsWith('?l') ? [url.replace(/\/[^/]+\/(\d+)\.\w+$/, '/huge/$1.avif')] : []),
        url.replace(/\/[^/]+\/(\d+)\.\w+$/, '/big/$1.webp'),
        url,
      ]
      for (const src of new Set(variants)) {
        try {
          return await (new URL(src).pathname.startsWith('/users/') ? this.faces : this.pictures).request(src,{cache:'force-cache',...(src.startsWith('https://uploads.mangadex.org/')?{headers:{'User-Agent':'manpu-desktop'}}:{})},async r=>{
            const type = (r.headers.get('content-type') || '').split(';')[0]
            if(!/^image\/(?:avif|webp|jpeg|png|gif)$/i.test(type)){
              await r.body?.cancel()
              throw Error('Неверный формат изображения')
            }
            return new Response(await r.arrayBuffer(),{headers:{'Content-Type':type, 'X-Content-Type-Options':'nosniff', 'Access-Control-Allow-Origin':'*'}})
          })
        } catch {}
      }
      return new Response(null, { status: 404 })
    })
  }
  async set(c: Config) {
    await this.ses.setProxy(proxy(c))
    await this.ses.closeAllConnections()
    this.config = c
    this.last = ''
    this.recentError = ''
    this.store.set('options', c)
    return c
  }
  track(w: WebContents) {
    const id = w.id
    restrict(w)
    this.remote.set(id, { blocked: 0 })
    w.once('destroyed', () => this.remote.delete(id))
  }
  hosts() {
    return this.last ? [this.last, ...sites.filter((h) => h !== this.last)] : sites
  }
  async html(host: string, path: string, timeout = 8000) {
    const raw = await this.requests.request('https://'+host+path,{},r=>r.text(),timeout)
    if (!/YummyAnime/i.test(raw) || /Just a moment\.\.\./.test(raw.slice(0, 800)))
      throw Error('Проверка доступа')
    return raw
  }
  async site<T>(fn: (host: string) => Promise<T>) {
    let last = ''
    for (const host of this.hosts()) {
      try {
        const result = await fn(host)
        this.last = host
        return { result, host }
      } catch (e) {
        last = String(e)
      }
    }
    throw Error(
      'Сайт не ответил. Проверьте подключение или выберите прокси. ' +
        (last.match(/ERR_[A-Z_]+|HTTP \d+/)?.[0] || ''),
    )
  }
  feed(fresh=false) { return this.requests.api('/feed',this.config.token,parseFeed,fresh?40_000:10*minute) }
  schedule() { return this.requests.api('/anime/schedule',this.config.token,parseSchedule,10*minute) }
  genres() { return this.requests.api('/anime/genres',this.config.token,parseGenres,24*hour) }
  catalog(filters:Filters) {
    return this.requests.api(catalogPath(filters),this.config.token,data=>parseCatalog(data,filters.limit??20))
  }
  near(id:number,people:boolean) { return this.requests.api('/anime/'+id+'/recommendations?limit=24&from_ai='+!people,this.config.token,parseNear,3*24*hour) }
  byShikimori(ids:number[]) { return this.requests.api('/anime?limit=50&'+ids.slice(0,50).map(i=>'shikimori_ids='+i).join('&'),this.config.token,parseNear,7*24*hour) }
  async random(filters:Filters) {
    const result=await this.catalog({...filters,sort:'random',limit:1,offset:0})
    return result.items[0]??null
  }
  async videos(slug:string){
    const detail=await this.detail(slug)
    if(!detail.id || !Number.isSafeInteger(detail.id))throw Error('Не удалось определить номер тайтла.')
    return this.requests.api('/anime/'+detail.id+'/videos',this.config.token,parseVideos,hour,6000)
  }
  async list(section: Section, q: string, page: number): Promise<Catalog> {
    const key = JSON.stringify([section, q, page])
    const old = this.store.get<Catalog>(key)
    const slug = section==='search' ? linkSlug(q) : undefined
    if(slug) return {items:[await this.detail(slug)],host:'api.yani.tv',more:false}
    try {
      let data:Catalog
      try {
        const filters:Record<Exclude<Section,'search'>,Filters>={
          top:{types:['tv'],sort:'top',sortForward:true},
          movies:{types:['movie'],sort:'top',sortForward:true},
          latest:{sort:'id',sortForward:false},
          ongoing:{status:['ongoing'],sort:'top',sortForward:true},
        }
        data=section==='search' ?
          await this.requests.api('/search?'+new URLSearchParams({q,limit:'30',offset:String((page-1)*30)}),this.config.token,d=>parseCatalog(d,30)) :
          await this.catalog({...filters[section],limit:50,offset:(page-1)*50})
      } catch {
        data=await this.site(async host=>{
          const path=section==='search'?'/search?word='+encodeURIComponent(q):listPath(section,page,host)
          const items=parseCards(await this.html(host,path))
          if(!items.length) throw Error('Нет результатов на странице')
          return {items,host,more:['latest','ongoing'].includes(section)&&items.length>=24}
        }).then(x=>x.result)
      }
      this.store.set(key, data)
      return data
    } catch (error) {
      if (old) return { ...old.value, cached: old.stamp }
      if (section === 'search') {
        const items = new Map<string, Card>()
        for (const row of this.store.db
          .prepare("SELECT v FROM kv WHERE k LIKE '[%' ORDER BY stamp DESC LIMIT 50")
          .all()) {
          const list = JSON.parse(String(row.v)) as Catalog
          for (const c of list.items)
            if (c.title.toLowerCase().includes(q.toLowerCase())) items.set(c.slug, c)
        }
        if (items.size) return { items: [...items.values()], host: 'Локальный поиск', more: false }
      }
      throw error
    }
  }
  async detail(slug: string): Promise<Detail> {
    if (!slugOK(slug)) throw Error('Неверная ссылка')
    const key = 'detail/' + slug,
      old = this.store.get<Detail>(key)
    try{
      return await this.requests.api('/anime/'+slug,this.config.token,parseDetailApi,hour)
    }catch{
      if(old && Date.now()-old.stamp<hour) return old.value
      try{
        const {result}=await this.site(async host=>parseDetail(await this.html(host,'/catalog/item/'+slug),slug))
        this.store.set(key,result)
        return result
      }catch(error){
        if(old)return old.value
        throw error
      }
    }
  }
  async check(): Promise<Check[]> {
    const probes: [string, () => Promise<unknown>][] = [
      ...sites.map(
        (h) =>
          [
            h,
            () =>
              this.html(h, '/catalog/top', 6000).then((raw) => {
                if (!parseCards(raw).length) throw Error('Проверка доступа')
              }),
          ] as [string, () => Promise<void>],
      ),
      ['Плеер Yummy', () => this.htmlCheck('https://yummyplayer.me/')],
      ['Обложки', () => this.htmlCheck('https://static.yani.tv/posters/big/1636691037.webp')],
      [
        'API',
        () =>
          this.catalog({limit:1}),
      ],
    ]
    return Promise.all(
      probes.map(async ([name, probe]) => {
        const start = Date.now()
        try {
          await probe()
          return { name, ok: true, info: Date.now() - start + ' мс' }
        } catch (e) {
          return {
            name,
            ok: false,
            info: String(e).match(/HTTP \d+|ERR_[A-Z_]+|API \d+|Проверка доступа/)?.[0] || 'Нет ответа',
          }
        }
      }),
    )
  }
  async htmlCheck(url: string) {
    await this.requests.request(url,{},res=>res.arrayBuffer(),7000)
  }
}
