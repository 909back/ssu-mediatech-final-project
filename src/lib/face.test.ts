import { describe, expect, it } from 'vitest'
import { faceCenter, lerpAnchors, matchFaces, smoothFaces, type FaceAnchors } from '@/lib/face'

/** A level face of width `size`, centered at (x, y). */
function face(x: number, y: number, size = 100): FaceAnchors {
  const h = size * 0.6
  return {
    leftEye: { x: x - size * 0.2, y: y - h * 0.2 },
    rightEye: { x: x + size * 0.2, y: y - h * 0.2 },
    nose: { x, y },
    forehead: { x, y: y - h },
    chin: { x, y: y + h },
    leftCheek: { x: x - size * 0.3, y },
    rightCheek: { x: x + size * 0.3, y },
    size,
    angle: 0,
  }
}

describe('matchFaces', () => {
  it('returns no matches without a previous frame', () => {
    expect(matchFaces([], [face(0, 0), face(300, 0)])).toEqual([null, null])
  })

  it('matches by nearest center even when the detector reorders faces', () => {
    const prev = [face(100, 100), face(400, 100), face(700, 100)]
    const next = [face(705, 102), face(98, 99), face(402, 104)]
    expect(matchFaces(prev, next)).toEqual([2, 0, 1])
  })

  it('never gives one previous face to two new faces', () => {
    const prev = [face(100, 100)]
    const next = [face(130, 100), face(110, 100)]
    expect(matchFaces(prev, next)).toEqual([null, 0])
  })

  it('does not match a face that moved farther than its width', () => {
    expect(matchFaces([face(100, 100)], [face(260, 100)])).toEqual([null])
  })

  it('handles a person leaving the frame', () => {
    const prev = [face(100, 100), face(400, 100)]
    expect(matchFaces(prev, [face(395, 100)])).toEqual([1])
  })
})

describe('smoothFaces', () => {
  it('smooths each face toward its own target', () => {
    const prev = [face(100, 100), face(400, 100)]
    const next = [face(410, 100), face(110, 100)]
    const out = smoothFaces(prev, next, 0.5)
    expect(faceCenter(out[0]).x).toBeCloseTo(405)
    expect(faceCenter(out[1]).x).toBeCloseTo(105)
  })

  it('places a new face where it was detected', () => {
    const next = face(700, 100)
    const out = smoothFaces([face(100, 100)], [face(102, 100), next], 0.5)
    expect(out[1]).toEqual(next)
    expect(out[0]).toEqual(lerpAnchors(face(100, 100), face(102, 100), 0.5))
  })

  it('drops faces that are gone', () => {
    expect(smoothFaces([face(100, 100), face(400, 100)], [], 0.5)).toEqual([])
  })
})
