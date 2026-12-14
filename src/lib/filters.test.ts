import { describe, expect, it } from 'vitest'
import { applyColorFilter } from '@/lib/filters'

function fakeCtx(width: number, height: number) {
  const calls: { x: number; y: number; w: number; h: number }[] = []
  const ctx = {
    canvas: { width, height },
    getImageData: (x: number, y: number, w: number, h: number) => {
      calls.push({ x, y, w, h })
      return { data: new Uint8ClampedArray(w * h * 4) }
    },
    putImageData: () => {},
  } as unknown as CanvasRenderingContext2D
  return { ctx, calls }
}

describe('applyColorFilter', () => {
  it('covers up to the rounded right and bottom edge on fractional coords', () => {
    const { ctx, calls } = fakeCtx(200, 200)
    // x 10.4 rounds down, w 20.4 also rounds down, but the right edge 30.8 rounds up to 31
    applyColorFilter(ctx, 10.4, 5.4, 20.4, 30.4, 'mono')
    expect(calls).toEqual([{ x: 10, y: 5, w: 21, h: 31 }])
  })
  it('two neighbouring cells meet without a gap', () => {
    const { ctx, calls } = fakeCtx(200, 200)
    applyColorFilter(ctx, 0, 0, 33.4, 10, 'mono')
    applyColorFilter(ctx, 33.4, 0, 33.4, 10, 'mono')
    expect(calls[0].x + calls[0].w).toBe(calls[1].x)
  })
  it('stays inside the canvas', () => {
    const { ctx, calls } = fakeCtx(50, 40)
    applyColorFilter(ctx, 30.6, 20.6, 40, 40, 'mono')
    expect(calls).toEqual([{ x: 31, y: 21, w: 19, h: 19 }])
  })
})
