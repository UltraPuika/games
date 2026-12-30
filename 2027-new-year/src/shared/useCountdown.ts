import { useEffect, useState } from 'react'
import type { PublicTimer } from './protocol.ts'

/** Milliseconds left, refreshed while the timer is running. */
export const useCountdown = (timer: PublicTimer | null | undefined): number => {
  const [now, setNow] = useState(() => Date.now())
  const endsAt = timer?.endsAt ?? null
  useEffect(() => {
    if (!endsAt) return
    setNow(Date.now())
    const id = setInterval(() => setNow(Date.now()), 100)
    return () => clearInterval(id)
  }, [endsAt])
  if (!timer) return 0
  return endsAt ? Math.max(0, endsAt - now) : timer.remainingMs
}

export const seconds = (ms: number): number => Math.ceil(ms / 1000)

export const clock = (ms: number): string => {
  const total = Math.floor(Math.max(0, ms) / 1000)
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}
