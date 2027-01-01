const ones = ['', 'один', 'два', 'три', 'четыре', 'пять', 'шесть', 'семь', 'восемь', 'девять', 'десять', 'одиннадцать', 'двенадцать', 'тринадцать', 'четырнадцать', 'пятнадцать', 'шестнадцать', 'семнадцать', 'восемнадцать', 'девятнадцать']
const tens = ['', '', 'двадцать', 'тридцать', 'сорок', 'пятьдесят', 'шестьдесят', 'семьдесят', 'восемьдесят', 'девяносто'], hundreds = ['', 'сто', 'двести', 'триста', 'четыреста', 'пятьсот', 'шестьсот', 'семьсот', 'восемьсот', 'девятьсот']
// Numbers are written in words here: the page speaks like a person and not like a counter.
export function inWords(n: number, she = false): string {
  if (!Number.isInteger(n) || n < 1 || n > 999) return String(n)
  const last = n % 100 < 20 ? [ones[n % 100]] : [tens[Math.floor((n % 100) / 10)], ones[n % 10]]
  if (she) last[last.length - 1] = ({ один: 'одна', два: 'две' } as Record<string, string>)[last.at(-1)!] ?? last.at(-1)!
  return [hundreds[Math.floor(n / 100)], ...last].filter(Boolean).join(' ')
}
const form = (n: number, a: string, b: string, c: string) => (n % 100 >= 11 && n % 100 <= 14 ? c : n % 10 === 1 ? a : n % 10 >= 2 && n % 10 <= 4 ? b : c)
export const say = (n: number, a: string, b: string, c: string, she = false) => inWords(n, she) + ' ' + form(n, a, b, c)
export const long = (minutes: number) => { const h = Math.round(minutes / 60); return minutes < 50 ? say(Math.max(1, minutes), 'минута', 'минуты', 'минут', true) : say(h, 'час', 'часа', 'часов') }
export const like = (minutes: number) => { const h = minutes / 60; return h < 3 ? 'один вечер под пледом' : h < 8 ? 'целая ночь без сна' : h < 16 ? 'полный день, от рассвета до заката' : h < 30 ? 'почти сутки в другом мире' : h < 60 ? 'рабочая неделя, только приятная' : h < 120 ? 'несколько суток без перерыва' : 'больше пяти суток без перерыва' }
export const big = (s: string) => s[0].toUpperCase() + s.slice(1)
