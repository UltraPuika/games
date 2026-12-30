import { useEffect, useRef, useState } from 'react'
import { openSocket } from './net.ts'
import type { PublicTimer } from './protocol.ts'

/** Converts the server's "time left" into an end time on this device's own clock. */
export const localTimer = <T extends { timer: PublicTimer | null }>(round: T | null): T | null => {
  const timer = round?.timer
  if (!round || !timer?.endsAt) return round
  return { ...round, timer: { ...timer, endsAt: Date.now() + timer.remainingMs } }
}

/** Listens to the server over a WebSocket and reconnects after drops or a sleeping phone. */
export const useServerSocket = (path: string | null, handlers: Record<string, (data: any) => void>): boolean => {
  const [online, setOnline] = useState(false)
  const [generation, setGeneration] = useState(0)
  const latest = useRef(handlers)
  latest.current = handlers

  useEffect(() => {
    if (!path) return
    const socket = openSocket(path)
    let retry: ReturnType<typeof setTimeout>
    socket.onopen = () => setOnline(true)
    socket.onmessage = (message) => {
      const { event, data } = JSON.parse(message.data)
      latest.current[event]?.(data)
    }
    socket.onclose = () => {
      setOnline(false)
      latest.current.error?.(null)
      retry = setTimeout(() => setGeneration((g) => g + 1), 1500)
    }
    return () => {
      clearTimeout(retry)
      socket.onmessage = null
      socket.onclose = null
      socket.close()
    }
  }, [path, generation])

  useEffect(() => {
    const wake = () => document.visibilityState === 'visible' && setGeneration((g) => g + 1)
    document.addEventListener('visibilitychange', wake)
    return () => document.removeEventListener('visibilitychange', wake)
  }, [])

  return online
}
