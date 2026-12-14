/**
 * Pen overlay on the decorate preview: a p5 sketch the size of the preview.
 * It shows the committed strokes (store.decor.pen) and, while the pen tab is
 * open, draws new ones with the mouse. A stroke goes to the store on release.
 */
import type p5 from 'p5'
import P5Canvas, { type Sketch } from '@/components/P5Canvas'
import { drawStroke } from '@/lib/pen'
import type { PenStroke } from '@/store/useApp'

export interface PenTool {
  mode: PenStroke['mode']
  color: string
  /** layout pixels */
  size: number
}

type PenProps = {
  strokes: PenStroke[]
  /** layout pixels to preview pixels */
  k: number
  width: number
  height: number
  active: boolean
  tool: PenTool
  onCommit: (stroke: PenStroke) => void
}

const penSketch: Sketch<PenProps> = (p, propsRef) => {
  const dpr = Math.min(2, window.devicePixelRatio || 1)
  let layer: p5.Graphics | null = null
  let drawnStrokes: PenStroke[] | null = null
  let drawnK = 0
  let live: PenStroke | null = null

  /** Mouse or stylus position over the canvas, for the brush preview (none for touch). */
  let hover: { x: number; y: number } | null = null

  const canvasEl = () => (p as unknown as { canvas: HTMLCanvasElement }).canvas

  // Redraw every committed stroke (after commit, undo, resize). The layer is
  // created once and reused; it inherits the sketch's pixel density (calling
  // pixelDensity() or remove() on a p5 1.x Graphics throws).
  const rebuild = () => {
    const { strokes, k, width, height } = propsRef.current
    const w = Math.max(1, width)
    const h = Math.max(1, height)
    if (!layer) {
      layer = p.createGraphics(w, h)
    } else if (layer.width !== w || layer.height !== h) {
      layer.resizeCanvas(w, h)
    }
    layer.clear()
    for (const s of strokes) drawStroke(layer, s, k)
    drawnStrokes = strokes
    drawnK = k
  }

  p.setup = () => {
    const { width, height } = propsRef.current
    p.pixelDensity(dpr)
    p.createCanvas(Math.max(1, width), Math.max(1, height))
    const c = canvasEl()
    c.addEventListener('pointerdown', onDown)
    c.addEventListener('pointermove', onMove)
    c.addEventListener('pointerup', onEnd)
    c.addEventListener('pointercancel', onEnd)
    c.addEventListener('pointerleave', () => (hover = null))
  }

  p.draw = () => {
    const { strokes, k, width, height, active, tool } = propsRef.current
    if (width < 1 || height < 1) return
    if (p.width !== width || p.height !== height) {
      p.resizeCanvas(width, height)
      drawnStrokes = null
    }
    if (!live && (!layer || drawnStrokes !== strokes || drawnK !== k)) rebuild()

    p.clear()
    if (layer) p.image(layer, 0, 0, width, height)

    // Brush size preview under the mouse.
    if (active && hover) {
      p.noFill()
      p.strokeWeight(1.5)
      p.stroke(tool.mode === 'eraser' ? '#8b8d98' : tool.color)
      p.circle(hover.x, hover.y, Math.max(4, tool.size * k))
    }
  }

  // Pointer events on the canvas: one path for mouse, touch and stylus (p5
  // 1.11 does not call mousePressed on touchstart). Capture keeps the stroke's
  // pointerup on this canvas even if the pointer leaves it, and pointercancel
  // (e.g. the OS takes the touch) ends it too.
  const onDown = (e: PointerEvent) => {
    const { active, tool, k } = propsRef.current
    if (!active || !layer || !k || e.button !== 0) return
    canvasEl().setPointerCapture(e.pointerId)
    live = { ...tool, points: [e.offsetX / k, e.offsetY / k] }
    // A pencil dot is drawn on release instead (the full redraw after commit),
    // so the tapered tip of a drag never starts with a round blob.
    if (tool.mode === 'eraser') drawStroke(layer, live, k)
  }

  const onMove = (e: PointerEvent) => {
    hover = e.pointerType === 'touch' ? null : { x: e.offsetX, y: e.offsetY }
    const { k } = propsRef.current
    if (!live || !layer || !k) return
    const pts = live.points
    const x = e.offsetX / k
    const y = e.offsetY / k
    // Skip moves under one preview pixel: fewer points, same line.
    if (Math.hypot(x - pts[pts.length - 2], y - pts[pts.length - 1]) * k < 1) return
    pts.push(Math.round(x * 10) / 10, Math.round(y * 10) / 10)
    drawStroke(layer, live, k, pts.length - 2)
  }

  const onEnd = () => {
    if (!live) return
    const done = live
    live = null
    propsRef.current.onCommit(done)
  }
}

export default function PenLayer(props: PenProps) {
  // Off the pen tab the layer only shows ink; clicks go through to the stickers.
  return (
    <div
      className={props.active ? 'absolute inset-0 touch-none' : 'absolute inset-0'}
      style={{ pointerEvents: props.active ? 'auto' : 'none', cursor: props.active ? 'crosshair' : undefined }}
      onPointerDown={(e) => props.active && e.stopPropagation()}
    >
      <P5Canvas<PenProps> sketch={penSketch} className="size-full [&>canvas]:block" {...props} />
    </div>
  )
}
