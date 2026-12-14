/**
 * Warms images before a screen needs them (plan in preloadPlan.ts), so switching
 * themes, layouts or stickers does not wait on the network or on decoding.
 * Images compose.ts draws go through its loadImage cache, so compose reuses the
 * same decoded element. A few at a time, at idle; failures are silent.
 * With data saver on, only the next screen's images load.
 */
import { loadImage } from '@/lib/compose'
import { STAGE_RANK, enqueue, inComposeCache, stageUrls, type PreloadContext, type PreloadStage, type QueueItem } from '@/lib/preloadPlan'

const CONCURRENCY = 2

let queue: QueueItem[] = []
const started = new Set<string>()
let active = 0

function saveData(): boolean {
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection
  return conn?.saveData === true
}

function whenIdle(cb: () => void) {
  if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(cb, { timeout: 1500 })
  else window.setTimeout(cb, 200)
}

function load(src: string): Promise<void> {
  if (inComposeCache(src)) return loadImage(src).then((img) => img.decode?.())
  const img = new Image()
  img.decoding = 'async'
  img.src = src
  return img.decode()
}

function pump() {
  while (active < CONCURRENCY && queue.length > 0) {
    const { src } = queue.shift()!
    started.add(src)
    active++
    whenIdle(() => {
      load(src)
        .catch(() => {})
        .finally(() => {
          active--
          pump()
        })
    })
  }
}

/** Queue one stage's images. Safe to call repeatedly: each URL is fetched once. */
export function preloadStage(stage: PreloadStage, ctx: PreloadContext) {
  if (typeof window === 'undefined') return
  if (stage === 'idle' && saveData()) return
  queue = enqueue(queue, stageUrls(stage, ctx), STAGE_RANK[stage], started)
  pump()
}
