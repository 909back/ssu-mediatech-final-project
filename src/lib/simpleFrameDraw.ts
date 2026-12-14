/**
 * Canvas drawing for the simple frame (theme 'basic').
 * Layout and colors come from simpleFrame.ts; compose.ts calls these and
 * passes its image helpers in, so this file does not import compose.ts.
 */
import type { Layout } from '@/lib/layouts'
import { fitFooterText, simpleGeometry, type CopyFont, type PoseId, type SimpleGeometry, type SimpleStyle } from '@/lib/simpleFrame'
import { asset } from '@/lib/utils'
import type { Decor } from '@/store/useApp'

type Drawable = HTMLImageElement | HTMLCanvasElement | ImageBitmap

export const POSE_SRC: Record<PoseId, string> = {
  camera: asset('/brand/poses/camera.png'),
  vsign: asset('/brand/poses/vsign.png'),
}
export const PAPER_SRC = asset('/frames/paper.webp')

export interface SimpleDeps {
  load: (src: string | null | undefined) => Promise<Drawable | null>
  cover: (ctx: CanvasRenderingContext2D, img: Drawable, x: number, y: number, w: number, h: number) => void
}

export const CELL_RADIUS = 5

const FONT = {
  name: (s: number) => `700 ${27 * s}px "Outfit", sans-serif`,
  sub: (s: number) => `400 ${12.5 * s}px "Outfit", sans-serif`,
  date: (s: number) => `400 ${15 * s}px "DM Mono", monospace`,
  word: (s: number) => `400 ${40 * s}px "Outfit", sans-serif`,
  small: (s: number) => `400 ${12 * s}px "Outfit", sans-serif`,
  copy: (f: CopyFont, size: number) =>
    f === 'serif' ? `italic 400 ${size}px "Instrument Serif", serif` : `500 ${size}px "Pretendard Variable", Pretendard, sans-serif`,
}

function formatDate(d: Date) {
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`
}

function sizeOf(img: Drawable) {
  if (img instanceof HTMLImageElement) return { w: img.naturalWidth || img.width, h: img.naturalHeight || img.height }
  return { w: img.width, h: img.height }
}

/** Background only: photo (cover) > cream paper texture > flat frameColor. */
export async function drawSimpleBackground(
  ctx: CanvasRenderingContext2D,
  L: Layout,
  decor: Decor,
  style: SimpleStyle,
  deps: SimpleDeps,
) {
  const photo = decor.bgImage ? await deps.load(decor.bgImage) : null
  if (photo) {
    deps.cover(ctx, photo, 0, 0, L.width, L.height)
    return
  }
  ctx.fillStyle = decor.frameColor || '#ffffff'
  ctx.fillRect(0, 0, L.width, L.height)
  if (!style.paper) return
  const paper = await deps.load(PAPER_SRC)
  if (!paper) return
  // Square tiles stacked down the sheet; every other one flipped so seams meet their mirror.
  const tile = L.width
  for (let i = 0; i * tile < L.height; i++) {
    ctx.save()
    if (i % 2) {
      ctx.translate(0, (2 * i + 1) * tile)
      ctx.scale(1, -1)
      ctx.drawImage(paper, 0, i * tile, tile, tile)
    } else {
      ctx.drawImage(paper, 0, i * tile, tile, tile)
    }
    ctx.restore()
  }
}

/** Rounded cell path, for clipping photos and filling placeholders. */
export function cellPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, CELL_RADIUS)
}

function spaced(ctx: CanvasRenderingContext2D, font: string, spacing: number) {
  ctx.font = font
  ctx.letterSpacing = `${spacing}px`
}

/** Everything drawn over the photos: header, vertical word, copy, pose. */
export async function drawSimpleOverlay(
  ctx: CanvasRenderingContext2D,
  L: Layout,
  decor: Decor,
  style: SimpleStyle,
  date: Date,
  eightShotMode: boolean,
  deps: SimpleDeps,
) {
  const pose = await deps.load(POSE_SRC[style.pose])
  const aspect = pose ? sizeOf(pose).w / sizeOf(pose).h : 1
  const g: SimpleGeometry = simpleGeometry(L, eightShotMode, aspect)

  ctx.save()
  ctx.textAlign = 'left'
  g.strips.forEach((st, i) => {
    const s = st.scale
    const x0 = st.x + g.left
    const stripCells = g.cells.filter((c) => c.x >= st.x && c.x < st.x + st.w)
    const right = Math.max(...stripCells.map((c) => c.x + c.w))

    // header
    ctx.textBaseline = 'alphabetic'
    ctx.fillStyle = style.ink
    spaced(ctx, FONT.name(s), 2.2 * s)
    ctx.fillText('DOTORI', x0, g.headerBaseline)
    if (decor.dateOn) {
      spaced(ctx, FONT.date(s), 1.5 * s)
      const t = formatDate(date)
      // measureText includes the trailing letter spacing; keep the last glyph on the cell edge
      ctx.fillText(t, right - ctx.measureText(t).width + 1.5 * s, g.headerBaseline)
    }
    ctx.textBaseline = 'top'
    ctx.fillStyle = style.soft
    spaced(ctx, FONT.sub(s), 3.2 * s)
    ctx.fillText('4CUT PHOTO', x0 + 2 * s, g.headerBaseline + 6 * s)

    // vertical word in the left margin, reading upward from the last cell's bottom
    ctx.save()
    ctx.translate(st.x + g.left / 2, g.cellsBottom)
    ctx.rotate(-Math.PI / 2)
    ctx.textBaseline = 'middle'
    spaced(ctx, FONT.word(s), 12 * s)
    ctx.fillText('DOTORI', 0, 0)
    ctx.restore()

    // footer copy
    const box = g.footerText[i]
    const measure = (text: string, f: CopyFont, size: number) => {
      spaced(ctx, FONT.copy(f, size), 0)
      return ctx.measureText(text).width
    }
    const copy = fitFooterText(decor.text ?? '', box.w, measure, s)
    const lh = copy.size * 1.42
    const smallH = 12 * s
    const blockH = lh * (copy.lines.length - 1) + copy.size + 10 * s + smallH
    let y = box.y + (box.h - blockH) / 2
    ctx.fillStyle = style.ink
    spaced(ctx, FONT.copy(copy.font, copy.size), 0)
    copy.lines.forEach((line, n) => ctx.fillText(line, x0, y + n * lh))
    y += lh * (copy.lines.length - 1) + copy.size + 10 * s
    ctx.fillStyle = style.soft
    spaced(ctx, FONT.small(s), 3 * s)
    ctx.fillText('DOTORI 4CUT', x0 + s, y)

    // pose
    if (pose) {
      const p = g.poses[i]
      ctx.drawImage(pose, p.x, p.y, p.w, p.h)
    }
  })
  ctx.restore()
}
