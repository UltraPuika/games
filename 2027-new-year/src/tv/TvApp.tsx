import { Suspense, lazy, useEffect, useRef, useState } from 'react'
import { GAMES } from '../shared/games.ts'
import type { PublicState } from '../shared/protocol.ts'
import { localTimer, useServerSocket } from '../shared/useServerSocket.ts'
import { RoundScreen } from './RoundScreen.tsx'
import { Intro, Leaderboard, Lobby, Winner } from './Screens.tsx'
import { play, setSound, unlockSound } from './sounds.ts'

// Checked here rather than through `isWeb`, so that the local build leaves this code out.
const TvExtras = import.meta.env.MODE === 'pages' ? lazy(() => import('../web/TvExtras.tsx')) : null

const WIDTH = 1920
const HEIGHT = 1080

const usePublicState = () => {
  const [state, setState] = useState<PublicState | null>(null)
  const online = useServerSocket('/ws/tv', {
    state: (next: PublicState) => setState({ ...next, round: localTimer(next.round) }),
  })
  return { state, online }
}

const useCues = (state: PublicState | null) => {
  const previous = useRef<PublicState | null>(null)
  useEffect(() => {
    const before = previous.current
    previous.current = state
    if (!state) return
    setSound(state.muted, state.volume)
    if (!before) return
    const round = state.round
    const last = before.round?.key === round?.key ? before.round : null
    if (state.step !== before.step) {
      if (state.step === 'intro') play('intro')
      if (state.step === 'winner') play('fanfare')
      if (state.step === 'leaderboard') play('reveal')
    }
    if (!round || !last) return
    if (round.phase !== last.phase) {
      if (round.phase === 'open') play('start')
      if (round.phase === 'closed') play('timeup')
      if (round.phase === 'revealed') play('reveal')
    } else if (round.stage !== last.stage) play('stage')
    else if (round.lockedIds.length > last.lockedIds.length) play('lock')
    else if (round.results.length > last.results.length) {
      const fresh = round.results.filter((r) => !last.results.some((l) => l.playerId === r.playerId))
      play(fresh.some((r) => r.correct) ? 'good' : 'bad')
    }
  }, [state])
}

const useScale = () => {
  const measure = () => Math.min(window.innerWidth / WIDTH, window.innerHeight / HEIGHT)
  const [scale, setScale] = useState(measure)
  useEffect(() => {
    const onResize = () => setScale(measure())
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])
  return scale
}

const TvApp = () => {
  const { state, online } = usePublicState()
  const scale = useScale()
  const [started, setStarted] = useState(false)
  useCues(state)

  const start = () => {
    unlockSound()
    setStarted(true)
    void document.documentElement.requestFullscreen().catch(() => {})
  }

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== 'f') return
      if (document.fullscreenElement) void document.exitFullscreen()
      else start()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const game = state && state.step !== 'lobby' && state.step !== 'winner' && !state.showLeaderboard ? state.games[state.gameIndex] : null
  const glow = state?.step === 'winner' ? '#92400e' : game ? GAMES[game].deep : '#312e81'

  return (
    <div className="fixed inset-0 overflow-hidden bg-black select-none" onClick={start}>
      <div
        className="absolute top-1/2 left-1/2 overflow-hidden"
        style={{
          width: WIDTH,
          height: HEIGHT,
          transform: `translate(-50%, -50%) scale(${scale})`,
          background: `radial-gradient(ellipse at 50% 0%, ${glow} 0%, #0b1030 55%, #050716 100%)`,
          transition: 'background 0.6s',
        }}
      >
        {!state ? (
          <div className="grid h-full place-items-center text-6xl text-white/60">Savienojas ar spēli…</div>
        ) : state.step === 'winner' ? (
          <Winner state={state} />
        ) : state.showLeaderboard || state.step === 'leaderboard' ? (
          <Leaderboard state={state} />
        ) : state.step === 'lobby' ? (
          <Lobby state={state} />
        ) : state.step === 'intro' ? (
          <Intro state={state} />
        ) : state.round ? (
          <RoundScreen state={state} />
        ) : null}
      </div>
      {state && !online && <div className="absolute top-4 right-4 rounded-lg bg-rose-900 px-4 py-2">Savienojums ar serveri pārtrūcis…</div>}
      {!started && (
        <button className="btn absolute right-4 bottom-4 !text-base">Noklikšķini: pilnekrāns un skaņa (F)</button>
      )}
      {TvExtras && (
        <Suspense>
          <TvExtras compact={!!state && state.step !== 'lobby'} />
        </Suspense>
      )}
    </div>
  )
}

export default TvApp
