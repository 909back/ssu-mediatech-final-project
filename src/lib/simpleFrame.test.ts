import { describe, expect, it } from 'vitest'
import { cellAspect, cellRects, getLayout, type LayoutId, type Rect } from '@/lib/layouts'
import { frameCellRects, simpleGeometry } from '@/lib/simpleFrame'

const CASES: [LayoutId, boolean][] = [
  ['1x4', false],
  ['2x3', false],
  ['2x4', false],
  ['2x4', true],
]

const intersects = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h

describe('simpleGeometry', () => {
  it.each(CASES)('%s eight=%s: same cell aspect as the shoot crop', (id, eight) => {
    const L = getLayout(id)
    const want = cellAspect(L, eight)
    for (const c of simpleGeometry(L, eight).cells) expect(Math.abs(c.w / c.h - want) / want).toBeLessThan(0.01)
  })

  it.each(CASES)('%s eight=%s: same cell count and shotIndex order', (id, eight) => {
    const L = getLayout(id)
    expect(simpleGeometry(L, eight).cells.map((c) => c.shotIndex)).toEqual(cellRects(L, eight).map((c) => c.shotIndex))
  })

  it.each(CASES)('%s eight=%s: everything inside the canvas, nothing overlaps a cell', (id, eight) => {
    const L = getLayout(id)
    const g = simpleGeometry(L, eight, 0.8)
    const inside = (r: Rect) => r.x >= 0 && r.y >= 0 && r.x + r.w <= L.width && r.y + r.h <= L.height
    expect(g.poses).toHaveLength(g.strips.length)
    expect(g.footerText).toHaveLength(g.strips.length)
    for (const r of [...g.cells, ...g.poses, ...g.footerText]) expect(inside(r)).toBe(true)
    g.cells.forEach((a, i) => g.cells.slice(i + 1).forEach((b) => expect(intersects(a, b)).toBe(false)))
    for (const r of [...g.poses, ...g.footerText]) for (const c of g.cells) expect(intersects(r, c)).toBe(false)
    g.poses.forEach((p, i) => {
      expect(p.y).toBeGreaterThanOrEqual(g.cellsBottom + 16)
      expect(g.footerText[i].x + g.footerText[i].w).toBeLessThanOrEqual(p.x)
    })
  })

  it('1x4 uses the spec numbers', () => {
    const g = simpleGeometry(getLayout('1x4'))
    expect(g.cells[0]).toMatchObject({ x: 66, y: 100, w: 494, h: 353 })
    expect(g.cellsBottom).toBe(1560)
  })

  it('frameCellRects keeps the old rects for the old themes', () => {
    const L = getLayout('1x4')
    expect(frameCellRects(L, false, 'forest')).toEqual(cellRects(L, false))
    expect(frameCellRects(L, false, 'basic')).toEqual(simpleGeometry(L, false).cells)
  })
})
