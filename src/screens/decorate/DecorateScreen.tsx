import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowDownToLine, ArrowLeft, ArrowRight, ArrowUpToLine, Minus, Plus, RotateCcw, RotateCw, Trash2, ZoomIn, ZoomOut } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import type { ComposeShot } from '@/lib/compose'
import { preloadSegmenter } from '@/lib/cutout'
import { PEN_SIZE } from '@/lib/pen'
import { selectLayout, useApp, type PenStroke, type Sticker } from '@/store/useApp'
import DecoratePreview from './DecoratePreview'
import FilterPanel from './FilterPanel'
import FramePanel from './FramePanel'
import type { PenTool } from './PenLayer'
import PenPanel from './PenPanel'
import { EMPTY_HISTORY, commitPen, redoPen as redoStep, undoPen as undoStep } from './penHistory'
import { PenQuickBar, TextQuickBar } from './QuickBars'
import StickerPanel from './StickerPanel'
import TextPanel from './TextPanel'
import { SAMPLE_SHOTS, clamp, makeSticker, restack } from './stickers'
import { useBrowserBack } from '@/hooks/useLeaveGuard'
import { useScrollFade } from '@/hooks/useScrollFade'

const ZOOMS = [1, 1.5, 2, 3] as const

function isTyping(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false
  return (
    target.isContentEditable ||
    ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) ||
    ['slider', 'tab'].includes(target.getAttribute('role') ?? '')
  )
}

export default function DecorateScreen() {
  const layout = useApp(selectLayout)
  const eightShotMode = useApp((s) => s.eightShotMode)
  const storeShots = useApp((s) => s.shots)
  const decor = useApp((s) => s.decor)
  const goTo = useApp((s) => s.goTo)
  useBrowserBack(() => goTo('shoot'))
  const panelScrollRef = useRef<HTMLDivElement>(null)
  useScrollFade(panelScrollRef)
  const updateDecor = useApp((s) => s.updateDecor)
  const updateSticker = useApp((s) => s.updateSticker)
  const removeSticker = useApp((s) => s.removeSticker)
  const addSticker = useApp((s) => s.addSticker)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [tab, setTab] = useState('frame')
  const [penTool, setPenTool] = useState<PenTool>({ mode: 'pen', color: '#1d1d1f', size: PEN_SIZE.default })
  // Undo and redo steps for the pen (new stroke, 모두 지우기).
  const [penHistory, setPenHistory] = useState(EMPTY_HISTORY)
  const penActive = tab === 'pen'
  // Preview zoom: 1 = fit. Ctrl/⌘ + wheel or pinch steps through ZOOMS too.
  const [zoomIdx, setZoomIdx] = useState(0)
  const zoom = ZOOMS[zoomIdx]
  const zoomStep = useCallback(
    (dir: 1 | -1) => setZoomIdx((i) => Math.min(ZOOMS.length - 1, Math.max(0, i + dir))),
    [],
  )
  const strokes = decor.pen ?? []

  const onPenStroke = useCallback(
    (stroke: PenStroke) => {
      const before = useApp.getState().decor.pen ?? []
      setPenHistory((h) => commitPen(h, before))
      updateDecor({ pen: [...before, stroke] })
    },
    [updateDecor],
  )
  const undoPen = useCallback(() => {
    const step = undoStep(penHistory, useApp.getState().decor.pen ?? [])
    if (!step) return
    setPenHistory(step.history)
    updateDecor({ pen: step.pen })
  }, [penHistory, updateDecor])
  const redoPen = useCallback(() => {
    const step = redoStep(penHistory, useApp.getState().decor.pen ?? [])
    if (!step) return
    setPenHistory(step.history)
    updateDecor({ pen: step.pen })
  }, [penHistory, updateDecor])
  const clearPen = () => {
    if (!strokes.length) return
    setPenHistory((h) => commitPen(h, strokes))
    updateDecor({ pen: [] })
  }
  const canUndo = strokes.length > 0 || penHistory.past.length > 0
  const canRedo = penHistory.future.length > 0

  // Dev fallback: opened without photos, show the brand samples (store untouched).
  const shots = useMemo<(ComposeShot | null)[]>(
    () =>
      storeShots.every((s) => s === null)
        ? storeShots.map((_, i) => ({ image: SAMPLE_SHOTS[i % SAMPLE_SHOTS.length], clip: [] }))
        : storeShots,
    [storeShots],
  )

  const selected = decor.stickers.find((s) => s.id === selectedId) ?? null

  const deleteSelected = useCallback(() => {
    const st = useApp.getState().decor.stickers.find((s) => s.id === selectedId)
    if (!st) return
    removeSticker(st.id)
    setSelectedId(null)
    toast('스티커를 지웠어요', { action: { label: '되돌리기', onClick: () => addSticker(st) } })
  }, [selectedId, removeSticker, addSticker])

  /** Turn the selected sticker by `deg` (keyboard [ ], toolbar). */
  const rotateSelected = useCallback(
    (deg: number) => {
      const st = useApp.getState().decor.stickers.find((s) => s.id === selectedId)
      if (st) updateSticker(st.id, { rotation: (((st.rotation + deg) % 360) + 360) % 360 })
    },
    [selectedId, updateSticker],
  )
  /** Resize the selected sticker by `factor` (keyboard + -, toolbar). */
  const scaleSelected = useCallback(
    (factor: number) => {
      const st = useApp.getState().decor.stickers.find((s) => s.id === selectedId)
      if (st) updateSticker(st.id, { scale: Math.min(6, Math.max(0.05, st.scale * factor)) })
    },
    [selectedId, updateSticker],
  )

  // Start the cutout model download as soon as Decorate opens (88 MB on WebGPU,
  // 44 MB on wasm), so it is cached before someone uploads a sticker image.
  useEffect(() => {
    const id = window.setTimeout(() => preloadSegmenter(), 1500)
    return () => window.clearTimeout(id)
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e.target)) return
      if (penActive && (e.metaKey || e.ctrlKey) && (e.key.toLowerCase() === 'z' || e.key.toLowerCase() === 'y')) {
        e.preventDefault()
        if (e.key.toLowerCase() === 'y' || e.shiftKey) redoPen()
        else undoPen()
        return
      }
      if (e.key === 'Escape') {
        setSelectedId(null)
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
        return
      }
      if (!selectedId) return
      const st = useApp.getState().decor.stickers.find((s) => s.id === selectedId)
      if (!st) return
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault()
        deleteSelected()
        return
      }
      // [ ] rotate, + - resize (same as the toolbar buttons).
      if (e.key === '[' || e.key === ']') {
        e.preventDefault()
        rotateSelected((e.key === ']' ? 1 : -1) * (e.shiftKey ? 45 : 15))
        return
      }
      if (e.key === '+' || e.key === '=' || e.key === '-') {
        e.preventDefault()
        scaleSelected(e.key === '-' ? 1 / 1.1 : 1.1)
        return
      }
      const step = e.shiftKey ? 10 : 2
      const moves: Record<string, [number, number]> = {
        ArrowLeft: [-step, 0],
        ArrowRight: [step, 0],
        ArrowUp: [0, -step],
        ArrowDown: [0, step],
      }
      const m = moves[e.key]
      if (m) {
        e.preventDefault()
        // same bounds as dragging (StickerItem), so a sticker can't leave the frame (#16)
        updateSticker(st.id, { x: clamp(st.x + m[0], 0, layout.width), y: clamp(st.y + m[1], 0, layout.height) })
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [selectedId, deleteSelected, updateSticker, rotateSelected, scaleSelected, layout, penActive, undoPen, redoPen])

  const onAddSticker = (src: string, natural: { width: number; height: number }) => {
    const sticker = makeSticker(src, natural, layout, decor.stickers, decor.theme)
    addSticker(sticker)
    setSelectedId(sticker.id)
  }

  const reorder = (dir: 1 | -1) => {
    if (selectedId) updateDecor({ stickers: restack(decor.stickers, selectedId, dir) })
  }

  const order = [...decor.stickers].sort((a, b) => a.z - b.z)
  const rank = selected ? order.findIndex((s) => s.id === selected.id) : -1

  // Selected sticker tools: under the photo on desktop, at the top of the tool sheet on phones.
  const stickerBar = selected ? (
    <div className="flex items-center gap-0.5 rounded-full bg-card p-1 shadow-(--shadow-card) max-lg:relative max-lg:max-w-full max-lg:overflow-x-auto lg:gap-1">
      <Button variant="ghost" size="icon-sm" aria-label="왼쪽으로 돌리기" title="왼쪽으로 돌리기 ( [ )" onClick={() => rotateSelected(-15)}>
        <RotateCcw />
      </Button>
      <Button variant="ghost" size="icon-sm" aria-label="오른쪽으로 돌리기" title="오른쪽으로 돌리기 ( ] )" onClick={() => rotateSelected(15)}>
        <RotateCw />
      </Button>
      <Button variant="ghost" size="icon-sm" aria-label="작게" title="작게 ( - )" onClick={() => scaleSelected(1 / 1.1)}>
        <Minus />
      </Button>
      <Button variant="ghost" size="icon-sm" aria-label="크게" title="크게 ( + )" onClick={() => scaleSelected(1.1)}>
        <Plus />
      </Button>
      <span aria-hidden className="mx-1 h-5 w-px shrink-0 bg-rule-2" />
      <Button variant="ghost" size="sm" disabled={rank >= order.length - 1} onClick={() => reorder(1)}>
        <ArrowUpToLine />
        <span className="max-lg:sr-only">앞으로</span>
      </Button>
      <Button variant="ghost" size="sm" disabled={rank <= 0} onClick={() => reorder(-1)}>
        <ArrowDownToLine />
        <span className="max-lg:sr-only">뒤로 보내기</span>
      </Button>
      <Button variant="ghost" size="sm" onClick={deleteSelected}>
        <Trash2 />
        <span className="max-lg:sr-only">삭제</span>
      </Button>
    </div>
  ) : null

  return (
    // Phones: one screen, no page scroll. The strip takes what is left above a fixed tool sheet
    // (tool options, then the tab bar), like the VSCO and Instagram editors.
    <section className="flex h-[calc(100dvh-var(--header-h))] flex-col gap-3 px-4 pb-3 lg:h-full lg:gap-6 lg:px-8 lg:pb-8">
      <div className="flex min-h-0 flex-1 flex-col gap-3 lg:flex-row lg:gap-8">
      <div className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-(--radius-card) bg-paper-2 lg:h-auto">
        {/* Zoom, top right of the preview card. Phones stack it down the right edge, so the strip
            can use the full height of the card instead of starting below it. */}
        <div
          className="absolute top-2 right-2 z-30 flex flex-col items-center gap-0.5 lg:flex-row lg:top-3 lg:right-3 rounded-full bg-card p-1 shadow-(--shadow-card)"
          role="group"
          aria-label="사진 크게 보기"
        >
          <Button variant="ghost" size="icon-sm" aria-label="작게 보기" title="작게 보기 (⌘/Ctrl + 스크롤)" disabled={zoomIdx === 0} onClick={() => zoomStep(-1)}>
            <ZoomOut />
          </Button>
          <button
            type="button"
            onClick={() => setZoomIdx(0)}
            title="화면에 맞추기"
            className="h-11 min-w-11 rounded-full px-1 lg:h-8 lg:min-w-14 lg:px-2 text-sm font-semibold text-ink tabular-nums hover:bg-paper-2"
          >
            {zoom === 1 ? '맞춤' : `${Math.round(zoom * 100)}%`}
          </button>
          <Button variant="ghost" size="icon-sm" aria-label="크게 보기" title="크게 보기 (⌘/Ctrl + 스크롤)" disabled={zoomIdx === ZOOMS.length - 1} onClick={() => zoomStep(1)}>
            <ZoomIn />
          </Button>
        </div>
        <div className="flex min-h-0 flex-1 px-16 py-2 lg:px-8 lg:pt-14 lg:pb-2">
          <DecoratePreview
            shots={shots}
            layout={layout}
            eightShotMode={eightShotMode}
            decor={decor}
            selectedId={selectedId}
            onSelect={setSelectedId}
            onChangeSticker={updateSticker as (id: string, patch: Partial<Sticker>) => void}
            penActive={penActive}
            penTool={penTool}
            onPenStroke={onPenStroke}
            zoom={zoom}
            onZoomStep={zoomStep}
          />
        </div>
        {/* Desktop only. Phones show these controls in the tool sheet, so the strip never resizes mid-drag. */}
        <div className="z-30 hidden h-16 shrink-0 items-center justify-center gap-4 px-6 lg:flex">
          {selected ? (
            stickerBar
          ) : penActive ? (
            <PenQuickBar
              tool={penTool}
              onTool={(patch) => setPenTool((t) => ({ ...t, ...patch }))}
              canUndo={canUndo}
              canRedo={canRedo}
              onUndo={undoPen}
              onRedo={redoPen}
            />
          ) : tab === 'text' ? (
            <TextQuickBar dateOn={decor.dateOn} text={decor.text} />
          ) : null}
        </div>
      </div>

      <aside className="flex h-[clamp(220px,38dvh,340px)] shrink-0 flex-col lg:h-auto lg:w-[360px]">
        <Tabs
          value={tab}
          onValueChange={(v) => {
            setTab(v)
            if (v === 'pen') setSelectedId(null)
          }}
          className="min-h-0 flex-1 gap-0"
        >
          {/* Phones: the tab bar sits at the bottom, under the options it opens. */}
          <div className="order-last pt-2 lg:order-none lg:pt-0 lg:pb-5">
            <TabsList className="grid w-full grid-cols-5">
              <TabsTrigger value="frame">프레임</TabsTrigger>
              <TabsTrigger value="filter">필터</TabsTrigger>
              <TabsTrigger value="sticker">스티커</TabsTrigger>
              <TabsTrigger value="text">글자</TabsTrigger>
              <TabsTrigger value="pen">펜</TabsTrigger>
            </TabsList>
          </div>
          {stickerBar && <div className="flex justify-center pb-2 lg:hidden">{stickerBar}</div>}
          <div ref={panelScrollRef} className="scroll-fade min-h-0 flex-1 overflow-y-auto px-1 pb-3 lg:pb-5">
            <TabsContent value="frame">
              <FramePanel shots={shots} layout={layout} eightShotMode={eightShotMode} decor={decor} />
            </TabsContent>
            <TabsContent value="filter">
              <FilterPanel firstShot={shots[0] ?? null} value={decor.colorFilter} />
            </TabsContent>
            {/* kept mounted so an upload in progress survives a tab switch */}
            <TabsContent value="sticker" forceMount className="data-[state=inactive]:hidden">
              <StickerPanel onAdd={onAddSticker} />
            </TabsContent>
            <TabsContent value="text">
              <TextPanel dateOn={decor.dateOn} text={decor.text} />
            </TabsContent>
            <TabsContent value="pen">
              <PenPanel
                tool={penTool}
                onTool={(patch) => setPenTool((t) => ({ ...t, ...patch }))}
                canUndo={canUndo}
                canRedo={canRedo}
                canClear={strokes.length > 0}
                onUndo={undoPen}
                onRedo={redoPen}
                onClear={clearPen}
              />
            </TabsContent>
          </div>
        </Tabs>
      </aside>
      </div>

      {/* Bottom action bar: same place on every screen. */}
      <div className="flex shrink-0 items-center justify-between gap-3">
        <Button variant="ghost" size="action" onClick={() => goTo('shoot')}>
          <ArrowLeft />
          뒤로
        </Button>
        <Button size="action" onClick={() => goTo('save')}>
          저장하기
          <ArrowRight />
        </Button>
      </div>
    </section>
  )
}
