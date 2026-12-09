import { useEffect, useState } from 'react'
import { loadImage, type ComposeShot } from '@/lib/compose'
import { COLOR_FILTERS, filteredThumbnail, type ColorFilterId } from '@/lib/filters'
import { cn } from '@/lib/utils'
import { useApp } from '@/store/useApp'
import { PanelSection } from './PanelSection'

export default function FilterPanel({ firstShot, value }: { firstShot: ComposeShot | null; value: string }) {
  const updateDecor = useApp((s) => s.updateDecor)
  const [thumbs, setThumbs] = useState<Partial<Record<ColorFilterId, string>>>({})

  useEffect(() => {
    let alive = true
    const src = firstShot?.image
    if (!src) return
    ;(typeof src === 'string' ? loadImage(src) : Promise.resolve(src))
      .then((img) => {
        if (!alive) return
        setThumbs(Object.fromEntries(COLOR_FILTERS.map((f) => [f.id, filteredThumbnail(img, f.id, 192)])))
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [firstShot])

  return (
    <PanelSection title="사진 필터">
      <div className="grid grid-cols-2 gap-3">
        {COLOR_FILTERS.map((f) => {
          const active = value === f.id
          return (
            <button
              key={f.id}
              type="button"
              aria-pressed={active}
              onClick={() => updateDecor({ colorFilter: f.id })}
              className={cn(
                'flex flex-col gap-2 rounded-lg p-2 text-left text-sm text-ink-2 transition-colors hover:bg-paper-3',
                active && 'bg-brand-2 font-semibold text-brand-12 hover:bg-brand-2',
              )}
            >
              <span className="relative block aspect-square w-full overflow-hidden rounded-md bg-paper-3">
                {thumbs[f.id] && <img draggable={false} src={thumbs[f.id]} alt="" className="size-full object-cover" />}
                {/* Selection ring drawn inside the photo so it hugs its edge and corners. */}
                {active && <span className="pointer-events-none absolute inset-0 rounded-md ring-[3px] ring-brand-8 ring-inset" />}
              </span>
              {f.label}
            </button>
          )
        })}
      </div>
    </PanelSection>
  )
}
