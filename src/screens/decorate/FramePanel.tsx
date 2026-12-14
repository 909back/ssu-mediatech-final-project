import { useEffect, useRef, useState } from 'react'
import { ImagePlus, Pipette, X } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { composeLayout, type ComposeShot } from '@/lib/compose'
import { CHRISTMAS_COLORS, christmasArt, FRAME_COLORS, THEME_CARDS } from '@/lib/framePresets'
import { fileToDataURL, isSupportedImage } from '@/lib/cutout'
import type { Layout } from '@/lib/layouts'
import { cn } from '@/lib/utils'
import { useApp, type Decor } from '@/store/useApp'
import { PanelSection, UNSUPPORTED_MESSAGE } from './PanelSection'

interface Props {
  shots: (ComposeShot | null)[]
  layout: Layout
  eightShotMode: boolean
  decor: Decor
}

const selectedRing = 'ring-[3px] ring-brand-8 ring-offset-2 ring-offset-paper'

export default function FramePanel({ shots, layout, eightShotMode, decor }: Props) {
  const updateDecor = useApp((s) => s.updateDecor)
  const fileRef = useRef<HTMLInputElement>(null)
  const thumbs = useThemeThumbs(shots, layout, eightShotMode)
  const isPreset = FRAME_COLORS.some((c) => c.value === decor.frameColor.toLowerCase())
  const colorActive = decor.theme === 'basic' && !decor.bgImage
  // 크리스마스 swaps the color row for its own three colors; the theme cards lead back to the plain frames.
  const christmas = decor.theme === 'christmas' && !decor.bgImage
  const christmasPick = christmasArt(decor.frameColor)

  const onFile = async (file: File | undefined) => {
    if (!file) return
    if (!isSupportedImage(file)) {
      toast.error(UNSUPPORTED_MESSAGE)
      return
    }
    try {
      updateDecor({ bgImage: await fileToDataURL(file, 1800), theme: 'basic' })
    } catch {
      toast.error('이미지를 열 수 없어요')
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <PanelSection title="색상">
        {christmas ? (
          <div className="grid grid-cols-5 gap-3 p-1.5">
            {CHRISTMAS_COLORS.map((c) => (
              <button
                key={c.value}
                type="button"
                aria-label={`크리스마스 ${c.label}`}
                aria-pressed={christmasPick === c.art}
                onClick={() => updateDecor({ frameColor: c.value, theme: 'christmas', bgImage: null })}
                className={cn(
                  'size-11 rounded-full border border-rule-2 transition-transform hover:scale-105 lg:size-10',
                  christmasPick === c.art && selectedRing,
                )}
                style={{ backgroundColor: c.value }}
              />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-5 gap-3 p-1.5">
            {FRAME_COLORS.map((c) => (
              <button
                key={c.value}
                type="button"
                aria-label={c.label}
                aria-pressed={colorActive && decor.frameColor.toLowerCase() === c.value}
                onClick={() => updateDecor({ frameColor: c.value, theme: 'basic', bgImage: null })}
                className={cn(
                  'size-11 rounded-full border border-rule-2 transition-transform hover:scale-105 lg:size-10',
                  colorActive && decor.frameColor.toLowerCase() === c.value && selectedRing,
                )}
                style={{ backgroundColor: c.value }}
              />
            ))}
            <label
              className={cn(
                'relative size-10 cursor-pointer overflow-hidden rounded-full border border-dashed border-ink-3 bg-card has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring',
                colorActive && !isPreset && selectedRing,
              )}
              title="직접 고르기"
              style={{
                ...(colorActive && !isPreset ? { background: decor.frameColor } : {}),
              }}
            >
              {!(colorActive && !isPreset) && <Pipette aria-hidden className="absolute inset-0 m-auto size-4 text-ink-2" />}
              <span className="sr-only">직접 고르기</span>
              <input
                type="color"
                value={decor.frameColor}
                onChange={(e) => updateDecor({ frameColor: e.target.value, theme: 'basic', bgImage: null })}
                className="absolute inset-0 size-full cursor-pointer opacity-0"
              />
            </label>
          </div>
        )}
      </PanelSection>

      <PanelSection title="테마">
        <div className="grid grid-cols-3 gap-2">
          {THEME_CARDS.map((t) => {
            const active =
              decor.theme === t.theme &&
              !decor.bgImage &&
              (t.theme !== 'basic' || decor.frameColor.toLowerCase() === t.frameColor)
            return (
              <button
                key={t.key}
                type="button"
                aria-pressed={active}
                onClick={() => updateDecor({ theme: t.theme, bgImage: null, ...(t.frameColor ? { frameColor: t.frameColor } : {}) })}
                className={cn(
                  'flex flex-col items-center gap-1.5 rounded-lg p-1.5 text-xs text-ink-2 transition-colors hover:bg-paper-3',
                  active && 'bg-brand-2 font-semibold text-brand-12 hover:bg-brand-2',
                )}
              >
                <span className="relative flex h-24 w-full items-center justify-center overflow-hidden rounded-md bg-paper-2">
                  {thumbs[t.key] && <img draggable={false} src={thumbs[t.key]} alt="" className="h-full w-auto object-contain" />}
                  {active && <span className="pointer-events-none absolute inset-0 rounded-md ring-[3px] ring-brand-8 ring-inset" />}
                </span>
                <span className="leading-tight">{t.label}</span>
              </button>
            )
          })}
        </div>
      </PanelSection>

      <PanelSection title="배경 사진">
        <div className="flex items-center gap-3">
          {decor.bgImage && (
            <img draggable={false} src={decor.bgImage} alt="배경 사진" className="size-12 rounded-md object-cover ring-1 ring-rule-2" />
          )}
          <Button variant="outline" onClick={() => fileRef.current?.click()}>
            <ImagePlus />
            {decor.bgImage ? '다른 사진' : '사진 올리기'}
          </Button>
          {decor.bgImage && (
            <Button variant="ghost" size="icon" aria-label="배경 사진 지우기" onClick={() => updateDecor({ bgImage: null })}>
              <X />
            </Button>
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
        </div>
      </PanelSection>
    </div>
  )
}

/**
 * Small renders of each theme card with the user's own photos. Every card has a
 * fixed color (or ignores it), so a frame color change never redraws them.
 */
function useThemeThumbs(shots: (ComposeShot | null)[], layout: Layout, eightShotMode: boolean) {
  const [thumbs, setThumbs] = useState<Record<string, string>>({})
  useEffect(() => {
    let alive = true
    const scale = 192 / layout.height
    Promise.all(
      THEME_CARDS.map(async (t) => {
        const c = await composeLayout(
          shots,
          layout,
          { theme: t.theme, frameColor: t.frameColor ?? '#ffffff', bgImage: null, colorFilter: 'none', dateOn: false, text: '', stickers: [] },
          { scale, eightShotMode, stickers: false },
        )
        return [t.key, c.toDataURL('image/jpeg', 0.8)] as const
      }),
    )
      .then((entries) => alive && setThumbs(Object.fromEntries(entries)))
      .catch((err) => console.error('[decorate] theme thumbnails failed', err))
    return () => {
      alive = false
    }
  }, [shots, layout, eightShotMode])
  return thumbs
}
