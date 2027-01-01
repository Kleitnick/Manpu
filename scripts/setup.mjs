// Builds Manpu-Setup.exe: our own installer with the packed program inside. Needs only what Windows already has.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
const { version, build } = JSON.parse(readFileSync('package.json', 'utf8'))
const program = resolve(build.directories.output, 'win-unpacked'), out = resolve('.work/setup')
if (!existsSync(join(program, 'Manpu.exe'))) throw Error('Сначала соберите программу: npm run pack')
mkdirSync(out, { recursive: true })
const net = join(process.env.WINDIR, 'Microsoft.NET/Framework64/v4.0.30319'), wpf = join(net, 'WPF')
const csc = (...args) => { try { execFileSync(join(net, 'csc.exe'), ['/nologo', '/utf8output', '/optimize+', '/platform:x64', '/codepage:65001', ...args], { stdio: 'pipe' }) } catch (e) { throw Error(String(e.stdout)) } }
writeFileSync(join(out, 'Version.cs'), `[assembly: System.Reflection.AssemblyVersion("${version}.0")] [assembly: System.Reflection.AssemblyFileVersion("${version}.0")]`)
const fonts = ['ManpuL-400', 'ManpuL-500', 'ManpuC-400', 'ManpuC-500'].map((f) => `/resource:setup\\fonts\\${f}.ttf,${f}.ttf`)
csc('/target:winexe', '/out:' + join(out, 'stub.exe'), '/win32icon:dist\\icon.ico', '/win32manifest:setup\\app.manifest', '/resource:setup\\Window.xaml,Window.xaml', '/resource:dist\\icon.ico,icon.ico', ...fonts,
  ...['PresentationCore', 'PresentationFramework', 'WindowsBase'].map((d) => '/reference:' + join(wpf, d + '.dll')), '/reference:' + join(net, 'System.Xaml.dll'), 'setup\\Setup.cs', 'setup\\Engine.cs', 'setup\\Lzms.cs', join(out, 'Version.cs'))
if (process.argv[2] === 'window') process.exit()
// Packing takes minutes, so the packed program is kept until the program itself changes.
const sign = version + readdirSync(program, { recursive: true }).map((f) => { const i = statSync(join(program, f)); return i.isFile() ? f + i.size + i.mtimeMs : '' }).join('|')
const payload = join(out, 'payload.bin'), mark = join(out, 'payload.txt')
if (!existsSync(payload) || !existsSync(mark) || readFileSync(mark, 'utf8') !== sign) {
  csc('/target:exe', '/out:' + join(out, 'pack.exe'), 'setup\\Pack.cs', 'setup\\Lzms.cs')
  writeFileSync(join(out, 'empty'), '')
  execFileSync(join(out, 'pack.exe'), [join(out, 'empty'), program, payload], { stdio: 'inherit' })
  writeFileSync(mark, sign)
}
// The footer holds places counted from the start of the file, so they move by the size of the window part.
const stub = readFileSync(join(out, 'stub.exe')), body = readFileSync(payload), end = body.length - 32
body.writeBigInt64LE(BigInt(stub.length), end)
body.writeBigInt64LE(body.readBigInt64LE(end + 8) + BigInt(stub.length), end + 8)
writeFileSync(resolve('release/Manpu-Setup.exe'), Buffer.concat([stub, body]))
console.log('release/Manpu-Setup.exe,', Math.round((stub.length + body.length) / 1048576), 'МБ')
