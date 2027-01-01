import { build } from 'esbuild'
import { spawnSync } from 'node:child_process'
import { mkdirSync, copyFileSync, writeFileSync, readFileSync } from 'node:fs'
import electron from 'electron'
import { smokeCases } from './smoke-options.ts'
const args=process.argv.slice(2)
const cases=smokeCases(args)
mkdirSync('.work', { recursive: true })
copyFileSync('dist/filters.bin', '.work/filters.bin')
await build({
  entryPoints: ['scripts/smoke.ts'],
  outfile: '.work/smoke.cjs',
  bundle: true,
  external: ['electron'],
  platform: 'node',
  target: 'node24',
})
const report='.work/players.json'
writeFileSync(report,'[]')
const proc=spawnSync(electron,['.work/smoke.cjs',...args],{stdio:'inherit',timeout:90000*cases.length+30000})
const results=JSON.parse(readFileSync(report,'utf8'))
if(results.length<cases.length){
  for(const item of cases.slice(results.length)){
    results.push({...item,verified:false,state:'untested',reason:'Electron прервал проверку. Код '+(proc.error?.code||proc.status)})
  }
  writeFileSync(report,JSON.stringify(results,null,2))
}
process.exitCode=proc.status===0&&results.every(r=>r.verified)?0:1
