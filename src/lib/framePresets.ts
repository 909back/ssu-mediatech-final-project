/**
 * Preset data for the 프레임 tab. Kept free of canvas/p5 imports so tests can load it.
 */
import type { ThemeId } from '@/store/useApp'

/** Frame color presets, tuned for the simple frame (spec 2026-12-13). */
export const FRAME_COLORS: { value: string; label: string }[] = [
  { value: '#ffffff', label: '하양' },
  { value: '#f6efe4', label: '크림' },
  { value: '#c7cfb7', label: '세이지' },
  { value: '#cfdbe2', label: '흐린 하늘' },
  { value: '#e8cfc8', label: '말린 장미' },
  { value: '#3e5442', label: '숲 초록' },
  { value: '#2d3a4f', label: '남색' },
  { value: '#2e2c29', label: '먹색' },
]

/** Cards in the 프레임 tab: the two simple frame presets, then the illustrated themes. */
export const THEME_CARDS: { key: string; label: string; theme: ThemeId; frameColor?: string }[] = [
  { key: 'moss', label: '기본 찰칵', theme: 'basic', frameColor: '#3e5442' },
  { key: 'cream', label: '기본 브이', theme: 'basic', frameColor: '#f6efe4' },
  { key: 'forest', label: '도토리 숲', theme: 'forest' },
  { key: 'campus', label: '숭실대 캠퍼스', theme: 'campus' },
  { key: 'autumn', label: '가을 낙엽', theme: 'autumn' },
  { key: 'christmas', label: '크리스마스', theme: 'christmas', frameColor: '#1f4a33' },
]

export type ChristmasArt = 'red' | 'green' | 'snow'

/** Colors of the 크리스마스 theme. Each picks its own frame art; `frameColor` holds the choice. */
export const CHRISTMAS_COLORS: { value: string; label: string; art: ChristmasArt }[] = [
  { value: '#b3262e', label: '빨강', art: 'red' },
  { value: '#1f4a33', label: '초록', art: 'green' },
  { value: '#f6ecd9', label: '눈', art: 'snow' },
]

/** Which christmas art to draw for a frame color; anything else falls back to green. */
export function christmasArt(frameColor: string): ChristmasArt {
  const v = frameColor.toLowerCase()
  return CHRISTMAS_COLORS.find((c) => c.value === v)?.art ?? 'green'
}

/** Themes whose art comes in two layers per layout: -bg under the photos, -ornaments over them. */
const DEPTH_THEMES: ReadonlySet<string> = new Set(['forest', 'campus', 'autumn'])
/** Themes drawn from one opaque art image per canvas size. */
const FLAT_THEMES: ReadonlySet<string> = new Set(['retro'])

/**
 * Frame art paths (before asset()) for a layout and theme, or null when the
 * theme has no art. `overlay` is the transparent ornament layer drawn over the
 * photos: enlarged motifs from the same art that cross the photo edges.
 */
export function frameArtFiles(
  layout: { id: string; width: number; height: number },
  theme: string,
  frameColor: string,
): { src: string; overlay?: string } | null {
  const size = `${layout.width}x${layout.height}`
  if (theme === 'christmas') {
    const base = `/frames/christmas-${christmasArt(frameColor)}-${layout.id}`
    return { src: `${base}-bg.webp`, overlay: `${base}-ornaments.webp` }
  }
  if (DEPTH_THEMES.has(theme)) {
    return { src: `/frames/${theme}-${size}.webp`, overlay: `/frames/${theme}-${layout.id}-ornaments.webp` }
  }
  if (FLAT_THEMES.has(theme)) return { src: `/frames/${theme}-${size}.webp` }
  return null
}
