/**
 * Shared app state (zustand).
 *
 * In a component (select only what you need, so it re-renders less):
 *   const screen = useApp((s) => s.screen)
 *   const goTo = useApp((s) => s.goTo)
 * Outside React (p5 sketches, lib code): useApp.getState(), useApp.setState().
 */
import { create } from 'zustand'
import { clearImageCache } from '@/lib/imageCache'
import { DEFAULT_LAYOUT_ID, getLayout, shotCount, type Layout, type LayoutId } from '@/lib/layouts'

export type { LayoutId } from '@/lib/layouts'

/** Screen order of the main flow. */
export const SCREENS = ['start', 'frame', 'shoot', 'decorate', 'save'] as const
/** Screens in the main flow (StepIndicator shows these). */
export type FlowScreen = (typeof SCREENS)[number]
// --- guide (사용법), v3: off-flow screen between frame and shoot; StepIndicator folds it into 촬영 ---
export type Screen = FlowScreen | 'guide'

export type CameraStatus = 'idle' | 'requesting' | 'ready' | 'denied' | 'notfound' | 'error'
export type FaceFilter = 'none' | 'dog' | 'glasses' | 'sunglasses' | 'blush' | 'sheep' | 'squirrel'
export type ThemeId = 'basic' | 'forest' | 'campus' | 'retro' | 'autumn' | 'christmas'

/** One frame of a shot's motion clip. Shoot picks the format; compose/export accept all three. */
export type ClipFrame = string | ImageBitmap | HTMLCanvasElement

export interface Shot {
  /** dataURL of the still (already mirrored, face filter baked in) */
  image: string
  /** ~1.5 s of frames for GIF/WebM, oldest first */
  clip: ClipFrame[]
}

export interface Sticker {
  id: string
  /** dataURL (background already removed) */
  src: string
  /** center x in layout pixels */
  x: number
  /** center y in layout pixels */
  y: number
  /** 1 = natural size */
  scale: number
  /** degrees */
  rotation: number
  /** higher draws on top */
  z: number
}

/** One pen or eraser stroke on the decorate screen, drawn with p5 (src/lib/pen.ts). */
export interface PenStroke {
  mode: 'pen' | 'eraser'
  /** CSS color (ignored by the eraser) */
  color: string
  /** line width in layout pixels */
  size: number
  /** flat [x0, y0, x1, y1, ...] in layout pixels */
  points: number[]
}

export interface Decor {
  theme: ThemeId
  /** CSS color */
  frameColor: string
  /** dataURL or /brand/... path; null = solid frameColor */
  bgImage: string | null
  /** 'none' or an id defined in src/lib/filters.ts (decorate) */
  colorFilter: string
  dateOn: boolean
  text: string
  stickers: Sticker[]
  /** pen doodles, oldest first; drawn above stickers. Optional so older Decor literals still type-check. */
  pen?: PenStroke[]
}

export const COUNTDOWN_OPTIONS = [3, 5, 10] as const
export type CountdownSec = (typeof COUNTDOWN_OPTIONS)[number]

export interface AppState {
  // --- flow ---
  screen: Screen
  cameraStatus: CameraStatus
  // --- frame select ---
  layoutId: LayoutId
  /** only meaningful for layout '2x4' */
  eightShotMode: boolean
  // --- shoot ---
  /** one entry per shot, null = not taken yet; length = shotCount(layout, eightShotMode) */
  shots: (Shot | null)[]
  faceFilter: FaceFilter
  gestureEnabled: boolean
  /** seconds counted down before each shot */
  countdownSec: CountdownSec
  // --- decorate ---
  decor: Decor


  // --- guide (사용법), v3 ---
  /** true once the visitor left the guide this session; Frame then goes straight to shoot. reset() clears it. */
  guideSeen: boolean
  // --- end guide ---
}

export interface AppActions {
  goTo: (screen: Screen) => void
  setCameraStatus: (status: CameraStatus) => void
  /** Also resets shots to the right length and moves stickers and pen strokes to the new layout (rescaleDecor). */
  setLayout: (layoutId: LayoutId) => void
  /** Also resets shots to the right length. */
  setEightShotMode: (on: boolean) => void
  setShot: (index: number, shot: Shot) => void
  /** Clear one shot so Shoot can retake it. */
  retake: (index: number) => void
  clearShots: () => void
  /** Drop what was added on top of the photos (stickers, pen, text, uploaded background, color filter); keeps theme, frameColor and dateOn from frame select. */
  clearDecorations: () => void
  setFaceFilter: (filter: FaceFilter) => void
  setGestureEnabled: (on: boolean) => void
  setCountdownSec: (sec: CountdownSec) => void
  /** Shallow-merge into decor, e.g. updateDecor({ frameColor: '#000' }). */
  updateDecor: (patch: Partial<Decor>) => void
  addSticker: (sticker: Sticker) => void
  updateSticker: (id: string, patch: Partial<Sticker>) => void
  removeSticker: (id: string) => void
  /** "처음부터": back to Start with everything cleared. Camera stream stays alive. */
  reset: () => void


  // --- guide (사용법), v3 ---
  setGuideSeen: (seen: boolean) => void
  // --- end guide ---
}

export type AppStore = AppState & AppActions

const initialDecor = (): Decor => ({
  theme: 'basic',
  frameColor: '#3e5442',
  bgImage: null,
  colorFilter: 'none',
  dateOn: true,
  text: '',
  stickers: [],
  pen: [],
})

/**
 * Moves stickers and pen strokes from one layout size to another (#18). Positions
 * scale per axis so they keep their place in the frame; sizes stay as they are
 * (cells are about the same size in every layout), so going there and back
 * restores the original. All pen strokes move together as one piece around their
 * shared bounding-box center, so eraser strokes stay on the ink they erased.
 */
export function rescaleDecor(decor: Decor, from: Layout, to: Layout): Decor {
  const sx = to.width / from.width
  const sy = to.height / from.height
  if (sx === 1 && sy === 1) return decor
  const stickers = decor.stickers.map((st) => ({ ...st, x: st.x * sx, y: st.y * sy }))
  let minX = Infinity
  let maxX = -Infinity
  let minY = Infinity
  let maxY = -Infinity
  for (const { points: p } of decor.pen ?? []) {
    for (let i = 0; i < p.length; i += 2) {
      minX = Math.min(minX, p[i])
      maxX = Math.max(maxX, p[i])
      minY = Math.min(minY, p[i + 1])
      maxY = Math.max(maxY, p[i + 1])
    }
  }
  const dx = ((minX + maxX) / 2) * (sx - 1)
  const dy = ((minY + maxY) / 2) * (sy - 1)
  const pen = decor.pen?.map((stroke) => ({ ...stroke, points: stroke.points.map((v, i) => v + (i % 2 ? dy : dx)) }))
  return { ...decor, stickers, pen }
}

const emptyShots = (layoutId: LayoutId, eightShotMode: boolean): (Shot | null)[] =>
  Array<Shot | null>(shotCount(getLayout(layoutId), eightShotMode)).fill(null)

const initialState = (): AppState => ({
  screen: 'start',
  cameraStatus: 'idle',
  layoutId: DEFAULT_LAYOUT_ID,
  eightShotMode: false,
  shots: emptyShots(DEFAULT_LAYOUT_ID, false),
  faceFilter: 'none',
  // Phones are held in the hand, so the palm gesture starts off there (the switch turns it on).
  gestureEnabled: !(typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches),
  countdownSec: 3,
  decor: initialDecor(),


  // --- guide (사용법), v3 ---
  guideSeen: false,
  // --- end guide ---
})

export const useApp = create<AppStore>()((set, get) => ({
  ...initialState(),

  goTo: (screen) => set({ screen }),
  setCameraStatus: (cameraStatus) => set({ cameraStatus }),

  setLayout: (layoutId) =>
    set((s) => ({
      layoutId,
      shots: emptyShots(layoutId, s.eightShotMode),
      decor: rescaleDecor(s.decor, getLayout(s.layoutId), getLayout(layoutId)),
    })),
  setEightShotMode: (eightShotMode) =>
    set((s) => ({ eightShotMode, shots: emptyShots(s.layoutId, eightShotMode) })),

  setShot: (index, shot) =>
    set((s) => {
      const shots = s.shots.slice()
      shots[index] = shot
      return { shots }
    }),
  retake: (index) =>
    set((s) => {
      const shots = s.shots.slice()
      shots[index] = null
      return { shots }
    }),
  clearShots: () => set((s) => ({ shots: emptyShots(s.layoutId, s.eightShotMode) })),
  clearDecorations: () =>
    set((s) => ({
      decor: { ...s.decor, bgImage: null, colorFilter: 'none', text: '', stickers: [], pen: [] },
    })),
  setFaceFilter: (faceFilter) => set({ faceFilter }),
  setGestureEnabled: (gestureEnabled) => set({ gestureEnabled }),
  setCountdownSec: (countdownSec) => set({ countdownSec }),

  updateDecor: (patch) => set((s) => ({ decor: { ...s.decor, ...patch } })),
  addSticker: (sticker) =>
    set((s) => ({ decor: { ...s.decor, stickers: [...s.decor.stickers, sticker] } })),
  updateSticker: (id, patch) =>
    set((s) => ({
      decor: {
        ...s.decor,
        stickers: s.decor.stickers.map((st) => (st.id === id ? { ...st, ...patch } : st)),
      },
    })),
  removeSticker: (id) =>
    set((s) => ({
      decor: { ...s.decor, stickers: s.decor.stickers.filter((st) => st.id !== id) },
    })),

  reset: () => {
    clearImageCache()
    set({ ...initialState(), cameraStatus: get().cameraStatus })
  },


  // --- guide (사용법), v3 ---
  setGuideSeen: (guideSeen) => set({ guideSeen }),
  // --- end guide ---
}))

/** Derived selectors. Use as useApp(selectLayout). All return stable values. */
export const selectLayout = (s: AppState): Layout => getLayout(s.layoutId)
export const selectShotCount = (s: AppState): number => s.shots.length
export const selectAllShotsTaken = (s: AppState): boolean => s.shots.every(Boolean)
/** True once anything from a previous run is left: a shot, a sticker, a pen stroke, text or an uploaded background. */
export const selectHasSession = (s: AppState): boolean =>
  s.shots.some(Boolean) ||
  s.decor.stickers.length > 0 ||
  (s.decor.pen?.length ?? 0) > 0 ||
  s.decor.text !== '' ||
  s.decor.bgImage !== null
export const selectNextEmptyIndex = (s: AppState): number => s.shots.findIndex((x) => x === null)
