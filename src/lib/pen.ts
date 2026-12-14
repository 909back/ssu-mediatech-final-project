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
import { GRAIN_SIZE, grainAlpha, jitterAmount, laneJitter, pencilLanes, startTaper, strokeSeed } from '@/lib/pencil'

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
 * Pen strokes look like colored pencil (src/lib/pencil.ts); the eraser stays solid.
 */
export function drawStroke(g: Renderer, s: PenStroke, k: number, from = 0) {
  const pts = s.points
  if (pts.length < 2) return
  if (s.mode !== 'eraser') {
    drawPencil(g.drawingContext as CanvasRenderingContext2D, s, k, from)
    return
  }
  g.push()
  g.noFill()
  g.stroke(s.color)
  g.strokeWeight(Math.max(1, s.size * k))
  g.strokeCap('round')
  g.strokeJoin('round')
  g.erase()
  if (pts.length === 2) {
    g.point(pts[0] * k, pts[1] * k)
  } else {
    for (let i = Math.max(2, from); i + 1 < pts.length; i += 2) {
      g.line(pts[i - 2] * k, pts[i - 1] * k, pts[i] * k, pts[i + 1] * k)
    }
  }
  g.noErase()
  g.pop()
}

/** Three jittered thin lanes per segment, painted with the paper grain in the stroke color. */
function drawPencil(ctx: CanvasRenderingContext2D, s: PenStroke, k: number, from: number) {
  const pts = s.points
  const seed = strokeSeed(pts)
  const lanes = pencilLanes(s.size)
  const amp = jitterAmount(s.size)
  // Point j of lane l, nudged sideways; the same j always lands on the same spot.
  const at = (j: number, l: number): [number, number] => {
    const o = lanes[l].offset
    return [
      (pts[j * 2] + o + laneJitter(seed, j, l) * amp) * k,
      (pts[j * 2 + 1] + o + laneJitter(seed, j, l + 3) * amp) * k,
    ]
  }
  ctx.save()
  ctx.strokeStyle = grainPattern(ctx, s.color, k)
  ctx.fillStyle = ctx.strokeStyle
  ctx.globalAlpha = 0.75
  ctx.lineCap = 'round'
  const n = pts.length / 2
  if (n === 1) {
    for (let l = 0; l < lanes.length; l++) {
      const [x, y] = at(0, l)
      ctx.beginPath()
      ctx.arc(x, y, Math.max(0.5, (lanes[l].width * k) / 2), 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.restore()
    return
  }
  const first = Math.max(1, from / 2)
  let dist = 0
  for (let j = 1; j < first; j++) dist += Math.hypot(pts[j * 2] - pts[j * 2 - 2], pts[j * 2 + 1] - pts[j * 2 - 1])
  for (let j = first; j < n; j++) {
    dist += Math.hypot(pts[j * 2] - pts[j * 2 - 2], pts[j * 2 + 1] - pts[j * 2 - 1])
    const taper = startTaper(dist, s.size)
    for (let l = 0; l < lanes.length; l++) {
      const [x0, y0] = at(j - 1, l)
      const [x1, y1] = at(j, l)
      ctx.lineWidth = Math.max(0.75, lanes[l].width * k * taper)
      ctx.beginPath()
      ctx.moveTo(x0, y0)
      ctx.lineTo(x1, y1)
      ctx.stroke()
    }
  }
  ctx.restore()
}

/** Grain tiles per color, made once. */
const grainTiles = new Map<string, HTMLCanvasElement>()

/** The grain is sized in layout px, so the preview, a zoomed preview and the export match. */
function grainPattern(ctx: CanvasRenderingContext2D, color: string, k: number): CanvasPattern | string {
  let tile = grainTiles.get(color)
  if (!tile) {
    tile = document.createElement('canvas')
    tile.width = tile.height = GRAIN_SIZE
    const tctx = tile.getContext('2d')
    if (!tctx) return color
    tctx.fillStyle = color
    tctx.fillRect(0, 0, GRAIN_SIZE, GRAIN_SIZE)
    const img = tctx.getImageData(0, 0, GRAIN_SIZE, GRAIN_SIZE)
    const alpha = grainAlpha()
    for (let i = 0; i < alpha.length; i++) img.data[i * 4 + 3] = alpha[i]
    tctx.putImageData(img, 0, 0)
    grainTiles.set(color, tile)
  }
  const pattern = ctx.createPattern(tile, 'repeat')
  if (!pattern) return color
  pattern.setTransform(new DOMMatrix().scale(k))
  return pattern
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
