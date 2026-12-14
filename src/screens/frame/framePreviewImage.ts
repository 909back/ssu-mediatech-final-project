import { useEffect, useState } from 'react'
import { composeLayout } from '@/lib/compose'
import { shotCount, type Layout } from '@/lib/layouts'
import type { Decor } from '@/store/useApp'

/** The frame look, without stickers and pen: what decorate opens with for a new layout. */
export type FrameLook = Pick<Decor, 'theme' | 'frameColor' | 'bgImage' | 'colorFilter' | 'dateOn' | 'text'>

/** Backing height in px: about twice the hero box at 1280x800, so it stays sharp on 2x screens. */
const PREVIEW_HEIGHT = 1200

const cache = new Map<string, Promise<string>>()
/** Finished URLs, readable synchronously so a remounted preview shows without a blank frame. */
const ready = new Map<string, string>()
/** The look the cache holds. Only one look is on screen at a time, so a new look drops the old URLs. */
let cachedLook: string | null = null

const keyOf = (layout: Layout, eightShotMode: boolean, look: FrameLook) =>
  JSON.stringify([layout.id, eightShotMode, look])

/**
 * Renders the frame through the same composeLayout call the decorate screen uses,
 * filled with the sample photos, and returns an object URL. Cached per layout and look,
 * so switching options is instant after the first render.
 */
export function framePreviewUrl(
  layout: Layout,
  eightShotMode: boolean,
  look: FrameLook,
  samples: readonly string[],
): Promise<string> {
  const lookKey = JSON.stringify(look)
  if (lookKey !== cachedLook) {
    for (const url of ready.values()) URL.revokeObjectURL(url)
    ready.clear()
    cache.clear()
    cachedLook = lookKey
  }
  const key = keyOf(layout, eightShotMode, look)
  let hit = cache.get(key)
  if (!hit) {
    const shots = Array.from({ length: shotCount(layout, eightShotMode) }, (_, i) => ({
      image: samples[i % samples.length],
    }))
    const scale = Math.min(1, PREVIEW_HEIGHT / layout.height)
    hit = composeLayout(shots, layout, { ...look, stickers: [], pen: [] }, { scale, eightShotMode, stickers: false })
      .then((canvas) => new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', 0.9)))
      .then((blob) => {
        if (!blob) throw new Error('frame preview: toBlob failed')
        // The look changed while this rendered: nobody shows it, so do not make a URL that would leak.
        if (cachedLook !== lookKey) throw new Error('frame preview: look changed')
        const url = URL.createObjectURL(blob)
        ready.set(key, url)
        return url
      })
    const pending = hit
    pending.catch(() => {
      if (cache.get(key) === pending) cache.delete(key)
    })
    cache.set(key, pending)
  }
  return hit
}

/** The rendered preview URL, or null while it renders (or if it failed). */
export function useFramePreviewUrl(
  layout: Layout,
  eightShotMode: boolean,
  look: FrameLook,
  samples: readonly string[],
): string | null {
  const key = keyOf(layout, eightShotMode, look)
  const [state, setState] = useState<{ key: string; url: string } | null>(null)
  const cached = ready.get(key)
  useEffect(() => {
    if (ready.has(key)) return
    let cancelled = false
    framePreviewUrl(layout, eightShotMode, look, samples).then(
      (url) => {
        if (!cancelled) setState({ key, url })
      },
      () => {},
    )
    return () => {
      cancelled = true
    }
    // key covers layout, eightShotMode and look
  }, [key, samples]) // eslint-disable-line react-hooks/exhaustive-deps
  return cached ?? (state?.key === key ? state.url : null)
}
