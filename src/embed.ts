// These functions are serialized into the official page or the selected player frame.
// Use only the existing embed, visible controls and the HTML media API.
export function mountVideo(src:string) {
  const area=document.querySelector<HTMLElement>('#video')
  if(!area)return 'pending'
  if(/недоступно в ваш|недоступен в ваш|заблокирован.{0,30}(?:стран|регион)|по требованию правообладател/i.test(area.innerText))return 'restricted'
  const frame=area.querySelector('iframe')
  if(!frame) return /видео не найдено|нет доступных|видео отсутствует|пока нет|не добавлен/i.test(area.innerText) ? 'empty':'pending'
  frame.src=src
  frame.setAttribute('data-selected-video','1')
  return 'mounted'
}

export function sampleVideo() {
  // CVH keeps its media element in an open shadow root.
  const roots:(Document|ShadowRoot)[]=[document]
  for(const root of roots)for(const el of root.querySelectorAll('*'))if(el.shadowRoot)roots.push(el.shadowRoot)
  const v=roots.map(r=>r.querySelector('video')).find(Boolean)
  const text=document.body?.innerText.slice(0,1000)||''
  // Yummy prints this single word above its controls when it has no stream.
  const refusal=/^\s*unavailable\b|доступ (?:закрыт|ограничен|запрещен)|встраивание запрещено|нет доступа|access denied|forbidden|видео (?:удалено|недоступно|не найдено)|по требованию правообладател/i.test(text)
  const controls=roots.some(r=>r.querySelector('canvas, .play_button, .playButton, [aria-label*="Воспроизвести"], [title*="Воспроизвести"], [aria-label*="Play"], [class*="play-button"], .vjs-big-play-button, .jw-icon-playback'))
  // CVH hides its settings while it prepares the video. A press at that moment spoils the start.
  const busy=location.hostname.endsWith('cdnvideohub.com')&&!roots.some(r=>[...r.querySelectorAll<HTMLElement>('button,[role=button]')].some(e=>e.offsetWidth>0&&/^Настройки/.test((e.ariaLabel||e.title||e.innerText||'').trim())))
  if(!v)return {refusal,controls,busy,media:null}
  const duration=Number.isFinite(v.duration)?v.duration:0
  return {refusal,controls,busy,media:{
    time:v.currentTime, duration, paused:v.paused, ready:v.readyState, ended:v.ended,
    seekable:duration>0 && v.readyState>=1 && v.seekable.length>0, seeking:v.seeking,
    failed:v.error?.code || 0, rate:v.playbackRate, size:v.videoWidth || document.querySelector('canvas')?.width || 0,
  }}
}

export function seekVideo(target:number) {
  // CVH keeps its media element in an open shadow root.
  const roots:(Document|ShadowRoot)[]=[document]
  for(const root of roots)for(const el of root.querySelectorAll('*'))if(el.shadowRoot)roots.push(el.shadowRoot)
  const v=roots.map(r=>r.querySelector('video')).find(Boolean)
  if(!v || !Number.isFinite(target) || target<0 || !Number.isFinite(v.duration) || v.duration<=0)return false
  for(let i=0;i<v.seekable.length;i++) {
    if(target>=v.seekable.start(i) && target<=v.seekable.end(i)+0.1){
      v.currentTime=Math.min(target,v.duration)
      return true
    }
  }
  return false
}

// Keeps a common viewing together: place, pause and a barely different speed.
export function steerVideo(seek:number|null,paused:boolean|null,rate:number|null) {
  const roots:(Document|ShadowRoot)[]=[document]
  for(const root of roots)for(const el of root.querySelectorAll('*'))if(el.shadowRoot)roots.push(el.shadowRoot)
  const v=roots.map(r=>r.querySelector('video')).find(Boolean)
  if(!v)return false
  if(rate!==null)v.playbackRate=rate
  if(seek!==null)for(let i=0;i<v.seekable.length;i++)
    if(seek>=v.seekable.start(i)-0.1 && seek<=v.seekable.end(i)+0.1){v.currentTime=Math.max(0,Math.min(seek,v.duration||seek));break}
  if(paused===true && !v.paused)v.pause()
  if(paused===false && v.paused)v.play().catch(()=>{})
  return true
}

export function playVideo(toggle:boolean){
  // CVH keeps its media element in an open shadow root.
  const roots:(Document|ShadowRoot)[]=[document]
  for(const root of roots)for(const el of root.querySelectorAll('*'))if(el.shadowRoot)roots.push(el.shadowRoot)
  const v=roots.map(r=>r.querySelector('video')).find(Boolean)
  if(v && toggle && !v.paused){v.pause();return true}
  if(v && !v.paused)return true
  const b=roots.flatMap(r=>[...r.querySelectorAll<HTMLElement>('button,[role=button],.vjs-big-play-button,.jw-icon-playback,.play-button,.play_button,.playButton')])
    .find(el=>el.offsetWidth>0 && (/^(?:Воспроизвести|Смотреть|Play|Play Video|Запустить)(?:$|\s*\()/i.test(el.title||el.ariaLabel||el.innerText?.trim()||'') || el.matches('.vjs-big-play-button,.play-button,.play_button,.playButton')))
  if(b){b.click();return true}
  if(v){v.play().catch(()=>{});return true}
  return false
}

export function tuneFrame(setup:unknown){
  const own=(window as unknown as {__manpu?:{tune:(s:unknown)=>unknown}}).__manpu
  return own?own.tune(setup):null
}

export const theater=String.raw`
html,body{background:#0d0e14!important;overflow:hidden!important;margin:0!important;padding:0!important}
body *:not(:has(#video)):not(#video):not(#video *){display:none!important}
body *:has(#video), #video, #video *:has(iframe[data-selected-video]){display:contents!important}
#video *:not(:has(iframe[data-selected-video])):not(iframe[data-selected-video]){display:none!important}
#video iframe[data-selected-video]{display:block!important;position:fixed!important;inset:0!important;width:100%!important;height:100%!important;border:0!important;background:black!important;z-index:100!important}
`
