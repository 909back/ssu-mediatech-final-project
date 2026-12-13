/**
 * Home (start) screen copy and the result banner cycle. Pure data and math,
 * so it is tested without a DOM.
 */
import { asset } from '@/lib/utils'

export const HOME_COPY = {
  title: '부스 없이, 지금 여기서 네컷',
  subtitle: '웹캠으로 찍고, 꾸미고, 저장해요.',
  cta: '촬영 시작',
  chips: ['무료', '가입 없이', '사진은 내 기기에만'],
  howTitle: '이렇게 찍어요',
  steps: [
    { title: '프레임 고르기', body: '길쭉한 네 컷, 여섯 컷, 두 줄 네 컷 중에 골라요.' },
    { title: '촬영', body: '카운트다운에 맞춰 포즈만 바꾸면 돼요.' },
    { title: '꾸미기', body: '테마, 스티커, 색연필로 꾸며요.' },
    { title: '저장', body: '사진으로, 움직이는 GIF로도 저장해요.' },
  ],
  choicesTitle: '취향대로 골라요',
  choices: ['레이아웃 3종', '테마 5종', '스티커와 색연필', 'PNG와 GIF 저장'],
  endTitle: '지금 이 모습 그대로 남겨요',
}

export type BannerKey = 'moss' | 'cream' | 'six'

/** Result banners, in cycle order. `tone` is the banner background: dark gets light text. */
export const BANNERS: { key: BannerKey; label: string; viewLabel: string; src: string; tone: 'dark' | 'light' }[] = [
  { key: 'moss', label: '숲 초록 네컷', viewLabel: '숲 초록 네컷 보기', src: asset('/brand/home-strip-moss.webp'), tone: 'dark' },
  { key: 'cream', label: '크림 네컷', viewLabel: '크림 네컷 보기', src: asset('/brand/home-strip-cream.webp'), tone: 'light' },
  { key: 'six', label: '여섯 컷', viewLabel: '여섯 컷 보기', src: asset('/brand/home-strip-six.webp'), tone: 'light' },
]

/** Time each banner stays, and the cross-fade length (ms). */
export const INTERVAL_MS = 3500
export const FADE_MS = 600

export const nextIndex = (i: number, n: number) => (i + 1) % n

/**
 * A finished touch move: 1 = next banner (swiped left), -1 = previous,
 * 0 = not a swipe (too short, or mostly vertical so the page scrolls).
 */
export function swipeStep(dx: number, dy: number, threshold = 40): -1 | 0 | 1 {
  if (Math.abs(dx) < threshold || Math.abs(dx) <= Math.abs(dy)) return 0
  return dx < 0 ? 1 : -1
}
