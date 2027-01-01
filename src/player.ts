import { BrowserWindow, WebContentsView, type WebFrameMain, type Rectangle } from 'electron'
import { Network, secure } from './network.ts'
import { sites, slugOK, type Stream, type Card, type Choice, type Command, type Progress } from './model.ts'
import { activeSkip, choices, embedUrl, fallbackQueue, initialChoice, neighbor, type VideoChoice, type VideoData } from './video.ts'
import { nestedHosts } from './filter.ts'
import { mountVideo, sampleVideo, seekVideo, playVideo, steerVideo, theater, tuneFrame } from './embed.ts'
import type { SkinReport, SkinSetup } from './frame/skin.ts'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Room, Source } from './room.ts'

type Failure='Ошибка сети'|'Плеер отказал'|'Видео не добавлено'
type Sample=ReturnType<typeof sampleVideo>
type Media=NonNullable<Sample['media']>
// The helper for the frame is read once, when the first video is opened.
const files=new Map<string,string>()
const file=(name:string,base64=false)=>{let s=files.get(name);if(s===undefined){const b=readFileSync(join(__dirname,name));files.set(name,(s=base64?b.toString('base64'):b.toString()))}return s}
const script=(fn:Function,...args:unknown[])=>'('+fn.toString()+')(...'+JSON.stringify(args)+')'

export class Player {
  view?: WebContentsView
  stream?: Stream
  private card?: Card
  private data?: VideoData
  private all:VideoChoice[]=[]
  private queue:VideoChoice[]=[]
  private current?:VideoChoice
  private session=0
  private hostIndex=0
  private timer?:NodeJS.Timeout
  private countTimer?:NodeJS.Timeout
  private visible=true
  private edges={top:64,right:0}
  private cinema=false
  private htmlFull=false
  private mini?:{bounds:Rectangle;maximized:boolean}
  private resume=0
  private autoplay=false
  private media?:Media
  private lastWrite=0
  private single?:string
  private wanted?:Source
  private compare=false
  private volume?:number
  // The common room, when the open title belongs to one.
  follow:(slug:string)=>Room|undefined=()=>undefined
  private get room(){return this.card&&this.follow(this.card.slug)}
  constructor(public win:BrowserWindow,public net:Network){
    win.on('resize',()=>this.layout())
    win.on('leave-full-screen',()=>{
      this.cinema=false
      this.layout()
    })
  }
  private layout(){
    if(!this.view || this.win.isDestroyed())return
    const [width,height]=this.win.getContentSize()
    const clear=this.htmlFull||this.cinema
    const top=clear?0:this.mini?42:this.edges.top
    const right=clear||this.mini?0:Math.min(this.edges.right,Math.floor(width/2))
    const rect=this.view.getBounds()
    if(rect.y!==top||rect.width!==width-right||rect.height!==height-top)
      this.view.setBounds({x:0,y:top,width:width-right,height:Math.max(height-top,1)})
    const visible=this.visible&&['ready','playing','waiting'].includes(this.stream?.state||'')
    if(this.view.getVisible()!==visible)this.view.setVisible(visible)
  }
  private status(patch:Partial<Stream>){
    if(!this.stream||this.win.isDestroyed())return
    if(Object.entries(patch).every(([k,v])=>this.stream![k as keyof Stream]===v))return
    this.stream={...this.stream,...patch}
    this.win.webContents.send('status',this.stream)
    this.layout()
  }
  inset(top:number,right:number){
    if(![top,right].every(n=>Number.isInteger(n)&&n>=0&&n<=800))throw Error('Неверный размер.')
    this.edges={top,right}
    this.layout()
  }
  picture(level:SkinSetup['level'],compare:boolean){
    if(!['off','auto','light','strong'].includes(level))throw Error('Неверная настройка.')
    this.compare=compare&&level!=='off'
    if(this.net.config.picture!==level){
      this.net.config={...this.net.config,picture:level}
      this.net.store.set('options',this.net.config)
      if(!this.win.isDestroyed())this.win.webContents.send('config',this.net.config)
    }
  }
  // Gives the frame our buttons and the picture helper, and learns from it what the viewer pressed there.
  private async dress(frame:WebFrameMain,choice:VideoChoice){
    const c=this.net.config, {skips,duration}=choice.video
    const marks=(['opening','ending'] as const).flatMap(kind=>{const m=skips[kind];return m?[{kind,from:m.time,to:Math.min(m.time+m.length,duration||Infinity)}]:[]})
    const setup:SkinSetup={player:choice.player,skin:c.skin,level:c.picture,compare:this.compare,room:!!this.room,quality:this.net.store.get<string>('quality')?.value,next:!!neighbor(this.all,choice,1),marks}
    let report=await frame.executeJavaScript(script(tuneFrame,setup)) as SkinReport|null
    if(!report){
      await frame.executeJavaScript(file('skin.js')+';0')
      report=await frame.executeJavaScript(script(tuneFrame,{...setup,volume:this.volume,fonts:[file('onest-latin.woff2',true),file('onest-cyrillic.woff2',true)]})) as SkinReport|null
    }
    if(!report)return
    if(c.picture!=='off'&&!report.nets)await frame.executeJavaScript('window.__manpu?.learn('+file('neural.json')+');0')
    for(const ask of report.asks){
      const [what,value]=ask.split(':')
      if(what==='next'||what==='full')this.command(what)
      else if(what==='volume')this.volume=Number(value)
      else if(what==='quality')this.net.store.set('quality',value)
      else if(what==='compare')this.compare=!this.compare
      else if(what==='picture')this.picture(value as SkinSetup['level'],this.compare)
    }
    const p={...report.picture,level:c.picture,compare:this.compare}
    if(JSON.stringify(p)!==JSON.stringify(this.stream?.picture))this.status({picture:p})
  }
  show(on:boolean){this.visible=on;this.layout()}
  private toggleMini(){
    if(this.win.isDestroyed())return
    if(this.mini){
      const {bounds,maximized}=this.mini
      this.mini=undefined
      this.win.setAlwaysOnTop(false)
      this.win.setMinimumSize(880,610)
      this.win.setBounds(bounds)
      if(maximized)this.win.maximize()
    }else{
      if(!this.view || this.htmlFull || this.cinema)return
      this.mini={bounds:this.win.getNormalBounds(),maximized:this.win.isMaximized()}
      if(this.mini.maximized)this.win.unmaximize()
      this.win.setMinimumSize(380,260)
      this.win.setContentSize(500,323)
      this.win.setAlwaysOnTop(true)
    }
    this.status({mini:!!this.mini})
    this.layout()
  }
  private clearView(){
    clearInterval(this.timer)
    clearInterval(this.countTimer)
    if(this.view){
      const view=this.view
      this.view=undefined
      if(!this.win.isDestroyed())this.win.contentView.removeChildView(view)
      if(!view.webContents.isDestroyed())view.webContents.close()
    }
    this.htmlFull=false
    this.media=undefined
  }
  private leaveCinema(){
    if(this.cinema&&!this.win.isDestroyed())this.win.setFullScreen(false)
    this.cinema=false
  }
  // What friends and the common room see.
  now(){
    const c=this.current
    if(!this.card||!c||!this.view)return
    const {episode,voiceKey,player}=c
    return {source:{card:this.card,episode,voiceKey,player},pos:this.resume||this.media?.time||0,paused:!!this.media?.paused&&!this.autoplay}
  }
  join(source:Source){
    if(!this.data||!this.current||this.card?.slug!==source.card.slug)return false
    const same=this.all.filter(v=>v.episode===source.episode)
    const next=same.find(v=>v.voiceKey===this.current!.voiceKey&&v.player===this.current!.player)??same.find(v=>v.voiceKey===this.current!.voiceKey)??same[0]
    if(!next)this.room?.left('failed')
    else if(next.episode===this.current.episode&&this.view)this.room?.opened(source,this.media?.time||0)
    else this.choose(next,true)
    return true
  }
  close(){
    this.room?.left('away')
    this.reset()
  }
  private reset(){
    this.session++
    this.save()
    this.clearView()
    this.leaveCinema()
    if(this.mini)this.toggleMini()
    this.stream=undefined
    this.data=undefined
    this.card=undefined
    this.current=undefined
    this.all=[]
    this.queue=[]
    this.resume=0
    this.autoplay=false
  }
  frame():WebFrameMain|undefined{
    const host=this.stream?.origin
    const direct=this.view?.webContents.mainFrame.frames.find(f=>f.origin==='https://'+host)
    const nested=host&&nestedHosts[host]
    return (nested&&direct?.framesInSubtree.find(f=>f.origin==='https://'+nested))||direct
  }
  startPlayback(toggle=false){
    return this.frame()?.executeJavaScript(script(playVideo,toggle),true).catch(()=>false)
  }
  command(key:Command){
    if(key==='back'&&this.htmlFull){
      this.view?.webContents.executeJavaScript('document.exitFullscreen().catch(()=>{})').catch(()=>{})
    }else if(key==='back'&&this.cinema)this.leaveCinema()
    else if(key==='mini'||(key==='back'&&this.mini))this.toggleMini()
    else if(key==='back')this.win.webContents.send('back')
    else if(key==='full'&&this.view&&!this.mini){
      this.cinema=!this.cinema
      this.win.setFullScreen(this.cinema)
      this.layout()
    }else if(key==='cancelNext'){
      clearInterval(this.countTimer)
      this.status({nextIn:undefined})
    }else if(key==='pause')void this.startPlayback(true)
    else if(key==='skip')void this.skip()
    else if((key==='next'||key==='prev') && this.current){
      const next=neighbor(this.all,this.current,key==='next'?1:-1)
      if(next&&this.room?.pick(next.episode)!==false)this.choose(next,true)
    }
  }
  private async skip(){
    const m=this.media
    if(!m || !this.current)return
    const mark=activeSkip(this.current.video,m.time,m.duration,m.seekable)
    const frame=this.frame()
    if(!mark||!frame)return
    const ok=await frame.executeJavaScript(script(seekVideo,mark.target)).catch(()=>false)
    if(ok&&frame===this.frame())this.status({skip:undefined})
  }
  private countdown(){
    this.markSeen()
    // In a common room the next episode is opened by its host.
    if(this.room&&!this.room.mine)return
    if(!this.net.config.autoNext||!this.current)return
    const next=neighbor(this.all,this.current,1)
    if(!next)return
    if(this.htmlFull)this.command('back')
    this.leaveCinema()
    let seconds=7
    this.status({nextIn:seconds})
    this.countTimer=setInterval(()=>{
      if(--seconds>0)this.status({nextIn:seconds})
      else this.choose(next,true)
    },1000)
  }
  private marked=''
  private markSeen(){
    const c=this.current, slug=this.card?.slug
    if(!c||!slug||this.marked===slug+'/'+c.episode)return
    this.marked=slug+'/'+c.episode
    const total=new Set(this.all.filter(v=>v.voiceKey===c.voiceKey).map(v=>v.episode)).size
    if(this.net.store.mark(slug,[c.episode],true,total)&&!this.win.isDestroyed())this.win.webContents.send('seen',this.net.store.seen())
  }
  private save(){
    const m=this.media, c=this.current
    if(!m || !c || !this.card || m.time<1 || m.seeking || this.resume>0)return
    this.lastWrite=Date.now()
    const progress:Progress={at:this.lastWrite,episode:c.episode,voice:c.voice,voiceKey:c.voiceKey,player:c.player,position:Math.floor(m.time)}
    this.net.store.watch(this.card,progress)
    // The ending is often skipped, so an episode counts a little before its last second.
    if(m.duration>60&&m.time>=m.duration*0.85)this.markSeen()
  }
  async open(card:Card,mirror=false,singleProvider?:string,wanted?:Source){
    if(!slugOK(card.slug))throw Error('Неверная ссылка')
    const old=this.room
    this.reset()
    if(old&&this.follow(card.slug)!==old)old.left('away')
    // A second try or a return through the catalogue lands on the common episode.
    const common=this.follow(card.slug)?.source
    this.wanted=wanted??(common?.card.slug===card.slug?common:undefined)
    const session=this.session
    this.card=card
    this.single=singleProvider
    this.visible=true
    this.hostIndex=mirror?(this.hostIndex+1)%2:0
    this.stream={slug:card.slug,host:sites[this.hostIndex],blocked:0,state:'loading'}
    this.status({message:'Загружаем список серий…'})
    try{
      const data=await this.net.videos(card.slug)
      if(this.session!==session)return
      this.data=data
      this.configure()
    }catch(error){
      if(this.session!==session)return
      const invalid=String(error).includes('корректных ссылок')
      this.room?.left('failed')
      this.status({state:'error',message:invalid?'Плеер отказал. Нет корректных ссылок HTTPS.':'Ошибка сети. Не удалось получить список серий.'})
    }
  }
  configure(){
    if(!this.data||!this.card)return
    this.all=choices(this.data.matrix,this.net.config).filter(v=>!this.single||v.player===this.single)
    if(!this.net.config.autoNext)this.command('cancelNext')
    if(this.current&&this.all.some(v=>v.video.videoId===this.current!.video.videoId)){
      const failed=this.stream?.failures?.map(f=>f.player)??[]
      this.queue=fallbackQueue(this.all,this.current).slice(1).filter(v=>!failed.includes(v.player))
      return
    }
    const saved=this.net.store.get<Choice>('choice/'+this.card.slug)?.value
    const progress=this.net.store.entries().find(x=>x.card.slug===this.card?.slug)?.progress
    const wanted=this.wanted
    const selected=wanted?initialChoice(this.all.filter(v=>v.episode===wanted.episode),{episode:wanted.episode,voiceKey:wanted.voiceKey??saved?.voiceKey??'',player:wanted.player??''}):initialChoice(this.all,saved,progress)
    if(!selected){
      this.room?.left('failed')
      this.save()
      this.clearView()
      this.current=undefined
      if(this.mini)this.toggleMini()
      this.leaveCinema()
      this.status({state:'empty',message:this.net.config.strict && this.data.matrix.length ?
        'Нет серий с Yummy. Вы можете изменить настройку «Только Yummy».' : wanted ? 'Серии '+wanted.episode+' здесь нет.' : 'Видео не добавлено.'})
      return
    }
    if(!this.current&&progress?.episode===selected.episode)this.resume=progress.position
    this.choose(selected,true)
  }
  select(id:number){
    const target=this.all.find(v=>v.video.videoId===id)
    if(!target)throw Error('Серия недоступна.')
    if(this.room?.pick(target.episode)===false)return
    this.choose(target,true)
  }
  private choose(selected:VideoChoice,play=false){
    this.save()
    if(this.current){
      this.resume=selected.episode===this.current.episode ? this.resume||this.media?.time||this.stream?.position||0 : 0
    }
    const {episode,voiceKey,player}=selected
    if(this.room&&this.card)this.resume=this.room.opened({card:this.card,episode,voiceKey,player},this.resume)
    this.autoplay=play||!!(this.media&&!this.media.paused)
    this.queue=fallbackQueue(this.all,selected)
    this.status({failures:[],notice:undefined})
    this.advance()
  }
  confirm(host:string,allow:boolean){
    if(this.stream?.state!=='confirm'||host!==this.stream.pendingHost||this.current?.video.host!==host)return
    if(allow)this.mount()
    else this.failed('Плеер отказал','Домен не разрешён')
  }
  private failed(reason:Failure,detail=''){
    if(!this.stream||!this.current)return
    this.save()
    this.resume=this.resume||this.media?.time||this.stream.position||0
    this.autoplay=this.autoplay||!!(this.media&&!this.media.paused)
    const player=this.current.player
    const label=reason+(detail?' · '+detail:'')
    this.status({failures:[...(this.stream.failures??[]),{player,reason:label}]})
    if(this.queue.length){
      this.advance(player+' не ответил, включаем '+this.queue[0].player)
    }else {
      this.room?.left('failed')
      this.clearView()
      this.leaveCinema()
      if(this.mini)this.toggleMini()
      this.status({state:reason==='Видео не добавлено'?'empty':'error',message:label,notice:undefined,skip:undefined,nextIn:undefined,pendingHost:undefined})
    }
  }
  private advance(notice?:string){
    this.clearView()
    const choice=this.queue.shift()!
    this.current=choice
    const {episode,voice,voiceKey,player,video}=choice
    const embed=embedUrl(this.data?.embeds[video.videoId])
    this.status({state:'loading',episode,voice,voiceKey,player,videoId:video.videoId,origin:video.host,
      message:notice||'Загружаем '+player+'…',notice,position:this.resume,duration:video.duration,
      skip:undefined,nextIn:undefined,pendingHost:undefined,size:undefined,picture:undefined})
    if(!embed||embed.host!==video.host){this.failed('Плеер отказал','Недопустимый адрес');return}
    if(embed.provider!==player){
      this.leaveCinema()
      if(this.mini)this.toggleMini()
      this.status({state:'confirm',pendingHost:video.host,message:'Открыть плеер с незнакомого домена '+video.host+'?'})
      return
    }
    this.mount()
  }

  private mount(){
    const choice=this.current!,card=this.card!,stream=this.stream!
    const url=this.data!.embeds[choice.video.videoId]
    const {episode,voiceKey,player}=choice
    this.net.store.set('choice/'+card.slug,{episode,voiceKey,player})
    this.status({state:'loading',pendingHost:undefined,message:stream.notice||'Загружаем '+player+'…'})
    const view=new WebContentsView({webPreferences:{...secure,session:this.net.ses}})
    this.view=view
    const w=view.webContents
    this.net.track(w)
    this.net.recentError=''
    const tracker=this.net.remote.get(w.id)!
    view.setVisible(false)
    this.win.contentView.addChildView(view)
    const live=()=>this.view===view && !w.isDestroyed()
    const fail=(reason:Failure,detail?:string)=>{if(this.view===view)this.failed(reason,detail)}
    w.on('enter-html-full-screen',()=>{if(live()){this.htmlFull=true;this.layout()}})
    w.on('leave-html-full-screen',()=>{if(live()){this.htmlFull=false;this.layout()}})
    w.on('before-input-event',(event,k)=>{
      if(!live()||k.type!=='keyDown'||k.isAutoRepeat)return
      if(k.key==='F11'){event.preventDefault();this.command('full')}
      else if(k.key==='Escape'&&!this.htmlFull){event.preventDefault();this.command('back')}
      else if(k.control&&['ArrowLeft','ArrowRight'].includes(k.key)){
        event.preventDefault()
        this.command(k.key==='ArrowRight'?'next':'prev')
      }
    })
    w.on('render-process-gone',()=>fail('Плеер отказал','Процесс завершился'))
    w.on('dom-ready',()=>{void w.insertCSS(theater,{cssOrigin:'user'}).catch(()=>{})})
    let mounted=false, busy=false, began=Date.now(), movement=began, lastTime=-1, ended=false
    let attemptedPlay=0, presses=0, lastPlayed=0, lastDuration=0, seen=began, empty=0, nudges=0, pulled=false
    const nearEnd=()=>lastDuration>0&&lastPlayed>lastDuration-3
    // Yummy opens the next episode by itself. Together with our own switch that loads it twice and it hangs.
    w.on('will-frame-navigate',d=>{if(!d.isMainFrame&&mounted&&nearEnd())d.preventDefault()})
    const skipped=new Set<string>()
    this.lastWrite=0
    // A new visitor is first sent to the sign-in page of the site. That way is closed here, and the second request gets the title itself.
    const load=(tries:number)=>{
      w.loadURL('https://'+stream.host+'/catalog/item/'+card.slug).catch(()=>{
        if(!live()||mounted)return
        if(tries>0)setTimeout(()=>{if(live())load(tries-1)},tries>1?150:900)
        else fail('Ошибка сети','Страница тайтла не загрузилась')
      })
    }
    load(2)
    const tick=async()=>{
      if(!live())return
      const now=Date.now()
      if(tracker.refused)return fail('Плеер отказал',tracker.refused)
      if(tracker.error)return fail('Ошибка сети',tracker.error)
      if(!mounted && now-began>20000)return fail('Ошибка сети','Страница тайтла не ответила')
      if(mounted && !ended && now-movement>30000)return fail(this.net.recentError?'Ошибка сети':'Плеер отказал',this.net.recentError||'Нет ответа')
      if(busy)return
      busy=true
      try{
        if(!mounted){
          const ready=await w.executeJavaScriptInIsolatedWorld(254,[{code:'!!document.querySelector("#video")'}])
          if(!live()||!ready)return
          tracker.provider=choice.video.host
          const result=await w.executeJavaScriptInIsolatedWorld(254,[{code:script(mountVideo,url)}])
          if(!live())return
          if(result==='restricted'){
            this.queue=[]
            return fail('Плеер отказал','Ограничение доступа на сайте')
          }
          if(result==='empty')return fail('Видео не добавлено')
          if(result!=='mounted'){tracker.provider=undefined;return}
          mounted=true
          began=movement=seen=Date.now()
          return
        }
        const frame=this.frame()
        if(!frame){
          // The page of a finished episode can go away before its last second was seen.
          if(nearEnd()){
            movement=now
            if(!ended){ended=true;this.save();this.countdown()}
            return
          }
          if(now-seen>15000)fail('Плеер отказал','Не загрузилась страница плеера')
          return
        }
        seen=now
        // The helper is an addition: a player that refuses it still plays.
        await this.dress(frame,choice).catch(()=>{})
        if(!live()||frame!==this.frame())return
        const result=await frame.executeJavaScript(script(sampleVideo)) as Sample
        if(!live()||frame!==this.frame())return
        const media=result.media
        if(media&&!media.paused&&media.duration>0){lastPlayed=media.time;lastDuration=media.duration}
        // At the end Yummy unloads the video and shows the same word as for a missing one.
        const atEnd=nearEnd()
        if(atEnd&&(!media||!media.ready||media.failed)){
          movement=now
          if(!ended){ended=true;this.save();this.countdown()}
          return
        }
        if(result.refusal&&!media?.ready)return fail('Плеер отказал','Доступ ограничен плеером')
        // Players show their button before they are able to start, so one press is not enough.
        // Alloha looks started for a moment and stops when its stream arrives, so only real playback counts.
        if(this.autoplay && media && !media.paused && (media.ready>=2||media.time>0))this.autoplay=false
        // Yummy forgets a press that comes before its playlist, then plays nothing for ever.
        const early=player==='Yummy'&&!!media&&media.ready<1&&now-began<7000
        const hungry=!!media&&!media.paused&&media.ready<1&&media.time===0
        if(!hungry)empty=now
        else if(now-empty>5000&&nudges<2){
          nudges++
          empty=now
          await this.startPlayback(true)
          if(!live())return
          this.autoplay=true
          return
        }
        if(this.autoplay && !early && now-attemptedPlay>2000 && !result.busy && (media?media.paused:result.controls)){
          attemptedPlay=now
          if(++presses>=7)this.autoplay=false
          await this.startPlayback()
          if(!live())return
        }
        const common={blocked:tracker.blocked, message:'',notice:now-began>8000?undefined:stream.notice}
        if(!media){
          if(result.controls)movement=now
          this.media=undefined
          this.status({...common,state:'ready',skip:undefined})
          return
        }
        if(media.failed)return fail(media.failed===2?'Ошибка сети':'Плеер отказал','Ошибка видео '+media.failed)
        if(this.resume>0 && media.seekable){
          const target=this.resume
          if(target>=media.duration || await frame.executeJavaScript(script(seekVideo,target))){
            if(!live())return
            this.resume=0
            movement=now
            return
          }
        }
        if(this.resume>0 && media.time>4 && !media.paused && now-began>12000)this.resume=0
        // Some files stop a fraction of a second before their declared length and never report the end.
        const frozen=atEnd&&media.time===lastTime&&(ended||now-movement>2500)
        if(media.time!==lastTime || (media.paused && (media.ready>=1||result.controls)) || media.ended)movement=now
        lastTime=media.time
        this.media=media
        const mark=activeSkip(choice.video,media.time,media.duration,media.seekable&&!media.seeking)
        this.status({...common,state:media.paused?'ready':media.ready>=2?'playing':'waiting',
          position:this.resume||media.time,duration:media.duration||choice.video.duration,
          size:media.size,skip:mark?.kind})
        const over=media.ended||frozen||(media.paused&&media.time<1&&(ended||atEnd))
        const room=this.room
        const steer=room?room.sample({episode:choice.episode,time:media.time,duration:media.duration,paused:media.paused,ready:media.ready,seeking:media.seeking,
          started:!this.autoplay&&!this.resume,ended:over||atEnd,rate:media.rate},now):pulled&&media.rate!==1?{rate:1}:undefined
        pulled=!!room
        if(steer){
          await frame.executeJavaScript(script(steerVideo,steer.seek??null,steer.paused??null,steer.rate??null),true).catch(()=>{})
          if(!live())return
        }
        if(mark && (!room||room.mine) && this.net.config.autoSkip && !skipped.has(mark.kind)){
          skipped.add(mark.kind)
          await this.skip()
          if(!live())return
        }
        if(now-this.lastWrite>=3000 || (media.paused && !ended && media.ended))this.save()
        // Yummy rewinds to the start and pauses instead of staying in the ended state.
        if(over&&!ended)this.countdown()
        if(!over&&ended)this.command('cancelNext')
        ended=over
      }finally{busy=false}
    }
    this.timer=setInterval(()=>void tick().catch(()=>{}),450)
  }
}
