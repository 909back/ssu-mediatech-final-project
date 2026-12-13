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
  { key: 'moss', label: '숲 초록', theme: 'basic', frameColor: '#3e5442' },
  { key: 'cream', label: '크림', theme: 'basic', frameColor: '#f6efe4' },
  { key: 'forest', label: '도토리 숲', theme: 'forest' },
  { key: 'campus', label: '숭실대 캠퍼스', theme: 'campus' },
  { key: 'retro', label: '레트로 픽셀', theme: 'retro' },
  { key: 'autumn', label: '가을 낙엽', theme: 'autumn' },
]
