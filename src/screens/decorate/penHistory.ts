/**
 * Undo and redo for pen doodles. The current strokes live in store.decor.pen;
 * this keeps the earlier and later versions of that list. Every change (a new
 * stroke, "모두 지우기") is one step.
 */
import type { PenStroke } from '@/store/useApp'

export interface PenHistory {
  past: PenStroke[][]
  future: PenStroke[][]
}

export const EMPTY_HISTORY: PenHistory = { past: [], future: [] }

/** Record `before`, the strokes as they were just before a change. Clears redo. */
export function commitPen(h: PenHistory, before: PenStroke[]): PenHistory {
  return { past: [...h.past, before], future: [] }
}

/** Step back. Strokes from before this history started undo one at a time. */
export function undoPen(h: PenHistory, current: PenStroke[]): { history: PenHistory; pen: PenStroke[] } | null {
  const future = [...h.future, current]
  if (h.past.length) return { history: { past: h.past.slice(0, -1), future }, pen: h.past[h.past.length - 1] }
  if (current.length) return { history: { past: [], future }, pen: current.slice(0, -1) }
  return null
}

/** Step forward again after an undo. */
export function redoPen(h: PenHistory, current: PenStroke[]): { history: PenHistory; pen: PenStroke[] } | null {
  if (!h.future.length) return null
  return {
    history: { past: [...h.past, current], future: h.future.slice(0, -1) },
    pen: h.future[h.future.length - 1],
  }
}
