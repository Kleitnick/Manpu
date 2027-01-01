// Puts our small starter in front of the packed program. The program itself becomes ManpuApp.exe.
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, renameSync, writeFileSync, mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
const { version, build } = JSON.parse(readFileSync('package.json', 'utf8'))
const program = resolve(build.directories.output, 'win-unpacked'), exe = join(program, 'Manpu.exe'), app = join(program, 'ManpuApp.exe')
// The electron file is hundreds of times larger than the starter, so the two cannot be mixed up.
if (existsSync(exe) && readFileSync(exe).length > 5e6) renameSync(exe, app)
if (!existsSync(app)) throw Error('Сначала соберите программу: npm run pack')
mkdirSync('.work/setup', { recursive: true })
writeFileSync('.work/setup/StartVersion.cs', `[assembly: System.Reflection.AssemblyTitle("Манпу")] [assembly: System.Reflection.AssemblyProduct("Манпу")] [assembly: System.Reflection.AssemblyVersion("${version}.0")] [assembly: System.Reflection.AssemblyFileVersion("${version}.0")]`)
const net = join(process.env.WINDIR, 'Microsoft.NET/Framework64/v4.0.30319')
try {
  execFileSync(join(net, 'csc.exe'), ['/nologo', '/utf8output', '/optimize+', '/platform:x64', '/codepage:65001', '/target:winexe', '/out:' + exe, '/win32icon:dist\\icon.ico', '/win32manifest:setup\\app.manifest', '/reference:System.Windows.Forms.dll', '/reference:System.Drawing.dll', 'setup\\Start.cs', '.work\\setup\\StartVersion.cs'], { stdio: 'pipe' })
} catch (e) { throw Error(String(e.stdout)) }
console.log('Manpu.exe', readFileSync(exe).length, 'байт')
