import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { animate, stagger } from 'motion'
import { AnimatePresence, motion } from 'motion/react'
import { Camera, Loader2, Lock } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { startCamera } from '@/lib/camera'
import { loadMl5 } from '@/lib/ml5'
import { preloadStage } from '@/lib/preload'
import { prefersReducedMotion } from '@/lib/motion'
import { selectHasSession, useApp } from '@/store/useApp'
import StartError, { type StartErrorKind } from './StartError'
import { asset, cn } from '@/lib/utils'
import { BANNERS, INTERVAL_MS, nextIndex } from './homeContent'

const CAMERA_ERRORS: Record<string, StartErrorKind> = { denied: 'denied', notfound: 'notfound', error: 'camera' }

const REDUCE_QUERY = '(prefers-reduced-motion: reduce)'
function subscribeReducedMotion(onChange: () => void) {
  const mq = window.matchMedia?.(REDUCE_QUERY)
  mq?.addEventListener('change', onChange)
  return () => mq?.removeEventListener('change', onChange)
}

/**
 * The live reduced-motion setting. motion's useReducedMotion reads it once on mount, so a
 * change made while the home screen is open would not stop the strip; this follows the
 * media query's change event instead.
 */
function useLiveReducedMotion() {
  return useSyncExternalStore(subscribeReducedMotion, prefersReducedMotion)
}

/**
 * Which example strip shows. Advances every INTERVAL_MS; holds while the pointer is on the
 * strip or the tab is hidden, and never moves under reduced motion.
 */
function useStripCycle(count: number, reduced: boolean) {
  const [index, setIndex] = useState(0)
  const [hover, setHover] = useState(false)
  const [hidden, setHidden] = useState(() => document.hidden)

  useEffect(() => {
    const onVis = () => setHidden(document.hidden)
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [])

  const paused = reduced || hover || hidden
  useEffect(() => {
    if (paused) return
    const t = window.setTimeout(() => setIndex((i) => nextIndex(i, count)), INTERVAL_MS)
    return () => window.clearTimeout(t)
  }, [paused, index, count])

  return { index, onPointerEnter: () => setHover(true), onPointerLeave: () => setHover(false) }
}

export default function StartScreen() {
  const goTo = useApp((s) => s.goTo)
  const cameraStatus = useApp((s) => s.cameraStatus)

  const [loading, setLoading] = useState(false)
  const [retrying, setRetrying] = useState(false)

  // Kept so the error view stays on screen (with a spinner) while a retry runs.
  const [lastKind, setLastKind] = useState<StartErrorKind>('camera')

  const mounted = useRef(true)
  const startRef = useRef<HTMLButtonElement>(null)
  const heroRef = useRef<HTMLImageElement>(null)
  const stripRef = useRef<HTMLDivElement>(null)
  const reduceMotion = useLiveReducedMotion()
  const strip = useStripCycle(BANNERS.length, reduceMotion)
  const current = BANNERS[strip.index]

  // Fetch the other strips now so the first change does not wait on the network.
  useEffect(() => {
    BANNERS.forEach((b) => {
      new Image().src = b.src
    })
  }, [])
  // Warm what the frame screen draws next: sample photos and the current theme's art.
  useEffect(() => {
    const { layoutId, decor } = useApp.getState()
    preloadStage('start', { layoutId, theme: decor.theme, frameColor: decor.frameColor })
  }, [])
  const itemsRef = useRef<HTMLDivElement>(null)

  const busy = loading || cameraStatus === 'requesting'
  const errorKind: StartErrorKind | null =
    CAMERA_ERRORS[cameraStatus] ?? null

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  // Entrance: transform + opacity only, skipped for reduced motion.
  useLayoutEffect(() => {
    if (prefersReducedMotion()) return
    if (!heroRef.current || !itemsRef.current || !stripRef.current) return
    const items = itemsRef.current.querySelectorAll('[data-enter]')
    const anims = [
      animate(heroRef.current, { opacity: [0, 1], y: [48, 0] }, { duration: 0.7, ease: [0.22, 1, 0.36, 1] }),
      animate(stripRef.current, { opacity: [0, 1], y: [-64, 0] }, { duration: 0.9, delay: 0.25, ease: [0.22, 1, 0.36, 1] }),
      animate(items, { opacity: [0, 1], y: [16, 0] }, { duration: 0.5, delay: stagger(0.08, { startDelay: 0.15 }), ease: 'easeOut' }),
    ]
    return () => anims.forEach((a) => a.stop())
  }, [])

  // Enter works immediately for keyboard users.
  useEffect(() => {
    startRef.current?.focus({ preventScroll: true })
  }, [])

  // Camera permission not decided yet: tell people the browser will ask (and what to press).
  // Browsers without the Permissions API for camera get the hint too.
  const [cameraPrompt, setCameraPrompt] = useState(false)
  useEffect(() => {
    let alive = true
    navigator.permissions
      ?.query({ name: 'camera' as PermissionName })
      .then((p) => {
        if (!alive) return
        setCameraPrompt(p.state === 'prompt')
        p.onchange = () => alive && setCameraPrompt(p.state === 'prompt')
      })
      .catch(() => alive && setCameraPrompt(true))
    return () => {
      alive = false
    }
  }, [])

  const handleStart = useCallback(async () => {
    if (busy) return
    if (errorKind) setLastKind(errorKind)
    setRetrying(Boolean(errorKind))
    setLoading(true)
    // Only the camera is waited for. The ml5 script (large) keeps loading in the background;
    // if it fails, the shoot screen says so and the button / Space still shoot.
    loadMl5().catch((err) => console.warn('[start] ml5', err))
    const stream = await startCamera()
    if (!mounted.current) return
    setLoading(false)
    setRetrying(false)
    if (!stream) return // cameraStatus in the store drives the error view
    // A new run starts clean, even if the last one came back here without 처음부터 (frame back, browser back).
    if (selectHasSession(useApp.getState())) useApp.getState().reset()
    goTo('frame')
  }, [busy, errorKind, goTo])

  const showError = errorKind && !busy
  const showRetrying = busy && retrying

  return (
    <section aria-label="시작" className="relative w-full overflow-hidden bg-background lg:h-full lg:min-h-[640px]">
      {/* The character with the strip it took, on the left. Phones: capped so 촬영 시작 shows without scrolling. */}
      <div className="relative h-[min(440px,40svh)] lg:absolute lg:inset-y-0 lg:left-0 lg:h-auto lg:w-[52%]">
        <img
          ref={heroRef}
          src={asset('/brand/character.webp')}
          alt="도토리를 안고 웃는 다람쥐"
          width={1013}
          height={1024}
          className="pointer-events-none absolute bottom-0 left-[2%] h-[80%] max-h-[640px] w-auto max-w-none select-none"
          draggable={false}
        />
        {/* Finished strips. Each new one drops in from above like a booth print; the old one fades. */}
        <div
          ref={stripRef}
          onPointerEnter={strip.onPointerEnter}
          onPointerLeave={strip.onPointerLeave}
          className="absolute top-[8%] left-[66%] aspect-[1/3] h-[74%] max-h-[560px] rotate-[4deg]"
        >
          <AnimatePresence initial={false}>
            <motion.img
              key={current.key}
              src={current.src}
              alt={`도토리 네컷 예시 사진, ${current.label}`}
              width={current.key === 'six' ? 720 : 360}
              height={1080}
              initial={{ opacity: 0, y: reduceMotion ? 0 : -40 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: reduceMotion ? 0 : 12 }}
              transition={
                reduceMotion
                  ? { duration: 0 }
                  : { y: { type: 'spring', bounce: 0.25, duration: 0.7 }, opacity: { duration: 0.4, ease: 'easeOut' } }
              }
              className={cn(
                'absolute rounded-[3px] shadow-(--shadow-card) select-none',
                // The 2x3 sheet is wider than a 1x4 strip, so it shows smaller,
                // centred on the same spot to stay clear of the text.
                current.key === 'six' ? 'top-[18.75%] left-[-12.5%] aspect-[2/3] h-auto w-[125%] max-w-none' : 'inset-0 h-full w-full',
              )}
              draggable={false}
            />
          </AnimatePresence>
        </div>
      </div>

      <div
        ref={itemsRef}
        className="flex flex-col px-4 pt-4 pb-8 lg:absolute lg:inset-y-0 lg:right-[7%] lg:w-[44%] lg:max-w-[520px] lg:justify-center lg:p-0"
      >
        {/* The wordmark SVG has 20/687 of empty space on its left; the shift lines its first letter up with the text below. */}
        <h1 data-enter className="m-0 max-w-none">
          <img draggable={false} src={asset('/brand/wordmark.svg')} alt="도토리네컷" width={687} height={195} className="h-auto w-full max-w-[260px] -translate-x-[2.9%] lg:max-w-[440px]" />
        </h1>
        <p data-enter className="mt-3 text-lg text-ink-2 lg:mt-6 lg:text-xl">
          웹캠으로 찍고, 꾸미고, 저장해요.
        </p>

        <div data-enter className="mt-6 flex flex-col lg:mt-10 justify-start lg:min-h-[210px]">
          {showError || showRetrying ? (
            <StartError kind={errorKind ?? lastKind} busy={showRetrying} onRetry={handleStart} />
          ) : (
            <>
              <Button
                ref={startRef}
                size="hero"
                aria-disabled={busy}
                aria-busy={busy}
                onClick={handleStart}
                className="w-fit"
              >
                {busy ? (
                  <Loader2 aria-hidden className="size-6 animate-spin" />
                ) : (
                  <Camera aria-hidden className="size-6" />
                )}
                {busy ? '카메라 준비 중' : '촬영 시작'}
              </Button>
              {cameraPrompt && (
                <p className="mt-4 text-base font-medium text-ink" aria-live="polite">
                  {busy
                    ? "브라우저에 뜬 카메라 창에서 '허용'을 눌러 주세요."
                    : "누르면 카메라 사용을 묻는 창이 떠요. '허용'을 눌러 주세요."}
                </p>
              )}
              <p className="mt-5 flex items-center gap-2 text-[15px] text-ink-2">
                <Lock aria-hidden className="size-4 shrink-0" />
                사진은 이 브라우저에만 남고 어디에도 업로드되지 않아요.
              </p>
            </>
          )}
        </div>
      </div>
    </section>
  )
}
