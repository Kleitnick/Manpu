// What makes each month different besides its living picture: the letters, the place of the words and the way covers move.
import '@fontsource/forum/cyrillic-400.css'
import '@fontsource/forum/latin-400.css'
import '@fontsource/poiret-one/cyrillic-400.css'
import '@fontsource/poiret-one/latin-400.css'
import '@fontsource/old-standard-tt/cyrillic-400-italic.css'
import '@fontsource/old-standard-tt/latin-400-italic.css'
import '@fontsource/cormorant/cyrillic-500.css'
import '@fontsource/cormorant/latin-500.css'
import '@fontsource/philosopher/cyrillic-700.css'
import '@fontsource/philosopher/latin-700.css'
import '@fontsource/oswald/cyrillic-500.css'
import '@fontsource/oswald/latin-500.css'
import '@fontsource/comfortaa/cyrillic-500.css'
import '@fontsource/comfortaa/latin-500.css'
import '@fontsource/yeseva-one/cyrillic-400.css'
import '@fontsource/yeseva-one/latin-400.css'
import '@fontsource/playfair-display/cyrillic-500-italic.css'
import '@fontsource/playfair-display/latin-500-italic.css'
import '@fontsource/press-start-2p/cyrillic-400.css'
import '@fontsource/press-start-2p/latin-400.css'
import '@fontsource/marck-script/cyrillic-400.css'
import '@fontsource/marck-script/latin-400.css'
import '@fontsource-variable/unbounded/wght.css'

export type Spot = { x: number; y: number; s: number; r: number; z?: number; o?: number }
export type Month = {
  name: string; of: string; line: string
  font: string; weight: number; italic?: boolean; size: number; track: number; lead: number
  ink: string; soft: string; accent: string; shade: string
  // Where the words stand in percent of the screen: from the left, from the top (below zero means from the bottom), the side and the width.
  at: [number, number, 'left' | 'center' | 'right', number]
  shape: 'card' | 'circle' | 'plate' | 'window' | 'tape' | 'bead' | 'strip'
  // Place of cover i of n at the moment t, in hundredths of the smaller side from the middle of the screen.
  place(i: number, n: number, t: number, wide: number): Spot
  poster: [number, 'left' | 'center']
}
const mid = (i: number, n: number) => i - (n - 1) / 2
const wave = Math.sin
const loop = (x: number, span: number) => ((x % span) + span) % span - span / 2

export const months: Month[] = [
  { name: 'Январь', of: 'января', line: 'первый рассвет года', font: 'Forum', weight: 400, size: 1.25, track: -0.02, lead: 0.98, ink: '#fff4e6', soft: '#ffd9c2', accent: '#ffd27d', shade: 'linear-gradient(transparent 40%, rgb(38 14 48 / 72%))', at: [50, -11, 'center', 70], shape: 'plate', poster: [0.66, 'center'],
    // Wooden plates with wishes sway on their strings.
    place: (i, n, t, w) => ({ x: mid(i, n) * Math.min(22, (w * 92) / n), y: -36 + Math.abs(mid(i, n)) * 2.2, s: 0.86, r: wave(t * 0.9 + i * 1.3) * 4.5 }) },
  { name: 'Февраль', of: 'февраля', line: 'город под снегом', font: 'Comfortaa', weight: 500, size: 0.9, track: -0.045, lead: 1.06, ink: '#f4f1ff', soft: '#c9c2f2', accent: '#ffb27a', shade: 'linear-gradient(100deg, rgb(10 8 34 / 78%), transparent 62%)', at: [7, 13, 'left', 50], shape: 'window', poster: [0.12, 'left'],
    // Windows of a night train go past.
    place: (i, n, t, w) => ({ x: loop(i * 27 - t * 6, Math.max(n * 27, w * 100 + 40)), y: 29, s: 0.94, r: 0 }) },
  { name: 'Март', of: 'марта', line: 'тушь ещё не высохла', font: 'Old Standard TT', weight: 400, italic: true, size: 1.02, track: -0.025, lead: 1.04, ink: '#15141a', soft: '#4b4850', accent: '#b3201a', shade: 'none', at: [50, 46, 'center', 36], shape: 'strip', poster: [0.42, 'center'],
    // Sheets lie on both sides of the circle.
    place: (i, n, t, w) => { const side = i % 2 ? 1 : -1, k = Math.floor(i / 2); return { x: side * (w * 50 - 13 - (k % 2) * 17), y: -27 + Math.floor(k / 2) * 46 + (k % 2) * 14 + wave(t * 0.4 + i) * 0.8, s: 0.82, r: side * (4 - k * 3) } } },
  { name: 'Апрель', of: 'апреля', line: 'лепестки на воде', font: 'Cormorant', weight: 500, size: 1.34, track: -0.045, lead: 0.92, ink: '#40163a', soft: '#6d3560', accent: '#c22e63', shade: 'linear-gradient(95deg, rgb(255 226 234 / 76%), transparent 60%)', at: [7, 13, 'left', 46], shape: 'card', poster: [0.1, 'left'],
    // They float at the line of the water and see themselves in it.
    place: (i, n, t, w) => ({ x: mid(i, n) * Math.min(21, (w * 88) / n) + wave(t * 0.35 + i) * 1.4, y: 21 + wave(t * 0.8 + i * 1.7) * 1.3, s: 0.74, r: wave(t * 0.5 + i * 2) * 3 }) },
  { name: 'Май', of: 'мая', line: 'солнце на дне пруда', font: 'Philosopher', weight: 700, size: 1.1, track: -0.035, lead: 1, ink: '#f3fff8', soft: '#bfeadb', accent: '#ff9a5c', shade: 'radial-gradient(circle at 50% 50%, rgb(0 40 42 / 62%), transparent 58%)', at: [50, 50, 'center', 52], shape: 'circle', poster: [0.4, 'center'],
    // Round like leaves of a lotus, they turn slowly around the words.
    place: (i, n, t, w) => { const a = (i / n) * 6.283 + t * 0.07; return { x: Math.cos(a) * Math.min(w * 50 - 12, 62), y: wave(a) * 36 + wave(t * 0.9 + i) * 0.8, s: 0.78, r: wave(t * 0.6 + i) * 5 } } },
  { name: 'Июнь', of: 'июня', line: 'дождь стучит в окно', font: 'Oswald', weight: 500, size: 1.3, track: -0.03, lead: 1.02, ink: '#ffffff', soft: '#c3cdf5', accent: '#ff5fa2', shade: 'linear-gradient(90deg, rgb(8 8 28 / 66%), transparent 70%)', at: [8, 28, 'left', 44], shape: 'card', poster: [0.56, 'left'],
    // Behind the wet glass everything is soft.
    place: (i, n, t, w) => ({ x: w * (6 + (i % 3) * 17) + wave(t * 0.25 + i * 2) * 2, y: -27 + Math.floor(i / 3) * 30 + wave(t * 0.3 + i) * 1.6, s: 0.92 + (i % 2) * 0.14, r: wave(i * 3) * 5, o: 0.9 }) },
  { name: 'Июль', of: 'июля', line: 'желания среди звёзд', font: 'Poiret One', weight: 400, size: 1.28, track: -0.03, lead: 1, ink: '#f5f0ff', soft: '#c7b9f2', accent: '#ffe2a6', shade: 'linear-gradient(transparent 48%, rgb(4 4 18 / 88%) 78%)', at: [50, -6, 'center', 80], shape: 'bead', poster: [0.7, 'center'],
    // A constellation: every cover is a star of it.
    place: (i, n, t, w) => ({ x: mid(i, n) * Math.min(21, (w * 84) / n), y: -20 + wave(i * 2.1) * 13 + wave(t * 0.5 + i) * 0.9, s: 0.66 + 0.16 * Math.abs(wave(i * 1.7)), r: 0 }) },
  { name: 'Август', of: 'августа', line: 'ночь фейерверков', font: 'Yeseva One', weight: 400, size: 1.1, track: -0.03, lead: 1.02, ink: '#fff3dd', soft: '#ffc9a0', accent: '#ff8a4c', shade: 'linear-gradient(transparent 52%, rgb(10 6 26 / 76%) 82%)', at: [50, -6, 'center', 76], shape: 'bead', poster: [0.72, 'center'],
    // They fly up one after another and stay in the sky.
    place: (i, n, t, w) => { const go = Math.min(1, Math.max(0, (t - 0.25 - i * 0.22) / 1.1)), e = 1 - (1 - go) ** 3; return { x: mid(i, n) * Math.min(21, (w * 88) / n), y: 60 + (-78 + Math.abs(wave(i * 2.3)) * 15 - 60 + 60) * e - 2 * e + wave(t * 0.7 + i) * 0.7, s: 0.3 + 0.56 * e, r: (1 - e) * 20 * (i % 2 ? 1 : -1) } } },
  { name: 'Сентябрь', of: 'сентября', line: 'вечер полной луны', font: 'Playfair Display', weight: 500, italic: true, size: 1.08, track: -0.035, lead: 1.02, ink: '#fff2d6', soft: '#d9c39a', accent: '#ffcf7a', shade: 'linear-gradient(transparent 50%, rgb(4 10 22 / 82%) 84%)', at: [50, -5, 'center', 76], shape: 'card', poster: [0.72, 'center'],
    // Moons of the moon: a ring that goes behind it and comes back in front.
    place: (i, n, t) => { const a = (i / n) * 6.283 + t * 0.16, d = wave(a); return { x: Math.cos(a) * 58, y: -12 + d * 11, s: 0.56 + 0.3 * (d + 1) * 0.5 + 0.06, r: Math.cos(a) * -7, z: d > 0 ? 3 : 0, o: 0.55 + 0.45 * ((d + 1) / 2) } } },
  { name: 'Октябрь', of: 'октября', line: 'перемотай на начало', font: 'Press Start 2P', weight: 400, size: 0.54, track: -0.06, lead: 1.5, ink: '#fff6ff', soft: '#ffb1e4', accent: '#35e0ff', shade: 'linear-gradient(transparent 46%, rgb(14 0 34 / 72%) 78%)', at: [50, -8, 'center', 84], shape: 'tape', poster: [0.72, 'center'],
    // Tapes on a shelf, the picture jumps now and then.
    place: (i, n, t, w) => { const jump = Math.floor(t * 9) % 31 === i * 3 ? 2.4 : 0; return { x: mid(i, n) * Math.min(20, (w * 82) / n) + jump, y: -21 + (i % 2) * 5, s: 0.84, r: 0 } } },
  { name: 'Ноябрь', of: 'ноября', line: 'листья падают медленно', font: 'Marck Script', weight: 400, size: 1.3, track: -0.03, lead: 0.98, ink: '#fff4e2', soft: '#ffd7a8', accent: '#ffc24d', shade: 'linear-gradient(95deg, rgb(70 20 10 / 80%), rgb(70 20 10 / 30%) 48%, transparent 66%)', at: [7, 30, 'left', 46], shape: 'card', poster: [0.58, 'left'],
    // They sway down like leaves and come again from above.
    place: (i, n, t, w) => { const y = loop(i * (150 / n) + t * 3.4, 150); return { x: w * (4 + ((i * 37) % 44)) + wave(t * 0.7 + i * 2) * 6, y, s: 0.8 + (i % 3) * 0.1, r: wave(t * 0.7 + i * 2 + 0.6) * 15 } } },
  { name: 'Декабрь', of: 'декабря', line: 'сияние над лесом', font: 'Unbounded Variable', weight: 300, size: 0.84, track: -0.055, lead: 1.1, ink: '#effffb', soft: '#a9ded3', accent: '#7dffd0', shade: 'linear-gradient(transparent 46%, rgb(3 12 24 / 86%) 80%)', at: [7, -9, 'left', 62], shape: 'bead', poster: [0.68, 'left'],
    // Lights of a garland between two trees.
    place: (i, n, t, w) => { const k = mid(i, n) / Math.max(1, (n - 1) / 2); return { x: k * (w * 50 - 14), y: -20 - k * k * 17 + wave(t * 0.8 + i) * 0.8, s: 0.72, r: wave(t * 0.9 + i * 1.4) * 4 } } },
]

