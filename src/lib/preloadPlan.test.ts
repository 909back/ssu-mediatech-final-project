import { existsSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { allThemeArt, enqueue, inComposeCache, stageUrls, themeArt, type PreloadContext } from './preloadPlan'

const ctx: PreloadContext = { layoutId: '1x4', theme: 'basic', frameColor: '#3e5442' }
const publicFile = (src: string) => path.resolve(import.meta.dirname, '../../public', src.replace(/^\//, ''))

describe('preload stages', () => {
  it('start: sample photos and the current theme for every layout', () => {
    const urls = stageUrls('start', { ...ctx, theme: 'christmas', frameColor: '#b3262e' })
    expect(urls).toContain('/brand/sample-wink.webp')
    for (const id of ['1x4', '2x3', '2x4']) {
      expect(urls).toContain(`/frames/christmas-red-${id}-bg.webp`)
      expect(urls).toContain(`/frames/christmas-red-${id}-ornaments.webp`)
    }
    expect(urls.some((u) => u.includes('christmas-green'))).toBe(false)
  })

  it('start on the simple frame loads paper and poses once', () => {
    expect(stageUrls('start', ctx).filter((u) => u === '/frames/paper.webp')).toHaveLength(1)
    expect(themeArt('2x3', 'basic', '#ffffff')).toEqual(['/frames/paper.webp', '/brand/poses/camera.png', '/brand/poses/vsign.png'])
  })

  it('frame: every theme for the chosen layout and the stickers, no other layout', () => {
    const urls = stageUrls('frame', ctx)
    for (const art of ['red', 'green', 'snow']) expect(urls).toContain(`/frames/christmas-${art}-1x4-ornaments.webp`)
    expect(urls).toContain('/frames/forest-600x1800.webp')
    expect(urls).toContain('/frames/autumn-1x4-ornaments.webp')
    expect(urls).toContain('/brand/stickers/acorn.png')
    expect(urls).toContain('/brand/face.webp')
    expect(urls.some((u) => /-(2x3|2x4)-/.test(u))).toBe(false)
  })

  it('idle: the other layouts only', () => {
    const urls = stageUrls('idle', ctx)
    expect(urls).toContain('/frames/christmas-snow-2x4-bg.webp')
    expect(urls).toContain('/frames/campus-2x3-ornaments.webp')
    expect(urls.some((u) => u.includes('-1x4-'))).toBe(false)
  })

  it('lists no duplicates and only files that exist', () => {
    for (const stage of ['start', 'frame', 'idle'] as const) {
      const urls = stageUrls(stage, ctx)
      expect(new Set(urls).size).toBe(urls.length)
      for (const u of urls) expect(existsSync(publicFile(u)), u).toBe(true)
    }
    expect(allThemeArt('2x4').length).toBe(new Set(allThemeArt('2x4')).size)
  })

  it('plain screen images skip the compose cache', () => {
    expect(inComposeCache('/brand/guide/gesture-palm.webp')).toBe(false)
    expect(inComposeCache('/frames/paper.webp')).toBe(true)
  })
})

describe('enqueue', () => {
  it('drops duplicates and URLs already started', () => {
    const q = enqueue([], ['a', 'b', 'a', 'c'], 1, new Set(['c']))
    expect(q.map((i) => i.src)).toEqual(['a', 'b'])
  })

  it('moves a waiting URL up when a more urgent stage asks for it', () => {
    let q = enqueue([], ['x', 'y', 'z'], 2, new Set())
    q = enqueue(q, ['z', 'w'], 0, new Set())
    expect(q).toEqual([
      { src: 'z', rank: 0 },
      { src: 'w', rank: 0 },
      { src: 'x', rank: 2 },
      { src: 'y', rank: 2 },
    ])
    expect(enqueue(q, ['z'], 2, new Set())[0]).toEqual({ src: 'z', rank: 0 })
  })
})
