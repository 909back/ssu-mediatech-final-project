/**
 * Floating bars under the decorate preview: the most used controls of the open tool,
 * right next to the photo. The side panel keeps the full set; both edit the same state.
 */
import { CalendarDays, Eraser, PenLine, Redo2, Undo2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { PEN_COLORS } from '@/lib/pen'
import { cn } from '@/lib/utils'
import { useApp } from '@/store/useApp'
import type { PenTool } from './PenLayer'

const bar = 'flex max-w-full items-center gap-1 overflow-x-auto rounded-full bg-card px-5 py-1 shadow-(--shadow-card)'
const divider = <span aria-hidden className="mx-1 h-5 w-px shrink-0 bg-rule-2" />

export function PenQuickBar({
  tool,
  onTool,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
}: {
  tool: PenTool
  onTool: (patch: Partial<PenTool>) => void
  canUndo: boolean
  canRedo: boolean
  onUndo: () => void
  onRedo: () => void
}) {
  const isPen = tool.mode === 'pen'
  return (
    <div className={bar} role="toolbar" aria-label="펜 빠른 도구">
      <Button
        variant={isPen ? 'default' : 'ghost'}
        size="icon-sm"
        aria-label="펜"
        aria-pressed={isPen}
        title="펜"
        onClick={() => onTool({ mode: 'pen' })}
      >
        <PenLine />
      </Button>
      <Button
        variant={!isPen ? 'default' : 'ghost'}
        size="icon-sm"
        aria-label="지우개"
        aria-pressed={!isPen}
        title="지우개"
        onClick={() => onTool({ mode: 'eraser' })}
      >
        <Eraser />
      </Button>
      {divider}
      {PEN_COLORS.map((c) => {
        const on = isPen && tool.color === c.value
        return (
          <button
            key={c.value}
            type="button"
            aria-label={c.label}
            aria-pressed={on}
            title={c.label}
            onClick={() => onTool({ color: c.value, mode: 'pen' })}
            className="grid size-11 shrink-0 place-items-center rounded-full hover:bg-paper-2"
          >
            <span
              className={cn(
                'size-5 rounded-full border border-rule-2',
                on && 'ring-2 ring-brand-8 ring-offset-2 ring-offset-card',
              )}
              style={{ backgroundColor: c.value }}
            />
          </button>
        )
      })}
      {divider}
      <Button variant="ghost" size="icon-sm" aria-label="되돌리기" title="되돌리기" disabled={!canUndo} onClick={onUndo}>
        <Undo2 />
      </Button>
      <Button variant="ghost" size="icon-sm" aria-label="다시 하기" title="다시 하기" disabled={!canRedo} onClick={onRedo}>
        <Redo2 />
      </Button>
    </div>
  )
}

export function TextQuickBar({ dateOn, text }: { dateOn: boolean; text: string }) {
  const updateDecor = useApp((s) => s.updateDecor)
  return (
    <div className={bar} role="toolbar" aria-label="글자 빠른 도구">
      <label className="flex shrink-0 items-center gap-2 text-sm text-ink-2">
        <CalendarDays aria-hidden className="size-4" />
        날짜
        <Switch
          checked={dateOn}
          onCheckedChange={(v) => updateDecor({ dateOn: v })}
          aria-label="오늘 날짜 넣기"
          className="data-[state=checked]:bg-foreground"
        />
      </label>
      {divider}
      <Input
        aria-label="문구"
        value={text}
        maxLength={20}
        placeholder="문구 쓰기"
        onChange={(e) => updateDecor({ text: e.target.value })}
        className="h-8 w-52 rounded-full border-0 bg-paper-2 shadow-none"
      />
    </div>
  )
}
