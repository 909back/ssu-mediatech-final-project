/**
 * Which images to fetch ahead of time, and in what order. Pure data and a small
 * queue helper, so it is tested without a DOM; src/lib/preload.ts runs it.
 *
 * Stages, most urgent first:
 * - start: what the frame screen draws (sample photos, the current theme's art for every layout)
 * - frame: every theme's art for the chosen layout and the sticker images (decorate),
 *   plus the guide and shoot images that come right after
 * - idle:  every theme's art for the other layouts, and the rest
 */
import { CHRISTMAS_COLORS, THEME_CARDS, frameArtFiles } from '@/lib/framePresets'
import { LAYOUTS, type LayoutId } from '@/lib/layouts'
import { PAPER_SRC, POSE_SRC } from '@/lib/simpleFrameDraw'
import { asset } from '@/lib/utils'
import { DEFAULT_STICKERS } from '@/screens/decorate/defaultStickers'

export type PreloadStage = 'start' | 'frame' | 'idle'

export interface PreloadContext {
  layoutId: LayoutId
  theme: string
  frameColor: string
}

/** Lower runs first. */
export const STAGE_RANK: Record<PreloadStage, number> = { start: 0, frame: 1, idle: 2 }

const LAYOUT_IDS = Object.keys(LAYOUTS) as LayoutId[]

/** The photos the frame screen and the decorate demo fill cells with. */
const SAMPLE_SRCS = ['wink', 'cheeks', 'vsign', 'hug'].map((p) => asset(`/brand/sample-${p}.webp`))
/** Decorate stickers: the brand character and face, then the cut-out stickers. */
const STICKER_SRCS = [asset('/brand/character.webp'), asset('/brand/face.webp'), ...DEFAULT_STICKERS.map((s) => s.src)]
/** Shown as plain <img>, never drawn by compose. */
const GUIDE_SRCS = [asset('/brand/guide/gesture-palm.webp')]
const BADGE_SRCS = ['vsign', 'camera', 'wink', 'heart', 'cheeks', 'wave'].map((p) => asset(`/brand/poses/badge-${p}.webp`))
const ERROR_SRCS = [asset('/brand/guide/state-camera-error.webp')]
const PLAIN = new Set([...GUIDE_SRCS, ...BADGE_SRCS, ...ERROR_SRCS])

/** True when compose.ts draws this image, so it should go through compose's own cache. */
export const inComposeCache = (src: string) => !PLAIN.has(src)

export const uniq = (srcs: readonly string[]) => [...new Set(srcs)]

/** Image URLs (with asset()) one theme draws for a layout. 'basic' is the simple frame: paper and poses. */
export function themeArt(layoutId: LayoutId, theme: string, frameColor: string): string[] {
  if (theme === 'basic') return [PAPER_SRC, ...Object.values(POSE_SRC)]
  const files = frameArtFiles(LAYOUTS[layoutId], theme, frameColor)
  if (!files) return []
  return files.overlay ? [asset(files.src), asset(files.overlay)] : [asset(files.src)]
}

/** Every theme card's art for a layout, with all three christmas colors. */
export function allThemeArt(layoutId: LayoutId): string[] {
  return uniq(
    THEME_CARDS.flatMap((t) =>
      t.theme === 'christmas'
        ? CHRISTMAS_COLORS.flatMap((c) => themeArt(layoutId, t.theme, c.value))
        : themeArt(layoutId, t.theme, t.frameColor ?? ''),
    ),
  )
}

/** Image URLs for one stage, in fetch order, without duplicates. */
export function stageUrls(stage: PreloadStage, ctx: PreloadContext): string[] {
  if (stage === 'start') {
    return uniq([...SAMPLE_SRCS, ...LAYOUT_IDS.flatMap((id) => themeArt(id, ctx.theme, ctx.frameColor))])
  }
  if (stage === 'frame') {
    return uniq([...allThemeArt(ctx.layoutId), ...STICKER_SRCS, ...GUIDE_SRCS, ...BADGE_SRCS])
  }
  return uniq([...LAYOUT_IDS.filter((id) => id !== ctx.layoutId).flatMap(allThemeArt), ...ERROR_SRCS])
}

export interface QueueItem {
  src: string
  rank: number
}

/**
 * Add URLs to the waiting queue. URLs already started are skipped; a URL already
 * waiting keeps one entry and moves up if the new rank is more urgent.
 * Returns a new queue sorted by rank, in arrival order within a rank.
 */
export function enqueue(queue: readonly QueueItem[], srcs: readonly string[], rank: number, started: ReadonlySet<string>): QueueItem[] {
  const next = queue.map((q) => ({ ...q }))
  const bySrc = new Map(next.map((q) => [q.src, q]))
  for (const src of srcs) {
    if (started.has(src)) continue
    const hit = bySrc.get(src)
    if (hit) {
      hit.rank = Math.min(hit.rank, rank)
      continue
    }
    const item = { src, rank }
    bySrc.set(src, item)
    next.push(item)
  }
  return next.sort((a, b) => a.rank - b.rank)
}
