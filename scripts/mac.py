"""Package Electron on any host without unpacking macOS symlinks on Windows."""
import hashlib
import json
import plistlib
import shutil
import sys
import urllib.request
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED

work = Path('.work/portable')
work.mkdir(parents=True, exist_ok=True)
Path('release').mkdir(exist_ok=True)
pkg = json.loads(Path('package.json').read_text(encoding='utf8'))
packages = json.loads(Path('package-lock.json').read_text(encoding='utf8'))['packages']
electron = packages['node_modules/electron']['version']
digests = {
    '45.8.2': {
        'arm64': '4b70082b29acbb746d1a0d4f20290ca7f988f2c07a29a2082b2b3b88bac79b1e',
        'x64': '5f24b6b10fdc4c40ca1ff4927cc4f7f29a3743f63230a4970d10c282f5b8ab2f',
    }
}
base = 'Manpu.app/Contents/'
app = base + 'Resources/app/'


def build(arch):
    runtime = work / f'electron-v{electron}-darwin-{arch}.zip'
    if not runtime.exists():
        url = f'https://github.com/electron/electron/releases/download/v{electron}/{runtime.name}'
        urllib.request.urlretrieve(url, runtime)
    with runtime.open('rb') as binary:
        if hashlib.file_digest(binary, 'sha256').hexdigest() != digests[electron][arch]:
            raise ValueError(f'Check Electron release SHA256 for {runtime}')
    output = Path(f'release/Manpu-macOS-{arch}.zip')
    with ZipFile(runtime) as src, ZipFile(output, 'w', ZIP_DEFLATED, compresslevel=3) as dest:
        for info in src.infolist():
            name = info.filename.replace('Electron.app/', 'Manpu.app/', 1)
            if name == base + 'Resources/default_app.asar':
                continue
            with src.open(info) as reader:
                info.filename = name
                if name == base + 'Info.plist':
                    meta = plistlib.loads(reader.read())
                    meta.pop('ElectronAsarIntegrity', None)
                    meta.update(CFBundleName='Manpu', CFBundleDisplayName='Манпу',
                                CFBundleIdentifier=pkg['build']['appId'],
                                CFBundleVersion=pkg['version'], CFBundleShortVersionString=pkg['version'],
                                CFBundleURLTypes=[dict(CFBundleURLSchemes=['manpu'], CFBundleURLName='Manpu')],
                                LSApplicationCategoryType='public.app-category.entertainment')
                    dest.writestr(info, plistlib.dumps(meta))
                elif name == base + 'Resources/electron.icns':
                    dest.writestr(info, Path('dist/icon.icns').read_bytes())
                else:
                    with dest.open(info, 'w') as writer:
                        shutil.copyfileobj(reader, writer)
        dest.writestr(app + 'package.json', json.dumps({k: pkg[k] for k in ('name', 'main', 'version', 'productName', 'license')}))
        dest.write('LICENSE', app + 'LICENSE')
        for path in Path('dist').iterdir():
            if path.suffix in {'.woff2', '.txt', '.bin', '.cjs', '.js', '.css', '.svg', '.png', '.json', '.html'}:
                dest.write(path, app + path.as_posix())
        for root, dep in packages.items():
            if not root or dep.get('dev'):
                continue
            if not Path(root, 'package.json').is_file():
                raise FileNotFoundError(root)
            for path in Path(root).rglob('*'):
                parts = path.relative_to(root).parts
                if not path.is_file() or set(parts) & {'test', 'tests', 'node_modules', '.git', 'example', 'examples'}:
                    continue
                if 'prebuilds' in parts and ('darwin-' + arch not in parts or path.suffix != '.node'):
                    continue
                dest.write(path, app + path.as_posix())
    with ZipFile(output) as packed:
        assert packed.testzip() is None
        assert packed.getinfo(base + 'MacOS/Electron').external_attr >> 16 & 0o111
        assert packed.getinfo(base + 'Frameworks/Electron Framework.framework/Versions/Current').external_attr >> 28 == 10
        for dep in ['sodium-native', 'udx-native']:
            packed.getinfo(app + f'node_modules/{dep}/prebuilds/darwin-{arch}/{dep}.node')
        packed.getinfo(app + pkg['main'])
    print(output)


for cpu in sys.argv[1:] or digests[electron]:
    build(cpu)
