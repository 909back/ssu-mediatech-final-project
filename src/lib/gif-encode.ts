/**
 * Thin wrapper over gifenc, shared by the GIF worker and the main-thread
 * fallback in src/lib/export.ts (save stage).
 */
import { GIFEncoder, applyPalette, quantize } from 'gifenc'

export type GifEncoder = ReturnType<typeof GIFEncoder>
type Palette = ReturnType<typeof quantize>

/** The palette quantized from each encoder's first frame. */
const palettes = new WeakMap<GifEncoder, Palette>()

export function createEncoder(): GifEncoder {
  return GIFEncoder()
}

/**
 * Append one RGBA frame. The first frame's 256-color palette becomes the GIF's
 * global color table; later frames map onto it and carry no local table.
 */
export function encodeFrame(
  encoder: GifEncoder,
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  delay: number,
): void {
  let palette = palettes.get(encoder)
  const first = !palette
  if (!palette) {
    palette = quantize(rgba, 256, { format: 'rgb565' })
    palettes.set(encoder, palette)
  }
  const index = applyPalette(rgba, palette, 'rgb565')
  encoder.writeFrame(index, width, height, first ? { palette, delay, repeat: 0 } : { delay })
}
