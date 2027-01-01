import { packShelf, type Device } from './device.ts'

// Shows the same pieces of iOS that the person sees around this page, in their real size, and where to press them.
type Step = { text: string; note?: string; scene: string; tap: string }
const svg = (d: string) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`
const icon = {
  share: svg('<path d="M12 15V3.5M8.2 7 12 3.2 15.8 7M8 10H6.500A1.5 1.5 0 0 0 5 11.500v8A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.500v-8a1.5 1.5 0 0 0-1.5-1.500H16"/>'),
  dots: svg('<g fill="currentColor" stroke="none"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></g>'),
  page: svg('<path d="M5 7.500h14M5 12h14M5 16.500h9"/>'),
  plus: svg('<rect x="4" y="4" width="16" height="16" rx="3.5"/><path d="M12 8.500v7M8.5 12h7"/>'),
  back: svg('<path d="m14.5 4.5-7.5 7.5 7.5 7.5"/>'), next: svg('<path d="m9.5 4.5 7.5 7.5-7.5 7.5"/>'),
  book: svg('<path d="M12 6.500C10 5 7.5 4.5 4 4.500V18c3.5 0 6 .5 8 2 2-1.5 4.5-2 8-2V4.500c-3.5 0-6 .5-8 2zV20"/>'), tabs: svg('<rect x="4" y="8" width="12" height="12" rx="2.5"/><path d="M8 5.500A1.5 1.5 0 0 1 9.5 4H18a2 2 0 0 1 2 2v8.500a1.5 1.5 0 0 1-1.5 1.5"/>'),
  copy: svg('<rect x="9" y="9" width="11" height="11" rx="2.5"/><path d="M15 6V5.500A1.5 1.5 0 0 0 13.5 4h-8A1.5 1.5 0 0 0 4 5.500v8A1.5 1.5 0 0 0 5.5 15H6"/>'), star: svg('<path d="m12 4 2.4 5 5.6.7-4.1 3.8 1.1 5.5-5-2.8-5 2.8 1.1-5.500L4 9.7 9.6 9z"/>'),
}
const shareFirst = (d: Device) => d.pad || d.ios === 18 || d.browser === 'other'
function stepsFor(d: Device): Step[] {
  const share = `Нажмите ${icon.share} «Поделиться»`
  const rest: Step[] = [
    { text: 'Выберите «На экран „Домой“»', note: d.ios >= 26 ? 'Если пункта нет, пролистайте вниз или нажмите «Показать больше»' : 'Если пункта нет, пролистайте список вниз', scene: 'sheet', tap: 'home' },
    { text: 'Нажмите «Добавить»', note: '«Открыть как веб-приложение» не выключайте', scene: 'add', tap: 'add' },
    { text: 'Откройте Манпу с экрана «Домой»', scene: 'done', tap: 'app' },
  ]
  if (shareFirst(d)) return [{ text: share, note: d.pad ? 'Справа вверху, рядом с адресом' : d.browser === 'other' ? 'В адресной строке или в меню браузера' : 'Внизу экрана, посередине', scene: 'page', tap: 'share' }, ...rest]
  return [{ text: `Нажмите ${d.ios === 27 ? icon.page : icon.dots} внизу экрана`, scene: 'page', tap: 'menu' }, { text: share, scene: 'menu', tap: 'share' }, ...rest]
}
function stage(d: Device) {
  const row = (name: string, i: string, tap = '') => `<li${tap ? ` data-tap="${tap}"` : ''}><span>${name}</span>${i}</li>`, host = location.hostname.length > 9 ? location.hostname : 'kleitnick.github.io'
  const bar = d.pad || d.browser === 'other' ? `<div class="s-top"><i>${icon.back}</i><b>${host}</b><i data-tap="share">${icon.share}</i></div>`
    : d.ios === 18 ? `<div class="s-old"><b>${host}</b><div><i>${icon.back}</i><i class="dim">${icon.next}</i><i data-tap="share">${icon.share}</i><i>${icon.book}</i><i>${icon.tabs}</i></div></div>`
    : `<div class="s-glass"><i>${icon.back}</i><b>${d.ios === 27 ? `<i data-tap="menu">${icon.page}</i>` : ''}${host}</b><i${d.ios === 26 ? ' data-tap="menu"' : ''}>${d.ios === 27 ? icon.tabs : icon.dots}</i></div>`
  const head = '<img src="icon-180.png" alt=""><div><b>Манпу</b><small>' + host + '</small></div>'
  return `<div class="scr v${d.ios}${d.pad ? ' pad' : ''}${bar.includes('s-top') ? ' top' : ''}">
    <img class="shot" src="shot.jpg" alt="">${bar}
    <ul class="pop">${row('Поделиться', icon.share, shareFirst(d) ? '' : 'share')}${row('Добавить закладку', icon.book)}${row('В избранное', icon.star)}</ul>
    <div class="sheet"><header>${head}</header><ul>${row('Скопировать', icon.copy)}${row('Добавить закладку', icon.book)}${row('На экран «Домой»', icon.plus, 'home')}</ul></div>
    <div class="dialog"><header><span>Отменить</span><b>На экран «Домой»</b><span data-tap="add">Добавить</span></header><div class="one">${head}</div><div class="two"><span>Открыть как веб-приложение</span><i></i></div></div>
    <div class="desk">${'<u></u>'.repeat(d.pad ? 8 : 5)}<span data-tap="app"><img src="icon-180.png" alt=""><small>Манпу</small></span></div>
    <em class="finger"></em></div>`
}
export function showInstall(d: Device) {
  document.title = 'Установить Манпу'
  const root = document.getElementById('root')!, name = d.pad ? 'iPad' : 'iPhone', saved = packShelf(localStorage), address = location.origin + location.pathname
  root.className = 'install' + (d.pad ? ' on-pad' : '')
  const copy = async (button: HTMLButtonElement, text: string, done: string) => {
    const old = button.textContent
    try { await navigator.clipboard.writeText(text); button.textContent = done } catch { button.textContent = 'Не вышло скопировать' }
    setTimeout(() => { button.textContent = old }, 2600)
  }
  const top = `<header class="hi"><img src="icon-180.png" alt=""><div><h1>Манпу</h1><p>Просмотр аниме, бесплатно</p></div></header>`
  if (d.browser === 'inside') {
    root.innerHTML = `<main class="lone">${top}<section><h2>Откройте в Safari</h2><p>Здесь ссылка открылась внутри другого приложения, отсюда Манпу не установить. Скопируйте адрес и вставьте его в Safari.</p><code>${address.replace('https://', '')}</code><button class="go">Скопировать адрес</button></section></main>`
    const b = root.querySelector<HTMLButtonElement>('.go')!
    b.onclick = () => void copy(b, address, 'Скопировано')
    return
  }
  let now = d, at = 0, timer = 0, steps: Step[] = []
  root.innerHTML = `<main>${top}<p class="why">На ${name} Манпу работает только как приложение. Добавьте его на экран «Домой», App Store для этого не нужен.</p>
    <section class="show" aria-hidden="true"></section>
    <section class="how"><ol></ol>
    ${d.browser === 'safari' ? `<div class="ver" role="group" aria-label="Версия системы"><span>Ваша версия системы</span>${([18, 26, 27] as const).map((v) => `<button data-v="${v}">${v === 18 ? '18 и старше' : v}</button>`).join('')}</div>` : ''}
    ${saved ? '<div class="keep"><p>В Safari у вас уже есть полка. Сама она не перенесётся: скопируйте её здесь и вставьте в приложении при первом запуске.</p><button class="go">Скопировать полку</button></div>' : ''}
    <details><summary>Иконка есть, но снова открывается Safari</summary><p>Она добавилась как закладка. Удалите иконку и добавьте ещё раз, не выключая «Открыть как веб-приложение».</p></details></section></main>`
  const show = root.querySelector<HTMLElement>('.show')!, list = root.querySelector('ol')!, keep = root.querySelector<HTMLButtonElement>('.keep .go')
  if (keep) keep.onclick = () => void copy(keep, saved, 'Полка скопирована')
  const go = (i: number, slow = false) => {
    at = i % steps.length
    clearTimeout(timer)
    const s = steps[at], scr = show.querySelector<HTMLElement>('.scr')!, finger = scr.querySelector<HTMLElement>('.finger')!
    scr.dataset.scene = s.scene
    scr.classList.remove('press')
    ;[...list.children].forEach((li, k) => { li.className = k === at ? 'on' : ''; li.querySelector('button')!.setAttribute('aria-current', k === at ? 'step' : 'false') })
    // The press comes when the button has come to its place.
    timer = window.setTimeout(() => {
      const spot = [...scr.querySelectorAll<HTMLElement>(`[data-tap="${s.tap}"]`)].at(-1)!.getBoundingClientRect(), box = scr.getBoundingClientRect()
      finger.style.left = spot.x + spot.width / 2 - box.x + 'px'
      finger.style.top = spot.y + Math.min(spot.height / 2, 40) - box.y + 'px'
      scr.classList.add('press')
      timer = window.setTimeout(() => {
        if (s.scene !== 'done') return go(at + 1)
        scr.dataset.scene = 'open'
        scr.classList.remove('press')
        timer = window.setTimeout(() => go(0), 2400)
      }, slow ? 6000 : 2300)
    }, 700)
  }
  const fill = () => {
    steps = stepsFor(now)
    show.innerHTML = stage(now)
    list.innerHTML = steps.map((s, i) => `<li><button><i>${i + 1}</i><span>${s.text}${s.note ? `<small>${s.note}</small>` : ''}</span></button></li>`).join('')
    list.querySelectorAll('button').forEach((b, i) => { b.onclick = () => go(i, true) })
    root.querySelectorAll<HTMLButtonElement>('.ver button').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.v) === now.ios)))
    go(0)
  }
  root.querySelectorAll<HTMLButtonElement>('.ver button').forEach((b) => { b.onclick = () => { now = { ...now, ios: Number(b.dataset.v) as Device['ios'] }; fill() } })
  matchMedia('(display-mode: standalone)').addEventListener('change', (e) => { if (e.matches) location.reload() })
  addEventListener('resize', () => go(at))
  fill()
}
