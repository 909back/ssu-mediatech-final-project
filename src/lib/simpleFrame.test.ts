import { describe, expect, it } from 'vitest'
import { cellAspect, cellRects, getLayout, type LayoutId, type Rect } from '@/lib/layouts'
import { CHRISTMAS_COLORS, christmasArt, FRAME_COLORS, frameArtFiles, THEME_CARDS } from '@/lib/framePresets'
import { useApp } from '@/store/useApp'
import { makeSticker } from '@/screens/decorate/stickers'
import { fitFooterText, frameCellRects, simpleGeometry, simpleStyle } from '@/lib/simpleFrame'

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

  it.each(CASES)('%s eight=%s: everything inside the canvas, the pose only rises into its last cell', (id, eight) => {
    const L = getLayout(id)
    const g = simpleGeometry(L, eight, 0.8)
    const inside = (r: Rect) => r.x >= 0 && r.y >= 0 && r.x + r.w <= L.width && r.y + r.h <= L.height
    expect(g.poses).toHaveLength(g.strips.length)
    expect(g.footerText).toHaveLength(g.strips.length)
    for (const r of [...g.cells, ...g.poses, ...g.footerText]) expect(inside(r)).toBe(true)
    g.cells.forEach((a, i) => g.cells.slice(i + 1).forEach((b) => expect(intersects(a, b)).toBe(false)))
    for (const r of g.footerText) for (const c of g.cells) expect(intersects(r, c)).toBe(false)
    g.poses.forEach((p, i) => {
      const st = g.strips[i]
      const stripCells = g.cells.filter((c) => c.x >= st.x && c.x < st.x + st.w)
      // the last cell of the strip: bottom row, rightmost column
      const last = stripCells.reduce((a, c) => (c.y > a.y || (c.y === a.y && c.x > a.x) ? c : a))
      // pose stays inside its own strip, its right edge at or a little past the cell column
      expect(p.x + p.w).toBeGreaterThanOrEqual(last.x + last.w)
      expect(p.x + p.w).toBeLessThanOrEqual(st.x + st.w - 16)
      // it rises over the last cell, within that cell's bottom-right quarter
      expect(p.y).toBeLessThan(last.y + last.h)
      expect(p.y).toBeGreaterThanOrEqual(last.y + last.h / 2)
      expect(p.x).toBeGreaterThanOrEqual(last.x + last.w / 2)
      for (const c of g.cells) if (c !== last) expect(intersects(p, c)).toBe(false)
      // footer copy sits to the left of the pose, never under it
      for (const t of g.footerText) expect(intersects(p, t)).toBe(false)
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

describe('simpleStyle', () => {
  it('forest preset', () =>
    expect(simpleStyle('#3E5442')).toMatchObject({ ink: '#f4ecdc', cell: '#f3ebdd', pose: 'camera', paper: false }))
  it('cream preset', () =>
    expect(simpleStyle('#f6efe4')).toMatchObject({ ink: '#7b481e', cell: '#e9e2d5', pose: 'vsign', paper: true }))
  it('navy and charcoal are dark', () => {
    expect(simpleStyle('#2d3a4f').ink).toBe('#f4ecdc')
    expect(simpleStyle('#2e2c29').ink).toBe('#f4ecdc')
  })
  it('sage and white are light', () => {
    expect(simpleStyle('#c7cfb7').ink).toBe('#7b481e')
    expect(simpleStyle('#ffffff').ink).toBe('#7b481e')
  })
  it('bg photo luminance decides ink, never camera or paper', () => {
    expect(simpleStyle('#3e5442', 0.17)).toMatchObject({ ink: '#f4ecdc', pose: 'vsign', paper: false })
    expect(simpleStyle('#f6efe4', 0.35)).toMatchObject({ ink: '#7b481e', pose: 'vsign', paper: false })
  })
})

describe('mid-tone backgrounds pick the ink with more contrast', () => {
  it('a 0.25 photo gets cream ink', () => expect(simpleStyle('#3e5442', 0.25).ink).toBe('#f4ecdc'))
  it('picked mid grey gets cream ink', () => expect(simpleStyle('#808080').ink).toBe('#f4ecdc'))
  it('every preset keeps its approved ink', () =>
    expect(FRAME_COLORS.map((c) => simpleStyle(c.value).ink)).toEqual([
      '#7b481e', '#7b481e', '#7b481e', '#7b481e', '#7b481e', '#f4ecdc', '#f4ecdc', '#f4ecdc',
    ]))
})

describe('fitFooterText', () => {
  const measure = (s: string, size: number) => [...s].length * size * 0.6
  // Gowun Batang-like advances: a Hangul syllable is about 1em, a space about 0.3em
  const measureKo = (s: string, size: number) => [...s].reduce((w, ch) => w + (/\s/.test(ch) ? 0.3 : /[가-힣]/.test(ch) ? 1 : 0.6), 0) * size
  it('empty text gives the default line, one line at 24', () =>
    expect(fitFooterText('  ', 300, measure)).toEqual({ lines: ['오늘의 우리를 남겨요'], size: 24 }))
  it.each(CASES)('%s eight=%s: the default line fits on one line, at 22 or more', (id, eight) => {
    const g = simpleGeometry(getLayout(id), eight, 0.81)
    g.footerText.forEach((box, i) => {
      const s = g.strips[i].scale
      const r = fitFooterText('', box.w, measureKo, s)
      expect(r.lines).toEqual(['오늘의 우리를 남겨요'])
      expect(r.size).toBeGreaterThanOrEqual(22 * s)
      expect(measureKo(r.lines[0], r.size)).toBeLessThanOrEqual(box.w)
    })
  })
  it('short text stays one line at full size', () =>
    expect(fitFooterText('우리 첫 네컷', 300, measure)).toMatchObject({ lines: ['우리 첫 네컷'], size: 24 }))
  it('long text shrinks, then wraps, then ellipsizes, never wider than maxW', () => {
    for (const t of ['숭실대 미디어앤테크 기말 프로젝트 촬영', 'AAAAAAAAAAAAAAAAAAAA', '🐿️🐿️🐿️🐿️🐿️🐿️🐿️🐿️🐿️🐿️🐿️🐿️🐿️🐿️🐿️🐿️🐿️🐿️🐿️🐿️']) {
      const r = fitFooterText(t, 200, measure)
      expect(r.size).toBeGreaterThanOrEqual(16)
      expect(r.lines.length).toBeLessThanOrEqual(2)
      for (const l of r.lines) expect(measure(l, r.size)).toBeLessThanOrEqual(200)
    }
  })
  it('text too long for two lines ends with an ellipsis', () => {
    const r = fitFooterText('B'.repeat(60), 200, measure)
    expect(r.lines).toHaveLength(2)
    expect(r.lines[1].endsWith('…')).toBe(true)
    expect(r.size).toBe(16)
  })
})

it('palette matches the approved eight', () =>
  expect(FRAME_COLORS.map((c) => c.value)).toEqual([
    '#ffffff', '#f6efe4', '#c7cfb7', '#cfdbe2', '#e8cfc8', '#3e5442', '#2d3a4f', '#2e2c29',
  ]))

describe('frame tab presets', () => {
  it('theme cards: two simple presets first, then the three illustrated themes', () =>
    expect(THEME_CARDS.map((c) => [c.label, c.theme, c.frameColor])).toEqual([
      ['기본 찰칵', 'basic', '#3e5442'], ['기본 브이', 'basic', '#f6efe4'],
      ['도토리 숲', 'forest', undefined], ['숭실대 캠퍼스', 'campus', undefined], ['가을 낙엽', 'autumn', undefined],
      ['크리스마스', 'christmas', '#1f4a33'],
    ]))
  it('christmas comes in red, green and snow, each with its own art', () =>
    expect(CHRISTMAS_COLORS.map((c) => [c.label, c.value, christmasArt(c.value)])).toEqual([
      ['빨강', '#b3262e', 'red'], ['초록', '#1f4a33', 'green'], ['눈', '#f6ecd9', 'snow'],
    ]))
  it('an unknown or upper-case christmas color still picks an art', () =>
    expect([christmasArt('#B3262E'), christmasArt('#3e5442')]).toEqual(['red', 'green']))
  it('new sessions start on forest green', () =>
    expect(useApp.getState().decor).toMatchObject({ theme: 'basic', frameColor: '#3e5442' }))
  it('a new sticker starts at the vertical middle of the simple frame cells', () => {
    const L = getLayout('1x4')
    const cells = frameCellRects(L, false, 'basic')
    const top = Math.min(...cells.map((c) => c.y))
    const bottom = Math.max(...cells.map((c) => c.y + c.h))
    const s = makeSticker('x.png', { width: 100, height: 100 }, L, [], 'basic')
    expect(s.y).toBeCloseTo((top + bottom) / 2 + -2 * L.width * 0.06, 5)
  })
})

describe('frameArtFiles', () => {
  const ids: LayoutId[] = ['1x4', '2x3', '2x4']
  it.each(['forest', 'campus', 'autumn'])('%s: shared bg per canvas size, ornaments per layout', (theme) =>
    expect(ids.map((id) => frameArtFiles(getLayout(id), theme, '#ffffff'))).toEqual([
      { src: `/frames/${theme}-600x1800.webp`, overlay: `/frames/${theme}-1x4-ornaments.webp` },
      { src: `/frames/${theme}-1200x1800.webp`, overlay: `/frames/${theme}-2x3-ornaments.webp` },
      { src: `/frames/${theme}-1200x1800.webp`, overlay: `/frames/${theme}-2x4-ornaments.webp` },
    ]))
  it('christmas picks the art by frame color', () =>
    expect(frameArtFiles(getLayout('2x3'), 'christmas', '#B3262E')).toEqual({
      src: '/frames/christmas-red-2x3-bg.webp',
      overlay: '/frames/christmas-red-2x3-ornaments.webp',
    }))
  it('retro has one flat image and basic has none', () => {
    expect(frameArtFiles(getLayout('1x4'), 'retro', '#ffffff')).toEqual({ src: '/frames/retro-600x1800.webp' })
    expect(frameArtFiles(getLayout('1x4'), 'basic', '#ffffff')).toBeNull()
  })
})
