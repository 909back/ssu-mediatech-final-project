import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { composeLayout, type ComposeShot } from '@/lib/compose'
import { cn } from '@/lib/utils'
import type { Layout } from '@/lib/layouts'
import type { Decor, PenStroke, Sticker } from '@/store/useApp'
import PenLayer, { type PenTool } from './PenLayer'
import StickerItem from './StickerItem'

const NO_STROKES: PenStroke[] = []

interface Props {
  shots: (ComposeShot | null)[]
  layout: Layout
  eightShotMode: boolean
  decor: Decor
  selectedId: string | null
  onSelect: (id: string | null) => void
  onChangeSticker: (id: string, patch: Partial<Sticker>) => void
  /** pen tab open: the pen layer takes the mouse and sticker handles hide */
  penActive: boolean
  penTool: PenTool
  onPenStroke: (stroke: PenStroke) => void
  /** 1 = fit the box; above 1 the box scrolls */
  zoom: number
  /** Ctrl/⌘ + wheel or trackpad pinch: ask for a zoom step (+1 in, -1 out) */
  onZoomStep: (dir: 1 | -1) => void
}

/**
 * The composed frame (without stickers and pen) on a canvas, with stickers as
 * DOM overlays on top so dragging never waits for a recompose, and the pen
 * doodles on a p5 layer above the stickers (same order as the export).
 */
export default function DecoratePreview({
  shots,
  layout,
  eightShotMode,
  decor,
  selectedId,
  onSelect,
  onChangeSticker,
  penActive,
  penTool,
  onPenStroke,
  zoom,
  onZoomStep,
}: Props) {
  const boxRef = useRef<HTMLDivElement>(null)
  const overlayRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [box, setBox] = useState({ w: 0, h: 0 })
  const [ready, setReady] = useState(false)
  const [draggingId, setDraggingId] = useState<string | null>(null)

  useLayoutEffect(() => {
    const el = boxRef.current
    if (!el) return
    const ro = new ResizeObserver(([entry]) => {
      setBox({ w: entry.contentRect.width, h: entry.contentRect.height })
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const fitK = box.h && box.w ? Math.min(box.h / layout.height, box.w / layout.width) : 0
  const k = fitK * zoom

  // Keep the point at the middle of the view in the middle when the zoom changes.
  const prevZoom = useRef(zoom)
  useLayoutEffect(() => {
    const el = boxRef.current
    const from = prevZoom.current
    prevZoom.current = zoom
    if (!el || from === zoom) return
    const r = zoom / from
    const cx = el.scrollLeft + el.clientWidth / 2
    const cy = el.scrollTop + el.clientHeight / 2
    el.scrollLeft = cx * r - el.clientWidth / 2
    el.scrollTop = cy * r - el.clientHeight / 2
  }, [zoom])

  // Ctrl/⌘ + wheel (also what a trackpad pinch sends) zooms the photo, not the whole page.
  const stepRef = useRef(onZoomStep)
  useEffect(() => {
    stepRef.current = onZoomStep
  })
  useEffect(() => {
    const el = boxRef.current
    if (!el) return
    let last = 0
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return
      e.preventDefault()
      const now = performance.now()
      if (now - last < 120 || Math.abs(e.deltaY) < 2) return
      last = now
      stepRef.current(e.deltaY < 0 ? 1 : -1)
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [])
  const displayW = Math.round(layout.width * k)
  const displayH = Math.round(layout.height * k)

  // Everything except stickers drives a recompose.
  const { theme, frameColor, bgImage, colorFilter, dateOn, text } = decor
  useEffect(() => {
    if (!k) return
    let cancelled = false
    // Cap the backing resolution so a 300% zoom of a big layout stays a sane canvas size.
    const dpr = Math.min(2, window.devicePixelRatio || 1, 2 / Math.max(k, 0.01))
    const timer = window.setTimeout(async () => {
      const out = await composeLayout(
        shots,
        layout,
        { theme, frameColor, bgImage, colorFilter, dateOn, text, stickers: [] },
        { scale: k * dpr, eightShotMode, stickers: false },
      )
      const canvas = canvasRef.current
      if (cancelled || !canvas) return
      canvas.width = out.width
      canvas.height = out.height
      canvas.getContext('2d')!.drawImage(out, 0, 0)
      setReady(true)
    }, 40)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [shots, layout, eightShotMode, theme, frameColor, bgImage, colorFilter, dateOn, text, k])

  const itemProps = (s: Sticker, i: number) => ({
    sticker: s,
    index: i,
    layout,
    k,
    selected: s.id === selectedId,
    dragging: s.id === draggingId,
    onDragChange: (on: boolean) => setDraggingId(on ? s.id : null),
    onSelect,
    onChange: onChangeSticker,
    getOrigin: () => overlayRef.current?.getBoundingClientRect(),
  })

  return (
    <div
      ref={boxRef}
      className={cn('relative flex min-h-0 flex-1', zoom > 1 ? 'overflow-auto overscroll-contain' : 'overflow-hidden')}
    >
      <div
        className="relative m-auto shrink-0 shadow-(--shadow-card)"
        style={{ width: displayW, height: displayH }}
        onPointerDown={() => onSelect(null)}
      >
        <canvas
          ref={canvasRef}
          className="absolute inset-0 size-full transition-opacity duration-200"
          style={{ opacity: ready ? 1 : 0 }}
          aria-label="꾸민 사진 미리보기"
          role="img"
        />
        <div className="absolute inset-0 overflow-hidden">
          {decor.stickers.map((s, i) => (
            <StickerItem key={s.id} part="image" {...itemProps(s, i)} />
          ))}
        </div>
        <PenLayer
          strokes={decor.pen ?? NO_STROKES}
          k={k}
          width={displayW}
          height={displayH}
          active={penActive}
          tool={penTool}
          onCommit={onPenStroke}
        />
        {/* isolate: keeps the handles' z-index 9999 inside the preview, below dialogs */}
        <div ref={overlayRef} className="absolute inset-0 isolate" hidden={penActive}>
          {decor.stickers.map((s, i) => (
            <StickerItem key={s.id} part="control" {...itemProps(s, i)} />
          ))}
        </div>
      </div>
    </div>
  )
}
