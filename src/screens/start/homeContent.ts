/**
 * The example strips on the home screen and how they take turns. Pure data and math,
 * so it is tested without a DOM.
 */
import { asset } from '@/lib/utils'

export type BannerKey = 'moss' | 'cream' | 'six'

/** Finished strips, in the order they show. */
export const BANNERS: { key: BannerKey; label: string; src: string }[] = [
  { key: 'moss', label: '숲 초록 네컷', src: asset('/brand/home-strip-moss.webp') },
  { key: 'cream', label: '크림 네컷', src: asset('/brand/home-strip-cream.webp') },
  { key: 'six', label: '여섯 컷', src: asset('/brand/home-strip-six.webp') },
]

/** How long each strip stays (ms). */
export const INTERVAL_MS = 3500

export const nextIndex = (i: number, n: number) => (i + 1) % n
