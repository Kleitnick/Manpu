import type { Library } from './store.ts'
import { obj } from './values.ts'

export const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms))
const apiOrigin='https://api.yani.tv'
export const minute=60_000
export const hour=60*minute

export class Requests {
  private active=0
  private waiters: (()=>void)[]=[]
  private cooldown=new Map<string,number>()
  private pending=new Map<string,Promise<unknown>>()
  private fetcher: typeof fetch
  private store: Pick<Library, 'get' | 'set'>
  private wait: typeof sleep
  private limit: number
  constructor(fetcher:typeof fetch,store: Pick<Library, 'get' | 'set'>,wait=sleep,limit=4){
    this.limit=limit
    this.fetcher=fetcher
    this.store=store
    this.wait=wait
  }
  async request<T>(url:string, init:RequestInit, read:(response:Response)=>Promise<T>, timeout=8000):Promise<T>{
    if(this.active>=this.limit)await new Promise<void>(resolve=>this.waiters.push(resolve))
    else this.active++
    try{
      const origin=new URL(url).origin
      const once=async()=>{
        const delay=(this.cooldown.get(origin)??0)-Date.now()
        if(delay>0)await this.wait(delay)
        return this.fetcher(url,{cache:'no-store',...init,redirect:'error',signal:AbortSignal.timeout(timeout)})
      }
      const backoff=(r:Response)=>{
        const retry=r.headers.get('retry-after')
        const delay=retry ? (Number(retry)*1000 || Date.parse(retry)-Date.now()) : 0
        this.cooldown.set(origin,Math.max(this.cooldown.get(origin)??0,Date.now()+Math.max(1200,delay||0)))
        return delay
      }
      let response=await once()
      const temporary=(r:Response)=>r.status===429 || r.status>=500
      if(temporary(response)){
        const delay=backoff(response)
        await response.body?.cancel()
        if(delay>8000)throw Error('HTTP '+response.status+'. Повторите позже.')
        response=await once()
        if(temporary(response))backoff(response)
      }
      if(!response.ok){
        await response.body?.cancel()
        throw Error('HTTP '+response.status)
      }
      return await read(response)
    }finally{
      const next=this.waiters.shift()
      if(next) next()
      else this.active--
    }
  }
  // patience: how long a known answer may wait for a fresh one. On a bad line the old one is shown and the new one comes next time.
  async api<T>(path:string,token:string,parse:(data:unknown)=>T,ttl=0,patience=1200):Promise<T>{
    const key='api2/'+path
    const old=ttl?this.store.get<T>(key):undefined
    if(old && Date.now()-old.stamp<ttl)return old.value
    const soon=(job:Promise<T>)=>old&&Date.now()-old.stamp<30*24*hour ? Promise.race([job,this.wait(patience).then(()=>old.value)]) : job
    if(ttl && this.pending.has(key))return soon(this.pending.get(key) as Promise<T>)
    const load=async()=>{
      try{
        const result=await this.request(apiOrigin+path,{
          headers:{Lang:'ru',Accept:'application/json',...(token?{'X-Application':token}:{})},
        }, async res=>{
          const body=obj(await res.json())
          if(!('response' in body) || body.error)throw Error('Некорректный ответ API.')
          return parse(body.response)
        })
        if(ttl)this.store.set(key,result)
        return result
      }catch(err){
        if(old)return old.value
        throw err
      }finally{
        this.pending.delete(key)
      }
    }
    const task=load()
    if(ttl)this.pending.set(key,task)
    return soon(task)
  }
}
