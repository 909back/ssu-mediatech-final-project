/**
 * Sticker background removal. Owned by decorate.
 *
 *   isSupportedImage(file)              PNG / JPG / WEBP / GIF / HEIC; by extension when the file has no type
 *   prepareCutout(file)                 decode + downscale to max 800 px, once per upload
 *   segment(prepared)                   adds an ML foreground mask (async, model loads on first use)
 *   cutout(prepared, tolerance)         transparent PNG dataURL (+ size), tolerance 0..120
 *   fileToDataURL(file, maxSize)        downscaled dataURL (used for frame background images)
 *
 * With a mask (segment() succeeded): alpha comes from the RMBG-1.4 matte, run in
 * a Web Worker (src/lib/cutout.worker.ts: WebGPU fp16 ~88 MB, or wasm q8 ~44 MB).
 * The model is fetched from the Hugging Face hub (preloadSegmenter() when the
 * user clicks upload) and cached by the browser. tolerance shifts the matte cutoff.
 *
 * Without a mask (model failed to load, offline): collect the dominant colors
 * along the image border, then flood fill from every border pixel through
 * pixels whose RGB distance to one of those colors is <= tolerance. Filled
 * pixels become transparent, pixels touching the fill get half alpha.
 *
 * Either way the result is trimmed to the remaining content.
 */

export const SUPPORTED_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif']
export const CUTOUT_MAX_SIZE = 800
export const DEFAULT_TOLERANCE = 40

export interface PreparedCutout {
  data: ImageData
  width: number
  height: number
  /** Foreground matte, one byte per pixel (255 = subject). Set by segment(). */
  mask?: Uint8ClampedArray
}

export interface CutoutResult {
  src: string
  width: number
  height: number
  /** Everything was removed: src is the fully transparent frame, don't add it. */
  empty?: boolean
}

// HEIC only decodes where the browser supports it (Safari); elsewhere decoding fails
// and the caller shows its "can't open" error. Some systems leave file.type empty.
const EXTRA_IMAGE_TYPES = ['image/heic', 'image/heif']
const IMAGE_EXT = /\.(png|jpe?g|webp|gif|heic|heif)$/i

export function isSupportedImage(file: File) {
  if (!file.type) return IMAGE_EXT.test(file.name)
  return SUPPORTED_IMAGE_TYPES.includes(file.type) || EXTRA_IMAGE_TYPES.includes(file.type)
}

async function decodeFile(file: File): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    return img
  } finally {
    URL.revokeObjectURL(url)
  }
}

function drawScaled(img: HTMLImageElement, maxSize: number) {
  const s = Math.min(1, maxSize / Math.max(img.naturalWidth, img.naturalHeight))
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(img.naturalWidth * s))
  c.height = Math.max(1, Math.round(img.naturalHeight * s))
  const ctx = c.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(img, 0, 0, c.width, c.height)
  return { canvas: c, ctx }
}

export async function fileToDataURL(file: File, maxSize = 1800) {
  const img = await decodeFile(file)
  const { canvas } = drawScaled(img, maxSize)
  return file.type === 'image/png' ? canvas.toDataURL('image/png') : canvas.toDataURL('image/jpeg', 0.9)
}

export async function prepareCutout(file: File, maxSize = CUTOUT_MAX_SIZE): Promise<PreparedCutout> {
  const img = await decodeFile(file)
  const { canvas, ctx } = drawScaled(img, maxSize)
  return { data: ctx.getImageData(0, 0, canvas.width, canvas.height), width: canvas.width, height: canvas.height }
}

let worker: Worker | null = null
let nextId = 0
const pending = new Map<number, { resolve: (m: Uint8ClampedArray) => void; reject: (e: Error) => void }>()
const progressListeners = new Set<(ratio: number) => void>()

function getWorker() {
  if (worker) return worker
  const w = new Worker(new URL('./cutout.worker.ts', import.meta.url), { type: 'module' })
  w.onmessage = (
    e: MessageEvent<{ type: 'mask' | 'error' | 'progress'; id?: number; buffer?: ArrayBuffer; message?: string; loaded?: number; total?: number }>,
  ) => {
    const { type, id, buffer, message, loaded, total } = e.data
    if (type === 'progress') {
      if (total) for (const l of progressListeners) l(loaded! / total)
      return
    }
    const p = id === undefined ? undefined : pending.get(id)
    if (!p) return // prefetch errors: the next segment() retries the load
    pending.delete(id!)
    if (type === 'mask') p.resolve(new Uint8ClampedArray(buffer!))
    else p.reject(new Error(message))
  }
  w.onerror = () => {
    for (const p of pending.values()) p.reject(new Error('cutout worker failed'))
    pending.clear()
    w.terminate()
    worker = null
  }
  return (worker = w)
}

/** Starts downloading the model in the background (call it when the user starts an upload). */
export function preloadSegmenter() {
  getWorker().postMessage({ type: 'load' })
}

/**
 * Runs the matting model (in a worker) and stores its mask on `prepared`. Rejects if
 * the model can't load. onProgress gets the model download ratio (0..1) while it loads.
 */
export function segment(prepared: PreparedCutout, onProgress?: (ratio: number) => void): Promise<PreparedCutout> {
  const { data, width, height } = prepared
  const buffer = data.data.slice().buffer
  const id = nextId++
  if (onProgress) progressListeners.add(onProgress)
  return new Promise<PreparedCutout>((resolve, reject) => {
    pending.set(id, { resolve: (mask) => resolve({ ...prepared, mask }), reject })
    getWorker().postMessage({ type: 'segment', id, width, height, buffer }, [buffer])
  }).finally(() => onProgress && progressListeners.delete(onProgress))
}

/** Up to 4 dominant border colors (quantized buckets, averaged). */
function borderColors(d: Uint8ClampedArray, w: number, h: number) {
  const buckets = new Map<number, { r: number; g: number; b: number; n: number }>()
  let total = 0
  const add = (p: number) => {
    const i = p * 4
    if (d[i + 3] < 16) return
    const key = ((d[i] >> 4) << 8) | ((d[i + 1] >> 4) << 4) | (d[i + 2] >> 4)
    const e = buckets.get(key) ?? { r: 0, g: 0, b: 0, n: 0 }
    e.r += d[i]
    e.g += d[i + 1]
    e.b += d[i + 2]
    e.n++
    buckets.set(key, e)
    total++
  }
  for (let x = 0; x < w; x++) {
    add(x)
    add((h - 1) * w + x)
  }
  for (let y = 1; y < h - 1; y++) {
    add(y * w)
    add(y * w + w - 1)
  }
  return [...buckets.values()]
    .sort((a, b) => b.n - a.n)
    .filter((e, i) => i === 0 || e.n >= total * 0.05)
    .slice(0, 4)
    .map((e) => [e.r / e.n, e.g / e.n, e.b / e.n])
}

/** Matte -> alpha. tolerance 0 keeps the soft matte, higher cuts more of the faint fringe. */
function maskAlpha(src: Uint8ClampedArray, mask: Uint8ClampedArray, tolerance: number) {
  const t = Math.max(0, Math.min(120, tolerance)) / 240 // cutoff 0..0.5
  const out = new Uint8ClampedArray(src)
  for (let p = 0; p < mask.length; p++) {
    const a = (mask[p] / 255 - t) / (1 - t)
    out[p * 4 + 3] = Math.min(src[p * 4 + 3], Math.max(0, a) * 255)
  }
  return out
}

function floodAlpha(prepared: PreparedCutout, tolerance: number) {
  const { width: w, height: h } = prepared
  const src = prepared.data.data
  const out = new Uint8ClampedArray(src)
  const refs = borderColors(src, w, h)
  const tol2 = Math.max(0, Math.min(120, tolerance)) ** 2

  const isBg = (p: number) => {
    const i = p * 4
    if (src[i + 3] < 16) return true
    for (const [r, g, b] of refs) {
      const dr = src[i] - r
      const dg = src[i + 1] - g
      const db = src[i + 2] - b
      if (dr * dr + dg * dg + db * db <= tol2) return true
    }
    return false
  }

  const visited = new Uint8Array(w * h) // 1 = background
  const queue = new Int32Array(w * h)
  let head = 0
  let tail = 0
  const seed = (p: number) => {
    if (!visited[p] && isBg(p)) {
      visited[p] = 1
      queue[tail++] = p
    }
  }
  for (let x = 0; x < w; x++) {
    seed(x)
    seed((h - 1) * w + x)
  }
  for (let y = 0; y < h; y++) {
    seed(y * w)
    seed(y * w + w - 1)
  }
  while (head < tail) {
    const p = queue[head++]
    const x = p % w
    if (x > 0) seed(p - 1)
    if (x < w - 1) seed(p + 1)
    if (p >= w) seed(p - w)
    if (p < w * (h - 1)) seed(p + w)
  }

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = y * w + x
      if (visited[p]) {
        out[p * 4 + 3] = 0
        continue
      }
      const edge =
        (x > 0 && visited[p - 1]) ||
        (x < w - 1 && visited[p + 1]) ||
        (y > 0 && visited[p - w]) ||
        (y < h - 1 && visited[p + w])
      if (edge) out[p * 4 + 3] = out[p * 4 + 3] >> 1
    }
  }
  return out
}

export function cutout(prepared: PreparedCutout, tolerance: number): CutoutResult {
  const { width: w, height: h } = prepared
  const out = prepared.mask
    ? maskAlpha(prepared.data.data, prepared.mask, tolerance)
    : floodAlpha(prepared, tolerance)

  let minX = w
  let minY = h
  let maxX = -1
  let maxY = -1
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (out[(y * w + x) * 4 + 3] > 8) {
        if (x < minX) minX = x
        if (x > maxX) maxX = x
        if (y < minY) minY = y
        if (y > maxY) maxY = y
      }
    }
  }
  const empty = maxX < 0
  if (empty) {
    // everything removed: keep the full frame so the user can lower the tolerance
    minX = 0
    minY = 0
    maxX = w - 1
    maxY = h - 1
  }

  const full = document.createElement('canvas')
  full.width = w
  full.height = h
  full.getContext('2d')!.putImageData(new ImageData(out, w, h), 0, 0)
  const cw = maxX - minX + 1
  const ch = maxY - minY + 1
  const c = document.createElement('canvas')
  c.width = cw
  c.height = ch
  c.getContext('2d')!.drawImage(full, minX, minY, cw, ch, 0, 0, cw, ch)
  return { src: c.toDataURL('image/png'), width: cw, height: ch, empty }
}
