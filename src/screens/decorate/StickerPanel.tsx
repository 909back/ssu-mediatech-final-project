import { useEffect, useRef, useState } from 'react'
import { LoaderCircle, Plus, Upload } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Slider } from '@/components/ui/slider'
import { loadImage } from '@/lib/compose'
import {
  DEFAULT_TOLERANCE,
  cutout,
  isSupportedImage,
  preloadSegmenter,
  prepareCutout,
  segment,
  type CutoutResult,
  type PreparedCutout,
} from '@/lib/cutout'
import { PanelSection, UNSUPPORTED_MESSAGE } from './PanelSection'
import { DEFAULT_STICKERS } from './defaultStickers'
import { BUILTIN_STICKERS } from './stickers'
import { isKiosk } from '@/lib/kiosk'

interface Props {
  onAdd: (src: string, natural: { width: number; height: number }) => void
}

/** Neutral checkerboard so transparent areas read as transparent. */
const checker =
  'bg-[conic-gradient(var(--color-paper-3)_25%,var(--color-card)_0_50%,var(--color-paper-3)_0_75%,var(--color-card)_0)] bg-size-[16px_16px]'

export default function StickerPanel({ onAdd }: Props) {
  const fileRef = useRef<HTMLInputElement>(null)
  const [prepared, setPrepared] = useState<PreparedCutout | null>(null)
  const [tolerance, setTolerance] = useState(DEFAULT_TOLERANCE)
  const [result, setResult] = useState<CutoutResult | null>(null)
  const [busy, setBusy] = useState<false | 'open' | 'segment'>(false)
  const [photo, setPhoto] = useState<string | null>(null) // original shown while segmenting
  const [progress, setProgress] = useState<number | null>(null) // model download, 0..1
  const skipRef = useRef<(() => void) | null>(null) // "단색 방식으로 지우기" during segmenting

  useEffect(() => {
    if (!prepared) return
    const t = window.setTimeout(() => setResult(cutout(prepared, tolerance)), 60)
    return () => window.clearTimeout(t)
  }, [prepared, tolerance])

  const onFile = async (file: File | undefined) => {
    if (!file) return
    if (!isSupportedImage(file)) {
      toast.error(UNSUPPORTED_MESSAGE)
      return
    }
    setBusy('open')
    let prep: PreparedCutout
    try {
      setResult(null)
      prep = await prepareCutout(file)
    } catch {
      toast.error('이미지를 열 수 없어요')
      setBusy(false)
      return
    }
    const url = URL.createObjectURL(file)
    setPhoto(url)
    setBusy('segment')
    // The user can skip a slow first download and use the solid-color method instead.
    const skipped = new Promise<'skip'>((resolve) => (skipRef.current = () => resolve('skip')))
    try {
      const r = await Promise.race([segment(prep, setProgress), skipped])
      if (r !== 'skip') prep = r
    } catch {
      toast.error('배경 인식 모델을 불러오지 못해 단색 배경 방식으로 지웠어요')
    }
    skipRef.current = null
    setPrepared(prep)
    setBusy(false)
    setPhoto(null)
    setProgress(null)
    URL.revokeObjectURL(url)
  }

  const addBuiltin = async (src: string) => {
    try {
      const img = await loadImage(src)
      onAdd(src, { width: img.naturalWidth, height: img.naturalHeight })
    } catch {
      toast.error('스티커를 불러오지 못했어요')
    }
  }

  const clearUpload = () => {
    setPrepared(null)
    setResult(null)
    setTolerance(DEFAULT_TOLERANCE)
  }

  return (
    <div className="flex flex-col gap-6">
      <PanelSection title="스티커">
        <div className="grid grid-cols-3 gap-2">
          {[...BUILTIN_STICKERS, ...DEFAULT_STICKERS].map((s) => (
            <button
              key={s.src}
              type="button"
              aria-label={`${s.label} 붙이기`}
              onClick={() => void addBuiltin(s.src)}
              className="flex aspect-square cursor-pointer items-center justify-center rounded-lg bg-paper-2 p-2 ring-1 ring-rule transition-[transform,background-color] hover:scale-[1.03] hover:bg-paper-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <img draggable={false} src={s.src} alt="" className="max-h-full max-w-full object-contain" />
            </button>
          ))}
        </div>
      </PanelSection>

      {/* Booth mode: no file picker on the shared laptop (it would open the operator's folders). */}
      {!isKiosk() && (
        <>
      <PanelSection title="내 사진으로 만들기">
        {busy === 'segment' && photo ? (
          <div className="flex flex-col gap-3" role="status">
            <div className={`relative flex h-40 items-center justify-center overflow-hidden rounded-lg p-3 ring-1 ring-rule-2 ${checker}`}>
              <img src={photo} alt="" className="max-h-full max-w-full animate-pulse object-contain opacity-60" />
              <div
                aria-hidden
                className="pointer-events-none absolute inset-x-0 top-0 h-1/3 animate-scan bg-linear-to-b from-transparent via-white/80 to-transparent"
              />
            </div>
            <p className="flex items-center justify-center gap-2 text-sm text-ink-2">
              <LoaderCircle aria-hidden className="size-4 animate-spin" />
              {progress !== null && progress < 1
                ? `배경 인식 모델 받는 중… ${Math.round(progress * 100)}%`
                : '배경 지우는 중…'}
            </p>
            <Button variant="ghost" size="sm" onClick={() => skipRef.current?.()}>
              단색 배경 방식으로 지우기
            </Button>
          </div>
        ) : !prepared ? (
          <Button
            variant="outline"
            className="w-full"
            disabled={!!busy}
            onClick={() => {
              preloadSegmenter() // downloads while the user picks a file
              fileRef.current?.click()
            }}
          >
            <Upload />
            {busy === 'open' ? '여는 중' : '이미지 올리기'}
          </Button>
        ) : (
          <div className="flex flex-col gap-4">
            <div className={`flex h-40 items-center justify-center rounded-lg p-3 ring-1 ring-rule-2 ${checker}`}>
              {result && (
                <img
                  draggable={false}
                  src={result.src}
                  alt="배경을 지운 스티커"
                  className="max-h-full max-w-full animate-in object-contain duration-300 fade-in zoom-in-95"
                />
              )}
            </div>
            {result?.empty && (
              <p className="text-sm text-ink-2" role="status">
                배경과 함께 전부 지워졌어요. 강도를 낮춰 보세요.
              </p>
            )}
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between text-sm">
                <label htmlFor="cutout-tolerance" className="text-ink-2">
                  배경 지우기 강도
                </label>
                <span className="tabular-nums text-foreground">{tolerance}</span>
              </div>
              <Slider
                id="cutout-tolerance"
                min={0}
                max={120}
                step={1}
                value={[tolerance]}
                onValueChange={([v]) => setTolerance(v)}
                className="[&_[data-slot=slider-range]]:bg-foreground [&_[data-slot=slider-thumb]]:border-foreground"
              />
            </div>
            <div className="flex gap-2">
              <Button
                variant="secondary"
                className="flex-1"
                disabled={!result || result.empty}
                onClick={() => {
                  if (!result || result.empty) return
                  onAdd(result.src, result)
                  clearUpload()
                }}
              >
                <Plus />
                스티커 붙이기
              </Button>
              <Button variant="ghost" onClick={clearUpload}>
                취소
              </Button>
            </div>
          </div>
        )}
        <input
          ref={fileRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif,image/heic,image/heif,.heic,.heif"
          className="hidden"
          onChange={(e) => {
            void onFile(e.target.files?.[0])
            e.target.value = ''
          }}
        />
      </PanelSection>
        </>
      )}

    </div>
  )
}
