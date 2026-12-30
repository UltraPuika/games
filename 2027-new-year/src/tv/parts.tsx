import { useEffect, useRef, useState } from 'react'
import type { PublicPlayer, PublicTimer } from '../shared/protocol.ts'
import { seconds, useCountdown } from '../shared/useCountdown.ts'
import { play } from './sounds.ts'

export const useCountUp = (value: number, from = value, duration = 900): number => {
  const [shown, setShown] = useState(from)
  const current = useRef(from)
  useEffect(() => {
    const start = current.current
    const began = performance.now()
    let frame = requestAnimationFrame(function step(now) {
      const t = Math.min(1, Math.max(0, (now - began) / duration))
      current.current = Math.round(start + (value - start) * (1 - (1 - t) ** 3))
      setShown(current.current)
      if (t < 1) frame = requestAnimationFrame(step)
    })
    // Background windows may pause animation frames; always land on the real value.
    const settle = setTimeout(() => {
      current.current = value
      setShown(value)
    }, duration + 100)
    return () => {
      cancelAnimationFrame(frame)
      clearTimeout(settle)
    }
  }, [value, duration])
  return shown
}

export const TimerRing = ({ timer, size = 170 }: { timer: PublicTimer; size?: number }) => {
  const left = useCountdown(timer)
  const whole = seconds(left)
  const urgent = whole <= 5 && whole > 0 && timer.endsAt !== null
  useEffect(() => {
    if (urgent) play('tick')
  }, [urgent, whole])
  const fraction = timer.durationMs ? left / timer.durationMs : 0
  return (
    <div className={`relative ${urgent ? 'animate-urgent' : ''}`} style={{ width: size, height: size }}>
      <svg viewBox="0 0 100 100" className="size-full -rotate-90">
        <circle cx="50" cy="50" r="44" fill="#0b1030" stroke="#ffffff1c" strokeWidth="9" />
        <circle
          cx="50"
          cy="50"
          r="44"
          fill="none"
          stroke={urgent || whole === 0 ? '#fb7185' : '#38bdf8'}
          strokeWidth="9"
          strokeLinecap="round"
          strokeDasharray={276.46}
          strokeDashoffset={276.46 * (1 - fraction)}
        />
      </svg>
      <span className="absolute inset-0 grid place-items-center text-6xl font-bold tabular-nums">{whole}</span>
    </div>
  )
}

export const PlayerChip = ({ player, locked, active }: { player: PublicPlayer; locked: boolean; active: boolean }) => {
  const score = useCountUp(player.score)
  const previous = useRef(player.score)
  const [change, setChange] = useState<{ delta: number; id: number } | null>(null)
  useEffect(() => {
    const delta = player.score - previous.current
    previous.current = player.score
    if (delta) setChange({ delta, id: Date.now() })
  }, [player.score])
  return (
    <div
      className={`relative min-w-0 flex-1 rounded-2xl border-2 px-3 py-3 text-center transition-all duration-300 ${
        locked ? 'border-emerald-300 bg-emerald-500/25' : active ? 'animate-glow border-gold bg-gold/20' : 'border-white/15 bg-black/40'
      }`}
    >
      <div className="truncate text-3xl font-bold" style={{ color: player.color }}>
        {locked && '✓ '}
        {player.name}
      </div>
      <div className="text-3xl font-bold text-gold tabular-nums">{score}</div>
      {change && (
        <div key={change.id} className={`absolute inset-x-0 -top-12 animate-float-up text-4xl font-black ${change.delta > 0 ? 'text-gold' : 'text-rose-400'}`}>
          {change.delta > 0 ? '+' : ''}
          {change.delta}
        </div>
      )}
    </div>
  )
}
