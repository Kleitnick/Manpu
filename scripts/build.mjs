import { build } from 'esbuild'
import { Resvg } from '@resvg/resvg-js'
import pngToIco from 'png-to-ico'
import { mkdirSync, writeFileSync, readFileSync, copyFileSync, statSync, existsSync, readdirSync, rmSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { takeNetworks } from './neural.mjs'
mkdirSync('dist', { recursive: true })
if (
  !existsSync('dist/filters.bin') ||
  ['filters/easylist.txt', 'filters/russian.txt', 'scripts/filters.ts', 'src/filter.ts'].some(
    (f) => statSync(f).mtimeMs > statSync('dist/filters.bin').mtimeMs,
  )
) {
  execFileSync(process.execPath, ['scripts/filters.ts'], { stdio: 'inherit' })
}
const icon = new Resvg(readFileSync('ui/icon.svg')).render().asPng()
writeFileSync('dist/icon.png', icon)
if (process.argv.includes('--mac')) {
  const block = (name, data) => {
    const header = Buffer.alloc(8)
    header.write(name)
    header.writeUInt32BE(data.length + 8, 4)
    return Buffer.concat([header, data])
  }
  const sizes = { ic07: 128, ic08: 256, ic09: 512, ic10: 1024 }
  const icons = Object.entries(sizes).map(([name, value]) => block(name,
    new Resvg(readFileSync('ui/icon.svg'), { fitTo: { mode: 'width', value } }).render().asPng()))
  writeFileSync('dist/icon.icns', block('icns', Buffer.concat(icons)))
}
writeFileSync('dist/icon.ico', await pngToIco(icon))
copyFileSync('ui/index.html', 'dist/index.html')
copyFileSync('ui/icon.svg', 'dist/icon.svg')
for (const old of readdirSync('dist')) if (/^(manrope|golos|dela|rubik|inter)/i.test(old)) rmSync('dist/' + old)
copyFileSync('node_modules/@fontsource-variable/onest/LICENSE', 'dist/Onest-LICENSE.txt')
// What lives inside the frames of players: our buttons, the picture helper, its small networks and the font.
takeNetworks()
for (const part of ['latin', 'cyrillic']) copyFileSync('node_modules/@fontsource-variable/onest/files/onest-' + part + '-wght-normal.woff2', 'dist/onest-' + part + '.woff2')
const shared = { bundle: true, logLevel: 'info', outdir: 'dist', legalComments: 'eof' }
await build({
  ...shared,
  platform: 'node',
  target: 'node24',
  entryPoints: ['src/main.ts', 'src/preload.ts'],
  external: ['electron', 'hyperdht'],
  format: 'cjs',
  outExtension: { '.js': '.cjs' },
})
await build({ ...shared, entryPoints: { skin: 'src/frame/skin.ts' }, platform: 'browser', format: 'iife', minify: true, target: 'chrome140' })
await build({
  ...shared,
  entryPoints: { app: 'ui/App.tsx' },
  platform: 'browser',
  format: 'iife',
  jsx: 'automatic',
  minify: true,
  loader: { '.woff2': 'file', '.woff': 'empty' },
  define: { 'process.env.NODE_ENV': '"production"' },
})
