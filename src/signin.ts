import { BrowserWindow, type Session, type WebContents } from 'electron'
import { signInWays, type SignInWay } from './model.ts'
import { sessionToken, signInHost } from './account.ts'

export const signInSite = 'ru.yummyani.me'
const secure = { sandbox: true, contextIsolation: true, nodeIntegration: false, webSecurity: true }

export class SignIn {
  private window?: BrowserWindow
  private ses: Session
  private parent: () => BrowserWindow
  constructor(ses: Session, parent: () => BrowserWindow) {
    this.ses = ses
    this.parent = parent
    ses.setPermissionRequestHandler((_w, _p, done) => done(false))
    ses.setPermissionCheckHandler(() => false)
    ses.on('will-download', (e) => e.preventDefault())
  }
  private guard(w: WebContents, window: BrowserWindow) {
    const name = () => {
      // The person always sees whose page asks for the password.
      if (!window.isDestroyed()) window.setTitle('Вход: ' + (signInHost(w.getURL()) ?? 'YummyID'))
    }
    const check = (e: { preventDefault(): void }, url: string) => {
      if (!signInHost(url)) e.preventDefault()
    }
    w.on('will-navigate', (e) => check(e, e.url))
    w.on('will-redirect', (e) => { if (e.isMainFrame) check(e, e.url) })
    w.on('page-title-updated', (e) => { e.preventDefault(); name() })
    w.on('did-navigate', name)
    w.setWindowOpenHandler(({ url }) =>
      url === 'about:blank' || signInHost(url)
        ? { action: 'allow', overrideBrowserWindowOptions: { width: 560, height: 700, parent: window, autoHideMenuBar: true, webPreferences: { ...secure, session: this.ses } } }
        : { action: 'deny' })
    w.on('did-create-window', (child) => this.guard(child.webContents, child))
  }
  private make(show: boolean) {
    const parent = this.parent()
    const window = new BrowserWindow({ width: 520, height: 780, show, title: 'Вход: YummyID', autoHideMenuBar: true, minimizable: false, backgroundColor: '#ffffff',
      ...(show ? { parent, modal: false } : {}), webPreferences: { ...secure, session: this.ses } })
    this.guard(window.webContents, window)
    return window
  }
  // The website's own page asks for its session, exactly as its script does.
  private async read(w: WebContents) {
    const url = w.getURL()
    if (signInHost(url) !== signInSite || new URL(url).pathname.startsWith('/_yummyid/')) return ''
    const raw = await w.executeJavaScriptInIsolatedWorld(77, [{ code: "fetch('/_yummyid/state',{credentials:'same-origin',cache:'no-store'}).then(r=>r.json()).catch(()=>null)" }])
    return sessionToken(raw)
  }
  async open(way: SignInWay): Promise<string> {
    if (!signInWays.includes(way)) throw Error('Неизвестный способ входа.')
    this.window?.destroy()
    const window = this.make(true), w = window.webContents
    this.window = window
    return new Promise((resolve, reject) => {
      let done = false, pressed = false
      const finish = (token: string, error = '') => {
        if (done) return
        done = true
        if (this.window === window) this.window = undefined
        if (!window.isDestroyed()) window.destroy()
        if (token) resolve(token)
        else reject(Error(error))
      }
      window.on('closed', () => finish('', 'Окно входа закрыто.'))
      w.on('did-finish-load', async () => {
        if (done) return
        const host = signInHost(w.getURL())
        try {
          if (host === signInSite) {
            const token = await this.read(w)
            if (token) finish(token)
          } else if (host === 'auth.yummyid.me' && !pressed && way !== 'mail' && way !== 'register' && way !== 'reset') {
            pressed = true
            // Only presses the button the person has already chosen in the app.
            await w.executeJavaScript(way === 'passkey' ? 'document.getElementById("passkey")?.click()' : `document.querySelector('[data-provider="${way}"]')?.click()`, true)
          }
        } catch {}
      })
      w.on('did-fail-load', (_e, code, _text, _url, main) => { if (main && code !== -3) finish('', 'Страница входа не открылась. Проверьте подключение.') })
      const prompt = way === 'register' || way === 'reset' ? '&prompt=' + way : ''
      w.loadURL(`https://${signInSite}/_yummyid/login?return=${encodeURIComponent('/robots.txt')}&lang=ru${prompt}`).catch(() => {})
    })
  }
  // The site keeps the session alive in its cookies, so a fresh key can be taken without asking again.
  async refresh(): Promise<string> {
    const window = this.make(false)
    try {
      await window.loadURL(`https://${signInSite}/robots.txt`)
      return await this.read(window.webContents)
    } catch {
      return ''
    } finally {
      window.destroy()
    }
  }
  async forget() {
    this.window?.destroy()
    await this.ses.clearStorageData()
  }
}
