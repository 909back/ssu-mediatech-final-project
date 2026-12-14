/**
 * Shoot screen (docs/user-flow.md, 3. Shoot and 3b. Review). Owned by the shoot stage.
 *
 * Left: live mirrored preview (p5) with face filters and gesture control.
 * Right: the chosen frame, filling cell by cell, plus the main button.
 *
 * Triggers: "촬영 시작" button, Space, or an open palm held 1 s.
 * One trigger shoots every empty cell in a row: 3-2-1, flash, capture, repeat.
 * When all cells are filled the screen is in review: click a cell to retake it.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { animate } from 'motion'
import { motion, useReducedMotion } from 'motion/react'
import { toast } from 'sonner'
import {
  ArrowLeft,
  ArrowRight,
  Ban,
  Camera,
  Cloud,
  Dog,
  Gem,
  Heart,
  LoaderCircle,
  RectangleGoggles,
  Squirrel,
  VideoOff,
  Timer,
} from 'lucide-react'
import P5Canvas from '@/components/P5Canvas'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { useCamera } from '@/hooks/useCamera'
import { preloadFaceFilters, type FaceFilterId, type Keypoint } from '@/lib/face'
import { createHoldTracker, createSteadyTracker, isNearHand, isOpenPalm, type HandPrediction } from '@/lib/gesture'
import { cellAspect, cellRects } from '@/lib/layouts'
import { asset } from '@/lib/utils'
import { prefersReducedMotion } from '@/lib/motion'
import {
  COUNTDOWN_OPTIONS,
  selectAllShotsTaken,
  selectLayout,
  selectNextEmptyIndex,
  useApp,
  type CameraStatus,
} from '@/store/useApp'
import { ClipBuffer, captureStill } from './capture'
import FramePanel from './FramePanel'
import GestureControl from './GestureControl'
import HandFeedback, { type HandView } from './HandFeedback'
import { previewSketch, sketchCanvas, type FaceSample, type PreviewProps } from './previewSketch'
import { useDetection } from './useDetection'
import type p5 from 'p5'
import { useBrowserBack } from '@/hooks/useLeaveGuard'

const GESTURE_COOLDOWN_MS = 3000
/** Between shots: long enough to read "포즈 바꿔요" and change pose before the next countdown. */
const PAUSE_AFTER_SHOT_MS = 1500

const FILTERS: { id: FaceFilterId; label: string; Icon: typeof Dog }[] = [
  { id: 'none', label: '없음', Icon: Ban },
  { id: 'dog', label: '강아지', Icon: Dog },
  { id: 'glasses', label: '비즈', Icon: Gem },
  { id: 'sunglasses', label: '선글라스', Icon: RectangleGoggles },
  { id: 'blush', label: '볼터치', Icon: Heart },
  { id: 'sheep', label: '양', Icon: Cloud },
  { id: 'squirrel', label: '다람쥐', Icon: Squirrel },
]

/** Squirrel poses for the "포즈 바꿔요!" badge: circle-cropped art that pops out above its circle. */
const BADGE_POSES = ['vsign', 'camera', 'wink', 'heart', 'cheeks', 'wave'].map((p) => asset(`/brand/poses/badge-${p}.webp`))

/** A random badge pose other than the one shown last. */
function pickPose(prev: string | null) {
  const pool = BADGE_POSES.filter((p) => p !== prev)
  return pool[Math.floor(Math.random() * pool.length)]
}

/** Dev only: ?badge=pose or ?badge=count holds the on-preview badge still over a sample photo, for design renders. */
const DEV_BADGE = import.meta.env.DEV ? new URLSearchParams(window.location.search).get('badge') : null

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Fit a box of `aspect` (w/h) inside `box`. */
function fit(box: { w: number; h: number }, aspect: number) {
  if (box.w <= 0 || box.h <= 0) return { w: 0, h: 0 }
  const w = Math.min(box.w, box.h * aspect)
  return { w: Math.floor(w), h: Math.floor(w / aspect) }
}

/** Circle around the hand in preview pixels (same cover-crop + mirror as previewSketch). */
function handInPreview(
  hand: HandPrediction,
  video: HTMLVideoElement | null,
  box: { w: number; h: number },
): Pick<HandView, 'x' | 'y' | 'r'> | null {
  if (!video?.videoWidth || box.w <= 0) return null
  const s = Math.max(box.w / video.videoWidth, box.h / video.videoHeight)
  const ox = (box.w - video.videoWidth * s) / 2
  const oy = (box.h - video.videoHeight * s) / 2
  const xs = hand.keypoints.map((k) => box.w - (ox + k.x * s))
  const ys = hand.keypoints.map((k) => oy + k.y * s)
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, r: Math.max(x1 - x0, y1 - y0) / 2 + 12 }
}

/**
 * After a mouse click on a toolbar control, drop focus so the next Space
 * press shoots instead of pressing that control again. Keyboard users keep focus.
 */
const blurAfterPointer = () => (document.activeElement as HTMLElement | null)?.blur()

/** Elements where Space already means "press me"; leave Space alone there. */
function isInteractive(el: EventTarget | null) {
  return (
    el instanceof HTMLElement &&
    !!el.closest('button, input, textarea, select, a[href], [role="switch"], [role="radio"], [contenteditable="true"]')
  )
}

export default function ShootScreen() {
  const layout = useApp(selectLayout)
  const eightShotMode = useApp((s) => s.eightShotMode)
  const shots = useApp((s) => s.shots)
  const faceFilter = useApp((s) => s.faceFilter)
  const gestureEnabled = useApp((s) => s.gestureEnabled)
  const setFaceFilter = useApp((s) => s.setFaceFilter)
  const setGestureEnabled = useApp((s) => s.setGestureEnabled)
  const countdownSec = useApp((s) => s.countdownSec)
  const setCountdownSec = useApp((s) => s.setCountdownSec)
  const goTo = useApp((s) => s.goTo)
  const allTaken = useApp(selectAllShotsTaken)
  const nextIndex = useApp(selectNextEmptyIndex)

  const { videoRef, videoEl, status: cameraStatus, retry } = useCamera()
  const cameraReady = cameraStatus === 'ready'

  // --- session state ---
  const [shooting, setShooting] = useState(false)
  const [count, setCount] = useState<number | null>(DEV_BADGE === 'count' ? 3 : null)
  /** 1-based number of the shot being counted down / just taken, for the on-preview label. */
  const [shotNo, setShotNo] = useState<number | null>(DEV_BADGE ? 1 : null)
  /** Between two shots of one session: "포즈 바꿔요". */
  const [between, setBetween] = useState(DEV_BADGE === 'pose')
  const [pose, setPose] = useState<string>(() => pickPose(null))
  /** Text for the one screen-reader live region (stays mounted, only its text changes). */
  const [announce, setAnnounce] = useState('')
  const [selectedCell, setSelectedCell] = useState<number | null>(null)
  const [confirmBack, setConfirmBack] = useState(false)
  const [handView, setHandView] = useState<HandView | null>(null)
  const [cooling, setCooling] = useState(false)
  const session = useRef<{ cancelled: boolean } | null>(null)
  /** Set while the back dialog is open; a running session waits on it. */
  const paused = useRef<Promise<void> | null>(null)
  /** Counts every opening of the back dialog, so a wait can tell it opened and closed meanwhile. */
  const pauseCount = useRef(0)
  const cooldownUntil = useRef(0)
  /** False after a gesture fires or a session ends, until the palm is lowered once. */
  const gestureArmed = useRef(true)
  const review = allTaken && !shooting

  // --- p5 + clip ---
  const p5Ref = useRef<p5 | null>(null)
  const clip = useMemo(() => new ClipBuffer(), [])
  const faceRef = useRef<FaceSample | null>(null)
  const fpsRef = useRef(0)
  const flashRef = useRef<HTMLDivElement>(null)
  const reduceMotion = useReducedMotion()

  // --- preview size: biggest cell-shaped box that fits the left column ---
  const stageRef = useRef<HTMLDivElement>(null)
  const [stage, setStage] = useState({ w: 0, h: 0 })
  useEffect(() => {
    const el = stageRef.current
    if (!el) return
    const ro = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect
      setStage({ w: width, h: height })
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  // --- frame sheet size: fills the panel height, 24px above and below, 16px at the sides ---
  const panelRef = useRef<HTMLDivElement>(null)
  const [panel, setPanel] = useState({ w: 0, h: 0 })
  useEffect(() => {
    const el = panelRef.current
    if (!el) return
    const ro = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect
      setPanel({ w: width, h: height })
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const aspect = cellAspect(layout, eightShotMode)
  const preview = fit(stage, aspect)
  const previewRef = useRef(preview)
  useEffect(() => {
    previewRef.current = preview
  })
  const cell = cellRects(layout, eightShotMode)[0]

  // --- gesture hold + cooldown ---
  const hold = useMemo(() => createHoldTracker(1000), [])
  const steady = useMemo(() => createSteadyTracker(), [])
  const cooldownTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const resetHold = useCallback(() => {
    hold.reset()
    steady.reset()
    setHandView(null)
  }, [hold, steady])
  /** Ignore gestures for GESTURE_COOLDOWN_MS (shows "잠시만요"). */
  const startCooldown = useCallback(() => {
    cooldownUntil.current = performance.now() + GESTURE_COOLDOWN_MS
    gestureArmed.current = false
    setCooling(true)
    clearTimeout(cooldownTimer.current)
    cooldownTimer.current = setTimeout(() => setCooling(false), GESTURE_COOLDOWN_MS)
  }, [])
  useEffect(() => () => clearTimeout(cooldownTimer.current), [])
  // Load the filter pictures now, so a filter shows from its first frame.
  useEffect(() => preloadFaceFilters(), [])

  // The back dialog pauses a running session. Closing it (계속 찍기, Esc) or leaving the
  // screen resumes the wait, and the session then checks whether it was cancelled.
  useEffect(() => {
    if (!confirmBack) return
    pauseCount.current += 1
    let resume!: () => void
    paused.current = new Promise<void>((r) => (resume = r))
    return () => {
      paused.current = null
      resume()
    }
  }, [confirmBack])

  // --- shooting ---
  const flash = useCallback(() => {
    const el = flashRef.current
    if (!el) return
    if (prefersReducedMotion()) animate(el, { opacity: [0.5, 0] }, { duration: 0.15 })
    else animate(el, { opacity: [1, 0] }, { duration: 0.45, ease: 'easeOut' })
  }, [])

  /** Shoot every empty cell in order. Safe to call twice; the second call is ignored. */
  const runSession = useCallback(async () => {
    if (session.current) return
    const token = { cancelled: false }
    session.current = token
    setShooting(true)
    setSelectedCell(null)
    resetHold()
    /** After each wait: sit out an open back dialog, then say whether to go on. */
    const keepGoing = async () => {
      if (paused.current) {
        setCount(null)
        await paused.current
      }
      if (token.cancelled) return false
      if (useApp.getState().cameraStatus !== 'ready') {
        toast.error('카메라 연결이 끊겨 촬영을 멈췄어요', {
          description: '카메라를 다시 켠 뒤 이어서 찍어 주세요.',
        })
        return false
      }
      return true
    }
    try {
      for (;;) {
        const state = useApp.getState()
        const index = selectNextEmptyIndex(state)
        if (index < 0) break
        setBetween(false)
        setShotNo(index + 1)
        for (let n = state.countdownSec; n >= 1; n--) {
          setCount(n)
          setAnnounce(String(n))
          const pausesBefore = pauseCount.current
          await wait(1000)
          if (!(await keepGoing())) return
          // The dialog opened during this second (even if it closed again): start this
          // shot's countdown over.
          if (pauseCount.current !== pausesBefore) n = state.countdownSec + 1
        }
        setCount(null)
        const instance = p5Ref.current
        if (!instance) break
        const canvas = sketchCanvas(instance)
        const image = captureStill(canvas, cell.w, cell.h)
        const frames = clip.snapshot()
        useApp.getState().setShot(index, { image, clip: frames })
        flash()
        const more = selectNextEmptyIndex(useApp.getState()) >= 0
        setAnnounce(more ? `${index + 1}번째 컷 찍었어요. 포즈를 바꿔요.` : '다 찍었어요')
        if (!more) break
        setPose(pickPose)
        setBetween(true)
        await wait(PAUSE_AFTER_SHOT_MS)
        if (!(await keepGoing())) return
      }
    } catch (err) {
      console.error('[shoot] capture failed', err)
      toast.error('사진을 찍지 못했어요. 다시 눌러 주세요.')
    } finally {
      if (session.current === token) session.current = null
      setShooting(false)
      setCount(null)
      setShotNo(null)
      setBetween(false)
      resetHold()
      // Cancelled means the screen was left: no cooldown for a view that is gone.
      if (!token.cancelled) startCooldown()
    }
  }, [cell.w, cell.h, clip, flash, resetHold, startCooldown])

  // Load every badge pose up front so the first "포즈 바꿔요!" does not flash in empty.
  useEffect(() => {
    for (const src of BADGE_POSES) new Image().src = src
  }, [])

  // Stop a running session when leaving the screen.
  useEffect(
    () => () => {
      if (session.current) session.current.cancelled = true
    },
    [],
  )

  const canShoot = cameraReady && !shooting && !allTaken

  const retakeCell = useCallback(
    (shotIndex: number) => {
      useApp.getState().retake(shotIndex)
      setSelectedCell(null)
      runSession()
    },
    [runSession],
  )

  // Space bar.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || e.repeat || confirmBack || isInteractive(e.target)) return
      e.preventDefault()
      if (canShoot) runSession()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [canShoot, confirmBack, runSession])

  // --- gestures ---
  const onHand = useCallback(
    (hand: HandPrediction | null) => {
      const now = performance.now()
      if (session.current || now < cooldownUntil.current) {
        resetHold()
        return
      }
      // Review is for checking and retaking; a stray palm there must not skip to decorate.
      // Leaving review is the "꾸미러 가기" button only.
      if (selectAllShotsTaken(useApp.getState())) {
        resetHold()
        return
      }
      // Only a near hand counts (not someone walking past behind), and only while held still (not waving).
      const near = !!hand && isNearHand(hand, videoEl.current?.videoWidth ?? 0)
      const still = steady.update(near ? hand : null)
      // Waving: start the hold over (the hold timer's short grace must not bridge the stops at each turn).
      if (near && !still) hold.reset()
      // Open palm starts shooting.
      const active = near && still && isOpenPalm(hand)
      // A palm still up from the last trigger must come down before it counts again,
      // so one long hold can't start shooting and then also skip review.
      if (!gestureArmed.current) {
        if (active) {
          resetHold()
          return
        }
        gestureArmed.current = true
      }
      const { progress, fired } = hold.update(active, now)
      const at = near && hand && !fired ? handInPreview(hand, videoEl.current, previewRef.current) : null
      setHandView(at && { ...at, active, progress })
      if (!fired) return
      startCooldown()
      runSession()
    },
    [hold, steady, resetHold, startCooldown, runSession, videoEl],
  )

  const onFace = useCallback((faces: { keypoints: Keypoint[] }[]) => {
    faceRef.current = faces.length
      ? { faces: faces.map((f) => f.keypoints), at: performance.now() }
      : null
  }, [])

  const onModelError = useCallback(
    (model: 'face' | 'hand', err: unknown) => {
      console.warn(`[shoot] ${model} model failed`, err)
      if (model === 'face') {
        setFaceFilter('none')
        toast.warning('얼굴 필터를 불러오지 못했어요', {
          description: '필터 없이 계속 찍을 수 있어요.',
        })
      } else {
        toast.warning('손 제스처를 불러오지 못했어요', {
          description: window.matchMedia('(pointer: coarse)').matches
            ? '촬영 버튼을 눌러 찍어 주세요.'
            : '촬영 버튼이나 스페이스 바로 찍어 주세요.',
        })
      }
    },
    [setFaceFilter],
  )

  const handNeeded = cameraReady && gestureEnabled && !shooting && !cooling && !allTaken && !confirmBack
  const { faceStatus, handStatus } = useDetection({
    videoRef: videoEl,
    fpsRef,
    faceNeeded: cameraReady && faceFilter !== 'none',
    handNeeded,
    onFace,
    onHand,
    onError: onModelError,
  })

  // --- live gesture status on the preview (how-to lives on the guide page) ---
  let gestureStatus: string | null = null
  if (cameraReady && !shooting && !allTaken && gestureEnabled && handStatus !== 'error') {
    if (cooling) gestureStatus = '잠시만요'
    else if (handStatus === 'loading') gestureStatus = '손 인식 준비 중'
  }

  // --- back ---
  const anyTaken = shots.some(Boolean)
  const leave = () => {
    if (session.current) session.current.cancelled = true
    useApp.getState().clearShots()
    useApp.getState().clearDecorations()
    goTo('frame')
  }
  const onBack = () => (anyTaken || shooting ? setConfirmBack(true) : leave())
  useBrowserBack(onBack)

  const taken = shots.filter(Boolean).length
  const previewProps: PreviewProps = {
    videoRef: videoEl,
    width: preview.w,
    height: preview.h,
    filter: faceFilter,
    faceRef,
    clip,
    fpsRef,
  }

  return (
    <section className="flex flex-col gap-6 px-4 pb-6 lg:h-full lg:px-8 lg:pb-8">
      <div className="flex flex-col gap-6 lg:min-h-0 lg:flex-1 lg:flex-row lg:gap-8">
      {/* Hidden source video for p5 and ml5 (kept in layout so Chrome keeps decoding). */}
      <video
        ref={videoRef}
        muted
        playsInline
        autoPlay
        aria-hidden
        className="pointer-events-none fixed top-0 left-0 size-px opacity-0"
      />

      {/* Left: live preview */}
      <div ref={stageRef} className="relative grid aspect-[4/3] w-full min-w-0 shrink-0 place-items-center lg:aspect-auto lg:w-auto lg:flex-1">
        <div
          className="relative overflow-hidden rounded-(--radius-card) bg-stage shadow-(--shadow-card)"
          style={{ width: preview.w, height: preview.h }}
        >
          {preview.w > 0 && (
            <P5Canvas<PreviewProps>
              sketch={previewSketch}
              className="absolute inset-0"
              onReady={(p) => {
                p5Ref.current = p
              }}
              {...previewProps}
            />
          )}

          <HandFeedback
            status={gestureStatus}
            hand={handNeeded ? handView : null}
            hint="손바닥을 펴 보세요"
          />

          {DEV_BADGE ? (
            <img src={asset('/brand/sample-vsign.webp')} alt="" className="absolute inset-0 size-full object-cover" />
          ) : (
            !cameraReady && <CameraState status={cameraStatus} onRetry={retry} />
          )}

          {/* Gesture control, top right */}
          <div className="absolute top-2 right-2 z-20 lg:top-4 lg:right-4" onPointerUp={blurAfterPointer}>
            <GestureControl
              enabled={gestureEnabled}
              onEnabledChange={(on) => {
                resetHold()
                setGestureEnabled(on)
              }}
            />
          </div>

          {/* Countdown: a bar draining along the top edge, the number small in the corner,
              so faces stay uncovered while people pose. Neutral, not brand. */}
          {shooting && shotNo !== null && count !== null && (
            <div className="pointer-events-none absolute inset-x-0 top-0 z-10 h-1.5 bg-ink/25" aria-hidden>
              <motion.div
                key={shotNo}
                className="h-full origin-left bg-paper"
                initial={{ scaleX: 1 }}
                animate={{ scaleX: 0 }}
                transition={{ duration: countdownSec, ease: 'linear' }}
              />
            </div>
          )}
          {(count !== null || between) && (
            <div className="pointer-events-none absolute top-4 left-4 z-10 lg:top-5 lg:left-5" aria-hidden>
              {/* The 44px circle sits 6px from the pill's round end on every side (concentric). */}
              <div className="flex items-center gap-3 rounded-full bg-ink/60 py-1.5 pr-5 pl-1.5 text-paper backdrop-blur-sm">
                {count !== null ? (
                  <motion.span
                    key={count}
                    className="grid size-11 shrink-0 place-items-center rounded-full bg-paper/15 text-3xl leading-none font-extrabold tabular-nums"
                    initial={reduceMotion ? false : { opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                  >
                    {count}
                  </motion.span>
                ) : (
                  <span className="relative size-11 shrink-0 rounded-full bg-paper/15">
                    {/* The art is 130% of the circle wide and sits on its bottom: head and paws rise above it. */}
                    <motion.img
                      key={pose}
                      src={pose}
                      alt=""
                      width={208}
                      height={200}
                      draggable={false}
                      className="absolute bottom-0 -left-[15%] h-auto w-[130%] max-w-none origin-bottom select-none"
                      initial={reduceMotion ? false : { opacity: 0, y: 6, scale: 0.9 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
                    />
                  </span>
                )}
                <span className="flex flex-col leading-tight">
                  <span className="text-base font-bold">{count !== null ? '찍을게요' : '포즈 바꿔요!'}</span>
                  {shotNo !== null && (
                    <span className="text-xs font-medium text-paper/80 tabular-nums">
                      {count !== null ? `${shotNo} / ${shots.length}컷` : `다음 ${shotNo + 1} / ${shots.length}컷`}
                    </span>
                  )}
                </span>
              </div>
            </div>
          )}

          {/* Screen-reader announcements: always mounted, only the text changes. */}
          <p className="sr-only" aria-live="assertive" aria-atomic>
            {announce}
          </p>

          {/* Shutter flash */}
          <div ref={flashRef} className="pointer-events-none absolute inset-0 bg-flash opacity-0" />

          {/* Face filter toolbar, bottom center. Narrow previews stack icon over label so all fit. */}
          <div
            className="@container absolute inset-x-0 bottom-4 z-20 flex flex-col items-center gap-2 px-2"
            onPointerUp={blurAfterPointer}
          >
            {faceFilter !== 'none' && !shooting && (
              <p className="rounded-full bg-card/90 px-3 py-1 text-sm font-medium text-ink shadow-(--shadow-card)">
                얼굴 필터는 한 사람에게만 씌워져요
              </p>
            )}
            <ToggleGroup
              type="single"
              value={faceFilter}
              onValueChange={(v) => v && setFaceFilter(v as FaceFilterId)}
              aria-label="얼굴 필터"
              spacing={1}
              className="max-w-full overflow-x-auto rounded-2xl bg-card p-1 shadow-(--shadow-card) @3xl:rounded-full"
            >
              {FILTERS.map(({ id, label, Icon }) => (
                <ToggleGroupItem
                  key={id}
                  value={id}
                  className="h-12 flex-col gap-1 rounded-xl px-1 text-[11px] text-ink-2 @md:px-3 hover:bg-paper-2 hover:text-ink data-[state=on]:bg-ink data-[state=on]:text-paper @3xl:h-10 @3xl:flex-row @3xl:gap-2 @3xl:rounded-full @3xl:px-4 @3xl:text-sm"
                >
                  {faceFilter === id && id !== 'none' && faceStatus === 'loading' ? (
                    <LoaderCircle className="animate-spin" />
                  ) : (
                    <Icon />
                  )}
                  {label}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>
        </div>
      </div>

      {/* Right: frame + actions */}
      <aside className="flex shrink-0 flex-col gap-4 lg:w-[340px]">
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-3">
            <h1 className="text-3xl leading-tight font-extrabold tracking-tight text-ink">
              {review ? '다 찍었어요' : shooting ? '찍는 중이에요' : '포즈를 준비해요'}
            </h1>
            <span className="shrink-0 rounded-full bg-paper-2 px-3 py-1 text-sm font-semibold text-ink tabular-nums" aria-live="polite">
              {taken}/{shots.length}컷
            </span>
          </div>
          {review && <p className="text-base text-ink-2">다시 찍고 싶은 칸을 눌러 보세요.</p>}
        </div>

        <div ref={panelRef} className="relative min-h-[360px] flex-1 sm:min-h-[480px] overflow-hidden rounded-(--radius-card) bg-paper-2 lg:min-h-0">
          <div className="absolute inset-0 grid place-items-center">
          <FramePanel
            layout={layout}
            eightShotMode={eightShotMode}
            shots={shots}
            nextIndex={nextIndex}
            review={review}
            selectedCell={selectedCell}
            onSelectCell={setSelectedCell}
            onRetake={retakeCell}
            maxWidth={Math.max(0, panel.w - 32)}
            maxHeight={Math.max(0, panel.h - 48)}
          />
          </div>
        </div>

      </aside>
      </div>

      {/* Bottom action bar: same place on every screen; pinned to the bottom edge on small screens.
          Phones: 뒤로 and the timer on one row, the shutter full width under them. */}
      <div className="sticky bottom-0 z-30 -mx-4 flex shrink-0 flex-wrap items-center justify-between gap-3 gap-y-2 bg-background/95 lg:flex-nowrap px-4 py-3 backdrop-blur lg:static lg:mx-0 lg:bg-transparent lg:p-0 lg:backdrop-blur-none">
        <Button variant="ghost" size="action" onClick={onBack}>
          <ArrowLeft />
          뒤로
        </Button>
        {review ? (
            <Button size="action" onClick={() => goTo('decorate')}>
              꾸미러 가기
              <ArrowRight />
            </Button>
          ) : (
            <div className="flex items-center gap-3 max-lg:contents">
            <div className="flex items-center gap-1.5 text-ink-2" onPointerUp={blurAfterPointer}>
              <Timer className="size-4 shrink-0" aria-hidden />
              <ToggleGroup
                type="single"
                value={String(countdownSec)}
                onValueChange={(v) => v && setCountdownSec(Number(v) as typeof countdownSec)}
                disabled={shooting}
                aria-label="타이머"
                spacing={1}
                className="rounded-full bg-paper-2 p-1"
              >
                {COUNTDOWN_OPTIONS.map((sec) => (
                  <ToggleGroupItem
                    key={sec}
                    value={String(sec)}
                    aria-label={`${sec}초 타이머`}
                    className="h-9 rounded-full px-3 text-sm text-ink-2 tabular-nums hover:bg-paper-3 hover:text-ink data-[state=on]:bg-card data-[state=on]:font-semibold data-[state=on]:text-ink data-[state=on]:shadow-(--shadow-card)"
                  >
                    {sec}초
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            </div>
            <Button
              size="action"
              disabled={!canShoot}
              onClick={() => runSession()}
              className="max-lg:order-last max-lg:w-full"
            >
              {shooting ? <LoaderCircle className="animate-spin" /> : <Camera />}
              {shooting ? '찍는 중' : '촬영 시작'}
              {!shooting && (
                <kbd className="ml-1 rounded pointer-coarse:hidden border border-current/30 px-1.5 text-xs font-normal opacity-80">
                  Space
                </kbd>
              )}
            </Button>
            </div>
          )}
      </div>

      <Dialog open={confirmBack} onOpenChange={setConfirmBack}>
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>프레임 고르기로 돌아갈까요?</DialogTitle>
            <DialogDescription>지금까지 찍은 사진은 지워져요.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline">계속 찍기</Button>
            </DialogClose>
            <Button variant="destructive" onClick={leave}>
              지우고 돌아가기
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  )
}

const CAMERA_MESSAGES: Record<CameraStatus, string> = {
  idle: '카메라를 켜는 중이에요',
  requesting: '카메라를 켜는 중이에요',
  ready: '',
  denied: '카메라 사용이 막혀 있어요. 주소창 왼쪽 아이콘에서 카메라를 허용해 주세요.',
  notfound: '카메라를 찾지 못했어요. 연결을 확인해 주세요.',
  error: '카메라를 켤 수 없어요. 다른 앱이나 탭이 쓰고 있는지 확인해 주세요.',
}

function CameraState({ status, onRetry }: { status: CameraStatus; onRetry: () => void }) {
  const waiting = status === 'idle' || status === 'requesting'
  return (
    <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-4 bg-stage p-8 text-center text-stage-ink">
      {waiting ? <LoaderCircle className="size-8 animate-spin" /> : <VideoOff className="size-8" />}
      <p className="max-w-sm text-base">{CAMERA_MESSAGES[status]}</p>
      {!waiting && (
        <Button variant="secondary" onClick={onRetry}>
          다시 시도
        </Button>
      )}
    </div>
  )
}
