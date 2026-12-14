import { Eraser, PenLine, Redo2, Trash2, Undo2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Slider } from '@/components/ui/slider'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { PEN_COLORS, PEN_SIZE } from '@/lib/pen'
import { cn } from '@/lib/utils'
import { PanelSection } from './PanelSection'
import type { PenTool } from './PenLayer'

interface Props {
  tool: PenTool
  onTool: (patch: Partial<PenTool>) => void
  canUndo: boolean
  canRedo: boolean
  canClear: boolean
  onUndo: () => void
  onRedo: () => void
  onClear: () => void
}

const selectedRing = 'ring-[3px] ring-brand-8 ring-offset-2 ring-offset-paper'

export default function PenPanel({ tool, onTool, canUndo, canRedo, canClear, onUndo, onRedo, onClear }: Props) {
  const isPen = tool.mode === 'pen'
  return (
    <div className="flex flex-col gap-6">
      <PanelSection title="도구">
        <ToggleGroup
          type="single"
          value={tool.mode}
          onValueChange={(v) => v && onTool({ mode: v as PenTool['mode'] })}
          aria-label="펜 도구"
          spacing={1}
          className="w-full rounded-full bg-card p-1 shadow-(--shadow-card)"
        >
          {[
            { id: 'pen', label: '펜', Icon: PenLine },
            { id: 'eraser', label: '지우개', Icon: Eraser },
          ].map(({ id, label, Icon }) => (
            <ToggleGroupItem
              key={id}
              value={id}
              className="h-10 flex-1 rounded-full px-4 text-ink-2 hover:bg-paper-2 hover:text-ink data-[state=on]:bg-ink data-[state=on]:text-paper"
            >
              <Icon />
              {label}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </PanelSection>

      <PanelSection title="색상">
        <div className="grid grid-cols-5 gap-3 p-1.5">
          {PEN_COLORS.map((c) => (
            <button
              key={c.value}
              type="button"
              aria-label={c.label}
              aria-pressed={isPen && tool.color === c.value}
              onClick={() => onTool({ color: c.value, mode: 'pen' })}
              className={cn(
                'size-11 rounded-full border border-rule-2 transition-transform hover:scale-105 lg:size-10',
                isPen && tool.color === c.value && selectedRing,
              )}
              style={{ backgroundColor: c.value }}
            />
          ))}
        </div>
      </PanelSection>

      <PanelSection title="굵기">
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between text-sm">
            <Label htmlFor="pen-size" className="font-normal text-ink-2">
              {isPen ? '펜 굵기' : '지우개 굵기'}
            </Label>
            <span className="tabular-nums text-foreground">{tool.size}</span>
          </div>
          <Slider
            id="pen-size"
            min={PEN_SIZE.min}
            max={PEN_SIZE.max}
            step={1}
            value={[tool.size]}
            onValueChange={([v]) => onTool({ size: v })}
            className="[&_[data-slot=slider-range]]:bg-foreground [&_[data-slot=slider-thumb]]:border-foreground"
          />
        </div>
      </PanelSection>

      <div className="grid grid-cols-2 gap-3">
        <Button variant="outline" disabled={!canUndo} onClick={onUndo}>
          <Undo2 />
          되돌리기
        </Button>
        <Button variant="outline" disabled={!canRedo} onClick={onRedo}>
          <Redo2 />
          다시 하기
        </Button>
        <Button variant="outline" className="col-span-2" disabled={!canClear} onClick={onClear}>
          <Trash2 />
          모두 지우기
        </Button>
      </div>

      <p className="text-sm text-ink-2">
        사진 위를 끌어서 그려요. 지우개는 펜으로 그린 것만 지워요. 스티커를 옮기려면 스티커 탭으로 가요.
      </p>
    </div>
  )
}
