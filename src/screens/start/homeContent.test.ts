import { describe, expect, it } from 'vitest'
import { BANNERS, FADE_MS, HOME_COPY, INTERVAL_MS, nextIndex, swipeStep } from './homeContent'

describe('home copy and banner cycle', () => {
  it('copy matches the approved table', () => {
    expect(HOME_COPY.title).toBe('부스 없이, 지금 여기서 네컷')
    expect(HOME_COPY.subtitle).toBe('웹캠으로 찍고, 꾸미고, 저장해요.')
    expect(HOME_COPY.cta).toBe('촬영 시작')
    expect(HOME_COPY.chips).toEqual(['무료', '가입 없이', '사진은 내 기기에만'])
    expect(HOME_COPY.steps.map((s) => s.title)).toEqual(['프레임 고르기', '촬영', '꾸미기', '저장'])
    expect(HOME_COPY.steps[3].body).toBe('사진으로, 움직이는 GIF로도 저장해요.')
    expect(HOME_COPY.choices).toEqual(['레이아웃 3종', '테마 5종', '스티커와 색연필', 'PNG와 GIF 저장'])
    expect([HOME_COPY.howTitle, HOME_COPY.choicesTitle, HOME_COPY.endTitle]).toEqual([
      '이렇게 찍어요',
      '취향대로 골라요',
      '지금 이 모습 그대로 남겨요',
    ])
  })
  it('banners in order with screen reader names', () =>
    expect(BANNERS.map((b) => [b.key, b.label, b.viewLabel, b.tone])).toEqual([
      ['moss', '숲 초록 네컷', '숲 초록 네컷 보기', 'dark'],
      ['cream', '크림 네컷', '크림 네컷 보기', 'light'],
      ['six', '여섯 컷', '여섯 컷 보기', 'light'],
    ]))
  it('no middle dot anywhere in the copy', () => expect(JSON.stringify([HOME_COPY, BANNERS])).not.toContain('·'))
  it('timing', () => expect([INTERVAL_MS, FADE_MS]).toEqual([3500, 600]))
  it('cycles back to the first banner', () => expect([nextIndex(0, 3), nextIndex(2, 3)]).toEqual([1, 0]))
  it('horizontal swipes step, vertical scrolls do not', () => {
    expect(swipeStep(-60, 10)).toBe(1)
    expect(swipeStep(60, 10)).toBe(-1)
    expect(swipeStep(-30, 0)).toBe(0)
    expect(swipeStep(-60, 80)).toBe(0)
  })
})
