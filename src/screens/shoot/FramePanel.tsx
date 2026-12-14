import { useEffect, useMemo, useRef, useState } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { RotateCcw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { composeLayout, composeOverPhotoLayer } from '@/lib/compose'
import type { Layout } from '@/lib/layouts'
import { frameCellRects } from '@/lib/simpleFrame'
import { CELL_RADIUS } from '@/lib/simpleFrameDraw'
import { useApp, type Decor, type Shot } from '@/store/useApp'
import { cn } from '@/lib/utils'

/**
 * The frame part of the store's decor: background, theme and date. Stickers,
 * user text, pen and the photo filter are left out, so the strip shows the bare
 * frame and only redraws when one of these values changes.
 */
function useFrameDecor(): Decor {
  const theme = useApp((s) => s.decor.theme)
  const frameColor = useApp((s) => s.decor.frameColor)
  const bgImage = useApp((s) => s.decor.bgImage)
  const dateOn = useApp((s) => s.decor.dateOn)
  return useMemo(
    () => ({ theme, frameColor, bgImage, dateOn, colorFilter: 'none', text: '', stickers: [], pen: [] }),
    [theme, frameColor, bgImage, dateOn],
  )
}

interface FramePanelProps {
  layout: Layout
  eightShotMode: boolean
  shots: (Shot | null)[]
  /** Shot index that the next photo goes into (-1 = all filled). */
  nextIndex: number
  /** Review mode: cells are clickable for retakes. */
  review: boolean
  /** Index into the frame's cells of the selected cell (review only). */
  selectedCell: number | null
  onSelectCell: (cell: number | null) => void
  onRetake: (shotIndex: number) => void
  /** Box the frame must fit in, in CSS pixels. */
  maxWidth: number
  maxHeight: number
}

/**
 * Empty frame drawn by composeLayout at the panel's pixel size. It depends on
 * the layout, the size and the frame decor only, so it is never composed per
 * camera frame or per shot; the photos sit on top as DOM images, and `over`
 * (ornaments, the simple frame's pose) goes over them like in the saved image.
 */
function useEmptyFrame(layout: Layout, eightShotMode: boolean, count: number, scale: number, decor: Decor) {
  const [frame, setFrame] = useState<{ key: string; canvas: HTMLCanvasElement; over: HTMLCanvasElement | null; dark: boolean } | null>(null)
  const dpr = typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1
  // Rounded so tiny panel size changes reuse the same render.
  const pxScale = Math.min(1, Math.ceil(scale * dpr * 20) / 20)
  const key = `${layout.id}|${eightShotMode}|${count}|${pxScale}|${decor.theme}|${decor.frameColor}|${decor.dateOn}|${decor.bgImage?.length}:${decor.bgImage?.slice(-24)}`

  useEffect(() => {
    if (pxScale <= 0) return
    let cancelled = false
    const empty = Array.from({ length: count }, () => null)
    Promise.all([
      composeLayout(empty, layout, decor, { scale: pxScale, eightShotMode, stickers: false }),
      composeOverPhotoLayer(layout, decor, { scale: pxScale, eightShotMode }),
    ])
      .then(([canvas, over]) => {
        if (cancelled) return
        const first = frameCellRects(layout, eightShotMode, decor.theme)[0]
        setFrame({ key, canvas, over, dark: first ? isDarkAround(canvas, first, pxScale) : true })
      })
      .catch(() => {
        // Keep the plain card underneath; the cells still show numbers and photos.
      })
    return () => {
      cancelled = true
    }
  }, [key, layout, eightShotMode, count, pxScale, decor])

  return frame?.key === key ? frame : null
}

/**
 * True when the frame is dark in the margin left of a cell, where the
 * next-cell outline is drawn; picks a light or dark outline once per render.
 */
function isDarkAround(canvas: HTMLCanvasElement, cell: { x: number; y: number; h: number }, s: number) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return true
  const x = Math.max(0, Math.floor((cell.x - 10) * s))
  const data = ctx.getImageData(x, Math.floor(cell.y * s), Math.max(1, Math.ceil(6 * s)), Math.max(1, Math.floor(cell.h * s))).data
  let sum = 0
  for (let i = 0; i < data.length; i += 4) sum += 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]
  return sum / (data.length / 4) < 140
}

/** CSS clip path covering the given cell rects (rounded by `r`), in panel pixels. */
function cellsClipPath(cells: { x: number; y: number; w: number; h: number }[], s: number, r: number) {
  const d = cells
    .map(({ x, y, w, h }) => {
      const [l, t, rt, b] = [x * s, y * s, (x + w) * s, (y + h) * s]
      return `M${l + r} ${t}H${rt - r}A${r} ${r} 0 0 1 ${rt} ${t + r}V${b - r}A${r} ${r} 0 0 1 ${rt - r} ${b}H${l + r}A${r} ${r} 0 0 1 ${l} ${b - r}V${t + r}A${r} ${r} 0 0 1 ${l + r} ${t}Z`
    })
    .join('')
  return `path('${d || 'M0 0Z'}')`
}

/**
 * The current frame (store decor, without stickers, text or pen) drawn at small scale. Cells fill as shots land; the next
 * empty cell has a dashed outline. In review, a click selects a cell and shows
 * "다시 찍기" for it.
 */
export default function FramePanel({
  layout,
  eightShotMode,
  shots,
  nextIndex,
  review,
  selectedCell,
  onSelectCell,
  onRetake,
  maxWidth,
  maxHeight,
}: FramePanelProps) {
  const reduceMotion = useReducedMotion()
  const scale = Math.min(maxWidth / layout.width, maxHeight / layout.height)
  const decor = useFrameDecor()
  const rects = frameCellRects(layout, eightShotMode, decor.theme)
  const rendered = useEmptyFrame(layout, eightShotMode, shots.length, scale, decor)
  const frame = rendered?.canvas ?? null
  const outline = !rendered || rendered.dark ? 'outline-paper' : 'outline-ink'
  const over = rendered?.over ?? null
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const overRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    for (const [el, src] of [
      [canvasRef.current, frame],
      [overRef.current, over],
    ] as const) {
      if (!el || !src) continue
      el.width = src.width
      el.height = src.height
      el.getContext('2d')?.drawImage(src, 0, 0)
    }
  }, [frame, over])

  // compose rounds cells only in the simple frame
  const radius = decor.theme === 'basic' ? CELL_RADIUS * scale : 0
  // The over-photo layer only where a photo covers the frame; elsewhere the empty frame already has it.
  const overClip = cellsClipPath(
    rects.filter((r) => shots[r.shotIndex]),
    scale,
    radius,
  )

  return (
    <div
      className="relative shrink-0 rounded-[4px] bg-card shadow-(--shadow-card)"
      style={{ width: layout.width * scale, height: layout.height * scale }}
    >
      <canvas
        ref={canvasRef}
        aria-hidden
        className={cn(
          'absolute inset-0 size-full rounded-[4px] opacity-0 motion-safe:transition-opacity motion-safe:duration-(--dur-short)',
          frame && 'opacity-100',
        )}
      />
      {rects.map((r, cell) => {
        const shot = shots[r.shotIndex]
        const isNext = !review && r.shotIndex === nextIndex
        const selected = review && selectedCell === cell
        return (
          <div
            key={cell}
            className={cn(
              'absolute',
              isNext && 'outline-2 outline-offset-2 outline-dashed',
              selected && 'outline-2 outline-offset-2',
              (isNext || selected) && outline,
            )}
            style={{ left: r.x * scale, top: r.y * scale, width: r.w * scale, height: r.h * scale, borderRadius: radius }}
          >
            <div className="absolute inset-0 overflow-hidden" style={{ borderRadius: radius }}>
              {!frame && !shot && <div className="absolute inset-0 bg-paper-3" />}
              {shot && (
                <motion.img
                  key={shot.image.length + ':' + shot.image.slice(-24)}
                  src={shot.image}
                  alt={`${r.shotIndex + 1}번째 사진`}
                  className="size-full object-cover"
                  initial={reduceMotion ? false : { opacity: 0, y: -16, scale: 1.06 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  transition={{ type: 'spring', stiffness: 320, damping: 24 }}
                  draggable={false}
                />
              )}
              {!shot && (
                <span className="absolute inset-0 grid place-items-center text-sm font-semibold text-ink-3 tabular-nums">
                  {r.shotIndex + 1}
                </span>
              )}
              {review && (
                <button
                  type="button"
                  aria-label={`${r.shotIndex + 1}번째 사진 선택`}
                  aria-pressed={selected}
                  className="absolute inset-0 z-20 cursor-pointer transition-colors hover:bg-ink/10 focus-visible:-outline-offset-2"
                  onClick={() => onSelectCell(selected ? null : cell)}
                />
              )}
              {selected && (
                <div className="pointer-events-none absolute inset-0 z-20 grid place-items-center bg-ink/30">
                  <Button
                    size="sm"
                    variant="secondary"
                    className="pointer-events-auto shadow-sm"
                    onClick={() => onRetake(r.shotIndex)}
                  >
                    <RotateCcw />
                    다시 찍기
                  </Button>
                </div>
              )}
            </div>
          </div>
        )
      })}
      {over && (
        <canvas
          ref={overRef}
          aria-hidden
          className="pointer-events-none absolute inset-0 z-10 size-full"
          style={{ clipPath: overClip }}
        />
      )}
    </div>
  )
}
