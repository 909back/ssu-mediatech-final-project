import { useEffect, type RefObject } from 'react'

/**
 * Fades the bottom edge of a scroll box only while there is more content
 * below. Pair with the `.scroll-fade` class (src/index.css), which
 * reads the data attributes this hook sets.
 */
export function useScrollFade(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const update = () => {
      const more = el.scrollHeight - el.clientHeight - el.scrollTop
      el.dataset.fadeBottom = more > 1 ? 'on' : 'off'
    }
    update()
    el.addEventListener('scroll', update, { passive: true })
    // Content changes size when tabs switch or stickers load.
    const ro = new ResizeObserver(update)
    ro.observe(el)
    for (const child of Array.from(el.children)) ro.observe(child)
    const mo = new MutationObserver(() => {
      for (const child of Array.from(el.children)) ro.observe(child)
      update()
    })
    mo.observe(el, { childList: true })
    return () => {
      el.removeEventListener('scroll', update)
      ro.disconnect()
      mo.disconnect()
    }
  }, [ref])
}
