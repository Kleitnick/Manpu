import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Library } from '../src/store.ts'
import { defaults,normalizeConfig,providers } from '../src/model.ts'
import { screenshotUrl, imageUrl } from '../src/catalog.ts'
import { parseDetailApi, parseGenres, parseFeed, parseSchedule, catalogPath } from '../src/api.ts'
import { activeSkip,choices,embedUrl,episodeNumber,fallbackQueue,initialChoice,neighbor,parseVideos,translation } from '../src/video.ts'
import { Requests, hour } from '../src/http.ts'
import { Movement,smokeCases } from '../scripts/smoke-options.ts'
import { array,obj } from '../src/values.ts'

const fixture=(name:string)=>obj(JSON.parse(readFileSync('tests/fixtures/'+name+'.json','utf8'))).response
const rows=array(fixture('videos'))
const orig=obj(rows[0])
const data=parseVideos(rows)
const all=choices(data.matrix,defaults)
test('Videos preserve translation type, provider, metadata and private iframe addresses',()=>{
  const {matrix,embeds}=data
  assert.deepEqual(matrix.map(v=>v.kind),['voice','dub','subtitles'])
  assert.equal(matrix[0].name,'AniLibria')
  assert.deepEqual(matrix[0].players.map(p=>p.name),['Yummy','Alloha','Kodik','CVH'])
  assert.notEqual(translation('Озвучка СВ-Дубль').key,translation('Дубляж СВ-Дубль').key)
  assert.equal(translation('Субтитры').kind,'subtitles')
  assert.equal(all[0].video.duration,1725)
  assert.ok(all.every(v=>v.video.known))
  assert.equal(embeds[all[0].video.videoId],orig.iframe_url)
  assert.ok(!JSON.stringify(matrix).includes('https://'))
  assert.deepEqual(parseVideos([]).matrix,[])
  assert.throws(()=>parseVideos({}))
  assert.throws(()=>parseVideos([{data:null}]))
  assert.throws(()=>parseVideos([{...orig,iframe_url:'http://yummyplayer.me/a'}]))
})
test('Fractional episodes sort numerically and neighbors use the same voice across missing episodes',()=>{
  const more=['10','2','1.5','2.50','1,50'].map((number,i)=>({...obj(i===2?rows[2]:orig),video_id:10+i,number}))
  const vs=choices(parseVideos([...rows,...more]).matrix,defaults)
  const first=vs[0]
  assert.deepEqual(vs.filter(v=>v.voiceKey===first.voiceKey&&v.player==='Yummy').map(v=>v.episode),['1','1.5','2','2.5','10'])
  assert.equal(neighbor(vs,first,1)?.episode,'1.5')
  assert.equal(neighbor(vs,first,-1),undefined)
  const target=vs.find(v=>v.player==='Kodik'&&v.episode==='1.5')!
  assert.equal(neighbor(vs,target,1)?.player,'Yummy')
  assert.equal(episodeNumber('12,50'),'12.5')
  assert.equal(episodeNumber('-2'),'')
  assert.equal(episodeNumber('1a'),'')
})
test('Fallback is finite, unique, and cannot change voice or episode',()=>{
  const selected=all.find(v=>v.player==='Kodik'&&v.voice==='AniLibria')!
  const queue=fallbackQueue([...all,...all,{...selected,episode:'3',player:'Fake'}],selected)
  assert.deepEqual(queue.map(v=>v.player),['Kodik','Yummy','Alloha','CVH'])
  assert.ok(queue.every(v=>v.voiceKey===selected.voiceKey && v.episode==='1'))
  assert.equal(initialChoice(all,selected),selected)
  assert.equal(initialChoice(all,undefined,{voice:'Озвучка AniLibria (24)',episode:'1',at:10,position:23}),all[0])
  assert.deepEqual([...new Set(choices(data.matrix,{...defaults,strict:true}).map(v=>v.player))],['Yummy'])
  const config=normalizeConfig({...defaults,playerOrder:['CVH','CVH','Fake']})
  assert.deepEqual(config.playerOrder,['CVH','Yummy','Kodik','Alloha'])
  assert.equal(choices(data.matrix,config)[0].player,'CVH')
})
test('Unknown https provider is visible but requires consent, exact host checks reject lookalikes',()=>{
  const v=parseVideos([{...orig,data:{player:'Плеер Future',player_id:64,dubbing:'Озвучка New'},iframe_url:'https://new.example/embed'}])
  assert.equal(v.matrix[0].players[0].name,'Future')
  assert.equal(v.matrix[0].players[0].episodes[0].known,false)
  assert.equal(embedUrl('https://yummyplayer.me.fake.example/a')?.provider,undefined)
  assert.equal(embedUrl('https://yummyplayer.me/a')?.provider,'Yummy')
  for(const src of ['http://yummyplayer.me','https://user@kodikplayer.com/','https://kodikplayer.com:80/','file:///a','//yummyplayer.me','javascript:alert(1)','https://127.0.0.1/'])
    assert.equal(embedUrl(src),undefined)
  const path='/data/1274/1/frames/mxh6zx5w/1.avif'
  assert.ok(screenshotUrl('https://z.tut-video.net'+path))
  for(const host of ['z.tut-video.net.example','tut-video.net','x.z.tut-video.net','x@z.tut-video.net','z.tut-video.net:8080'])
    assert.equal(screenshotUrl('https://'+host+path),'')
  assert.equal(screenshotUrl('https://z.tut-video.net/data/movie.mp4'),'')
  assert.equal(imageUrl('https://user@static.yani.tv/posters/full/123.jpg'),'')
})
test('Skip intervals are half-open, bounded, and unavailable without seek',()=>{
  const v=all[0].video
  assert.equal(activeSkip(v,256.9,1725,true),undefined)
  assert.deepEqual(activeSkip(v,257,1725,true),{kind:'opening',target:346})
  assert.equal(activeSkip(v,346,1725,true),undefined)
  assert.equal(activeSkip(v,300,1725,false),undefined)
  assert.deepEqual(activeSkip(v,1665,1670,true),{kind:'ending',target:1670})
  const bad=parseVideos([{...orig,skips:{opening:{time:-1,length:3},ending:{time:60,length:0}}}])
  assert.deepEqual(choices(bad.matrix,defaults)[0].video.skips,{})
})
test('Legacy settings migrate once without changing shelf, token or proxy',()=>{
  const store=new Library(':memory:')
  const card={slug:'a',title:'A',rating:'',image:''}
  store.toggle(card)
  store.watch(card,{at:5,episode:'1.5',voice:'Озвучка A',position:52})
  const before=store.entries()
  store.set('options',{strict:true,mode:'http',address:'localhost:8080',token:'example',exceptions:['example.org']})
  const cfg=store.config()
  assert.equal(cfg.strict,false)
  assert.equal(cfg.autoSkip,false)
  assert.equal(cfg.token,'example')
  assert.equal(cfg.address,'localhost:8080')
  assert.deepEqual(cfg.playerOrder,providers)
  store.set('options',{...cfg,strict:true})
  assert.equal(store.config().strict,true)
  assert.deepEqual(store.entries(),before)
  store.db.close()
})
test('Catalog filters use Swagger names, repeat arrays and reject invalid ranges',()=>{
  const q=new URL(catalogPath({genres:[15,63],excludeGenres:[10],types:['tv','movie'],status:['ongoing'],minRating:8.1,fromYear:2010,
    epTo:100,studioIds:[50],sort:'random',sortForward:false,limit:1}),'https://api.yani.tv').searchParams
  assert.deepEqual(q.getAll('genres'),['15','63'])
  assert.equal(q.get('exclude_genres'),'10')
  assert.equal(q.get('min_rating'),'8.1')
  assert.equal(q.get('from_year'),'2010')
  assert.equal(q.get('ep_to'),'100')
  assert.equal(q.get('sort_forward'),'false')
  assert.equal(q.get('sort'),'random')
  assert.throws(()=>catalogPath({limit:101}))
  assert.throws(()=>catalogPath({minRating:NaN}))
})
test('Feed, schedule, detail, ordered titles and frame protocol follow actual payload shapes',()=>{
  const d=parseDetailApi(fixture('detail'))
  assert.equal(d.episodeInfo?.count,24)
  assert.equal(d.studios?.[0],'Wit Studio')
  assert.deepEqual(d.blockedIn,['IN'])
  assert.equal(d.ratings?.kp_rating,8.5)
  assert.match(d.screenshots![0].full,/^frame:\/\/z\.tut-video\.net\//)
  assert.equal(d.viewingOrder?.[0].index,0)
  assert.equal(parseGenres(fixture('genres'))[0].id,2)
  assert.ok(parseSchedule(fixture('schedule'))[0].episodes.nextDate>0)
  const f=parseFeed(fixture('feed'))
  assert.equal(f.newVideos[0].player,'CVH')
  assert.equal(f.topCarousel.items.length,1)
  assert.equal(f.announcements.length,1)
  assert.throws(()=>parseDetailApi({title:123}))
  assert.throws(()=>parseSchedule([{}]))
})
test('Requests limit concurrency, coalesce reads, cache in SQLite and omit empty tokens',async()=>{
  const db=new Library(':memory:')
  let peak=0,active=0,count=0
  const headers:Headers[]=[]
  const http=new Requests(async(url,init)=>{
    headers.push(new Headers(init?.headers))
    assert.equal(init?.redirect,'error')
    count++
    peak=Math.max(peak,++active)
    await new Promise(resolve=>setTimeout(resolve,5))
    active--
    return Response.json({response:String(url)})
  },db)
  const get=(i:number)=>http.api('/anime/'+i,'',String,hour)
  await Promise.all([...Array.from({length:10},(_,i)=>get(i)),get(1),get(1)])
  await get(1)
  assert.equal(count,10)
  assert.equal(peak,4)
  assert.ok(headers.every(h=>!h.has('X-Application')))
  db.db.prepare('UPDATE kv SET stamp=0').run()
  await http.api('/anime/1','abc',String,hour)
  assert.equal(headers.at(-1)?.get('X-Application'),'abc')
  assert.equal(count,11)
  db.db.close()
})
test('429 and 5xx wait and retry once, a permanent error never loops',async()=>{
  for(const status of [429,503,403]){
    const db=new Library(':memory:')
    const delays:number[]=[]
    let calls=0
    const http=new Requests(async()=>{calls++;return new Response(null,{status})},db,async ms=>{delays.push(ms)})
    await assert.rejects(http.api('/feed','',String))
    assert.equal(calls,status===403?1:2)
    assert.equal(delays.length,status===403?0:1)
    if(status!==403)assert.ok(delays[0]>0)
    db.db.close()
  }
})
test('Smoke checks each requested pair and requires consecutive movement instead of a seek or saved position',()=>{
  assert.equal(smokeCases(['--titles','one,two']).length,8)
  assert.deepEqual(smokeCases(['--titles','one','two','--player','kodik']).map(i=>i.player),['Kodik','Kodik'])
  const m=new Movement()
  for(const t of [0,80,80,80,80,80])assert.equal(m.observe(t,true),false)
  for(const t of [80.5,81,81.5,82,82.5])assert.equal(m.observe(t,true),false)
  assert.equal(m.observe(83,true),true)
  assert.equal(m.observe(83,false),false)
})
