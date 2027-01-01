import { providers, slugOK } from '../src/model.ts'

export function smokeCases(args:string[]){
  const titles=new Set<string>(),players=new Set<string>()
  let list=titles
  for(const arg of args){
    if(arg==='--titles'||arg==='--title'){list=titles;continue}
    if(arg==='--players'||arg==='--player'){list=players;continue}
    if(arg.startsWith('--'))throw Error('Используйте --titles и --players')
    for(const value of arg.split(',').map(s=>s.trim()).filter(Boolean)){
      if(list===titles){
        if(!slugOK(value))throw Error('Нужен slug тайтла.')
        titles.add(value)
      }else{
        const name=providers.find(p=>p.toLowerCase()===value.toLowerCase())
        if(!name)throw Error('Плееры для проверки: '+providers.join(', '))
        players.add(name)
      }
    }
  }
  if(!titles.size)titles.add('saga-o-vinlande')
  if(!players.size)providers.forEach(p=>players.add(p))
  return [...titles].flatMap(slug=>[...players].map(player=>({slug,player})))
}

export class Movement {
  samples:number[]=[]
  observe(value:number,playing:boolean){
    const previous=this.samples.at(-1)
    if(!playing || !Number.isFinite(value) || value<0){this.samples=[];return false}
    if(previous!==undefined && (value<previous || value-previous>2))this.samples=[]
    if(value!==previous)this.samples.push(value)
    return this.samples.length>=5 && value-this.samples[0]>=3
  }
}
