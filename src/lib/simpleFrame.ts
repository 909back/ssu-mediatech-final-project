/**
 * Simple frame (theme 'basic'): layout and style decisions, no DOM.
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
  /** how far the pose rises into the last cell, as a share of the cell height */
  poseRise: number
  /** how far the pose's right edge sits past the cell column */
  poseOverhang: number
}

const SPECS: Record<LayoutId, Spec> = {
  '1x4': { strips: 1, cols: 1, left: 66, right: 40, top: 100, gap: 16, colGap: 0, scale: 1, poseRise: 0.22, poseOverhang: 12 },
  '2x4': { strips: 2, cols: 1, left: 66, right: 40, top: 112, gap: 16, colGap: 0, scale: 1, poseRise: 0.22, poseOverhang: 12 },
  '2x3': { strips: 1, cols: 2, left: 110, right: 70, top: 112, gap: 24, colGap: 24, scale: 1.2, poseRise: 0.22, poseOverhang: 20 },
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

  // The pose stands in front of the last cell's bottom-right corner: its top rises into the
  // cell, at most into the bottom-right quarter, so faces stay clear. It grows until it meets
  // the bottom margin or the half-cell width, whichever comes first.
  const poses = strips.map((st) => {
    const right = st.x + st.w - s.right + s.poseOverhang
    const y = Math.round(cellsBottom - cellH * s.poseRise)
    const maxW = Math.floor(cellW / 2) + s.poseOverhang
    const h = Math.round(Math.min(layout.height - 18 * s.scale - y, maxW / poseAspect))
    const w = Math.round(h * poseAspect)
    return { x: right - w, y, w, h }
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

/* ---------------------------------------------------------------- style -- */

export type PoseId = 'camera' | 'vsign'

export interface SimpleStyle {
  ink: string
  /** ink at reduced opacity, as rgba() */
  soft: string
  /** placeholder color of an empty cell */
  cell: string
  pose: PoseId
  /** draw the cream paper texture instead of a flat color */
  paper: boolean
}

const FOREST = '#3e5442'
const CREAM = '#f6efe4'
const LIGHT_INK = '#f4ecdc'
const DARK_INK = '#7b481e'

function rgbOf(hex: string): [number, number, number] {
  let h = hex.replace('#', '').trim()
  if (h.length === 3) h = [...h].map((c) => c + c).join('')
  const n = parseInt(h.slice(0, 6), 16)
  return Number.isNaN(n) ? [255, 255, 255] : [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

/** WCAG relative luminance, 0 (black) to 1 (white). */
export function relativeLuminance(hex: string): number {
  const lin = (v: number) => {
    const c = v / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }
  const [r, g, b] = rgbOf(hex)
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
}

const contrast = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)

/** True when the light ink reads better than the brown ink on this background. */
function isDark(bgLuminance: number) {
  return contrast(relativeLuminance(LIGHT_INK), bgLuminance) > contrast(relativeLuminance(DARK_INK), bgLuminance)
}

const rgba = (hex: string, a: number) => `rgba(${rgbOf(hex).join(', ')}, ${a})`

/**
 * Ink, cell color and pose for a background.
 * bgLuminance: pass the sampled luminance when a background photo is used.
 */
export function simpleStyle(frameColor: string, bgLuminance?: number): SimpleStyle {
  const color = frameColor.toLowerCase()
  const photo = bgLuminance !== undefined
  const dark = isDark(photo ? bgLuminance : relativeLuminance(color))
  const ink = dark ? LIGHT_INK : DARK_INK
  let cell: string
  if (photo || dark) cell = dark ? '#f3ebdd' : '#e9e2d5'
  else if (color === CREAM) cell = '#e9e2d5'
  else {
    const [r, g, b] = rgbOf(color).map((v) => Math.round(v * 0.93))
    cell = `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`
  }
  return {
    ink,
    soft: rgba(ink, dark ? 0.6 : 0.55),
    cell,
    pose: !photo && color === FOREST ? 'camera' : 'vsign',
    paper: !photo && color === CREAM,
  }
}

/* --------------------------------------------------------- footer copy -- */

export type CopyFont = 'serif' | 'sans'
export interface FooterLines {
  lines: string[]
  font: CopyFont
  size: number
}
export type MeasureText = (s: string, font: CopyFont, size: number) => number

export const DEFAULT_COPY = ['remember us', 'just like this']

const graphemes = (s: string) => [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(s)].map((g) => g.segment)

/** Longest grapheme prefix of `parts` that fits, as a count. */
function fitCount(parts: string[], fits: (s: string) => boolean) {
  let n = parts.length
  while (n > 0 && !fits(parts.slice(0, n).join(''))) n--
  return n
}

/**
 * User copy for the footer: one line, shrinking from 27 to 16 (times scale),
 * then two lines at 16, then an ellipsis. Empty copy gives the default two lines.
 */
export function fitFooterText(text: string, maxW: number, measure: MeasureText, scale = 1): FooterLines {
  const t = text.trim()
  if (!t) return { lines: DEFAULT_COPY, font: 'serif', size: 27 * scale }
  const max = 27 * scale
  const min = 16 * scale
  for (let size = max; size >= min; size -= scale) {
    if (measure(t, 'sans', size) <= maxW) return { lines: [t], font: 'sans', size }
  }
  const size = min
  const fits = (s: string) => measure(s, 'sans', size) <= maxW

  // Prefer a break at a space where both halves fit, the most balanced one.
  const words = t.split(/\s+/)
  let best: string[] | null = null
  for (let i = 1; i < words.length; i++) {
    const a = words.slice(0, i).join(' ')
    const b = words.slice(i).join(' ')
    if (fits(a) && fits(b)) {
      if (!best || Math.abs(a.length - b.length) < Math.abs(best[0].length - best[1].length)) best = [a, b]
    }
  }
  if (best) return { lines: best, font: 'sans', size }

  // Otherwise break by grapheme, and ellipsize the second line if it still overflows.
  const parts = graphemes(t)
  const n1 = Math.max(1, fitCount(parts, fits))
  const first = parts.slice(0, n1).join('').trimEnd()
  const rest = parts.slice(n1).join('').trimStart()
  if (!rest) return { lines: [first], font: 'sans', size }
  if (fits(rest)) return { lines: [first, rest], font: 'sans', size }
  const restParts = graphemes(rest)
  const n2 = fitCount(restParts, (s) => fits(`${s}…`))
  return { lines: [first, `${restParts.slice(0, n2).join('').trimEnd()}…`], font: 'sans', size }
}
