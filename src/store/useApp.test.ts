import { beforeEach, describe, expect, it } from 'vitest'
import { selectHasSession, useApp, type Sticker } from '@/store/useApp'

const sticker: Sticker = { id: 's1', src: 'data:', x: 10, y: 10, scale: 1, rotation: 0, z: 1 }
const shot = { image: 'data:', clip: [] }

function decorate() {
  const s = useApp.getState()
  s.setShot(0, shot)
  s.updateDecor({ theme: 'forest', frameColor: '#000', dateOn: false, text: '안녕', bgImage: 'data:bg', colorFilter: 'warm' })
  s.addSticker(sticker)
  s.updateDecor({ pen: [{ mode: 'pen', color: 'red', size: 4, points: [0, 0, 1, 1] }] })
}

describe('session clearing', () => {
  beforeEach(() => useApp.getState().reset())

  it('clearDecorations empties what was added on the photos and keeps the frame look', () => {
    decorate()
    useApp.getState().clearShots()
    useApp.getState().clearDecorations()
    const { decor, shots } = useApp.getState()
    expect(shots.every((x) => x === null)).toBe(true)
    expect(decor.stickers).toEqual([])
    expect(decor.pen).toEqual([])
    expect(decor.text).toBe('')
    expect(decor.bgImage).toBeNull()
    expect(decor.colorFilter).toBe('none')
    expect(decor.theme).toBe('forest')
    expect(decor.frameColor).toBe('#000')
    expect(decor.dateOn).toBe(false)
    expect(selectHasSession(useApp.getState())).toBe(false)
  })

  it('retake keeps decorations', () => {
    decorate()
    useApp.getState().retake(0)
    expect(useApp.getState().decor.stickers).toHaveLength(1)
    expect(useApp.getState().decor.text).toBe('안녕')
  })

  it('selectHasSession sees leftovers and reset clears them', () => {
    expect(selectHasSession(useApp.getState())).toBe(false)
    useApp.getState().addSticker(sticker)
    expect(selectHasSession(useApp.getState())).toBe(true)
    useApp.getState().reset()
    expect(selectHasSession(useApp.getState())).toBe(false)
    expect(useApp.getState().decor.theme).toBe('basic')
  })
})
