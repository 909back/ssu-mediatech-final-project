/**
 * Pen doodles, drawn with p5.js. Owned by decorate (pen tab).
 *
 * Strokes are stored as data (store.decor.pen, layout pixels), not pixels, so
 * the same strokes can be drawn at any size: the live preview, the PNG and
 * every GIF/WebM frame.
 *
 *   drawStroke(g, stroke, k, from?)   draw one stroke into a p5 renderer, scaled by k
 *   penLayerCanvas(strokes, w, h, k)  transparent canvas with every stroke, for compose
 *
 * The eraser uses p5 erase(), so it removes only pen ink: the photos, frame
 * and stickers underneath are never touched.
 */
import p5 from 'p5'
import type { PenStroke } from '@/store/useApp'

export const PEN_COLORS: { value: string; label: string }[] = [
  { value: '#1d1d1f', label: '검정' },
  { value: '#ffffff', label: '하양' },
  { value: '#7b481e', label: '도토리' },
  { value: '#e5484d', label: '빨강' },
  { value: '#f76b15', label: '주황' },
  { value: '#ffc53d', label: '노랑' },
  { value: '#30a46c', label: '초록' },
  { value: '#0090ff', label: '파랑' },
]
export const PEN_SIZE = { min: 2, max: 40, default: 12 }

/** p5 renderer: the main canvas of a sketch or a createGraphics layer. */
type Renderer = p5 | p5.Graphics

/**
 * Draw one stroke. Points are layout pixels; k scales them to the renderer.
 * With `from` (an index into points), only the segments from there on are
 * drawn, which is how the live preview adds to a stroke while dragging.
 */
export function drawStroke(g: Renderer, s: PenStroke, k: number, from = 0) {
  const pts = s.points
  if (pts.length < 2) return
  g.push()
  g.noFill()
  g.stroke(s.color)
  g.strokeWeight(Math.max(1, s.size * k))
  g.strokeCap('round')
  g.strokeJoin('round')
  if (s.mode === 'eraser') g.erase()
  if (pts.length === 2) {
    g.point(pts[0] * k, pts[1] * k)
  } else {
    for (let i = Math.max(2, from); i + 1 < pts.length; i += 2) {
      g.line(pts[i - 2] * k, pts[i - 1] * k, pts[i] * k, pts[i + 1] * k)
    }
  }
  if (s.mode === 'eraser') g.noErase()
  g.pop()
}

/* ------------------------------------------------- offscreen for compose -- */

/** One hidden p5 instance that owns the offscreen createGraphics layers. */
let host: p5 | null = null
function p5Host(): p5 {
  if (!host) {
    host = new p5((p: p5) => {
      p.setup = () => {
        p.pixelDensity(1)
        p.noCanvas()
      }
    })
  }
  return host
}

/** Last layer per output size; GIF/WebM export composes many frames at one size. */
const layers = new Map<string, { strokes: PenStroke[]; g: p5.Graphics }>()

/**
 * Transparent canvas, width*k x height*k, with every stroke drawn on it.
 * Returns null when there is nothing to draw. The canvas is cached and reused,
 * so draw it right away instead of keeping it.
 */
export function penLayerCanvas(
  strokes: PenStroke[] | undefined,
  width: number,
  height: number,
  k: number,
): HTMLCanvasElement | null {
  if (!strokes?.length) return null
  const W = Math.max(1, Math.round(width * k))
  const H = Math.max(1, Math.round(height * k))
  const key = `${W}x${H}`
  const hit = layers.get(key)
  if (hit && hit.strokes === strokes) return hit.g.elt as HTMLCanvasElement

  // Reuse the layer for this size. Density 1 comes from the host; calling
  // pixelDensity() or remove() on a p5 1.x Graphics throws.
  const g = hit?.g ?? p5Host().createGraphics(W, H)
  g.clear()
  for (const s of strokes) drawStroke(g, s, k)
  layers.set(key, { strokes, g })
  return g.elt as HTMLCanvasElement
}
