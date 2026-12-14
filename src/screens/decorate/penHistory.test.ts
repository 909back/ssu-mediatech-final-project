import { describe, expect, it } from 'vitest'
import type { PenStroke } from '@/store/useApp'
import { EMPTY_HISTORY, commitPen, redoPen, undoPen } from './penHistory'

const s = (n: number): PenStroke => ({ mode: 'pen', color: '#000', size: 4, points: [n, n] })

describe('pen undo and redo', () => {
  it('undo then redo brings the stroke back', () => {
    let h = commitPen(EMPTY_HISTORY, [])
    const one = [s(1)]
    const u = undoPen(h, one)!
    expect(u.pen).toEqual([])
    h = u.history
    const r = redoPen(h, u.pen)!
    expect(r.pen).toEqual(one)
    expect(redoPen(r.history, r.pen)).toBeNull()
  })
  it('a new stroke after undo drops the redo step', () => {
    let h = commitPen(EMPTY_HISTORY, [])
    h = commitPen(h, [s(1)])
    const u = undoPen(h, [s(1), s(2)])!
    h = commitPen(u.history, u.pen)
    expect(redoPen(h, [s(1), s(3)])).toBeNull()
  })
  it('clear all is one step to undo and redo', () => {
    const all = [s(1), s(2), s(3)]
    const h = commitPen(EMPTY_HISTORY, all)
    const u = undoPen(h, [])!
    expect(u.pen).toEqual(all)
    expect(redoPen(u.history, u.pen)!.pen).toEqual([])
  })
  it('strokes from before this visit still undo one by one', () => {
    const u = undoPen(EMPTY_HISTORY, [s(1), s(2)])!
    expect(u.pen).toEqual([s(1)])
    expect(redoPen(u.history, u.pen)!.pen).toEqual([s(1), s(2)])
  })
  it('nothing to undo or redo gives null', () => {
    expect(undoPen(EMPTY_HISTORY, [])).toBeNull()
    expect(redoPen(EMPTY_HISTORY, [])).toBeNull()
  })
})
