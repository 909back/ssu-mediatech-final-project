import { describe, expect, it } from 'vitest'
import { createEncoder, encodeFrame } from '@/lib/gif-encode'

/** RGBA frame: a soft gradient with a square that moves with `t`. */
function frame(w: number, h: number, t: number): Uint8ClampedArray {
  const px = new Uint8ClampedArray(w * h * 4)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4
      const inSquare = x >= 10 + t * 4 && x < 30 + t * 4 && y >= 10 && y < 30
      px[i] = inSquare ? 240 : (x * 255) / w
      px[i + 1] = inSquare ? 120 : (y * 255) / h
      px[i + 2] = 90
      px[i + 3] = 255
    }
  }
  return px
}

/** Walk the GIF blocks: frame count, global table flag, and how many frames carry a local table. */
function parseGif(b: Uint8Array) {
  const header = String.fromCharCode(...b.subarray(0, 6))
  const hasGlobal = (b[10] & 0x80) !== 0
  let p = 13 + (hasGlobal ? 3 * 2 ** ((b[10] & 7) + 1) : 0)
  const skipSubBlocks = () => {
    while (b[p] !== 0) p += b[p] + 1
    p += 1
  }
  let frames = 0
  let localTables = 0
  for (;;) {
    const tag = b[p]
    if (tag === 0x3b) break
    if (tag === 0x21) {
      p += 2
      skipSubBlocks()
    } else if (tag === 0x2c) {
      const packed = b[p + 9]
      p += 10
      frames += 1
      if (packed & 0x80) {
        localTables += 1
        p += 3 * 2 ** ((packed & 7) + 1)
      }
      p += 1 // LZW minimum code size
      skipSubBlocks()
    } else {
      throw new Error(`unexpected block 0x${tag.toString(16)} at ${p}`)
    }
  }
  return { header, hasGlobal, frames, localTables, trailerAt: p }
}

describe('gif encode', () => {
  it('writes every frame against one global palette', () => {
    const w = 80
    const h = 60
    const encoder = createEncoder()
    for (let t = 0; t < 6; t++) encodeFrame(encoder, frame(w, h, t), w, h, 100)
    encoder.finish()
    const bytes = encoder.bytes()
    const gif = parseGif(bytes)
    expect(gif.header).toBe('GIF89a')
    expect(gif.hasGlobal).toBe(true)
    expect(gif.frames).toBe(6)
    expect(gif.localTables).toBe(0)
    expect(gif.trailerAt).toBe(bytes.length - 1)
  })
})
