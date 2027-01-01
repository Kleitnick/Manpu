import type { Detail, Episodes, Feed, Filters, Genre, ScheduleItem, Related, Catalog } from './model.ts'
import { apiCard, screenshotUrl } from './catalog.ts'
import { mapped, obj, positiveId, stringValue, numberValue } from './values.ts'
import { playerName } from './video.ts'

const list = (v:unknown): unknown[] => Array.isArray(v) ? v : []
const titles = (v:unknown) => list(v).map(i=>stringValue(obj(i).title)).filter(Boolean)
function episodes(value:unknown): Episodes {
  const row = obj(value)
  return {count:numberValue(row.count), aired:numberValue(row.aired),
    nextDate:numberValue(row.next_date), prevDate:numberValue(row.prev_date)}
}
export function parseDetailApi(raw:unknown):Detail {
  const card = apiCard(raw)
  if (!card) throw Error('Нет данных о тайтле.')
  const d = obj(raw), rating = obj(d.rating)
  const ratings:Record<string,number> = {}
  for(const key of ['average','kp_rating','imdb_rating','shikimori_rating','anidub_rating','myanimelist_rating','worldart_rating']) {
    const n=numberValue(rating[key])
    if (n>0 && n<=10) ratings[key]=n
  }
  const episodeInfo=episodes(d.episodes)
  const viewingOrder:Related[]=[]
  for(const item of list(d.viewing_order)){
    const c=apiCard(item), r=obj(item), data=obj(r.data)
    if(c) viewingOrder.push({...c,index:numberValue(data.index),note:stringValue(data.text),
      year:String(positiveId(r.year)||''),kind:stringValue(obj(r.type).name)})
  }
  return {
    ...card,ratings,episodeInfo,episodes:episodeInfo.count ? String(episodeInfo.count) : '',
    status:stringValue(obj(d.anime_status).title), shikimori:positiveId(obj(d.remote_ids).shikimori_id)||undefined, kind:stringValue(obj(d.type).name),
    year:String(positiveId(d.year)||''), alt:stringValue(list(d.other_titles)[0]),
    length:(episodeInfo.aired||episodeInfo.count)&&numberValue(d.duration)?Math.round(numberValue(d.duration)/(episodeInfo.aired||episodeInfo.count)):undefined,
    description:stringValue(d.description),studios:titles(d.studios), genres:titles(d.genres),
    blockedIn:list(d.blocked_in).map(stringValue).filter(v=>/^[A-Z]{2}$/.test(v)),
    viewingOrder:viewingOrder.sort((a,b)=>a.index-b.index),
    screenshots:list(d.random_screenshots).flatMap(item=>{
      const row=obj(item), sizes=obj(row.sizes), id=positiveId(row.id)
      const full=screenshotUrl(sizes.full),small=screenshotUrl(sizes.small)||full
      if (!id || !full) return []
      return [{id,episode:stringValue(row.episode),time:numberValue(row.time),
        full:full.replace('https:', 'frame:'),small:small.replace('https:', 'frame:')}]
    }),
  }
}
export function parseSchedule(input:unknown):ScheduleItem[]{
  return mapped(input,row=>{
    const card=apiCard(row), ep=obj(row).episodes
    if (card && typeof obj(ep).aired==='number') return {...card,episodes:episodes(ep)}
  })
}
export function parseGenres(input:unknown):Genre[]{
  return mapped(obj(input).genres,item=>{
    const row=obj(item),id=positiveId(row.value),title=stringValue(row.title)
    if(id&&title) return {id,title,alias:stringValue(row.href),groupId:numberValue(row.group_id)}
  })
}
export function parseFeed(input:unknown):Feed{
  const d=obj(input), top=obj(d.top_carousel)
  return {
    announcements:mapped(d.announcements,apiCard),
    topCarousel:{year:numberValue(top.year),season:numberValue(top.season),items:mapped(top.items,apiCard)},
    newVideos:mapped(d.new_videos,item=>{
      const row=obj(item),card=apiCard(row),videoId=positiveId(row.video_id)
      if(card&&videoId) return {...card,videoId,episode:stringValue(row.ep_title),voice:stringValue(row.dub_title),
        player:playerName(stringValue(row.player_title)),date:numberValue(row.date)}
    }),
  }
}
export function parseCatalog(raw:unknown,limit:number):Catalog {
  const items=mapped(raw,apiCard)
  return { items,more:items.length>=limit,host:'api.yani.tv' }
}

// GET /anime in https://api.yani.tv/swagger (OpenAPI form arrays, explode=true).
export function catalogPath(filters: Filters) {
  const params=new URLSearchParams()
  function invalid():never {throw Error('Проверьте фильтры каталога.')}
  const numeric=(key:string,value:unknown,min:number,max:number,integer=true)=>{
    if (value===undefined) return
    if(typeof value!=='number'|| !Number.isFinite(value)||value<min||value>max||(integer&&!Number.isInteger(value))) invalid()
    params.append(key,String(value))
  }
  const values=(key:string,items:unknown,allowed?:string[])=>{
    if(items===undefined)return
    if(!Array.isArray(items)||items.length>150)invalid()
    for(const v of items){
      if(allowed){
        if(!allowed.includes(v))invalid()
        params.append(key,v)
      } else numeric(key,v,1,key==='min_age'?5:100000000)
    }
  }
  if(filters.q!==undefined){
    if(typeof filters.q!=='string'||filters.q.length>400)invalid()
    params.set('q',filters.q.trim())
  }
  values('genres',filters.genres)
  values('exclude_genres',filters.excludeGenres)
  values('studio_ids',filters.studioIds)
  values('director_ids',filters.directorIds)
  values('min_age',filters.minAge)
  values('types',filters.types,['tv','movie','shortfilm','ova','special','shorttv','ona'])
  values('status',filters.status,['released','ongoing','announcement'])
  values('season',filters.season,['winter','spring','summer','autumn'])
  values('translates',filters.translates,['dubbing','multivoice','single','duet','subtitles'])
  numeric('from_year',filters.fromYear,1900,2100)
  numeric('to_year',filters.toYear,1900,2100)
  numeric('min_rating',filters.minRating,0,10,false)
  numeric('max_rating',filters.maxRating,0,10,false)
  numeric('ep_from',filters.epFrom,0,10000)
  numeric('ep_to',filters.epTo,0,10000)
  if(filters.sort!==undefined)values('sort',[filters.sort],['title','year','rating','rating_counters','views','top','random','id'])
  if(filters.sortForward!==undefined){
    if(typeof filters.sortForward!=='boolean')invalid()
    params.set('sort_forward',String(filters.sortForward))
  }
  numeric('limit',filters.limit??20,1,100)
  numeric('offset',filters.offset,0,100000000)
  return '/anime?'+params
}
