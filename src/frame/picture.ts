// Makes the picture of a playing video cleaner right on the graphics card: calms the trembling between frames, redraws lines with a
// small network trained on anime (Anime4K) and shows the result over the video. Nothing leaves the computer.
type Step = { s?: number; x?: number; v?: number; f?: number; t: number[]; to?: number }
export type Nets = { shaders: string[]; nets: Record<string, { steps: Step[]; textures: [number, GPUTextureFormat][]; out: number }> }
export type Level = 'off' | 'auto' | 'light' | 'strong'
export type PictureState = { on: boolean; level: Level; ms: number; from: string; to: string; error: string }

const chains: Record<'light' | 'strong' | 'max', string[]> = { light: ['CNNx2M'], strong: ['CNNM', 'CNNx2VL'], max: ['CNNVL', 'CNNx2VL'] }
const order = ['max', 'strong', 'light'] as const
type Rank = (typeof order)[number]

// Compression makes still parts tremble from frame to frame. Where nothing moves the picture is averaged with the previous ones,
// where something moves the new frame is taken as it is. The old colour is kept inside the range of its neighbours, so no trails appear.
const calm = `
@group(0) @binding(0) var now: texture_2d<f32>;
@group(0) @binding(1) var was: texture_2d<f32>;
@group(0) @binding(2) var out: texture_storage_2d<rgba16float, write>;
@group(0) @binding(3) var<uniform> force: vec4f;
fn light(c: vec3f) -> f32 { return dot(c, vec3f(0.299, 0.587, 0.114)); }
@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let size = vec2i(textureDimensions(now));
  let p = vec2i(id.xy);
  if (p.x >= size.x || p.y >= size.y) { return; }
  let c = textureLoad(now, p, 0).rgb;
  var lo = c; var hi = c; var a = vec3f(0.0); var b = vec3f(0.0);
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let q = clamp(p + vec2i(x, y), vec2i(0), size - 1);
    let n = textureLoad(now, q, 0).rgb;
    lo = min(lo, n); hi = max(hi, n); a += n; b += textureLoad(was, q, 0).rgb;
  } }
  // Neighbours together hide the noise, so what is left is real movement.
  let moved = length(a - b) / 9.0;
  let old = clamp(textureLoad(was, p, 0).rgb, lo - 0.012, hi + 0.012);
  let keep = force.x * (1.0 - smoothstep(0.010, 0.045, moved)) * (1.0 - smoothstep(0.03, 0.12, abs(light(c) - light(old))));
  textureStore(out, p, vec4f(mix(c, old, keep), 1.0));
}`
const show = `
struct O { @builtin(position) p: vec4f, @location(0) uv: vec2f }
@vertex fn vs(@builtin(vertex_index) i: u32) -> O { let q = vec2f(f32((i << 1u) & 2u), f32(i & 2u)); return O(vec4f(q * 2.0 - 1.0, 0.0, 1.0), vec2f(q.x, 1.0 - q.y)); }
@group(0) @binding(0) var s: sampler;
@group(0) @binding(1) var t: texture_2d<f32>;
@fragment fn fs(o: O) -> @location(0) vec4f {
  // Four points per pixel when the picture is larger than its place, so thin lines do not crumble.
  let d = max(fwidth(o.uv) * 0.25, vec2f(0.0));
  let c = textureSample(t, s, o.uv + d * vec2f(1.0, 0.5)) + textureSample(t, s, o.uv + d * vec2f(-0.5, 1.0)) + textureSample(t, s, o.uv + d * vec2f(-1.0, -0.5)) + textureSample(t, s, o.uv + d * vec2f(0.5, -1.0));
  return vec4f(c.rgb * 0.25, 1.0);
}`

export class Picture {
  state: PictureState = { on: false, level: 'off', ms: 0, from: '', to: '', error: '' }
  canvas = document.createElement('canvas')
  private gpu?: GPUDevice
  private context?: GPUCanvasContext
  private nets?: Nets
  private opening = false
  moving = () => !this.video?.paused
  // Checks read the result at the moment it is drawn.
  tap?: () => void
  private video?: HTMLVideoElement
  private rank: Rank = 'strong'
  private top: Rank = 'strong'
  private run = 0
  private made?: { key: string; input: GPUTexture; history: GPUTexture[]; calmed: GPUTexture; groups: GPUBindGroup[]; passes: ((e: GPUCommandEncoder) => void)[]; out: GPUTexture; show: GPUBindGroup; all: GPUTexture[] }
  private pipes = new Map<string, GPUComputePipeline | GPURenderPipeline>()
  private flip = 0
  private fresh = true
  private busy = 0
  private slow = 0
  private costs: number[] = []
  private look?: ResizeObserver
  constructor() {
    this.canvas.style.cssText = 'position:absolute;pointer-events:none;display:none;'
    this.canvas.setAttribute('data-manpu', '')
  }
  learn(nets: Nets) { this.nets = nets }
  get ready() { return !!this.nets }
  async set(level: Level, video?: HTMLVideoElement) {
    if (level === this.state.level && video === this.video && (level === 'off' || this.opening || this.state.on || this.state.error)) return
    const same = video === this.video
    this.stop()
    this.state = { on: false, level, ms: 0, from: '', to: '', error: '' }
    if (level === 'off' || !video || !this.nets) return
    this.video = video
    if (!same) { this.costs = []; this.slow = 0 }
    this.top = this.rank = level === 'light' ? 'light' : level === 'strong' ? 'max' : 'strong'
    const run = this.run
    this.opening = true
    try {
      this.gpu ??= await this.open()
      if (run !== this.run) return
      this.place()
      this.look = new ResizeObserver(() => this.place())
      this.look.observe(video)
      this.state.on = true
      this.loop(run)
    } catch (e) {
      this.state.error = String((e as Error)?.message ?? e).slice(0, 120)
      this.stop()
    } finally {
      if (run === this.run || !this.state.on) this.opening = false
    }
  }
  private async open() {
    const adapter = await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' })
    if (!adapter) throw Error('Видеокарта не подходит')
    const d = await adapter.requestDevice()
    // A mistake of the card is silent by itself and would leave a black picture over the film.
    d.addEventListener('uncapturederror', (e) => { console.error(e.error.message); this.stop(); this.state.error = 'Видеокарта не справилась' })
    void d.lost.then((why) => { if (this.gpu === d) { this.gpu = undefined; this.made = undefined; this.pipes.clear(); if (why.reason !== 'destroyed') { this.stop(); this.state.error = 'Видеокарта остановилась' } } })
    this.context = this.canvas.getContext('webgpu')!
    this.context.configure({ device: d, format: navigator.gpu.getPreferredCanvasFormat(), alphaMode: 'opaque' })
    return d
  }
  stop() {
    this.run++
    this.state.on = false
    this.canvas.style.display = 'none'
    this.look?.disconnect()
    this.drop()
  }
  private drop() {
    for (const t of this.made?.all ?? []) t.destroy()
    this.made = undefined
  }
  // The canvas lies exactly over the video and inside the same box, under everything the player draws above it.
  private place() {
    const v = this.video!, c = this.canvas, css = getComputedStyle(v)
    if (c.previousSibling !== v) v.after(c)
    c.style.left = v.offsetLeft + 'px'
    c.style.top = v.offsetTop + 'px'
    c.style.width = v.offsetWidth + 'px'
    c.style.height = v.offsetHeight + 'px'
    c.style.transform = css.transform === 'none' ? '' : css.transform
    c.style.objectFit = css.objectFit === 'fill' ? 'contain' : css.objectFit
    c.style.zIndex = css.zIndex
  }
  private target() {
    const v = this.video!, d = devicePixelRatio || 1, k = Math.min((v.offsetWidth * d) / v.videoWidth, (v.offsetHeight * d) / v.videoHeight, 2)
    return [Math.max(2, Math.round(v.videoWidth * Math.max(1, k))), Math.max(2, Math.round(v.videoHeight * Math.max(1, k)))]
  }
  private build() {
    const g = this.gpu!, v = this.video!, w = v.videoWidth, h = v.videoHeight, key = [w, h, this.rank].join()
    if (this.made?.key === key) return this.made
    this.drop()
    this.fresh = true
    const all: GPUTexture[] = [], usage = GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_DST | GPUTextureUsage.COPY_SRC
    const texture = (k: number, format: GPUTextureFormat = 'rgba16float') => { const t = g.createTexture({ size: [w * k, h * k], format, usage: format === 'rgba8unorm' ? GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT : usage }); all.push(t); return t }
    const input = texture(1, 'rgba8unorm'), history = [texture(1), texture(1)]
    const force = g.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST })
    g.queue.writeBuffer(force, 0, new Float32Array([0.74, 0, 0, 0]))
    const still = this.compute('calm', calm, 'main')
    const groups = [0, 1].map((i) => g.createBindGroup({ layout: still.getBindGroupLayout(0), entries: [{ binding: 0, resource: input.createView() }, { binding: 1, resource: history[1 - i].createView() }, { binding: 2, resource: history[i].createView() }, { binding: 3, resource: { buffer: force } }] }))
    // The networks read one place, so the calmed frame is copied there.
    let at = texture(1), size = 1
    const entry = at, passes: ((e: GPUCommandEncoder) => void)[] = [], linear = g.createSampler({ magFilter: 'linear', minFilter: 'linear' })
    for (const name of chains[this.rank]) {
      const net = this.nets!.nets[name], own = net.textures.map(([k, f], i) => (i === 0 ? at : texture(k * size, f)))
      for (const step of net.steps) {
        if (step.to === undefined) {
          const p = this.compute('n' + step.s, this.nets!.shaders[step.s!], 'computeMain'), group = g.createBindGroup({ layout: p.getBindGroupLayout(0), entries: step.t.map((t, i) => ({ binding: i, resource: own[t].createView() })) })
          const nx = Math.ceil((w * size * step.x!) / 8), ny = Math.ceil((h * size * step.x!) / 8)
          passes.push((e) => { const c = e.beginComputePass(); c.setPipeline(p); c.setBindGroup(0, group); c.dispatchWorkgroups(nx, ny); c.end() })
        } else {
          const p = this.draw('d' + step.v + step.f, this.nets!.shaders[step.v!], this.nets!.shaders[step.f!], 'vert_main', 'main', 'rgba16float')
          const group = g.createBindGroup({ layout: p.getBindGroupLayout(0), entries: [{ binding: 0, resource: linear }, ...step.t.map((t, i) => ({ binding: i + 1, resource: own[t].createView() }))] }), to = own[step.to].createView()
          passes.push((e) => { const c = e.beginRenderPass({ colorAttachments: [{ view: to, loadOp: 'clear', storeOp: 'store' }] }); c.setPipeline(p); c.setBindGroup(0, group); c.draw(6); c.end() })
        }
      }
      at = own[net.out]
      size *= net.textures[net.out][0]
    }
    const last = this.draw('show', show, show, 'vs', 'fs', navigator.gpu.getPreferredCanvasFormat())
    const made = { key, input, history, calmed: entry, groups, passes, out: at, all, show: g.createBindGroup({ layout: last.getBindGroupLayout(0), entries: [{ binding: 0, resource: linear }, { binding: 1, resource: at.createView() }] }) }
    return (this.made = made)
  }
  private compute(name: string, code: string, entryPoint: string) {
    let p = this.pipes.get(name) as GPUComputePipeline | undefined
    if (!p) this.pipes.set(name, (p = this.gpu!.createComputePipeline({ layout: 'auto', compute: { module: this.gpu!.createShaderModule({ code }), entryPoint } })))
    return p
  }
  private draw(name: string, v: string, f: string, vs: string, fs: string, format: GPUTextureFormat) {
    let p = this.pipes.get(name) as GPURenderPipeline | undefined
    if (!p) this.pipes.set(name, (p = this.gpu!.createRenderPipeline({ layout: 'auto', vertex: { module: this.gpu!.createShaderModule({ code: v }), entryPoint: vs }, fragment: { module: this.gpu!.createShaderModule({ code: f }), entryPoint: fs, targets: [{ format }] }, primitive: { topology: 'triangle-list' } })))
    return p
  }
  private loop(run: number) {
    const v = this.video!
    // The browser tells about new frames only for a video that can be seen. Under the canvas of a player it is asked about its time instead.
    let told = performance.now(), drawn = 0, lively = 0
    const watch = () => {
      if (run !== this.run) return
      const now = performance.now()
      // Such a copy has no frames of its own count, so it is read thirty times a second while the film goes and a moment after.
      if (this.moving()) lively = now
      if (now - told > 200 && now - drawn > 32 && now - lively < 800 && v.readyState >= 2) { drawn = now; draw() }
      requestAnimationFrame(watch)
    }
    const next = () => {
      told = performance.now()
      if (draw()) v.requestVideoFrameCallback(next)
    }
    const draw = () => {
      if (run !== this.run) return false
      if (!v.isConnected) { this.stop(); return false }
      try { this.frame() } catch (e) {
        // A film from a foreign address without permission cannot be read by anybody.
        this.state.error = /SecurityError|tainted|origin/i.test(String(e)) ? 'Этот плеер не даёт обработать картинку' : String((e as Error)?.message ?? e).slice(0, 120)
        this.stop()
        return false
      }
      return true
    }
    requestAnimationFrame(watch)
    if (v.readyState >= 2) next()
    else v.requestVideoFrameCallback(next)
  }
  private frame() {
    const g = this.gpu!, v = this.video!
    if (!v.videoWidth || this.busy > 2) return
    const m = this.build(), [w, h] = this.target(), c = this.canvas
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h }
    g.queue.copyExternalImageToTexture({ source: v }, { texture: m.input }, [v.videoWidth, v.videoHeight])
    const e = g.createCommandEncoder()
    if (this.fresh) {
      // The first frame has no past, so it becomes its own past.
      for (const t of m.history) { const p = this.draw('copy', show, show, 'vs', 'fs', 'rgba16float'), q = e.beginRenderPass({ colorAttachments: [{ view: t.createView(), loadOp: 'clear', storeOp: 'store' }] }); q.setPipeline(p); q.setBindGroup(0, g.createBindGroup({ layout: p.getBindGroupLayout(0), entries: [{ binding: 0, resource: g.createSampler({ magFilter: 'linear', minFilter: 'linear' }) }, { binding: 1, resource: m.input.createView() }] })); q.draw(3); q.end() }
      this.fresh = false
    }
    const p = e.beginComputePass()
    p.setPipeline(this.compute('calm', calm, 'main'))
    p.setBindGroup(0, m.groups[this.flip])
    p.dispatchWorkgroups(Math.ceil(v.videoWidth / 8), Math.ceil(v.videoHeight / 8))
    p.end()
    e.copyTextureToTexture({ texture: m.history[this.flip] }, { texture: m.calmed }, [v.videoWidth, v.videoHeight])
    this.flip = 1 - this.flip
    for (const pass of m.passes) pass(e)
    const last = this.draw('show', show, show, 'vs', 'fs', navigator.gpu.getPreferredCanvasFormat()), r = e.beginRenderPass({ colorAttachments: [{ view: this.context!.getCurrentTexture().createView(), loadOp: 'clear', storeOp: 'store' }] })
    r.setPipeline(last)
    r.setBindGroup(0, m.show)
    r.draw(3)
    r.end()
    const began = performance.now()
    g.queue.submit([e.finish()])
    this.tap?.()
    this.busy++
    void g.queue.onSubmittedWorkDone().then(() => { this.busy--; this.cost(performance.now() - began) }, () => { this.busy = 0 })
    if (c.style.display === 'none') { this.place(); c.style.display = '' }
    this.state.from = v.videoHeight + 'p'
    this.state.to = v.videoHeight * 2 + 'p'
  }
  // A card that cannot keep up gets a lighter network and not a jerking film.
  private cost(ms: number) {
    this.costs.push(ms)
    if (this.costs.length < 24) return
    const mid = this.costs.sort((a, b) => a - b)[12]
    this.costs = []
    this.state.ms = Math.round(mid * 10) / 10
    this.slow = mid > 30 ? this.slow + 1 : 0
    if (this.slow < 2) return
    this.slow = 0
    const next = order[order.indexOf(this.rank) + 1]
    if (next) this.rank = next
    else { this.stop(); this.state.error = 'Видеокарта не успевает' }
  }
}
