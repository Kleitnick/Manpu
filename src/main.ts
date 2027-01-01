import { app, BrowserWindow, ClipboardItem, dialog, session, clipboard, ipcMain, Menu, nativeTheme, protocol, safeStorage, shell } from 'electron'
import { randomUUID } from 'node:crypto'
import { writeFile } from 'node:fs/promises'
import { AccountService } from './account.ts'
import { SignIn } from './signin.ts'
import { Community, outsideLink } from './community.ts'
import { dirname, join } from 'node:path'
import { Network, secure, schemes } from './network.ts'
import { Library } from './store.ts'
import { proxy, normalizeConfig, slugOK, type API, type Card } from './model.ts'
import { uuid } from './manga.ts'
import { Places } from './places.ts'
import { makeTaste } from './taste.ts'
import { makeRecap, recapMonths } from './recap.ts'
import { Player } from './player.ts'
import { Friends, scheme } from './friends.ts'
import { DirectLink } from './link.ts'
// The library stays where version 0.1.0 created it, whatever the product is called.
app.setPath('userData', process.env.MANPU_PROFILE || join(app.getPath('appData'), 'YummyAnime'))
app.commandLine.appendSwitch('lang', 'ru')
// Movement is part of this app and has its own switch, so the Windows setting does not freeze it.
app.commandLine.appendSwitch('force-prefers-no-reduced-motion')
app.commandLine.appendSwitch('enable-smooth-scrolling')
protocol.registerSchemesAsPrivileged(schemes)
if (!app.requestSingleInstanceLock()) app.quit()
else {
  let win: BrowserWindow
  // An invitation opened from outside comes as an argument of the program.
  const linkIn = (args: string[]) => args.find((a) => a.toLowerCase().startsWith(scheme))
  let invited: ((link: string) => void) | undefined
  app.on('second-instance', (_e, args) => {
    const link = linkIn(args)
    if (link) invited?.(link)
    if (win) {
      if (win.isMinimized()) win.restore()
      win.show()
      win.focus()
    }
  })
  let initialLink = linkIn(process.argv)
  const mac = process.platform === 'darwin'
  app.on('open-url', (event, url) => {
    event.preventDefault()
    if (!linkIn([url])) return
    if (invited) { invited(url); win.show() }
    else initialLink = url
  })
  app
    .whenReady()
    .then(async () => {
      Menu.setApplicationMenu(mac ? Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }, { role: 'windowMenu' }]) : null)
      nativeTheme.themeSource = 'dark'
      const db = new Library(join(app.getPath('userData'), 'yummy.sqlite'))
      const ses = session.fromPartition('persist:yummy')
      const net = new Network(ses, db)
      await net.set(net.config)
      const talk = new Community(net.talk, db, () => net.config.token)
      // Sign-in has its own cookies, apart from the catalogue and the players.
      const accountSession = session.fromPartition('persist:account')
      await accountSession.setProxy(proxy(net.config))
      const signIn = new SignIn(accountSession, () => win)
      const places = new Places(db, (key) => session.fromPartition('persist:place-' + key), () => win)
      const vault = {
        seal: (s: string) => (safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(s).toString('base64') : undefined),
        open: (s: string) => {
          try {
            return safeStorage.decryptString(Buffer.from(s, 'base64'))
          } catch {}
        },
      }
      const account = new AccountService(((url, init) => ses.fetch(String(url), init)) as typeof fetch, db, vault, () => net.config.token, () => signIn.refresh())
      const device = db.get<string>('device')?.value ?? randomUUID()
      db.set('device', device)
      const ping = () => {
        if (net.config.presence) account.ping(device).catch(() => {})
      }
      setInterval(ping, 270_000)
      const buttons = { color: '#07070800', symbolColor: '#b5aeb8', height: 40 }
      win = new BrowserWindow({
        title: 'Манпу',
        icon: join(__dirname, 'icon.png'),
        show: false,
        width: 1370,
        height: 875,
        minWidth: 880,
        minHeight: 610,
        backgroundColor: '#070708',
        // The page draws its own top line, Windows only adds the three buttons to it.
        titleBarStyle: 'hidden',
        ...(mac ? { trafficLightPosition: { x: 14, y: 25 } } : { titleBarOverlay: buttons }),
        autoHideMenuBar: true,
        webPreferences: { ...secure, session: ses, preload: join(__dirname, 'preload.cjs') },
      })
      // A button pinned to the taskbar starts the small file, which reads the program in one piece.
      const starter = join(dirname(process.execPath), 'Manpu.exe')
      if (process.execPath.endsWith('ManpuApp.exe')) win.setAppDetails({ appId: 'local.personal.manpu', appIconPath: starter, appIconIndex: 0, relaunchCommand: '"' + starter + '"', relaunchDisplayName: 'Манпу' })
      win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
      win.webContents.on('will-navigate', (e) => e.preventDefault())
      // The window buttons must not lie over a video that fills the screen.
      if (!mac) win.on('enter-full-screen', () => win.setTitleBarOverlay({ color: '#00000000', symbolColor: '#00000000', height: 1 }))
      if (!mac) win.on('leave-full-screen', () => win.setTitleBarOverlay(buttons))
      const player = new Player(win, net)
      const tell = (name: string, value?: unknown) => {
        if (!win.isDestroyed()) win.webContents.send(name, value)
      }
      const friends = new Friends(db, new DirectLink(), vault, {
        now: () => player.now(),
        open(source) {
          if (player.join(source)) return
          tell('open', source.card)
          void player.open(source.card, false, undefined, source)
        },
        detail: (slug) => net.detail(slug),
        person: () => account.me,
        door: () => tell('door'),
        social: (s) => tell('social', s),
        room: (r) => tell('room', r),
        say: (text) => tell('say', text),
        ring() {
          if (!win.isDestroyed() && !win.isFocused()) win.flashFrame(true)
        },
      })
      player.follow = (slug) => friends.follow(slug)
      const card = (c: Card) => {
        if (!slugOK(c.slug) || typeof c.title !== 'string') throw Error('Неверные данные тайтла')
        return c
      }
      // What was watched on the site is added to what was watched here. Nothing is sent to the site.
      const learn = async () => {
        for (let page = 0; page < 30; page++) {
          const { items, size } = await account.watched(page)
          const dated = items.filter((w) => w.at)
          const by = new Map<string, string[]>()
          for (const w of items) by.set(w.slug, [...(by.get(w.slug) ?? []), w.episode])
          let fresh = false
          for (const [slug, episodes] of by) fresh = db.mark(slug, episodes, true) || fresh
          for (const w of dated) db.date(w.slug, w.episode, w.at!)
          if (fresh && !win.isDestroyed()) win.webContents.send('seen', db.seen())
          // The whole history is read once more after the version that learned the dates.
          if (size < 100) { db.set('dated', 1); return }
          if (!fresh && db.get('dated')) return
        }
      }
      const api: Omit<API, 'onStatus' | 'onBack' | 'onSeen' | 'onSocial' | 'onRoom' | 'onOpen' | 'onSay' | 'onDoor' | 'onConfig'> = {
        async init() {
          return { config: net.config, entries: db.entries() }
        },
        async recapMonths() {
          return recapMonths(db)
        },
        recap(month) {
          if (!/^\d{4}-\d{2}$/.test(String(month))) throw Error('Неверный месяц')
          return makeRecap(db, (slug) => net.detail(slug), month)
        },
        async savePicture(png, name) {
          if (!(png instanceof ArrayBuffer) || png.byteLength > 30e6 || new DataView(png).getUint32(0) !== 0x89504e47) throw Error('Неверная картинка')
          const to = await dialog.showSaveDialog(win, { title: 'Сохранить картинку', defaultPath: join(app.getPath('pictures'), String(name).replace(/[^\p{L}\p{N} .,-]/gu, '').slice(0, 80) + '.png'), filters: [{ name: 'Картинка', extensions: ['png'] }] })
          if (to.canceled || !to.filePath) return false
          await writeFile(to.filePath, Buffer.from(png))
          return true
        },
        async places() {
          return places.list()
        },
        placeEnter: (key, how) => places.enter(key, how === 'register' ? 'register' : 'login'),
        placeLeave: (key) => places.leave(key),
        taste: (off) => makeTaste(db, {
          near: (id, people) => net.near(id, people),
          detail: (slug) => net.detail(slug),
          byShikimori: (ids) => net.byShikimori(ids),
          async lists() {
            const a = account.signed ? await account.current() : {}
            if (!a.person) return []
            const id = a.person.id
            return (await Promise.all([0, 2, 3, 4].map((list) => account.list(id, list).then((l) => l.slice(0, 200).map((card) => ({ card, list })), () => [])))).flat()
          },
          outside: () => places.rows(),
        }, Array.isArray(off) ? off.filter(slugOK).slice(0, 200) : []),
        comics: (f) => net.manga.list(typeof f === 'object' && f ? f : {}),
        comicCounts: (ids) => net.manga.counts(Array.isArray(ids) ? ids : []),
        comicGenres: () => net.manga.genres(),
        comicNews: () => net.manga.latest(),
        comic: (id) => net.manga.detail(id),
        comicOf: (anime) => net.manga.of(anime),
        comicPages: (chapter) => net.manga.pages(chapter),
        async comicShelf() {
          return db.comics()
        },
        async comicAct(comic, act) {
          if (!uuid(comic?.key) || typeof comic.title !== 'string' || typeof act !== 'object' || !act) throw Error('Неверные данные манги')
          return db.comic(comic, act)
        },
        backdrops: (kind, id) => talk.backdrops(kind === 'manga' ? 'manga' : 'anime', Math.floor(Number(id)) || 0),
        list: (s, q, p) => {
          if (
            !['top', 'movies', 'ongoing', 'latest', 'search'].includes(s) ||
            !Number.isInteger(p) ||
            p < 1 ||
            p > 2000 ||
            typeof q !== 'string' ||
            q.length > 400
          )
            throw Error('Неверный запрос')
          return net.list(s, q, p)
        },
        detail: (s) => net.detail(s),
        feed: (fresh) => net.feed(fresh === true),
        news: (page) => talk.news(page),
        article: (id) => talk.article(id),
        talk: (kind, id, page, best) => {
          if (!['anime', 'post', 'user', 'shiki-anime', 'shiki-topic'].includes(kind)) throw Error('Неверный запрос')
          return talk.talk(kind, id, page, best === true, account.signed ? account.read : undefined)
        },
        personReviews: (id) => talk.personReviews(id),
        async vote(kind, item, vote) {
          const result = await account.vote(kind, String(item?.id), vote)
          db.like(vote === 1 ? { at: Math.floor(Date.now() / 1000), kind, item: { ...item, ...result, vote } } : undefined, item.id)
          return result
        },
        async liked() {
          return db.liked()
        },
        async seen() {
          return db.seen()
        },
        async markSeen(slug, episodes, on, total) {
          if (!slugOK(slug) || !Array.isArray(episodes) || episodes.length > 5000 || episodes.some((e) => typeof e !== 'string' || e.length > 20)) throw Error('Неверные серии')
          db.mark(slug, episodes, on === true, Number(total) || 0)
          return db.seen()
        },
        latestReviews: () => talk.latestReviews(),
        reviews: (source, id) => talk.reviews(source === 'shikimori' ? 'shikimori' : 'yummy', id),
        async account() {
          const a = await account.current()
          void friends.person(account.me)
          if (a.person) learn().catch(() => {})
          return a
        },
        async signIn(way) {
          const a = await account.accept(await signIn.open(way))
          void friends.person(account.me)
          learn().catch(() => {})
          return a
        },
        async logout() {
          const result = await account.logout()
          await friends.person(undefined, true)
          await signIn.forget()
          return result
        },
        person: (id) => account.user(id),
        personList: (id, list) => account.list(id, list),
        listState: (id) => account.state(id),
        setListState: (id, list) => account.setState(id, list),
        notices: () => account.notices(),
        readNotices: () => account.readNotices(),
        async openLink(url) {
          const safe = outsideLink(url)
          if (!safe) throw Error('Эта ссылка не открывается из приложения.')
          await shell.openExternal(safe)
        },
        async inset(top, right) {
          player.inset(top, right)
        },
        schedule: () => net.schedule(),
        genres: () => net.genres(),
        catalog: (filters) => net.catalog(filters),
        random: (filters) => net.random(filters),
        videos: async (s) => (await net.videos(s)).matrix,
        screenshots: async (s) => (await net.detail(s)).screenshots ?? [],
        viewingOrder: async (s) => (await net.detail(s)).viewingOrder ?? [],
        async favorite(c) {
          return db.toggle(card(c))
        },
        async forget(s) {
          return db.forget(s)
        },
        save: async (c) => {
          const config=await net.set(normalizeConfig(c))
          await accountSession.setProxy(proxy(config))
          player.configure()
          ping()
          return config
        },
        check: () => net.check(),
        async play(c, mirror, videoId) {
          await player.open(card(c), mirror === true)
          if (videoId) player.select(videoId)
        },
        async selectVideo(id) { player.select(id) },
        async confirmHost(host, allow) { player.confirm(host, allow === true) },
        async stop() {
          player.close()
          return db.entries()
        },
        async show(on) {
          player.show(on)
        },
        async social() {
          return friends.view()
        },
        async socialAct(act) {
          if (typeof act !== 'object' || !act || typeof act.do !== 'string') throw Error('Неверный запрос')
          return friends.act(act)
        },
        async copyCode(what) {
          const s = friends.view()
          await clipboard.writeText(what === 'invite' ? s.invite : s.code)
        },
        async copyPicture(png) {
          if (typeof png !== 'string' || png.length > 16e6 || !png.startsWith('data:image/png;base64,')) throw Error('Неверная картинка')
          await clipboard.write([new ClipboardItem({ 'image/png': new Blob([Buffer.from(png.slice(22), 'base64')], { type: 'image/png' }) })])
        },
        async friendTitles(id) {
          return friends.titles(String(id))
        },
        async watchers(slug) {
          return slugOK(slug) ? friends.watchers(slug) : []
        },
        async picture(level, compare) {
          player.picture(level, compare === true)
        },
        async command(k) {
          player.command(k)
        },
      }
      for (const [k, fn] of Object.entries(api))
        ipcMain.handle(k, (e, ...args) => {
          if (e.sender !== win.webContents || e.senderFrame !== win.webContents.mainFrame)
            throw Error('Доступ запрещён')
          return Reflect.apply(fn, api, args)
        })
      win.on('close', () => player.close())
      win.once('closed', () => {
        // Friends see at once that the program was closed.
        void friends.stop().catch(() => {}).finally(() => {
          db.db.close()
          app.quit()
        })
      })
      // Automated checks run beside the user's own window and must not cover it.
      if (process.env.MANPU_QUIET) {
        win.setOpacity(0)
        win.setIgnoreMouseEvents(true)
        win.setSkipTaskbar(true)
        win.webContents.setAudioMuted(true)
      }
      win.once('ready-to-show', () => (process.env.MANPU_QUIET ? win.showInactive() : win.show()))
      await win.loadFile(join(__dirname, 'index.html'))
      void friends.start()
      // Nothing of this is needed for the first screen.
      setTimeout(() => void places.renew().catch(() => {}), 60_000)
      invited = (link) => friends.outside(link)
      if (initialLink) friends.outside(initialLink)
    })
    .catch((e) => {
      console.error(e)
      app.quit()
    })
}
