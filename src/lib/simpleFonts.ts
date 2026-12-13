/**
 * Fonts the simple frame draws on canvas. Canvas text does not wait for
 * @font-face (src/styles/fonts.css), so composing awaits this first.
 */
const FACES = ['700 27px "Outfit"', '400 27px "Outfit"', 'italic 400 27px "Instrument Serif"', '400 15px "DM Mono"', '500 27px "Pretendard Variable"']

let ready: Promise<void> | null = null

/** Loads every simple-frame font once; never rejects (falls back to system fonts). */
export function ensureSimpleFonts(): Promise<void> {
  if (!ready) {
    ready = typeof document === 'undefined' || !document.fonts
      ? Promise.resolve()
      : Promise.all(FACES.map((f) => document.fonts.load(f).catch(() => []))).then(() => undefined)
  }
  return ready
}
