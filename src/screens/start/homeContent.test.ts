import { describe, expect, it } from 'vitest'
import { BANNERS, INTERVAL_MS, nextIndex } from './homeContent'

describe('home example strips', () => {
  it('strips in order with screen reader names', () =>
    expect(BANNERS.map((b) => [b.key, b.label])).toEqual([
      ['moss', '숲 초록 네컷'],
      ['cream', '크림 네컷'],
      ['six', '여섯 컷'],
    ]))
  it('no middle dot in the names', () => expect(JSON.stringify(BANNERS)).not.toContain('·'))
  it('each strip stays 3.5 seconds', () => expect(INTERVAL_MS).toBe(3500))
  it('cycles back to the first strip', () => expect([nextIndex(0, 3), nextIndex(2, 3)]).toEqual([1, 0]))
})
