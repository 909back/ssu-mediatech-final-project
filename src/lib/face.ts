/**
 * Face filters for the Shoot screen. Owned by the shoot stage.
 *
 * How it works, in three steps:
 *   1. loadFaceMesh()  loads the ml5 faceMesh model once (lazy, cached).
 *   2. faceAnchors()   turns 468 raw landmarks into a few easy points
 *                      (eyes, nose, forehead, chin, cheeks) in canvas pixels.
 *   3. drawFaceFilter() draws ears, glasses, blush or an animal hood with
 *                      p5 shapes at those points. Because it draws on the preview canvas,
 *                      the filter is baked into the captured photo and clip.
 *
 * lerpAnchors() smooths the points between detections so filters do not jitter.
 */
import type p5 from 'p5'
import { loadMl5 } from '@/lib/ml5'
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
                { maxFaces: 1, refineLandmarks: false, flipped: false },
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

/* ------------------------------------------------------------- drawing -- */

/**
 * Filter colors. They are part of the photo, not of the app theme. Plain hex on
 * purpose: the CSS tokens turn into oklch() on P3 screens, which p5 1.x cannot
 * parse (it silently draws white).
 */
const SHINE = '#ffffff'
const DOG = { fur: '#c98450', inner: '#fbd3ae', nose: '#5b3626' }
const GLASSES = { frame: '#7b4a33' }
const BLUSH = { rose: [244, 114, 134], line: '#dc5570' }
const SHADES = { frame: '#17181c', lens: '#1f2937' }
const SHEEP = { wool: '#fff7e8', edge: '#e7d0b0', beige: '#edcfa9', ear: '#f8bd9a' }
const SQUIRREL = { fur: '#f0924a', cream: '#fff0db', brown: '#8f4f33' }

/** Draw one filter at the given anchors. Does nothing for 'none'. */
export function drawFaceFilter(p: p5, filter: FaceFilterId, a: FaceAnchors) {
  if (filter === 'none') return
  p.push()
  if (filter === 'dog') drawDog(p, a)
  else if (filter === 'glasses') drawGlasses(p, a)
  else if (filter === 'sunglasses') drawSunglasses(p, a)
  else if (filter === 'blush') drawBlush(p, a)
  else if (filter === 'sheep') drawSheep(p, a)
  else if (filter === 'squirrel') drawSquirrel(p, a)
  p.pop()
}

/*
 * Flat shapes without outlines, like the app's mascot (public/brand/character.png).
 * Shapes are designed once in "face units" and scaled to the real face:
 * origin = middle of the face, the face spans x -0.5..0.5 and y -0.62..0.62.
 */
const FACE_HALF_HEIGHT = 0.62

/**
 * Closed, left-right symmetric outline. Give only the right half, from top
 * center to bottom center: a start point, then [control, control, end] triples.
 */
function symmetric(half: [number, number][]): string {
  const left = half.slice(0, -1).reverse().map(([x, y]) => [-x, y])
  const [start, ...rest] = [...half, ...left]
  return `M${start}C${rest.join(' ')}Z`
}

/** Path2D objects are built on first use and reused every frame. */
const pathCache = new Map<string, Path2D>()

function cachedPath(d: string): Path2D {
  let path = pathCache.get(d)
  if (!path) {
    path = new Path2D(d)
    pathCache.set(d, path)
  }
  return path
}

const context = (p: p5) => p.drawingContext as CanvasRenderingContext2D

/** Fill an SVG path given in face units. Overlapping subpaths cut holes. */
function fillPath(p: p5, d: string, color: string) {
  p.fill(color)
  context(p).fill(cachedPath(d), 'evenodd')
}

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
  p.noStroke()
}

/** Right ear: narrow at the top of the head, wider where it hangs beside the face. */
const DOG_EAR =
  'M0.26,-0.86C0.3,-1 0.48,-1.02 0.6,-0.92C0.8,-0.76 0.98,-0.46 0.97,-0.22C0.96,-0.04 0.86,0.06 0.75,0.04' +
  'C0.6,0.01 0.54,-0.16 0.52,-0.32C0.5,-0.5 0.44,-0.62 0.32,-0.72C0.26,-0.76 0.24,-0.8 0.26,-0.86Z'
const DOG_EAR_INNER =
  'M0.58,-0.68C0.7,-0.62 0.86,-0.4 0.86,-0.22C0.86,-0.11 0.81,-0.06 0.75,-0.07' +
  'C0.66,-0.09 0.63,-0.22 0.62,-0.36C0.61,-0.5 0.52,-0.64 0.58,-0.68Z'
/** Rounded upside-down triangle around the tip of the nose. */
const DOG_NOSE = symmetric([
  [0, -0.05], [0.05, -0.05], [0.084, -0.046], [0.084, -0.014],
  [0.084, 0.02], [0.035, 0.058], [0, 0.058],
])

/** Dog: caramel floppy ears beside the face and a small chocolate nose. */
function drawDog(p: p5, a: FaceAnchors) {
  const center = mid(a.forehead, a.chin)
  p.noStroke()
  p.push()
  p.translate(center.x, center.y)
  p.rotate(a.angle)
  // Unlike a hood, the ears narrow with a turned face, so they stay on the head.
  p.scale(a.size, dist(a.forehead, a.chin) / (FACE_HALF_HEIGHT * 2))
  for (const side of [-1, 1]) {
    p.push()
    p.scale(side, 1)
    fillPath(p, DOG_EAR, DOG.fur)
    fillPath(p, DOG_EAR_INNER, DOG.inner)
    p.pop()
  }
  p.pop()

  enterFaceUnits(p, a, a.nose)
  fillPath(p, DOG_NOSE, DOG.nose)
  p.fill(DOG.inner)
  p.ellipse(-0.03, -0.023, 0.03, 0.017)
}

/** Boston lens around one eye: flat-ish top, widest above the middle, round bottom. */
const LENS = symmetric([
  [0, -0.36], [0.24, -0.36], [0.41, -0.31], [0.41, -0.08],
  [0.41, 0.2], [0.24, 0.42], [0, 0.42],
])
const BRIDGE = 'M-0.095,-0.13C-0.05,-0.2 0.05,-0.2 0.095,-0.13'

/** Glasses: thin brown Boston frame with almost clear lenses. */
function drawGlasses(p: p5, a: FaceAnchors) {
  const eyeGap = Math.max(1, dist(a.leftEye, a.rightEye))
  const center = mid(a.leftEye, a.rightEye)
  p.translate(center.x, center.y)
  p.rotate(a.angle)
  // 1 unit = distance between the eyes, so the lenses always meet the eyes and
  // never each other. Height follows the face, which does not shrink as fast.
  p.scale(eyeGap, Math.max(eyeGap, a.size * 0.45))

  const ctx = context(p)
  const tint = p.color(SHINE)
  tint.setAlpha(20)
  p.fill(tint)
  p.stroke(GLASSES.frame)
  p.strokeWeight(Math.max(0.048, 1.5 / eyeGap))
  for (const side of [-1, 1]) {
    p.push()
    p.translate(side * 0.5, 0)
    ctx.fill(cachedPath(LENS))
    ctx.stroke(cachedPath(LENS))
    p.pop()
    // Temple, from the hinge to the edge of the face.
    p.line(side * 0.9, -0.17, side * Math.max(0.95, (a.size * 0.51) / eyeGap), -0.2)
  }
  ctx.stroke(cachedPath(BRIDGE))
}

/** Blush: one soft rose patch on each cheek with two short, darker strokes. */
function drawBlush(p: p5, a: FaceAnchors) {
  const ctx = context(p)
  const rose = (alpha: number) => `rgba(${BLUSH.rose.join(',')},${alpha})`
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

    // Even color with a feathered edge. save/restore keeps p5's own fill state intact.
    ctx.save()
    ctx.scale(0.14 * narrow, 0.09)
    const soft = ctx.createRadialGradient(0, 0, 0, 0, 0, 1)
    soft.addColorStop(0, rose(0.5))
    soft.addColorStop(0.5, rose(0.42))
    soft.addColorStop(1, rose(0))
    ctx.fillStyle = soft
    ctx.fillRect(-1, -1, 2, 2)
    ctx.restore()

    const line = p.color(BLUSH.line)
    line.setAlpha(170)
    p.stroke(line)
    p.strokeWeight(0.013)
    for (const x of [-0.022, 0.022]) p.line(x + 0.01, -0.02, x - 0.01, 0.02)
    p.pop()
  }
}

/** Sunglasses: wide dark lenses under a thick brow bar, unlike the light, clear glasses. */
function drawSunglasses(p: p5, a: FaceAnchors) {
  const s = a.size
  const eyeGap = dist(a.leftEye, a.rightEye)
  const half = eyeGap / 2
  const w = eyeGap * 0.86
  const h = s * 0.29
  const top = -h * 0.45
  const center = mid(a.leftEye, a.rightEye)

  p.translate(center.x, center.y)
  p.rotate(a.angle)

  // Temples, then the lenses over them.
  p.stroke(SHADES.frame)
  p.strokeWeight(Math.max(2, s * 0.035))
  for (const side of [-1, 1]) p.line(side * (half + w / 2), top + h * 0.15, side * s * 0.52, top + h * 0.1)

  const lens = p.color(SHADES.lens)
  lens.setAlpha(225)
  p.fill(lens)
  p.strokeWeight(Math.max(2, s * 0.025))
  for (const side of [-1, 1]) {
    const inner = h * 0.5
    const outer = h * 0.4
    // Corner radii: top-left, top-right, bottom-right, bottom-left.
    if (side < 0) p.rect(-half - w / 2, top, w, h, h * 0.12, h * 0.12, inner, outer)
    else p.rect(half - w / 2, top, w, h, h * 0.12, h * 0.12, outer, inner)
  }

  // Brow bar, also the bridge.
  p.strokeWeight(Math.max(3, s * 0.05))
  p.line(-half - w / 2, top, half + w / 2, top)

  // Two slanted reflections on each lens.
  const shine = p.color(SHINE)
  shine.setAlpha(120)
  p.stroke(shine)
  for (const x of [-half, half]) {
    p.strokeWeight(Math.max(1.5, s * 0.026))
    p.line(x - w * 0.24, top + h * 0.6, x - w * 0.08, top + h * 0.25)
    p.strokeWeight(Math.max(1, s * 0.012))
    p.line(x - w * 0.12, top + h * 0.64, x + w * 0.04, top + h * 0.29)
  }
}

/* --- animal hoods --- */

/** The see-through part. Every hood layer has this cut out, so the face stays visible. */
const OPENING = symmetric([
  [0, -0.65], [0.31, -0.65], [0.53, -0.42], [0.53, -0.08],
  [0.53, 0.3], [0.33, 0.665], [0, 0.665],
])

/**
 * One connected wool outline: a round puff between each pair of neighboring
 * points. Give the right half clockwise from the top; the left half is mirrored.
 */
function fluffy(half: [number, number][]): string {
  const points = [...half, ...half.map(([x, y]): [number, number] => [-x, y]).reverse()]
  const puffs = points.map(([x, y], i) => {
    const [px, py] = points.at(i - 1)!
    const r = (Math.hypot(x - px, y - py) * 0.56).toFixed(3)
    return `A${r},${r} 0 0 1 ${x},${y}`
  })
  return `M${points.at(-1)}${puffs.join('')}Z`
}

const SHEEP_WOOL = fluffy([
  [0.27, -1.07], [0.67, -0.86], [0.85, -0.44],
  [0.83, 0.03], [0.64, 0.45], [0.23, 0.75],
])
/** Beige edge around the face. Three locks of wool hang into its top. */
const SHEEP_RIM =
  'M-0.4,-0.72A0.16,0.16 0 0 0 -0.14,-0.84A0.145,0.145 0 0 0 0.14,-0.84A0.16,0.16 0 0 0 0.4,-0.72' +
  'C0.54,-0.6 0.6,-0.36 0.6,-0.1C0.6,0.32 0.38,0.725 0,0.725C-0.38,0.725 -0.6,0.32 -0.6,-0.1C-0.6,-0.36 -0.54,-0.6 -0.4,-0.72Z'
/** Right ear: a small leaf that droops outward from under the wool. */
const SHEEP_EAR = 'M0.74,-0.42C0.92,-0.46 1.14,-0.32 1.18,-0.1C1.2,0.02 1.12,0.07 1.02,0.03C0.88,-0.02 0.78,-0.1 0.72,-0.2Z'
const SHEEP_EAR_INNER = 'M0.84,-0.32C0.97,-0.32 1.08,-0.22 1.11,-0.09C1.12,-0.02 1.08,0 1.02,-0.03C0.94,-0.07 0.87,-0.13 0.82,-0.2Z'

/** Round head whose lower sides puff out into full cheeks. */
const SQUIRREL_HEAD = symmetric([
  [0, -1.13], [0.43, -1.13], [0.74, -0.86], [0.75, -0.36],
  [0.86, -0.28], [0.92, -0.1], [0.9, 0.12],
  [0.86, 0.5], [0.48, 0.78], [0, 0.78],
])
/** Thin at the forehead, then fills the cheeks. */
const SQUIRREL_CREAM = symmetric([
  [0, -0.69], [0.33, -0.69], [0.56, -0.48], [0.58, -0.2],
  [0.7, -0.17], [0.79, -0.02], [0.77, 0.16],
  [0.72, 0.46], [0.42, 0.72], [0, 0.72],
])

/** Short tapered strokes that follow the curve of the head. */
const SQUIRREL_STRIPES =
  'M0,-1.06C0.045,-1.06 0.045,-0.98 0,-0.8C-0.045,-0.98 -0.045,-1.06 0,-1.06Z' +
  'M0.15,-1.02C0.2,-1.02 0.21,-0.94 0.2,-0.81C0.14,-0.92 0.1,-1.01 0.15,-1.02Z' +
  'M-0.15,-1.02C-0.2,-1.02 -0.21,-0.94 -0.2,-0.81C-0.14,-0.92 -0.1,-1.01 -0.15,-1.02Z'

/** Sheep: one fluffy ivory hood, small drooping ears and wool locks on the forehead. */
function drawSheep(p: p5, a: FaceAnchors) {
  enterFaceUnits(p, a)
  for (const side of [-1, 1]) {
    p.push()
    p.scale(side, 1)
    fillPath(p, SHEEP_EAR, SHEEP.beige)
    fillPath(p, SHEEP_EAR_INNER, SHEEP.ear)
    p.pop()
  }
  // A thin beige edge keeps the ivory wool visible on bright backgrounds.
  p.stroke(SHEEP.edge)
  p.strokeWeight(0.03)
  context(p).stroke(cachedPath(SHEEP_WOOL))
  p.noStroke()
  fillPath(p, SHEEP_WOOL + OPENING, SHEEP.wool)
  fillPath(p, SHEEP_RIM + OPENING, SHEEP.beige)
}

/** Squirrel: caramel hood, rounded top ears, three short stripes and full cream cheeks. */
function drawSquirrel(p: p5, a: FaceAnchors) {
  enterFaceUnits(p, a)
  // Ears first: the head covers their base, so they grow out of it.
  for (const side of [-1, 1]) {
    p.push()
    p.translate(side * 0.5, -1.06)
    p.rotate(side * 0.3)
    p.fill(SQUIRREL.fur)
    p.ellipse(0, 0, 0.42, 0.64)
    p.fill(SQUIRREL.brown)
    p.ellipse(0, 0, 0.2, 0.38)
    p.pop()
  }
  fillPath(p, SQUIRREL_HEAD + OPENING, SQUIRREL.fur)
  fillPath(p, SQUIRREL_CREAM + OPENING, SQUIRREL.cream)
  fillPath(p, SQUIRREL_STRIPES, SQUIRREL.brown)
}
