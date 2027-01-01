import { useMemo, useRef, useState, type ClipboardEvent } from 'react'
import jsQR from 'jsqr'
import qrcode from 'qrcode-generator'
import { Copy, Image, ImageUp, LogIn } from 'lucide-react'
import { api, errorText, useApp } from './kit'
import { useSocial } from './Friends'

function modules(text: string) {
  const qr = qrcode(0, 'M')
  qr.addData(text)
  qr.make()
  const n = qr.getModuleCount(), dark: [number, number][] = []
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.isDark(y, x)) dark.push([x, y])
  return { n, dark }
}
// Black on white with an empty edge, otherwise cameras do not see it.
const EDGE = 3
export function Code({ text }: { text: string }) {
  const { n, dark } = useMemo(() => modules(text), [text])
  return <svg className="qr" role="img" aria-label="QR-код приглашения" viewBox={`0 0 ${n + EDGE * 2} ${n + EDGE * 2}`} shapeRendering="crispEdges"><path d={dark.map(([x, y]) => `M${x + EDGE} ${y + EDGE}h1v1h-1z`).join('')} /></svg>
}
function picture(text: string) {
  const { n, dark } = modules(text), k = 10, c = document.createElement('canvas'), size = (n + EDGE * 2) * k
  c.width = c.height = size
  const g = c.getContext('2d')!
  g.fillStyle = '#fff'
  g.fillRect(0, 0, size, size)
  g.fillStyle = '#121014'
  for (const [x, y] of dark) g.fillRect((x + EDGE) * k, (y + EDGE) * k, k, k)
  return c.toDataURL('image/png')
}
async function readCode(file: Blob) {
  const image = await createImageBitmap(file)
  // Big screenshots are read smaller, tiny pictures larger.
  for (const side of [1000, 1800, 500]) {
    const k = side / Math.max(image.width, image.height), c = document.createElement('canvas')
    c.width = Math.max(1, Math.round(image.width * k))
    c.height = Math.max(1, Math.round(image.height * k))
    const g = c.getContext('2d', { willReadFrequently: true })!
    g.drawImage(image, 0, 0, c.width, c.height)
    const found = jsQR(g.getImageData(0, 0, c.width, c.height).data, c.width, c.height)
    if (found?.data) return found.data
  }
  throw Error('На картинке не видно QR-кода.')
}
export function InviteCard() {
  const { social, say } = useApp()
  if (!social.invite) return <p className="dim" role="status">{social.error ?? 'Выходим на связь'}</p>
  const copied = (job: Promise<void>, text: string) => job.then(() => say(text), (e) => say(errorText(e)))
  return (
    <div className="invite">
      <Code text={social.invite} />
      <div><button className="btn" onClick={() => copied(api.copyPicture(picture(social.invite)), 'QR-код скопирован, вставьте его в чат')}><Image />Картинкой</button>
        <button className="btn" onClick={() => copied(api.copyCode('invite'), 'Приглашение скопировано')}><Copy />Текстом</button></div>
      <p className="dim">Друг вставит его в «Манпу» на странице «Друзья» и сядет рядом. Код живёт, пока открыта комната.</p>
    </div>
  )
}
// One field for a friend code, an invitation and a picture with a QR code.
export function CodeField({ ghost }: { ghost?: boolean }) {
  const { social, say } = useApp(), act = useSocial(), file = useRef<HTMLInputElement>(null)
  const [code, set] = useState(''), room = /^\s*manpu:/i.test(code) || code.replace(/[\s-]/g, '').length > 60
  const send = (text: string) => act({ do: 'code', code: text }, /^\s*manpu:/i.test(text) || text.replace(/[\s-]/g, '').length > 60 ? undefined : 'Заявка отправлена').then((ok) => ok && set(''))
  const scan = (f?: Blob | null) => { if (f) void readCode(f).then(send, (e) => say(errorText(e))) }
  const paste = (e: ClipboardEvent) => {
    const image = [...e.clipboardData.items].find((i) => i.type.startsWith('image/'))?.getAsFile()
    if (image) { e.preventDefault(); scan(image) }
  }
  return (
    <form className="code-field" onPaste={paste} onSubmit={(e) => { e.preventDefault(); void send(code) }}>
      <div><input aria-label={ghost ? 'Приглашение' : 'Код друга или приглашение'} placeholder={ghost ? 'Приглашение в комнату' : 'Код друга или приглашение'} value={code} maxLength={300} spellCheck={false} onChange={(e) => set(e.target.value)} />
        <button type="button" className="icon" title="Картинка с QR-кодом" aria-label="Выбрать картинку с QR-кодом" onClick={() => file.current?.click()}><ImageUp /></button></div>
      <button className={code.trim() ? 'btn main' : 'btn'} disabled={!code.trim() || social.state !== 'on' || social.entering}>{social.entering ? 'Входим в комнату' : room || ghost ? <><LogIn />Войти в комнату</> : 'Добавить'}</button>
      <input ref={file} type="file" accept="image/*" hidden onChange={(e) => { scan(e.target.files?.[0]); e.target.value = '' }} />
      <p className="dim">QR-код можно вставить прямо сюда через Ctrl+V.</p>
    </form>
  )
}
