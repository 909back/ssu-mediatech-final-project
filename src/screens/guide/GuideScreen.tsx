import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { ArrowLeft, Camera } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useApp } from '@/store/useApp'
import { asset } from '@/lib/utils'
import { useBrowserBack } from '@/hooks/useLeaveGuard'

const ILLUSTRATION_SIZE = 360
const RETRY_MS = 2000

const STEPS = [
  { src: asset('/brand/guide/gesture-palm.webp'), alt: '손바닥을 편 다람쥐', text: '손바닥을 펴면 시작해요' },
]

/**
 * Shows a gray box while the file is missing and retries until it loads,
 * so the page picks up illustrations that are added after it mounted.
 */
function Illustration({ src, alt }: { src: string; alt: string }) {
  const [attempt, setAttempt] = useState(0)
  const [loaded, setLoaded] = useState(false)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (!failed) return
    const t = window.setTimeout(() => {
      setFailed(false)
      setAttempt((n) => n + 1)
    }, RETRY_MS)
    return () => window.clearTimeout(t)
  }, [failed])

  return (
    // Phones: shrinks with the viewport so the buttons stay on the first screen.
    <div
      className="relative aspect-square w-[min(var(--ill),100%,38svh)] overflow-hidden rounded-(--radius-card) bg-paper-2 lg:size-(--ill)"
      style={{ '--ill': `${ILLUSTRATION_SIZE}px` } as CSSProperties}
    >
      {!failed && (
        <img
          key={attempt}
          src={attempt ? `${src}?r=${attempt}` : src}
          alt={alt}
          width={ILLUSTRATION_SIZE}
          height={ILLUSTRATION_SIZE}
          decoding="async"
          draggable={false}
          onLoad={() => setLoaded(true)}
          onError={() => {
            setLoaded(false)
            setFailed(true)
          }}
          className="absolute inset-0 size-full object-contain transition-opacity duration-300 motion-reduce:transition-none"
          style={{ opacity: loaded ? 1 : 0 }}
        />
      )}
    </div>
  )
}

export default function GuideScreen() {
  const goTo = useApp((s) => s.goTo)
  const setGuideSeen = useApp((s) => s.setGuideSeen)
  const reduce = useReducedMotion()
  const startRef = useRef<HTMLButtonElement>(null)

  const leave = useCallback(
    (to: 'frame' | 'shoot') => {
      setGuideSeen(true)
      goTo(to)
    },
    [goTo, setGuideSeen]
  )
  useBrowserBack(() => leave('frame'))

  useEffect(() => {
    startRef.current?.focus({ preventScroll: true })
  }, [])

  // Space starts shooting, unless another control has focus (Space activates that control).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || e.repeat) return
      const t = e.target as HTMLElement | null
      if (t && t !== startRef.current && t.closest('button, a, input, textarea, select, [role="button"]')) return
      e.preventDefault()
      leave('shoot')
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [leave])

  const enter = (delay: number) =>
    reduce
      ? {}
      : {
          initial: { opacity: 0, y: 16 },
          animate: { opacity: 1, y: 0 },
          transition: { duration: 0.4, delay, ease: 'easeOut' as const },
        }

  return (
    <section aria-labelledby="guide-title" className="flex flex-col px-4 pb-6 lg:h-full lg:px-8 lg:pb-8">
      <motion.div className="lg:pt-6" {...enter(0)}>
        <h1 id="guide-title" className="text-3xl font-extrabold tracking-tight text-ink">
          손으로 찍어요
        </h1>
      </motion.div>

      <ol className="flex min-h-0 w-full flex-1 flex-col items-center justify-center gap-10 py-6 md:flex-row md:gap-16 lg:py-8">
        {STEPS.map((step, i) => (
          <motion.li key={step.src} className="flex w-full flex-col items-center gap-4 lg:w-auto lg:gap-5" {...enter(0.08 + i * 0.08)}>
            <Illustration src={step.src} alt={step.alt} />
            <p className="text-2xl font-semibold text-ink">{step.text}</p>
          </motion.li>
        ))}
      </ol>

      <motion.p className="text-center text-base text-ink-2" {...enter(0.24)}>
        <span className="pointer-coarse:hidden">손바닥 대신 버튼이나 스페이스 바로 찍어도 돼요.</span>
        <span className="hidden pointer-coarse:inline">손바닥 대신 촬영 버튼을 눌러도 돼요.</span>
      </motion.p>

      <div className="sticky bottom-0 z-30 -mx-4 mt-4 flex w-auto shrink-0 items-center justify-between gap-3 bg-background/95 px-4 py-3 backdrop-blur lg:static lg:mx-0 lg:mt-6 lg:w-full lg:bg-transparent lg:p-0 lg:backdrop-blur-none">
        <Button variant="ghost" size="action" onClick={() => leave('frame')}>
          <ArrowLeft />
          뒤로
        </Button>
        <Button ref={startRef} size="action" onClick={() => leave('shoot')}>
          <Camera />
          촬영하러 가기
        </Button>
      </div>
    </section>
  )
}
