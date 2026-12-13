/**
 * Keeps photos from vanishing when the visitor uses the browser instead of the app.
 *
 *   useLeaveGuard()            // once, in App
 *   useBrowserBack(onBack)     // in each screen, with that screen's own "뒤로" handler
 *
 * - Reload / close tab with photos taken: the browser's "leave site?" prompt (not in kiosk mode,
 *   where the operator must be able to reload freely).
 * - Browser back / swipe back past the start screen: one history entry is kept in front of the app,
 *   so back stays in the app and runs the screen's own back action (Shoot asks before clearing photos).
 */
import { useEffect, useRef } from 'react'
import { isKiosk } from '@/lib/kiosk'
import { useApp } from '@/store/useApp'

const BACK_EVENT = 'dotori:back'
const GUARD = { dotori: 'guard' }

export function useLeaveGuard() {
  const screen = useApp((s) => s.screen)
  const hasPhotos = useApp((s) => s.shots.some(Boolean))

  // Reload / close.
  useEffect(() => {
    if (!hasPhotos || isKiosk()) return
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [hasPhotos])

  // Back button: keep one guard entry while inside the app.
  const inApp = screen !== 'start'
  useEffect(() => {
    if (inApp && history.state?.dotori !== 'guard') history.pushState(GUARD, '')
  }, [inApp])

  useEffect(() => {
    const onPop = () => {
      if (useApp.getState().screen === 'start') return
      history.pushState(GUARD, '')
      window.dispatchEvent(new Event(BACK_EVENT))
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])
}

/** Run `onBack` when the browser's back button is pressed on this screen. */
export function useBrowserBack(onBack: () => void) {
  const ref = useRef(onBack)
  useEffect(() => {
    ref.current = onBack
  })
  useEffect(() => {
    const run = () => ref.current()
    window.addEventListener(BACK_EVENT, run)
    return () => window.removeEventListener(BACK_EVENT, run)
  }, [])
}
