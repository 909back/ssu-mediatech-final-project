import { useEffect, useRef, useState } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { RotateCcw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { composeLayout } from '@/lib/compose'
import type { Layout } from '@/lib/layouts'
import { frameCellRects } from '@/lib/simpleFrame'
import { CELL_RADIUS } from '@/lib/simpleFrameDraw'
import { useApp, type Shot } from '@/store/useApp'
import { cn } from '@/lib/utils'

/** The frame every booth starts with (simple frame, forest green), not the user's later decoration. */
const DEFAULT_DECOR = { ...useApp.getInitialState().decor, stickers: [], pen: [] }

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
 * Empty simple frame drawn by composeLayout at the panel's pixel size. It only
 * depends on the layout and the size, so it is composed once per resize, never
 * per camera frame or per shot; the photos sit on top as DOM images.
 */
function useEmptyFrame(layout: Layout, eightShotMode: boolean, count: number, scale: number) {
  const [frame, setFrame] = useState<{ key: string; canvas: HTMLCanvasElement } | null>(null)
  const dpr = typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1
  // Rounded so tiny panel size changes reuse the same render.
  const pxScale = Math.min(1, Math.ceil(scale * dpr * 20) / 20)
  const key = `${layout.id}|${eightShotMode}|${count}|${pxScale}`

  useEffect(() => {
    if (pxScale <= 0) return
    let cancelled = false
    const empty = Array.from({ length: count }, () => null)
    composeLayout(empty, layout, DEFAULT_DECOR, { scale: pxScale, eightShotMode, stickers: false })
      .then((canvas) => {
        if (!cancelled) setFrame({ key, canvas })
      })
      .catch(() => {
        // Keep the plain card underneath; the cells still show numbers and photos.
      })
    return () => {
      cancelled = true
    }
  }, [key, layout, eightShotMode, count, pxScale])

  return frame?.key === key ? frame.canvas : null
}

/**
 * The default frame drawn at small scale. Cells fill as shots land; the next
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
  const rects = frameCellRects(layout, eightShotMode, 'basic')
  const frame = useEmptyFrame(layout, eightShotMode, shots.length, scale)
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const el = canvasRef.current
    if (!el || !frame) return
    el.width = frame.width
    el.height = frame.height
    el.getContext('2d')?.drawImage(frame, 0, 0)
  }, [frame])

  const radius = CELL_RADIUS * scale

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
              isNext && 'outline-2 outline-offset-2 outline-paper outline-dashed',
              selected && 'outline-2 outline-offset-2 outline-paper',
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
                  className="absolute inset-0 cursor-pointer transition-colors hover:bg-ink/10 focus-visible:-outline-offset-2"
                  onClick={() => onSelectCell(selected ? null : cell)}
                />
              )}
              {selected && (
                <div className="pointer-events-none absolute inset-0 grid place-items-center bg-ink/30">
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
    </div>
  )
}
