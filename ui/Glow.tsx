import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import type { Card, Screenshot } from '../src/model'
import { api, local, Poster, useApp, useLoad } from './kit'
import { still } from './motion'

// Living light behind the pictures of a screen. It takes its colours from the pictures themselves,
// is smooth at the edges and drifts like smoke. Elements with data-lit throw it.
const vertex = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}'
const fragment = `precision highp float;
uniform sampler2D ma,mb,ca,cb;uniform vec2 size,mouse,move;uniform float k,t,seed,born,wild;
float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);}
float smoke(vec2 p){return noise(p)*.55+noise(p*2.1+7.)*.3+noise(p*4.3+3.)*.15;}
vec3 mask(vec2 p){return mix(texture2D(ma,p).rgb,texture2D(mb,p).rgb,k);}
vec3 tone(vec2 p){return mix(texture2D(ca,p).rgb,texture2D(cb,p).rgb,k);}
void main(){
  vec2 px=vec2(gl_FragCoord.x,size.y-gl_FragCoord.y),uv=px/size-move,q=px/size.y;
  float turn=4.*k*(1.-k);
  vec2 drift=vec2(smoke(q*1.6+vec2(t*.10,t*.05)),smoke(q*1.6+vec2(9.-t*.07,t*.09)))-.5;
  vec3 m=mask(uv+drift*(.020+.05*turn+.03*wild));
  float cloud=smoothstep(.15,.85,smoke(q*1.15+drift*1.4+vec2(-t*.07,t*.035)));
  vec3 c=tone(uv+drift*.10);float top=max(c.r,max(c.g,c.b));
  vec3 hue=mix(vec3(.62,.58,.68),c/(top+.02),smoothstep(.02,.14,top)*.86);
  float breath=(.88+.12*sin(t*.7+q.x*2.))*born*(1.+.25*turn+.25*wild);
  // Three soft layers: a bright breath at the very edge, a glow around it and a haze that drifts far away.
  vec3 light=mix(hue,vec3(1.),.22)*.62*m.g*m.g*(.80+.35*cloud);
  light+=hue*(.60*m.b*m.b+.14*m.b)*(.55+.80*cloud);
  float plume=mask(uv+drift*.06+vec2(.20+.03*sin(t*.3),-.03*cos(t*.25))).b;
  light+=hue*.20*plume*cloud;
  light+=hue*smoothstep(.55,.0,distance(px,mouse)/size.y)*m.b*.14;
  // The light goes out before the edge of its field, so the field has no visible border.
  float y=px.y/size.y;light*=breath*smoothstep(0.,.20,1.-y)*smoothstep(-.02,.12,y);
  // One shade of noise hides the steps of eight-bit colour and cannot be seen itself.
  vec3 o=vec3(7.,7.,8.)/255.+light+(hash(px+seed)-.5)/255.;
  gl_FragColor=vec4(o,1.);
}`

type Look = { image: OffscreenCanvas; light: number; life: number }
const looks = new Map<string, Promise<Look>>()
// Loads a picture, keeps a tiny copy of it and tells how bright and how varied it is.
export function look(src: string) {
  let job = looks.get(src)
  if (!job) {
    job = (async () => {
      const image = new Image()
      image.crossOrigin = 'anonymous'
      image.src = src
      await image.decode()
      const c = new OffscreenCanvas(16, 9), x = c.getContext('2d', { willReadFrequently: true })!
      x.drawImage(image, 0, 0, 16, 9)
      const p = x.getImageData(0, 0, 16, 9).data
      let sum = 0, square = 0, colour = 0
      for (let i = 0; i < p.length; i += 4) {
        const l = (p[i] * 0.3 + p[i + 1] * 0.59 + p[i + 2] * 0.11) / 255
        sum += l
        square += l * l
        colour += (Math.max(p[i], p[i + 1], p[i + 2]) - Math.min(p[i], p[i + 1], p[i + 2])) / 255
      }
      const light = sum / 144, tiny = new OffscreenCanvas(64, Math.max(1, Math.round((64 * image.height) / image.width)))
      tiny.getContext('2d')!.drawImage(image, 0, 0, tiny.width, tiny.height)
      return { image: tiny, light, life: Math.sqrt(Math.max(0, square / 144 - light * light)) + (colour / 144) * 0.5 }
    })()
    if (looks.size > 160) looks.clear()
    looks.set(src, job)
    job.catch(() => looks.delete(src))
  }
  return job
}

// sign changes whenever the lit pictures change.
export function Glow({ scene, sign, wild = false }: { scene: RefObject<HTMLElement | null>; sign: string; wild?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null), paint = useRef<(late?: boolean, moved?: boolean) => void>(undefined), state = useRef({ wild })
  state.current.wild = wild
  useEffect(() => {
    const canvas = ref.current!, gl = canvas.getContext('webgl', { antialias: false, alpha: false })
    if (!gl) return
    const quiet = still(), program = gl.createProgram()!
    for (const [kind, code] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
      const s = gl.createShader(kind)!
      gl.shaderSource(s, code)
      gl.compileShader(s)
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(s))
      gl.attachShader(program, s)
    }
    gl.bindAttribLocation(program, 0, 'p')
    gl.linkProgram(program)
    gl.useProgram(program)
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
    gl.enableVertexAttribArray(0)
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
    const at = Object.fromEntries(['ma', 'mb', 'ca', 'cb', 'size', 'mouse', 'move', 'k', 't', 'seed', 'born', 'wild'].map((n) => [n, gl.getUniformLocation(program, n)]))
    const put = (n: number, from?: HTMLCanvasElement) => {
      gl.activeTexture(gl.TEXTURE0 + n)
      if (from) return gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, from)
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture())
      for (const [key, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, key, v)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]))
    }
    for (let n = 0; n < 4; n++) put(n)
    const masks = document.createElement('canvas'), tones = document.createElement('canvas'), shape = document.createElement('canvas')
    let active = 0, began = -9999, bornAt = 0, w = 1, h = 1, fine = 1, turn = 0, wildness = 0, alive = true
    paint.current = async (late = false, moved = false) => {
      const mine = ++turn, root = scene.current
      if (!root) return
      const cards = [...root.querySelectorAll<HTMLElement>('[data-lit]')], frame = canvas.getBoundingClientRect()
      // The light does not wait for slow pictures. Their colours come in a second pass.
      const loads = cards.map((c) => (c.dataset.lit ? look(c.dataset.lit).catch(() => undefined) : Promise.resolve(undefined)))
      const pictures = await Promise.all(loads.map((l) => (late ? l : Promise.race([l, new Promise<undefined>((r) => setTimeout(() => r(undefined), 260))]))))
      if (mine !== turn || !alive || !frame.width) return
      const scale = Math.min(1, 640 / frame.width), W = Math.max(2, Math.round(frame.width * scale)), H = Math.max(2, Math.round(frame.height * scale))
      for (const c of [masks, tones, shape]) { c.width = W; c.height = H }
      const x = shape.getContext('2d')!, m = masks.getContext('2d')!, y = tones.getContext('2d')!
      y.fillStyle = '#000'
      y.fillRect(0, 0, W, H)
      y.filter = `blur(${H * 0.07}px) saturate(1.7)`
      cards.forEach((c, i) => {
        const cw = c.offsetWidth * scale, ch = c.offsetHeight * scale
        let cx = 0, cy = 0
        if ('live' in c.dataset) {
          // Cards that are placed by a transform are measured where they stand.
          const r = c.getBoundingClientRect()
          cx = (r.left + r.width / 2 - frame.left) * scale
          cy = (r.top + r.height / 2 - frame.top) * scale
        } else {
          cx = cw / 2
          cy = ch / 2
          for (let e: HTMLElement | null = c; e && e !== canvas.parentElement; e = e.offsetParent as HTMLElement | null) { cx += e.offsetLeft * scale; cy += e.offsetTop * scale }
        }
        const angle = (Number(c.dataset.tilt || 0) * Math.PI) / 180
        for (const q of [x, y]) { q.save(); q.translate(cx, cy); q.rotate(angle) }
        x.fillStyle = '#fff'
        x.beginPath()
        x.roundRect(-cw / 2 - H * 0.004, -ch / 2 - H * 0.004, cw + H * 0.008, ch + H * 0.008, H * 0.026)
        x.fill()
        const image = pictures[i]?.image
        if (image) y.drawImage(image, -cw * 0.62, -ch * 0.62, cw * 1.24, ch * 1.24)
        x.restore()
        y.restore()
      })
      m.fillStyle = '#000'
      m.fillRect(0, 0, W, H)
      m.globalCompositeOperation = 'lighter'
      const tint = document.createElement('canvas')
      tint.width = W; tint.height = H
      const q = tint.getContext('2d')!
      for (const [colour, blur] of [['#f00', 0.004], ['#0f0', 0.030], ['#00f', 0.125]] as const) {
        q.globalCompositeOperation = 'source-over'
        q.clearRect(0, 0, W, H)
        q.drawImage(shape, 0, 0)
        q.globalCompositeOperation = 'source-in'
        q.fillStyle = colour
        q.fillRect(0, 0, W, H)
        m.filter = `blur(${H * blur}px)`
        m.drawImage(tint, 0, 0)
      }
      active = 1 - active
      put(active, masks)
      put(2 + active, tones)
      // In a window of another size the light stands behind the pictures at once and does not drift after them.
      began = bornAt && !moved ? performance.now() : -9999
      bornAt ||= performance.now()
      if (quiet) frameAt(performance.now() + 9000)
      if (!late && pictures.some((p, i) => !p && cards[i].dataset.lit)) void Promise.all(loads).then((all) => { if (mine === turn && alive && all.some(Boolean)) paint.current?.(true) })
    }
    const fit = () => {
      w = canvas.width = Math.max(1, Math.round(canvas.clientWidth * fine))
      h = canvas.height = Math.max(1, Math.round(canvas.clientHeight * fine))
      paint.current?.(false, true)
    }
    const pointer = { x: 0, y: 0, tx: 0, ty: 0 }
    const move = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect()
      pointer.tx = (e.clientX - r.left) * fine
      pointer.ty = (e.clientY - r.top) * fine
    }
    window.addEventListener('pointermove', move)
    let id = 0, visible = true, shown = performance.now(), slow = 0
    const frameAt = (now: number) => {
      if (!quiet) id = requestAnimationFrame(frameAt)
      if (!visible) { shown = now; return }
      const dt = Math.min(0.05, (now - shown) / 1000), near = (n: number) => 1 - Math.exp(-dt * n), s = now / 1000
      shown = now
      // A weak graphics card gets a smaller picture instead of jerks.
      slow = dt > 0.024 ? slow + 1 : Math.max(0, slow - 0.5)
      if (slow > 40 && fine > 0.5) { fine -= 0.2; slow = 0; fit() }
      pointer.x += (pointer.tx - pointer.x) * near(4)
      pointer.y += (pointer.ty - pointer.y) * near(4)
      wildness += ((state.current.wild ? 1 : 0) - wildness) * near(4)
      const k = Math.min(1, (now - began) / 1500), ease = k * k * k * (k * (k * 6 - 15) + 10)
      const cx = quiet ? 0 : 5 * Math.sin(s * 0.6), cy = quiet ? 0 : 9 * Math.sin(s * 0.85 + 1)
      if (scene.current) scene.current.style.translate = `${cx}px ${cy}px`
      gl.viewport(0, 0, w, h)
      ;[['ma', 1 - active], ['mb', active], ['ca', 3 - active], ['cb', 2 + active]].forEach(([n, v]) => gl.uniform1i(at[n], v as number))
      gl.uniform2f(at.size, w, h)
      gl.uniform2f(at.mouse, pointer.x, pointer.y)
      gl.uniform2f(at.move, (cx * fine) / w, (cy * fine) / h)
      gl.uniform1f(at.k, ease)
      gl.uniform1f(at.t, quiet ? 3 : s % 9000)
      gl.uniform1f(at.seed, quiet ? 1 : Math.floor(s * 20) % 97)
      gl.uniform1f(at.born, bornAt ? 1 - (1 - Math.min(1, (now - bornAt) / 1700)) ** 3 : 0)
      gl.uniform1f(at.wild, wildness)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    }
    const resize = new ResizeObserver(fit), eye = new IntersectionObserver(([e]) => { visible = e.isIntersecting })
    resize.observe(canvas)
    eye.observe(canvas)
    if (!quiet) id = requestAnimationFrame(frameAt)
    return () => {
      alive = false
      cancelAnimationFrame(id)
      resize.disconnect()
      eye.disconnect()
      window.removeEventListener('pointermove', move)
      paint.current = undefined
      gl.getExtension('WEBGL_lose_context')?.loseContext()
    }
  }, [])
  useEffect(() => { if (ref.current?.width) paint.current?.() }, [sign])
  return <canvas className="glow" ref={ref} aria-hidden="true" />
}

// Early frames only, so nothing is given away. Black openings and credits are left out.
function useFrames(shots?: Screenshot[], other?: string[]) {
  const [found, set] = useState<{ from?: unknown; list: string[] }>({ list: [] }), from = other ?? shots
  useEffect(() => {
    let on = true
    const early = (shots ?? []).filter((s) => Number(s.episode) <= 3), n = Math.min(9, early.length)
    const some = other ? other.map((src) => ({ small: src, full: src })) : Array.from({ length: n }, (_, i) => early[Math.floor(((i + 0.5) * early.length) / n)])
    // The first good frame is shown at once, the others join it.
    for (const s of some) void look(local(s.small || s.full, 'pic')).then((l) => {
      if (on && (other || (l.light > 0.13 && l.light < 0.86 && l.life > 0.12))) set((old) => ({ from, list: [...(old.from === from ? old.list : []), s.full].slice(0, 5) }))
    }, () => {})
    return () => { on = false }
  }, [from])
  return found.from === from ? found.list : []
}
const early = (shots: Screenshot[]) => shots.some((s) => Number(s.episode) <= 3)
// A living frame of the anime with its cover in front. Many titles have no frames, then the camera travels over the cover.
export function Scene({ card, shots, shikimori, manga, open, className = '', onSign }: { card: Card; shots?: Screenshot[]; shikimori?: number; manga?: boolean; open?: () => void; className?: string; onSign?: (sign: string) => void }) {
  // A title without frames gets its banner, so the same picture never stands twice.
  const { data: banners } = useLoad(shikimori && shots && !early(shots) ? 'back/' + !!manga + shikimori : undefined, () => api.backdrops(manga ? 'manga' : 'anime', shikimori!), 86400000)
  const ref = useRef<HTMLDivElement>(null), frames = useFrames(shots, banners?.length ? banners : undefined), [n, set] = useState(0), many = frames.length > 1
  const [ready, setReady] = useState<{ slug: string; src: string }[]>([])
  useEffect(() => set(0), [card.slug])
  useEffect(() => {
    if (!many || still()) return
    const id = setInterval(() => set((x) => x + 1), 4600)
    return () => clearInterval(id)
  }, [many, card.slug])
  const want = frames.length ? local(frames[n % frames.length], 'pic') : ''
  // The next frame appears only when it is loaded, so the change is always soft.
  useEffect(() => {
    if (!want) return
    let on = true
    void look(want).then(() => { if (on) setReady((old) => [...old.filter((o) => o.slug === card.slug && o.src !== want).slice(-1), { slug: card.slug, src: want }]) }, () => {})
    return () => { on = false }
  }, [want, card.slug])
  const layers = ready.filter((r) => r.slug === card.slug), now = layers.at(-1)?.src ?? ''
  // A page with its own light only wants to know when the pictures change.
  useEffect(() => onSign?.(card.slug + now), [card.slug, now])
  return (
    <>
      {!onSign && <Glow scene={ref} sign={card.slug + now} />}
      <div className={'scene ' + className} ref={ref}>
        <div className="scene-frame" key={'f' + card.slug} data-lit={now || local(card.image, 'poster')} data-tilt="1.6"><span className="travel"><Poster card={card} eager large /></span>{layers.map((l) => <img key={l.src} src={l.src} alt="" draggable={false} />)}</div>
        <button className="scene-poster" key={'p' + card.slug} data-lit={local(card.image, 'poster')} data-tilt="-3" disabled={!open} aria-label={'Открыть: ' + card.title} onClick={open}><span><Poster card={card} eager large /></span></button>
      </div>
    </>
  )
}
// The top of a section: covers that belong to it, its name and a few facts.
export function Light({ cards, kicker, title, children, open }: { open?: (c: Card) => void; cards: Card[]; kicker: ReactNode; title: ReactNode; children?: ReactNode }) {
  const { go } = useApp(), ref = useRef<HTMLDivElement>(null), list = cards.filter((c) => c.image).slice(0, 5)
  return (
    <section className="light" aria-label={typeof title === 'string' ? title : undefined}>
      <Fan cards={list} scene={ref} open={open ?? ((card) => go({ page: 'title', card }))} />
      <p className="light-kicker">{kicker}</p>
      <div className="light-side"><h1>{title}</h1>{children}</div>
    </section>
  )
}
export function Fan({ cards, scene, open }: { cards: Card[]; scene: RefObject<HTMLDivElement | null>; open?: (c: Card) => void }) {
  return (
    <>
      <Glow scene={scene} sign={cards.map((c) => c.slug).join()} />
      <div className="fan" ref={scene}>{cards.map((c, i) => {
        const tilt = (i - (cards.length - 1) / 2) * 3.4
        return <button key={c.slug} style={{ '--i': i, '--n': cards.length, '--tilt': tilt + 'deg' } as React.CSSProperties} data-lit={local(c.image, 'poster')} data-tilt={tilt} disabled={!open} title={c.title} aria-label={'Открыть: ' + c.title} onClick={() => open?.(c)}><Poster card={c} eager /></button>
      })}</div>
    </>
  )
}
