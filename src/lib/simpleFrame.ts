/**
 * Simple frame (theme 'basic'): layout and style decisions, no DOM.
 * Spec: docs/superpowers/specs/2026-12-13-simple-frame-design.md
 *
 * The frame is one or more vertical strips. Each strip carries its own header
 * (DOTORI, date), vertical DOTORI word, footer copy and one squirrel pose.
 * Cells keep the same aspect ratio as cellRects(), because Shoot crops the
 * camera with cellAspect() before the theme is known.
 */
import { cellAspect, cellRects, type CellRect, type Layout, type LayoutId, type Rect } from '@/lib/layouts'
import type { ThemeId } from '@/store/useApp'

export interface SimpleStrip {
  x: number
  w: number
  /** type and pose scale relative to the 1x4 strip */
  scale: number
}

export interface SimpleGeometry {
  strips: SimpleStrip[]
  cells: CellRect[]
  /** bottom edge of the last cell row */
  cellsBottom: number
  /** baseline of the header line (DOTORI, date) */
  headerBaseline: number
  /** left margin of every strip (the vertical word sits in it) */
  left: number
  /** one pose rect per strip */
  poses: Rect[]
  /** one footer copy rect per strip */
  footerText: Rect[]
}

interface Spec {
  strips: number
  cols: number
  left: number
  right: number
  top: number
  gap: number
  colGap: number
  scale: number
  poseH: number
}

const SPECS: Record<LayoutId, Spec> = {
  '1x4': { strips: 1, cols: 1, left: 66, right: 40, top: 100, gap: 16, colGap: 0, scale: 1, poseH: 196 },
  '2x4': { strips: 2, cols: 1, left: 66, right: 40, top: 112, gap: 16, colGap: 0, scale: 1, poseH: 196 },
  '2x3': { strips: 1, cols: 2, left: 110, right: 70, top: 112, gap: 24, colGap: 24, scale: 1.2, poseH: 230 },
}

export function simpleGeometry(layout: Layout, eightShotMode = false, poseAspect = 1): SimpleGeometry {
  const s = SPECS[layout.id]
  const stripW = layout.width / s.strips
  const cellW = Math.round((stripW - s.left - s.right - s.colGap * (s.cols - 1)) / s.cols)
  const cellH = Math.round(cellW / cellAspect(layout, eightShotMode))
  const old = cellRects(layout, eightShotMode)
  const strips: SimpleStrip[] = Array.from({ length: s.strips }, (_, i) => ({ x: i * stripW, w: stripW, scale: s.scale }))

  // Same reading order as cellRects: row by row, left to right across the whole sheet.
  const totalCols = s.strips * s.cols
  const cells: CellRect[] = old.map((o, i) => {
    const r = Math.floor(i / totalCols)
    const col = i % totalCols
    const strip = strips[Math.floor(col / s.cols)]
    const c = col % s.cols
    return {
      x: Math.round(strip.x + s.left + c * (cellW + s.colGap)),
      y: Math.round(s.top + r * (cellH + s.gap)),
      w: cellW,
      h: cellH,
      shotIndex: o.shotIndex,
    }
  })
  const cellsBottom = Math.max(...cells.map((c) => c.y + c.h))

  const poses = strips.map((st) => {
    const h = s.poseH
    const w = Math.round(h * poseAspect)
    return { x: Math.round(st.x + st.w - s.right - w), y: Math.round(layout.height - 18 * s.scale - h), w, h }
  })
  const footerText = strips.map((st, i) => {
    const x = st.x + s.left
    const y = cellsBottom + 16
    return { x, y, w: Math.round(poses[i].x - 12 * s.scale - x), h: layout.height - 16 - y }
  })

  return { strips, cells, cellsBottom, headerBaseline: s.top - 46 * s.scale, left: s.left, poses, footerText }
}

/** Cells for the given theme: the simple frame for 'basic', the old layout otherwise. */
export function frameCellRects(layout: Layout, eightShotMode: boolean, theme: ThemeId): CellRect[] {
  return theme === 'basic' ? simpleGeometry(layout, eightShotMode).cells : cellRects(layout, eightShotMode)
}
