import { CNNx2M } from 'anime4k-webgpu-async'

// This module runs in an isolated Chromium world next to the site's video.
// Only successfully submitted frames are shown. The original video stays in place.
const shader = `
@group(0) @binding(0) var image: texture_2d<f32>;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  var points = array<vec2f,3>(vec2f(-1,-1), vec2f(3,-1), vec2f(-1,3));
  return vec4f(points[i],0,1);
}
@fragment fn fs(@builtin(position) pos:vec4f) -> @location(0) vec4f {
  return vec4f(textureLoad(image, vec2i(pos.xy), 0).rgb,1.);
}`

type Status = 'loading' | 'active' | 'protected' | 'unsupported' | 'failed' | 'large' | 'changed'
export function start(video: HTMLVideoElement, update: (status: Status) => void) {
  const w = video.videoWidth,
    h = video.videoHeight
  let stopped = false,
    device: GPUDevice | undefined,
    model: CNNx2M | undefined
  let callback = 0,
    guard = 0,
    lastFrame = 0,
    health = 0,
    busy = false
  const canvas = document.createElement('canvas')
  canvas.setAttribute('data-fanke-cnn', '2')
  canvas.setAttribute('aria-hidden', 'true')
  const measure = new ResizeObserver(position)
  function position() {
    if (stopped || !canvas.isConnected) return
    const r = video.getBoundingClientRect()
    const p = (canvas.offsetParent as HTMLElement)?.getBoundingClientRect()
    Object.assign(canvas.style, {
      left: r.x - (p?.x || 0) + 'px',
      top: r.y - (p?.y || 0) + 'px',
      width: r.width + 'px',
      height: r.height + 'px',
      objectFit: getComputedStyle(video).objectFit,
    })
  }
  function stop(status?: Status) {
    if (stopped) return
    stopped = true
    if (callback) video.cancelVideoFrameCallback(callback)
    clearTimeout(guard)
    clearInterval(health)
    measure.disconnect()
    canvas.remove()
    model?.dispose()
    device?.destroy()
    if (status) update(status)
  }
  async function setup() {
    if (video.mediaKeys) return stop('protected')
    if (w > 1920 || h > 1080) return stop('large')
    if (!navigator.gpu || !video.requestVideoFrameCallback) return stop('unsupported')
    update('loading')
    guard = window.setTimeout(() => stop('failed'), 12000)
    const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' })
    if (!adapter || adapter.info?.isFallbackAdapter) return stop('unsupported')
    if (stopped) return
    device = await adapter.requestDevice()
    if (stopped) {
      device.destroy()
      return
    }
    const gpu = device
    gpu.lost.then(() => stop('failed'))
    gpu.addEventListener('uncapturederror', () => stop('failed'))
    const width = w * 2,
      height = h * 2
    canvas.width = width
    canvas.height = height
    Object.assign(canvas.style, {
      position: 'absolute',
      pointerEvents: 'none',
      display: 'block',
      visibility: 'hidden',
      padding: '0',
      margin: '0',
      maxWidth: 'none',
      maxHeight: 'none',
      zIndex: getComputedStyle(video).zIndex,
    })
    const context = canvas.getContext('webgpu')
    if (!context) return stop('unsupported')
    const format = navigator.gpu.getPreferredCanvasFormat()
    context.configure({ device: gpu, format, alphaMode: 'opaque' })
    const input = gpu.createTexture({
      size: [w, h],
      format: 'rgba16float',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
    })
    const cnn = (model = new CNNx2M({ device: gpu, inputTexture: input }))
    const output = cnn.getOutputTexture()
    if (output.width !== width || output.height !== height) return stop('failed')
    const module = gpu.createShaderModule({ code: shader })
    const pipeline = await gpu.createRenderPipelineAsync({
      layout: 'auto',
      vertex: { module, entryPoint: 'vs' },
      fragment: { module, entryPoint: 'fs', targets: [{ format }] },
    })
    if (stopped) return
    const group = gpu.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: [{ binding: 0, resource: output.createView() }],
    })
    video.after(canvas)
    position()
    measure.observe(video)
    const valid = () =>
      video.isConnected && canvas.isConnected && video.videoWidth === w && video.videoHeight === h
    const render = async () => {
      if (stopped || busy) return
      if (!valid()) return stop('changed')
      if (video.mediaKeys) return stop('protected')
      busy = true
      try {
        gpu.queue.copyExternalImageToTexture({ source: video }, { texture: input }, [w, h])
        const encoder = gpu.createCommandEncoder()
        await cnn.pass(encoder)
        if (stopped) return
        const view = context!.getCurrentTexture().createView()
        const pass = encoder.beginRenderPass({
          colorAttachments: [{ view, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }],
        })
        pass.setPipeline(pipeline)
        pass.setBindGroup(0, group)
        pass.draw(3)
        pass.end()
        gpu.queue.submit([encoder.finish()])
        await gpu.queue.onSubmittedWorkDone()
        if (stopped) return
        if (!lastFrame) {
          clearTimeout(guard)
          update('active')
          canvas.style.visibility = 'visible'
        }
        lastFrame = performance.now()
      } catch (error) {
        stop(error instanceof DOMException && error.name === 'SecurityError' ? 'protected' : 'failed')
      } finally {
        busy = false
      }
    }
    const next = () => {
      if (stopped) return
      callback = video.requestVideoFrameCallback(next)
      void render()
    }
    next()
    health = window.setInterval(() => {
      if (!valid()) stop('changed')
      else if (lastFrame && !video.paused && video.readyState >= 3 && performance.now() - lastFrame > 2400)
        stop('failed')
    }, 900)
  }
  void setup().catch(() => stop('failed'))
  return () => stop()
}
