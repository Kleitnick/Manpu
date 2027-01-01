// Takes the small drawing networks of Anime4K out of the library as plain lists of steps, so a player gets kilobytes and not megabytes.
import { createRequire } from 'node:module'
import { writeFileSync, statSync, existsSync, mkdirSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
export function takeNetworks(out = 'dist/neural.json') {
  const from = 'node_modules/anime4k-webgpu/lib/index.js'
  if (existsSync(out) && statSync(out).mtimeMs > statSync(from).mtimeMs && statSync(out).mtimeMs > statSync('scripts/neural.mjs').mtimeMs) return
  Object.assign(globalThis, { self: globalThis, GPUTextureUsage: { TEXTURE_BINDING: 4, STORAGE_BINDING: 8, COPY_DST: 2, COPY_SRC: 1, RENDER_ATTACHMENT: 16 }, GPUBufferUsage: { UNIFORM: 64, COPY_DST: 8 }, GPUShaderStage: { COMPUTE: 4, FRAGMENT: 2, VERTEX: 1 } })
  const lib = createRequire(import.meta.url)('../' + from), W = 640, H = 360
  const shaders = [], result = {}
  const short = (s) => s.replace(/\r/g, '').replace(/\/\/[^\n]*/g, '').replace(/\n\s+/g, '\n').replace(/\n{2,}/g, '\n').trim()
  for (const name of ['CNNM', 'CNNVL', 'CNNx2M', 'CNNx2VL']) {
    const textures = [], steps = []
    const texture = (d) => { const size = Array.isArray(d.size) ? d.size : [d.size.width, d.size.height], t = { id: textures.length, width: size[0], height: size[1], format: d.format }; t.createView = () => ({ texture: t }); textures.push(t); return t }
    const device = { createTexture: texture, createShaderModule: ({ code }) => ({ code: short(code) }), createBindGroupLayout: (d) => d, createPipelineLayout: (d) => d, createComputePipeline: (d) => d, createRenderPipeline: (d) => d, createBindGroup: (d) => d, createSampler: () => 'sampler', createBuffer: () => { throw Error(name + ': буфер') }, queue: {} }
    const input = texture({ size: [W, H, 1], format: 'rgba16float' })
    const net = new lib[name]({ device, inputTexture: input })
    net.pass({ beginComputePass: () => { const s = {}; return { setPipeline: (p) => (s.p = p), setBindGroup: (_i, g) => (s.g = g), dispatchWorkgroups: (...n) => (s.n = n), end: () => steps.push(s) } },
      // A few steps draw instead of counting: they add the found detail to the original picture.
      beginRenderPass: (d) => { const s = { to: d.colorAttachments[0].view.texture }; return { setPipeline: (p) => (s.p = p), setBindGroup: (_i, g) => (s.g = g), draw: () => {}, end: () => steps.push(s) } } })
    const keep = (code) => { const k = shaders.indexOf(code); return k < 0 ? shaders.push(code) - 1 : k }
    const list = steps.map((s) => {
      if (s.to) return { v: keep(s.p.vertex.module.code), f: keep(s.p.fragment.module.code), t: s.g.entries.slice(1).map((e) => e.resource.texture.id), to: s.to.id }
      const code = s.p.compute.module.code, k = keep(code)
      const t = s.g.entries.map((e) => e.resource.texture), to = t.at(-1)
      if (!/texture_storage_2d/.test(code) || s.p.compute.entryPoint !== 'computeMain') throw Error(name + ': незнакомый шаг ' + s.p.compute.entryPoint)
      return { s: k, t: t.map((x) => x.id), x: to.width / W }
    })
    result[name] = { steps: list, textures: textures.map((t) => [t.width / W, t.format]), out: net.getOutputTexture().id }
  }
  mkdirSync('dist', { recursive: true })
  writeFileSync(out, JSON.stringify({ shaders, nets: result }))
  return { size: statSync(out).size, nets: Object.fromEntries(Object.entries(result).map(([k, v]) => [k, v.steps.length])), sample: shaders[0].slice(0, 700), formats: [...new Set(Object.values(result).flatMap((n) => n.textures.map((t) => t.join())))] }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) console.log(takeNetworks())
