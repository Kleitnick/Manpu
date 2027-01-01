import './install.css'
import { openShelf, readDevice } from './device.ts'
import { showInstall } from './install.ts'

const standalone = (navigator as Navigator & { standalone?: boolean }).standalone === true || ['standalone', 'fullscreen'].some((m) => matchMedia('(display-mode: ' + m + ')').matches)
const device = readDevice(navigator, standalone)
function openApp() {
  // The styles of the program come only with the program, the page of installation has its own.
  const css = document.createElement('link'), s = document.createElement('script')
  css.rel = 'stylesheet'
  css.href = 'app.css'
  s.src = 'app.js'
  css.onload = css.onerror = () => document.body.append(s)
  document.head.append(css)
}
if (device.place === 'install') showInstall(device)
else {
  openApp()
  // The first start from the icon: a shelf gathered in Safari can be brought along.
  const apple = standalone && (device.pad || /iPhone|iPod/.test(navigator.userAgent))
  if (apple && !localStorage.getItem('moved') && !localStorage.getItem('manpu/entries') && !localStorage.getItem('manpu/marks')) setTimeout(askShelf, 2500)
}
function askShelf() {
  const box = document.createElement('div')
  box.className = 'bring'
  box.innerHTML = '<b>Уже смотрели Манпу в Safari?</b><p>Скопируйте там полку, потом вставьте её сюда.</p><div><button class="go">Вставить полку</button><button>Нет, начать с нуля</button></div>'
  const [paste, skip] = box.querySelectorAll('button'), done = () => { localStorage.setItem('moved', '1'); box.remove() }
  skip.onclick = done
  paste.onclick = async () => {
    try {
      if (!openShelf(await navigator.clipboard.readText(), localStorage)) throw Error()
      done()
      location.reload()
    } catch { box.querySelector('p')!.textContent = 'В буфере нет полки. Откройте Манпу в Safari и нажмите «Скопировать полку».' }
  }
  document.body.append(box)
}
