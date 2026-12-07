/**
 * RMBG-1.4 matting worker for src/lib/cutout.ts, so inference never blocks the UI.
 *
 * In:  { type: 'load' }  (prefetch, no reply on success)
 *      { type: 'segment', id, width, height, buffer: ArrayBuffer (RGBA) }
 * Out: { type: 'mask', id, buffer: ArrayBuffer (1 byte per pixel), device } or { type: 'error', id?, message }
 *
 * Runs on WebGPU (fp16 weights, ~88 MB) when the GPU supports shader-f16, otherwise
 * on wasm (q8 weights, ~44 MB). If WebGPU fails to load, it falls back to wasm.
 */
import { AutoModel, AutoProcessor, RawImage } from '@huggingface/transformers'

const MODEL = 'briaai/RMBG-1.4'

type InMessage = { type: 'load' } | { type: 'segment'; id: number; width: number; height: number; buffer: ArrayBuffer }

const ctx = self as unknown as {
  onmessage: ((e: MessageEvent<InMessage>) => void) | null
  postMessage(msg: unknown, transfer?: Transferable[]): void
}

type Device = 'webgpu' | 'wasm'

async function hasWebGPUf16() {
  const gpu = (navigator as Navigator & { gpu?: { requestAdapter(): Promise<{ features: Set<string> } | null> } }).gpu
  const adapter = await gpu?.requestAdapter().catch(() => null)
  return !!adapter?.features.has('shader-f16')
}

// RMBG-1.4 has no transformers.js pipeline; this is the model card's recipe.
async function load(device: Device) {
  const [model, processor] = await Promise.all([
    AutoModel.from_pretrained(MODEL, {
      config: { model_type: 'custom' } as never,
      device,
      dtype: device === 'webgpu' ? 'fp16' : 'q8',
    }),
    AutoProcessor.from_pretrained(MODEL, {
      config: {
        do_normalize: true,
        do_pad: false,
        do_rescale: true,
        do_resize: true,
        image_mean: [0.5, 0.5, 0.5],
        image_std: [1, 1, 1],
        feature_extractor_type: 'ImageFeatureExtractor',
        resample: 2,
        rescale_factor: 1 / 255,
        size: { width: 1024, height: 1024 },
      },
    } as never),
  ])
  const run = async (img: RawImage) => {
    const { pixel_values } = await processor(img)
    const { output } = await model({ input: pixel_values })
    const matte = await RawImage.fromTensor(output[0].mul(255).to('uint8')).resize(img.width, img.height)
    return matte.data as Uint8ClampedArray
  }
  return { run, device }
}

let segmenter: ReturnType<typeof load> | null = null

function loadSegmenter() {
  segmenter ??= hasWebGPUf16()
    .then((gpu) => (gpu ? load('webgpu').catch(() => load('wasm')) : load('wasm')))
    .catch((e) => {
      segmenter = null // allow a retry on the next request
      throw e
    })
  return segmenter
}

ctx.onmessage = async (e) => {
  const msg = e.data
  const id = msg.type === 'segment' ? msg.id : undefined
  try {
    const { run, device } = await loadSegmenter()
    if (msg.type !== 'segment') return
    const rgb = new RawImage(new Uint8ClampedArray(msg.buffer), msg.width, msg.height, 4).rgb()
    const mask = await run(rgb)
    const buffer = mask.slice().buffer
    ctx.postMessage({ type: 'mask', id, buffer, device }, [buffer])
  } catch (err) {
    ctx.postMessage({ type: 'error', id, message: err instanceof Error ? err.message : String(err) })
  }
}
