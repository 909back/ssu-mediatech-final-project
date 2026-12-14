import { describe, expect, it } from 'vitest'
import { GRAIN_SIZE, grainAlpha, laneJitter, pencilLanes, startTaper, strokeSeed } from '@/lib/pencil'

describe('colored pencil', () => {
  it('a stroke keeps its seed, so preview, PNG and every GIF frame match', () => {
    expect(strokeSeed([10.5, 20, 30, 40])).toBe(strokeSeed([10.5, 20, 99, 99]))
    expect(strokeSeed([10.5, 20])).not.toBe(strokeSeed([10.6, 20]))
  })
  it('jitter depends only on seed, point and lane, never on draw order', () => {
    const a = [0, 1, 2, 3].map((i) => laneJitter(7, i, 1))
    const b = [3, 2, 1, 0].map((i) => laneJitter(7, i, 1)).reverse()
    expect(a).toEqual(b)
    expect(laneJitter(7, 2, 0)).not.toBe(laneJitter(7, 2, 1))
  })
  it('jitter stays in -0.5..0.5', () => {
    for (let i = 0; i < 500; i++) {
      const v = laneJitter(123, i, i % 3)
      expect(v).toBeGreaterThanOrEqual(-0.5)
      expect(v).toBeLessThanOrEqual(0.5)
    }
  })
  it('three thin lanes, side by side', () => {
    const lanes = pencilLanes(12)
    expect(lanes).toHaveLength(3)
    expect(lanes.map((l) => l.offset)).toEqual([-lanes[2].offset, 0, lanes[2].offset])
    for (const l of lanes) expect(l.width).toBeCloseTo(12 * 0.55, 5)
    expect(pencilLanes(2)[0].width).toBeGreaterThanOrEqual(1)
  })
  it('the tip starts thin and reaches full width', () => {
    expect(startTaper(0, 12)).toBeCloseTo(0.35, 5)
    expect(startTaper(1000, 12)).toBe(1)
    expect(startTaper(10, 12)).toBeGreaterThan(startTaper(5, 12))
  })
  it('paper grain is a fixed, never fully empty tile', () => {
    const g = grainAlpha()
    expect(g).toHaveLength(GRAIN_SIZE * GRAIN_SIZE)
    expect(grainAlpha()).toEqual(g)
    expect(Math.min(...g)).toBeGreaterThanOrEqual(38)
    const mean = g.reduce((s, v) => s + v, 0) / g.length
    expect(mean).toBeGreaterThan(140)
    expect(mean).toBeLessThan(220)
  })
})
