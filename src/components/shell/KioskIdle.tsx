/**
 * Booth mode only (?kiosk=1): when a group walks away, the next group must not
 * see their photos. After IDLE_MS without input (taps, keys, or a new shot),
 * a dialog counts down WARN_SEC and then everything resets to the start screen.
 */
import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { useApp } from '@/store/useApp'

const IDLE_MS = 90_000
const WARN_SEC = 20

export default function KioskIdle() {
  const screen = useApp((s) => s.screen)
  const shots = useApp((s) => s.shots)
  const [left, setLeft] = useState<number | null>(null)
  const lastActive = useRef(performance.now())

  // Any input, or a new photo (a long 10 s-timer session has no taps), counts as activity.
  useEffect(() => {
    const bump = () => {
      lastActive.current = performance.now()
    }
    const events = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const
    events.forEach((e) => window.addEventListener(e, bump, { passive: true }))
    return () => events.forEach((e) => window.removeEventListener(e, bump))
  }, [])
  useEffect(() => {
    lastActive.current = performance.now()
  }, [shots, screen])

  useEffect(() => {
    if (screen === 'start') {
      setLeft(null)
      return
    }
    const id = setInterval(() => {
      const idle = performance.now() - lastActive.current
      if (idle < IDLE_MS) {
        setLeft(null)
        return
      }
      const remain = Math.ceil(WARN_SEC - (idle - IDLE_MS) / 1000)
      if (remain > 0) {
        setLeft(remain)
        return
      }
      setLeft(null)
      useApp.getState().reset()
    }, 250)
    return () => clearInterval(id)
  }, [screen])

  const stay = () => {
    lastActive.current = performance.now()
    setLeft(null)
  }

  return (
    <Dialog open={left !== null} onOpenChange={(open) => !open && stay()}>
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>똑똑, 계시나요?</DialogTitle>
          <DialogDescription>
            {left}초 뒤에 처음 화면으로 돌아가요. 찍은 사진은 지워져요.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button size="action" onClick={stay}>
            네, 있어요!
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
