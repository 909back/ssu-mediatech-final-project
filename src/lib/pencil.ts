/**
 * Colored pencil look for pen strokes (pure math, no canvas).
 *
 * A stroke is drawn as three thin lanes, each nudged a little at every point,
 * and painted with a paper grain pattern that stays fixed to the canvas. All
 * randomness is a hash of (stroke seed, point index, lane), so drawing a stroke
 * piece by piece while dragging gives the same result as drawing it whole for
 * the PNG or a GIF frame.
 */

export const GRAIN_SIZE = 256

/** Stable per-stroke seed from its first point. */
export function strokeSeed(points: number[]): number {
  const x = Math.round((points[0] ?? 0) * 10)
  const y = Math.round((points[1] ?? 0) * 10)
  return hash(x * 73856093, y * 19349663, 0)
}

/** Deterministic offset in -0.5..0.5 for one lane at one point. */
export function laneJitter(seed: number, i: number, lane: number): number {
  return hash(seed, i, lane) / 0xffffffff - 0.5
}

/** The three lanes of a stroke: width and sideways offset, in layout px. */
export function pencilLanes(size: number): { width: number; offset: number }[] {
  const width = Math.max(1, size * 0.55)
  const spread = size * 0.09
  return [-1, 0, 1].map((d) => ({ width, offset: d * spread }))
}

/** How far a point may wander from its lane, in layout px. */
export const jitterAmount = (size: number) => size * 0.18

/** Width factor near the start of a stroke: a sharpened tip that widens. */
export function startTaper(distance: number, size: number): number {
  return Math.min(1, 0.35 + distance / (size * 3))
}

let grain: Uint8ClampedArray | null = null

/** Paper grain alpha (38..255), GRAIN_SIZE x GRAIN_SIZE, row by row. */
export function grainAlpha(): Uint8ClampedArray {
  if (grain) return grain
  const out = new Uint8ClampedArray(GRAIN_SIZE * GRAIN_SIZE)
  for (let i = 0; i < out.length; i++) {
    const a = (hash(5, i, 1) + hash(5, i, 2) + hash(5, i, 3)) / (3 * 0xffffffff)
    const t = Math.min(1, Math.max(0, (a - 0.18) * 2.1))
    out[i] = Math.round(255 * (0.15 + 0.85 * t))
  }
  grain = out
  return out
}

/** 32-bit integer hash of three numbers. */
function hash(a: number, b: number, c: number): number {
  let h = Math.imul(a | 0, 0x9e3779b1) ^ Math.imul(b | 0, 0x85ebca77) ^ Math.imul(c | 0, 0xc2b2ae3d)
  h ^= h >>> 16
  h = Math.imul(h, 0x7feb352d)
  h ^= h >>> 15
  h = Math.imul(h, 0x846ca68b)
  h ^= h >>> 16
  return h >>> 0
}
