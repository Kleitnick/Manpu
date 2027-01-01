import { execFileSync } from 'node:child_process'
import { copyFileSync, readdirSync, mkdirSync, existsSync, readFileSync, writeFileSync, mkdtempSync } from 'node:fs'
import { resolve, join, delimiter } from 'node:path'
import { randomBytes } from 'node:crypto'

const version = JSON.parse(readFileSync('package.json', 'utf8')).version
const code = version.split('.').reduce((n, part) => n * 100 + Number(part), 0)
const sdk = process.env.ANDROID_HOME
const tools = sdk ? join(sdk, 'build-tools', '35.0.0') : resolve('.work/portable/android-15')
const android = sdk ? join(sdk, 'platforms/android-35/android.jar') : resolve('.work/portable/android-35/android.jar')
const bin = name => join(tools, name + (process.platform === 'win32' ? '.exe' : ''))
mkdirSync('.work', { recursive: true })
const dir = mkdtempSync(resolve('.work/apk-'))
const run = (exe, args, cwd = process.cwd()) => execFileSync(exe, args, { stdio: 'inherit', cwd })
const java = (jar, args) => run('java', ['-Djava.io.tmpdir=' + dir, '-cp', join(tools, 'lib', jar + '.jar'), ...args])
const res = join(dir, 'res'), classes = join(dir, 'classes')
mkdirSync(join(res, 'drawable-nodpi'), { recursive: true })
mkdirSync(classes)
copyFileSync('release/mobile/icon-192.png', join(res, 'drawable-nodpi/manpu.png'))
run(bin('aapt2'), ['compile', '--dir', res, '-o', join(dir, 'res.zip')])
run(bin('aapt2'), ['link', '-I', android, '--min-sdk-version', '26', '--target-sdk-version', '35',
  '--version-name', version, '--version-code', String(code), '--manifest', 'mobile/android/AndroidManifest.xml',
  '-A', 'release/mobile', '-o', join(dir, 'app.apk'), join(dir, 'res.zip')])
run('javac', ['-encoding', 'UTF-8', '-source', '8', '-target', '8', '-bootclasspath', [join(tools, 'core-lambda-stubs.jar'), android].join(delimiter), '-d', classes, 'mobile/android/MainActivity.java'])
java('d8', ['com.android.tools.r8.D8', '--lib', android, '--min-api', '26', '--output', dir,
  ...readdirSync(classes, { recursive: true }).filter(f => f.endsWith('.class')).map(f => join(classes, f))])
run(bin('aapt'), ['add', 'app.apk', 'classes.dex'], dir)
run(bin('zipalign'), ['-f', '4', 'app.apk', 'aligned.apk'], dir)

const keys = resolve('.work/android-signing')
mkdirSync(keys, { recursive: true, mode: 0o700 })
const key = join(keys, 'manpu.p12'), password = join(keys, 'password')
if (!existsSync(key)) {
  writeFileSync(password, randomBytes(32).toString('hex'), { mode: 0o600, flag: 'wx' })
  run('keytool', ['-genkeypair', '-keystore', key, '-storepass:file', password, '-storetype', 'PKCS12',
    '-alias', 'manpu', '-keyalg', 'RSA', '-keysize', '3072', '-validity', '10000', '-dname', 'CN=Manpu'])
}
const apk = 'release/Manpu-Android.apk'
const sign = args => java('apksigner', ['com.android.apksigner.ApkSignerTool', ...args])
sign(['sign', '--ks', key, '--ks-pass', 'file:' + password, '--v4-signing-enabled', 'false', '--out', apk, join(dir, 'aligned.apk')])
sign(['verify', '--verbose', apk])
run(bin('zipalign'), ['-c', '4', apk])
