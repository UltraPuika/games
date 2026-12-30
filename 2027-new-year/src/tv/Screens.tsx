import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { GAMES } from '../shared/games.ts'
import type { PublicPlayer, PublicState } from '../shared/protocol.ts'
import { useCountUp } from './parts.tsx'

export const Lobby = ({ state }: { state: PublicState }) => {
  const [qr, setQr] = useState('')
  useEffect(() => {
    if (state.joinUrl) void QRCode.toDataURL(state.joinUrl, { margin: 1, width: 520 }).then(setQr)
  }, [state.joinUrl])
  return (
    <div className="flex h-full flex-col items-center justify-center gap-10">
      <h1 className="animate-rise bg-gradient-to-r from-electric via-royal to-gold bg-clip-text text-[140px] leading-none font-black text-transparent uppercase">
        67 Jaungada ballīte
      </h1>
      {state.joinUrl && (
        <div className="flex items-center gap-12">
          {qr && <img src={qr} alt="QR kods" className="size-[340px] rounded-3xl" />}
          <div className="text-4xl">
            <p className="text-white/60">Noskenē kodu vai atver tālrunī:</p>
            <p className="mt-3 max-w-[1100px] font-bold break-all text-electric">{state.joinUrl}</p>
          </div>
        </div>
      )}
      <div className="flex max-w-[1700px] flex-wrap justify-center gap-5">
        {state.players.map((p) => (
          <div key={p.id} className="animate-pop rounded-full border-4 px-10 py-3 text-5xl font-bold" style={{ borderColor: p.color, color: p.color }}>
            {p.name}
            {state.connectedIds.includes(p.id) && <span className="ml-3 text-emerald-300">✓</span>}
          </div>
        ))}
      </div>
    </div>
  )
}

export const Intro = ({ state }: { state: PublicState }) => {
  const game = state.games[state.gameIndex]
  const style = GAMES[game]
  return (
    <div key={game} className="flex h-full flex-col items-center justify-center gap-8 text-center">
      <p className="animate-rise text-4xl tracking-[0.4em] text-white/60 uppercase">
        {game === 'final' ? 'Fināls' : `Spēle ${state.gameIndex + 1} no ${state.games.length - 1}`}
      </p>
      <h1 className="animate-pop text-[150px] leading-none font-black uppercase" style={{ color: style.accent, textShadow: `0 0 60px ${style.accent}88` }}>
        {style.name}
      </h1>
      <p className="animate-rise text-5xl italic" style={{ animationDelay: '0.3s' }}>{style.tagline}</p>
      <ul className="mt-8 space-y-5">
        {style.rules.map((rule, i) => (
          <li key={rule} className="animate-rise rounded-2xl bg-white/10 px-12 py-4 text-4xl" style={{ animationDelay: `${0.6 + i * 0.25}s` }}>
            {rule}
          </li>
        ))}
      </ul>
    </div>
  )
}

/** Scores as last shown on the leaderboard, so the next one can animate from them. */
const lastShown = new Map<string, number>()

const Row = ({ player, position, height }: { player: PublicPlayer; position: number; height: number }) => {
  const score = useCountUp(player.score, lastShown.get(player.id) ?? 0, 1800)
  const leader = player.place === 1 && player.score > 0
  return (
    <li
      className={`absolute inset-x-0 flex items-center gap-8 rounded-3xl px-10 transition-all duration-1000 ${leader ? 'bg-gradient-to-r from-amber-500/40 to-amber-900/30' : 'bg-white/8'}`}
      style={{ top: position * height, height: height - 14 }}
    >
      <span className={`w-20 text-5xl font-black ${leader ? 'text-gold' : 'text-white/50'}`}>{player.place}.</span>
      <span className="size-10 rounded-full" style={{ background: player.color }} />
      <span className="flex-1 truncate text-6xl font-bold">{player.name}</span>
      <span className="text-6xl font-black text-gold tabular-nums">{score}</span>
    </li>
  )
}

export const Leaderboard = ({ state }: { state: PublicState }) => {
  const [settled, setSettled] = useState(false)
  useEffect(() => {
    const id = setTimeout(() => {
      setSettled(true)
      for (const p of state.players) lastShown.set(p.id, p.score)
    }, 900)
    return () => clearTimeout(id)
  }, [state.players])
  // Start in the previous order and slide into the new one.
  const before = [...state.players].sort((a, b) => (lastShown.get(b.id) ?? 0) - (lastShown.get(a.id) ?? 0))
  const order = settled ? state.players : before
  const height = Math.min(120, 800 / Math.max(1, state.players.length))
  return (
    <div className="flex h-full flex-col items-center justify-center gap-10">
      <h1 className="animate-pop text-8xl font-black text-gold uppercase">Kopvērtējums</h1>
      <ol className="relative w-[1300px]" style={{ height: height * state.players.length }}>
        {[...state.players]
          .sort((a, b) => a.id.localeCompare(b.id))
          .map((p) => (
            <Row key={p.id} player={p} position={order.findIndex((o) => o.id === p.id)} height={height} />
          ))}
      </ol>
    </div>
  )
}

const CONFETTI = Array.from({ length: 120 }, (_, i) => ({
  left: (i * 137.5) % 100,
  delay: (i % 40) / 8,
  duration: 4 + (i % 7) * 0.6,
  color: ['#fbbf24', '#a78bfa', '#38bdf8', '#f472b6', '#34d399'][i % 5],
}))

export const Winner = ({ state }: { state: PublicState }) => {
  const winners = state.players.filter((p) => p.place === 1)
  return (
    <div className="relative flex h-full flex-col items-center justify-center gap-8 overflow-hidden text-center">
      {CONFETTI.map((c, i) => (
        <span
          key={i}
          className="absolute top-0 h-6 w-3 animate-fall"
          style={{ left: `${c.left}%`, background: c.color, animationDelay: `${c.delay}s`, animationDuration: `${c.duration}s`, opacity: 0.85 }}
        />
      ))}
      <p className="animate-rise text-6xl tracking-[0.3em] uppercase">{winners.length > 1 ? 'Uzvarētāji' : 'Uzvarētājs'}</p>
      <div className="text-[130px]">🏆</div>
      <h1 className="animate-pop text-[170px] leading-tight font-black text-gold drop-shadow-[0_0_60px_#fbbf24aa]" style={{ animationDelay: '0.8s' }}>
        {winners.map((w) => w.name).join(' & ')}
      </h1>
      <p className="animate-rise text-7xl font-bold" style={{ animationDelay: '1.4s' }}>{winners[0]?.score} punkti</p>
      <ol className="mt-6 flex max-w-[1700px] flex-wrap justify-center gap-4">
        {state.players.filter((p) => p.place > 1).map((p, i) => (
          <li key={p.id} className="animate-rise rounded-2xl bg-white/10 px-8 py-3 text-4xl" style={{ animationDelay: `${2 + i * 0.2}s` }}>
            {p.place}. <b style={{ color: p.color }}>{p.name}</b> — {p.score}
          </li>
        ))}
      </ol>
    </div>
  )
}
