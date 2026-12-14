/**
 * Face filters for the Shoot screen. Owned by the shoot stage.
 *
 * How it works, in three steps:
 *   1. loadFaceMesh()  loads the ml5 faceMesh model once (lazy, cached).
 *   2. faceAnchors()   turns 468 raw landmarks into a few easy points
 *                      (eyes, nose, forehead, chin, cheeks) in canvas pixels.
 *   3. drawFaceFilter() places a painted picture (public/filters) at those points:
 *                      ears, gems, sunglasses, blush or an animal hood. Because it draws on
 *                      the preview canvas, the filter is baked into the captured photo and clip.
 *
 * lerpAnchors() smooths the points between detections so filters do not jitter.
 * Up to MAX_FACES people are tracked: smoothFaces() matches each new face to
 * the nearest face of the previous frame, so smoothing never jumps between people.
 */
import type p5 from 'p5'
import { loadMl5 } from '@/lib/ml5'
import { asset } from '@/lib/utils'
import type { FaceFilter } from '@/store/useApp'

/** Same ids as the store's FaceFilter. */
export type FaceFilterId = FaceFilter

/** One landmark from ml5 (pixels of the video it was detected on). */
export interface Keypoint {
  x: number
  y: number
  z?: number
  name?: string
}

/** Minimal shape of an ml5 1.x detector (faceMesh / handPose). */
export interface Ml5Detector<T> {
  detect(input: HTMLVideoElement): Promise<T[]>
}

export interface FacePrediction {
  keypoints: Keypoint[]
}

export interface Point {
  x: number
  y: number
}

/** Simple face points in canvas pixels. "left"/"right" = as seen on screen. */
export interface FaceAnchors {
  leftEye: Point
  rightEye: Point
  nose: Point
  forehead: Point
  chin: Point
  leftCheek: Point
  rightCheek: Point
  /** Face width in canvas pixels (cheek edge to cheek edge). */
  size: number
  /** Head tilt in radians (0 = level). */
  angle: number
}

/** Maps a point in video pixels to canvas pixels (crop + mirror). */
export type MapPoint = (p: Keypoint) => Point

// faceMesh landmark indices (MediaPipe 468-point mesh).
const IDX = {
  eyeOuterA: 33,
  eyeInnerA: 133,
  eyeOuterB: 263,
  eyeInnerB: 362,
  noseTip: 1,
  forehead: 10,
  chin: 152,
  cheekA: 50,
  cheekB: 280,
  edgeA: 234,
  edgeB: 454,
}

/* ------------------------------------------------------------- loading -- */

/**
 * Most faces detected per frame. A booth shot is usually 2 to 4 people.
 * faceMesh runs its landmark model once per face, so detection cost grows
 * roughly linearly with the number of faces actually in view.
 */
export const MAX_FACES = 4

let faceMeshPromise: Promise<Ml5Detector<FacePrediction>> | null = null

/**
 * Load the faceMesh model once and reuse it on every visit to Shoot.
 * Rejects if ml5 or the model fails to load (caller shows a toast).
 */
export function loadFaceMesh(): Promise<Ml5Detector<FacePrediction>> {
  if (!faceMeshPromise) {
    faceMeshPromise = loadMl5()
      .then(
        (ml5: any) =>
          new Promise<Ml5Detector<FacePrediction>>((resolve, reject) => {
            const holder: { model?: Ml5Detector<FacePrediction> } = {}
            try {
              holder.model = ml5.faceMesh(
                { maxFaces: MAX_FACES, refineLandmarks: false, flipped: false },
                () => resolve(holder.model!),
              )
            } catch (err) {
              reject(err)
            }
          }),
      )
      .catch((err: unknown) => {
        faceMeshPromise = null // let a later visit retry
        throw err
      })
  }
  return faceMeshPromise
}

/* ------------------------------------------------------------- anchors -- */

const mid = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })
const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)

/**
 * Turn raw landmarks into FaceAnchors in canvas pixels.
 * Returns null when the face data is incomplete.
 */
export function faceAnchors(keypoints: Keypoint[], map: MapPoint): FaceAnchors | null {
  if (!keypoints || keypoints.length < 455) return null
  const k = (i: number) => map(keypoints[i])

  const eyeA = mid(k(IDX.eyeOuterA), k(IDX.eyeInnerA))
  const eyeB = mid(k(IDX.eyeOuterB), k(IDX.eyeInnerB))
  const cheekA = k(IDX.cheekA)
  const cheekB = k(IDX.cheekB)
  // After mirroring, sort by x so "left" always means left on screen.
  const aIsLeft = eyeA.x < eyeB.x
  const leftEye = aIsLeft ? eyeA : eyeB
  const rightEye = aIsLeft ? eyeB : eyeA

  return {
    leftEye,
    rightEye,
    nose: k(IDX.noseTip),
    forehead: k(IDX.forehead),
    chin: k(IDX.chin),
    leftCheek: aIsLeft ? cheekA : cheekB,
    rightCheek: aIsLeft ? cheekB : cheekA,
    size: dist(k(IDX.edgeA), k(IDX.edgeB)),
    angle: Math.atan2(rightEye.y - leftEye.y, rightEye.x - leftEye.x),
  }
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const lerpPoint = (a: Point, b: Point, t: number): Point => ({
  x: lerp(a.x, b.x, t),
  y: lerp(a.y, b.y, t),
})

/**
 * Move `current` a fraction `t` (0..1) toward `target`. Call once per frame.
 * Small t = smoother but laggier. 0.35 feels right at 30 fps.
 */
export function lerpAnchors(
  current: FaceAnchors | null,
  target: FaceAnchors,
  t = 0.35,
): FaceAnchors {
  if (!current) return target
  // Jumped far (new face, or came back into view): snap instead of sliding.
  if (dist(current.nose, target.nose) > target.size) return target
  return {
    leftEye: lerpPoint(current.leftEye, target.leftEye, t),
    rightEye: lerpPoint(current.rightEye, target.rightEye, t),
    nose: lerpPoint(current.nose, target.nose, t),
    forehead: lerpPoint(current.forehead, target.forehead, t),
    chin: lerpPoint(current.chin, target.chin, t),
    leftCheek: lerpPoint(current.leftCheek, target.leftCheek, t),
    rightCheek: lerpPoint(current.rightCheek, target.rightCheek, t),
    size: lerp(current.size, target.size, t),
    angle: lerp(current.angle, target.angle, t),
  }
}

/** Middle of the face, used to match faces between frames. */
export const faceCenter = (a: FaceAnchors): Point => mid(a.forehead, a.chin)

/**
 * Pair each new face with a face from the previous frame, nearest centers
 * first. Returns, for each index of `next`, the index in `prev` or null when
 * it is a new face. A pair farther apart than the new face's width is not a
 * match (someone left and someone else came in).
 */
export function matchFaces(prev: FaceAnchors[], next: FaceAnchors[]): (number | null)[] {
  const pairs: { i: number; j: number; d: number }[] = []
  next.forEach((n, j) => {
    const c = faceCenter(n)
    prev.forEach((o, i) => {
      const d = dist(faceCenter(o), c)
      if (d <= n.size) pairs.push({ i, j, d })
    })
  })
  pairs.sort((a, b) => a.d - b.d)
  const out: (number | null)[] = next.map(() => null)
  const used = new Set<number>()
  for (const { i, j } of pairs) {
    if (out[j] !== null || used.has(i)) continue
    out[j] = i
    used.add(i)
  }
  return out
}

/**
 * Smooth every face toward its new position. Faces that left are dropped,
 * new faces start where they were detected. Order follows `next`.
 */
export function smoothFaces(prev: FaceAnchors[], next: FaceAnchors[], t = 0.35): FaceAnchors[] {
  const match = matchFaces(prev, next)
  return next.map((n, j) => {
    const i = match[j]
    return lerpAnchors(i === null ? null : prev[i], n, t)
  })
}

/* ------------------------------------------------------------- drawing -- */

/**
 * Every filter is a painted picture in public/filters, made with GPT Image 2.6 on Higgsfield.
 * Each one is a flat front view that is placed, scaled and turned with the face.
 */
const ART = {
  dogEar: '/filters/dog-ear.webp',
  dogNose: '/filters/dog-nose.webp',
  gems: '/filters/gems.webp',
  sunglasses: '/filters/sunglasses.webp',
  blush: '/filters/blush.webp',
  sheepHood: '/filters/sheep-hood.webp',
  squirrelHood: '/filters/squirrel-hood.webp',
} as const

const ready = new Map<string, HTMLImageElement>()
const loading = new Set<string>()
const failedAt = new Map<string, number>()
const RETRY_MS = 5000

/** Load and decode a picture once. A failed one is tried again after RETRY_MS. */
function load(path: string) {
  if (ready.has(path) || loading.has(path)) return
  if (performance.now() - (failedAt.get(path) ?? -Infinity) < RETRY_MS) return
  loading.add(path)
  const img = new Image()
  img.src = asset(path)
  img
    .decode()
    .then(() => ready.set(path, img))
    .catch(() => failedAt.set(path, performance.now()))
    .finally(() => loading.delete(path))
}

/** Start loading every filter picture, so the first frame of a filter is never empty. */
export function preloadFaceFilters() {
  for (const path of Object.values(ART)) load(path)
}

/** The decoded picture, or null while it loads (the filter skips that frame). */
function picture(path: string): HTMLImageElement | null {
  const img = ready.get(path)
  if (!img) load(path)
  return img ?? null
}

/** Draw one filter at the given anchors. Does nothing for 'none'. */
export function drawFaceFilter(p: p5, filter: FaceFilterId, a: FaceAnchors) {
  if (filter === 'none') return
  p.push()
  if (filter === 'dog') drawDog(p, a)
  // The store id 'glasses' is kept for other screens; the filter is now 비즈 (rhinestone gems).
  else if (filter === 'glasses') drawGems(p, a)
  else if (filter === 'sunglasses') drawSunglasses(p, a)
  else if (filter === 'blush') drawBlush(p, a)
  else if (filter === 'sheep') drawHood(p, a, ART.sheepHood, SHEEP_HOLE)
  else if (filter === 'squirrel') drawHood(p, a, ART.squirrelHood, SQUIRREL_HOLE)
  p.pop()
}

/*
 * "Face units": origin = middle of the face, the face spans x -0.5..0.5 and y -0.62..0.62.
 * In these units y is about 0.89 of x, which the sizes below already allow for.
 */
const FACE_HALF_HEIGHT = 0.62

const context = (p: p5) => p.drawingContext as CanvasRenderingContext2D

/** Switch to face units, rotated and scaled with the head. Origin = face center by default. */
function enterFaceUnits(p: p5, a: FaceAnchors, origin = mid(a.forehead, a.chin)) {
  const height = dist(a.forehead, a.chin)
  // Turning the head narrows the face and nodding shortens it. Keep the
  // proportions so a hood opening never closes over the eyes or mouth.
  const w = Math.max(a.size, height * 0.75)
  const h = Math.max(height, w * 1.1)
  p.translate(origin.x, origin.y)
  p.rotate(a.angle)
  p.scale(w, h / (FACE_HALF_HEIGHT * 2))
}

/** Dog: floppy ears beside the face and a nose on the nose tip. The ear picture is the right ear. */
function drawDog(p: p5, a: FaceAnchors) {
  const ear = picture(ART.dogEar)
  const nose = picture(ART.dogNose)
  if (!ear || !nose) return
  const center = mid(a.forehead, a.chin)
  p.push()
  p.translate(center.x, center.y)
  p.rotate(a.angle)
  // Unlike a hood, the ears narrow with a turned face, so they stay on the head.
  p.scale(a.size, dist(a.forehead, a.chin) / (FACE_HALF_HEIGHT * 2))
  for (const side of [-1, 1]) {
    p.push()
    p.scale(side, 1)
    // Attached at the top of the head, hanging beside the face.
    context(p).drawImage(ear, 0.22, -1, 0.66, 0.99)
    p.pop()
  }
  p.pop()

  enterFaceUnits(p, a, a.nose)
  const noseW = 0.2
  const noseH = (noseW * nose.naturalHeight) / nose.naturalWidth / 0.89
  context(p).drawImage(nose, -noseW / 2, -noseH * 0.55, noseW, noseH)
}

/**
 * 비즈: a rhinestone and pearl arc under each eye that sweeps up to the temple.
 * The picture is the right eye's (outer side to the right); it is mirrored for the left eye.
 * The arc's lowest point is 0.4 of the picture's width from its inner end and 0.675 of its height down.
 */
function drawGems(p: p5, a: FaceAnchors) {
  const art = picture(ART.gems)
  if (!art) return
  const eyeGap = Math.max(1, dist(a.leftEye, a.rightEye))
  const widthInEyeGaps = 1.2
  const h = (widthInEyeGaps * art.naturalHeight) / art.naturalWidth
  for (const [eye, flip] of [[a.rightEye, 1], [a.leftEye, -1]] as const) {
    p.push()
    p.translate(eye.x, eye.y)
    p.rotate(a.angle)
    p.scale(eyeGap * flip, eyeGap)
    context(p).drawImage(art, -0.4 * widthInEyeGaps, 0.22 - 0.675 * h, widthInEyeGaps, h)
    p.pop()
  }
}

/** Blush: a soft pink flush with glossy hearts on each cheek. The picture is the right cheek. */
function drawBlush(p: p5, a: FaceAnchors) {
  const art = picture(ART.blush)
  if (!art) return
  for (const cheek of [a.leftCheek, a.rightCheek]) {
    // A little toward the nose, so the soft edge stays on the face.
    const spot = lerpPoint(cheek, a.nose, 0.1)
    // The far cheek of a turned face is closer to the nose: make its patch narrower.
    const narrow = Math.min(1, Math.max(0.6, dist(cheek, a.nose) / (a.size * 0.28)))
    p.push()
    p.translate(spot.x, spot.y)
    p.rotate(a.angle)
    p.scale(a.size)
    p.translate(0, 0.04)
    // Hearts point outward on both cheeks.
    if (cheek === a.leftCheek) p.scale(-1, 1)
    context(p).drawImage(art, -0.17 * narrow, -0.11, 0.34 * narrow, 0.22)
    p.pop()
  }
}

/**
 * Sunglasses: narrow, upswept black lenses, front frame only.
 * The lens centers are 0.41 of the picture's width apart and 0.545 of its height down.
 */
function drawSunglasses(p: p5, a: FaceAnchors) {
  const art = picture(ART.sunglasses)
  if (!art) return
  const eyeGap = Math.max(1, dist(a.leftEye, a.rightEye))
  const center = mid(a.leftEye, a.rightEye)
  p.translate(center.x, center.y)
  p.rotate(a.angle)
  const width = eyeGap / 0.41
  const height = (width * art.naturalHeight) / art.naturalWidth
  context(p).drawImage(art, -width / 2, -height * 0.545, width, height)
}

/* --- animal hoods --- */

/** The see-through part of a hood, in face units: the hood's face hole is fitted onto this box. */
const OPENING = { x: -0.53, y: -0.65, w: 1.06, h: 1.315 }

/** A hood picture's face hole, as fractions of the picture's width and height. */
type Hole = { x0: number; y0: number; x1: number; y1: number }
const SHEEP_HOLE: Hole = { x0: 170 / 640, y0: 178 / 618, x1: 463 / 640, y1: 532 / 618 }
// The squirrel's tail rises on the right, so its hole is left of the picture's middle.
const SQUIRREL_HOLE: Hole = { x0: 144 / 616, y0: 294 / 640, x1: 369 / 616, y1: 608 / 640 }

/** Hood: a painted hood whose face hole sits on OPENING, so the eyes, nose and mouth stay visible. */
function drawHood(p: p5, a: FaceAnchors, path: string, hole: Hole) {
  const art = picture(path)
  if (!art) return
  enterFaceUnits(p, a)
  const w = OPENING.w / (hole.x1 - hole.x0)
  const h = OPENING.h / (hole.y1 - hole.y0)
  context(p).drawImage(art, OPENING.x - hole.x0 * w, OPENING.y - hole.y0 * h, w, h)
}
