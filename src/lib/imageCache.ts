/**
 * Shared image cache for compose.ts and the decorate screens. It lives in its own
 * file so the store can clear it on reset() without importing compose.ts (which
 * pulls in canvas and p5 code).
 */

const imageCache = new Map<string, Promise<HTMLImageElement>>()

/** Load (and cache) an image from a dataURL or URL. */
export function loadImage(src: string): Promise<HTMLImageElement> {
  let p = imageCache.get(src)
  if (!p) {
    p = new Promise((resolve, reject) => {
      const img = new Image()
      img.onload = () => resolve(img)
      img.onerror = () => {
        imageCache.delete(src)
        reject(new Error(`image failed to load: ${src.slice(0, 64)}`))
      }
      img.src = src
    })
    imageCache.set(src, p)
  }
  return p
}

/** Drop every cached image so photo and sticker dataURLs can be freed. reset() calls it. */
export function clearImageCache(): void {
  imageCache.clear()
}
