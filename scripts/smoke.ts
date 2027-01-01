import { app, BrowserWindow, session, protocol } from 'electron'
import { join } from 'node:path'
import { writeFileSync } from 'node:fs'
import { Player } from '../src/player.ts'
import { Network, sleep, secure, schemes } from '../src/network.ts'
import { Library } from '../src/store.ts'
import { defaults } from '../src/model.ts'
import { smokeCases, Movement } from './smoke-options.ts'

app.setPath('userData', join(process.cwd(), '.work/smoke-user-stage1'))
protocol.registerSchemesAsPrivileged(schemes)
app.commandLine.appendSwitch('lang','ru')
app.commandLine.appendSwitch('mute-audio')
app.whenReady().then(async()=>{
  const cases=smokeCases(process.argv.slice(2))
  const db=new Library(':memory:')
  const net=new Network(session.defaultSession,db)
  await net.set({...defaults,autoNext:false,autoSkip:false})
  const win=new BrowserWindow({width:1250,height:840,show:false,opacity:0.01,skipTaskbar:true,webPreferences:secure})
  await win.loadURL('about:blank')
  win.setIgnoreMouseEvents(true)
  win.showInactive()
  const p=new Player(win,net)
  const results=[]
  for(const {slug,player} of cases){
    db.forget(slug)
    const start=Date.now()
    const movement=new Movement()
    let verified=false,attempts=0,lastClick=0
    await p.open({slug,title:slug,rating:'',image:''},false,player)
    const deadline=Date.now()+42000
    while(Date.now()<deadline){
      await sleep(500)
      const stream=p.stream
      if(!stream||['empty','error','confirm'].includes(stream.state))break
      if(!p.view||stream.player!==player)continue
      p.view.webContents.setAudioMuted(true)
      if(stream.state==='ready'&&attempts<3&&Date.now()-lastClick>4000){
        lastClick=Date.now()
        if(await p.startPlayback())attempts++
      }
      if(movement.observe(stream.position??NaN,stream.state==='playing')){
        verified=true
        break
      }
    }
    const s=p.stream
    const result={slug,player,verified,state:s?.state,reason:verified?undefined:s?.message||'Движение времени не подтверждено',
      host:s?.origin,voice:s?.voice,episode:s?.episode,videoId:s?.videoId,attempts,seconds:movement.samples,
      failures:s?.failures,blocked:s?.blocked,elapsedMs:Date.now()-start}
    results.push(result)
    console.log(result)
    writeFileSync('.work/players.json',JSON.stringify(results,null,2))
    p.close()
  }
  win.destroy()
  db.db.close()
  app.exit(results.every(r=>r.verified)?0:1)
}).catch(e=>{console.error(e);app.exit(1)})
