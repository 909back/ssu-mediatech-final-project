import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { toast } from 'sonner'
import { Check, Download, Film, Images, Paintbrush, RotateCcw, Send } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import { Separator } from '@/components/ui/separator'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { composeLayout } from '@/lib/compose'
import {
  canShareImages,
  ExportError,
  exportFilename,
  exportGIF,
  exportPNG,
  exportWebM,
  shareFile,
  type ExportShot,
  type SaveResult,
} from '@/lib/export'
import { getLayout } from '@/lib/layouts'
import { cn } from '@/lib/utils'
import { useApp } from '@/store/useApp'
import { useBrowserBack } from '@/hooks/useLeaveGuard'

type Kind = 'png' | 'gif' | 'webm'
/** done stays true after a successful save so the button keeps showing it; clicking again saves again. */
type JobState = { running: boolean; progress: number; done: boolean }

const IDLE: JobState = { running: false, progress: 0, done: false }
const STRIP_MAX_H = 600
const ROLL_SECONDS = 1.8

function toastError(err: unknown) {
  if (err instanceof ExportError && err.code === 'recording-unsupported') {
    toast.error('이 브라우저는 영상 녹화를 지원하지 않아요', {
      description: 'GIF로 저장해 주세요.',
    })
    return
  }
  toast.error('저장하지 못했어요', { description: '잠시 뒤에 다시 시도해 주세요.' })
}

export default function SaveScreen() {
  const layoutId = useApp((s) => s.layoutId)
  const eightShotMode = useApp((s) => s.eightShotMode)
  const shots = useApp((s) => s.shots) as ExportShot[]
  const decor = useApp((s) => s.decor)
  const goTo = useApp((s) => s.goTo)
  useBrowserBack(() => goTo('decorate'))
  const reset = useApp((s) => s.reset)
  const layout = getLayout(layoutId)
  const reduceMotion = useReducedMotion()

  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const [stripUrl, setStripUrl] = useState<string | null>(null)
  const [jobs, setJobs] = useState<Record<Kind, JobState>>({ png: IDLE, gif: IDLE, webm: IDLE })
  const [confirmOpen, setConfirmOpen] = useState(false)
  // Computers only: on phones the save buttons already open the share sheet, and where the sheet takes no files it would just fail.
  const [canShare] = useState(canShareImages)
  // Made ahead with the preview so the click can open the share sheet at once.
  const [pngFile, setPngFile] = useState<File | null>(null)
  const [sharing, setSharing] = useState(false)

  // Compose the final strip once; the same canvas feeds the PNG export.
  useEffect(() => {
    let cancelled = false
    let url: string | null = null
    composeLayout(shots as never, layout as never, decor as never, { eightShotMode })
      .then((canvas: HTMLCanvasElement) => {
        if (cancelled) return
        canvasRef.current = canvas
        canvas.toBlob((blob) => {
          if (cancelled || !blob) return
          url = URL.createObjectURL(blob)
          setStripUrl(url)
          setPngFile(new File([blob], exportFilename('png'), { type: 'image/png' }))
        }, 'image/png')
      })
      .catch(() => {
        if (!cancelled) toast.error('사진을 불러오지 못했어요')
      })
    return () => {
      cancelled = true
      if (url) URL.revokeObjectURL(url)
    }
  }, [shots, layout, decor, eightShotMode])

  const setJob = (kind: Kind, patch: Partial<JobState>) =>
    setJobs((j) => ({ ...j, [kind]: { ...j[kind], ...patch } }))

  async function run(kind: Kind) {
    if (jobs[kind].running) return
    setJob(kind, { running: true, progress: 0 })
    const onProgress = (p: number) => setJob(kind, { progress: p })
    try {
      let result: SaveResult
      if (kind === 'png') {
        const canvas =
          canvasRef.current ??
          (await composeLayout(shots as never, layout as never, decor as never, { eightShotMode }))
        result = await exportPNG(canvas)
      } else if (kind === 'gif') {
        result = await exportGIF(shots, layout, decor, { width: 400, fps: 10, seconds: 3, eightShotMode, onProgress })
      } else {
        result = await exportWebM(shots, layout, decor, { seconds: 6, fps: 30, eightShotMode, onProgress })
      }
      if (result === 'cancelled') return
      setJob(kind, { done: true })
      if (result === 'shared') toast.success('보냈어요')
      else toast.success('다운로드 폴더에 저장했어요', { description: '파일 이름은 "도토리네컷"으로 시작해요.' })
    } catch (err) {
      toastError(err)
    } finally {
      setJob(kind, { running: false, progress: 0 })
    }
  }

  async function share() {
    if (!pngFile || sharing) return
    setSharing(true)
    try {
      if ((await shareFile(pngFile)) === 'shared') toast.success('보냈어요')
    } catch {
      toast.error('보내지 못했어요', { description: '사진으로 저장한 뒤 직접 보내 주세요.' })
    } finally {
      setSharing(false)
    }
  }

  function startOver() {
    setConfirmOpen(false)
    reset()
    goTo('start')
  }

  const aspect = layout.width / layout.height
  const stripW = Math.round(STRIP_MAX_H * aspect)

  return (
    <section className="flex flex-col items-center gap-6 px-4 pb-6 lg:h-full lg:flex-row lg:items-stretch lg:justify-center lg:gap-24 lg:px-8 lg:pb-8">
      {/* Hero: the print slides out of the booth slot. Phones: at most about half the screen tall,
          so the save buttons show without scrolling. */}
      <div
        className="flex w-[min(var(--strip-w),calc(48svh*var(--strip-a)+40px))] max-w-full flex-col items-center lg:w-auto lg:pt-6"
        style={{ '--strip-w': `${stripW + 40}px`, '--strip-a': aspect } as CSSProperties}
      >
        <div aria-hidden className="h-4 w-full rounded-full bg-stage" />
        <div className="-mt-2 w-full min-h-0 overflow-hidden px-5 pb-8 lg:flex-1">
          {stripUrl ? (
            <motion.img
              src={stripUrl}
              alt="완성된 네컷 사진"
              draggable={false}
              className="block h-auto w-full rounded-[3px] shadow-(--shadow-card) lg:h-full lg:max-h-[600px] lg:w-auto"
              style={{ aspectRatio: `${layout.width} / ${layout.height}` }}
              initial={reduceMotion ? false : { y: '-100%', opacity: 0.4 }}
              animate={{ y: '0%', opacity: 1 }}
              transition={{ duration: ROLL_SECONDS, ease: [0.25, 0.1, 0.25, 1] }}
            />
          ) : (
            <div
              role="status"
              aria-label="사진을 준비하고 있어요"
              className="w-full rounded-[3px] bg-paper-3 lg:h-full lg:max-h-[600px] lg:w-auto"
              style={{ aspectRatio: `${layout.width} / ${layout.height}` }}
            />
          )}
        </div>
      </div>

      <div className="flex w-full max-w-[340px] flex-col gap-6 lg:pt-6">
        <h1 className="text-3xl font-extrabold tracking-tight text-ink">네컷이 완성됐어요</h1>

        <div className="flex flex-col gap-4">
          <ExportRow job={jobs.png}>
            <Button
              size="action"
              className="w-full"
              disabled={jobs.png.running || !stripUrl}
              onClick={() => run('png')}
            >
              {jobs.png.done ? <Check /> : <Download />}
              {jobs.png.done ? 'PNG 저장 완료' : '사진으로 저장 (PNG)'}
            </Button>
          </ExportRow>

          {canShare && (
            // pb matches the progress space under each export row so the gaps stay even.
            <div className="pb-3.5">
              <Button
                variant="outline"
                size="lg"
                className="w-full"
                disabled={sharing || !pngFile}
                onClick={share}
              >
                <Send />
                친구에게 보내기
              </Button>
            </div>
          )}

          <ExportRow job={jobs.gif}>
            <Button
              variant="outline"
              size="lg"
              className="w-full"
              disabled={jobs.gif.running}
              onClick={() => run('gif')}
            >
              {jobs.gif.done && !jobs.gif.running ? <Check /> : <Images />}
              {jobs.gif.running ? 'GIF 만드는 중' : jobs.gif.done ? 'GIF 저장 완료' : '움직이는 사진 (GIF)'}
            </Button>
          </ExportRow>

          <ExportRow
            job={jobs.webm}
            note="WebM 파일이라 휴대폰이나 메신저에서는 재생되지 않을 수 있어요. 보낼 때는 GIF가 좋아요."
          >
            <Button
              variant="outline"
              size="lg"
              className="w-full"
              disabled={jobs.webm.running}
              onClick={() => run('webm')}
            >
              {jobs.webm.done && !jobs.webm.running ? <Check /> : <Film />}
              {jobs.webm.running ? '영상 녹화 중' : jobs.webm.done ? '영상 저장 완료' : '6초 영상'}
            </Button>
          </ExportRow>
        </div>

        <Separator />

        <div className="flex gap-2">
          <Button variant="ghost" className="flex-1" onClick={() => goTo('decorate')}>
            <Paintbrush />
            다시 꾸미기
          </Button>
          <Button variant="ghost" className="flex-1" onClick={() => setConfirmOpen(true)}>
            <RotateCcw />
            처음부터
          </Button>
        </div>
      </div>

      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent showCloseButton={false} className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>처음부터 다시 할까요?</DialogTitle>
            <DialogDescription>
              찍은 사진과 꾸민 내용이 모두 지워져요. 필요하면 먼저 저장해 두세요.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline">계속하기</Button>
            </DialogClose>
            <Button variant="destructive" onClick={startOver}>
              처음부터
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  )
}

function ExportRow({ job, note, children }: { job: JobState; note?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      {children}
      {/* Space is always reserved so the column never jumps; only opacity changes. */}
      <Progress
        value={Math.round(job.progress * 100)}
        aria-label="저장 진행률"
        aria-hidden={!job.running}
        className={cn(
          'h-1.5 bg-paper-3 transition-opacity [&>[data-slot=progress-indicator]]:bg-ink',
          job.running ? 'opacity-100' : 'opacity-0',
        )}
      />
      {note && <p className="text-sm leading-relaxed text-ink-2">{note}</p>}
    </div>
  )
}
