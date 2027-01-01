import { build } from 'esbuild'
import { Resvg } from '@resvg/resvg-js'
import { copyFileSync, mkdirSync, readFileSync, readdirSync, writeFileSync, rmSync } from 'node:fs'
import { createHash } from 'node:crypto'

const outdir = 'release/mobile'
mkdirSync(outdir, { recursive: true })
for (const name of readdirSync(outdir)) {
  if (/^((app|start)\.(css|js)|sw\.js|[\w-]+\.woff2)$/.test(name)) rmSync(outdir + '/' + name)
}
const result = await build({
  entryPoints: { app: 'mobile/index.ts', start: 'mobile/start.ts' }, outdir, bundle: true, minify: true, metafile: true,
  format: 'iife', platform: 'browser', jsx: 'automatic', target: ['safari17', 'chrome115'],
  loader: { '.woff2': 'file', '.woff': 'empty' }, legalComments: 'eof',
  define: { 'process.env.NODE_ENV': '"production"' },
})
const icons = [180, 192, 512].map(value => {
  const src = 'icon-' + value + '.png'
  writeFileSync(outdir + '/' + src, new Resvg(readFileSync('ui/icon.svg'), { fitTo: { mode: 'width', value } }).render().asPng())
  return { src, sizes: value + 'x' + value, type: 'image/png' }
})
writeFileSync(outdir + '/manifest.webmanifest', JSON.stringify({
  id: './', name: 'Манпу', short_name: 'Манпу', lang: 'ru', start_url: './', scope: './',
  display: 'standalone', theme_color: '#070708', background_color: '#070708', icons,
}))
copyFileSync('mobile/index.html', outdir + '/index.html')
copyFileSync('mobile/shot.jpg', outdir + '/shot.jpg')
copyFileSync('LICENSE', outdir + '/LICENSE.txt')
const assets = [...Object.keys(result.metafile.outputs).map(path => path.split('/').pop()),
  ...icons.map(i => i.src), 'index.html', 'shot.jpg', 'manifest.webmanifest', 'LICENSE.txt']
const hash = createHash('sha256')
for (const name of assets) hash.update(readFileSync(outdir + '/' + name))
const version = hash.digest('hex').slice(0, 16)
writeFileSync(outdir + '/sw.js', 'const version = ' + JSON.stringify(version) + ', assets = ' + JSON.stringify(assets) + '\n' + readFileSync('mobile/sw.js', 'utf8'))
console.log(outdir, version)
