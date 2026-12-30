import { MYSTERY_POINTS, RANK_TOP } from '../domain/scoring.ts'
import { GameImage } from '../shared/GameImage.tsx'
import { DIFFICULTY, GAMES, directionText } from '../shared/games.ts'
import type { PublicPlayer, PublicResult, PublicRound, PublicState } from '../shared/protocol.ts'
import { PlayerChip, TimerRing, useCountUp } from './parts.tsx'

interface BodyProps {
  round: PublicRound
  players: PublicPlayer[]
}

const long = (text: string) => (text.length > 90 ? 'text-5xl' : text.length > 55 ? 'text-6xl' : 'text-7xl')

const Prompt = ({ children }: { children: string }) => (
  <h2 key={children} className={`animate-rise px-10 text-center font-bold text-balance ${long(children)}`}>{children}</h2>
)

const Points = ({ value }: { value: number }) => {
  const shown = useCountUp(value, 0, 1200)
  return <>{value > 0 ? `+${shown}` : shown}</>
}

/** One card per player; hidden results stay face down for suspense. */
const Results = ({ round, players, columns = Math.max(4, players.length) }: BodyProps & { columns?: number }) => {
  const byId = new Map(round.results.map((r) => [r.playerId, r]))
  // Rank It! answers are shown as item letters: five full names do not fit on a card.
  const answerText = (answer: string) =>
    round.items ? answer.split(' → ').map((label) => round.items!.find((i) => i.label === label)?.letter ?? label).join(' ') : answer
  return (
    <div className="grid w-full gap-4" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
      {[...players]
        .sort((a, b) => a.name.localeCompare(b.name, 'lv'))
        .map((player) => {
          const result: PublicResult | undefined = byId.get(player.id)
          return result ? (
            <div
              key={`${player.id}-shown`}
              className={`animate-flip rounded-2xl border-2 p-3 text-center ${result.correct ? 'border-emerald-300/70 bg-emerald-900/50' : 'border-rose-300/50 bg-rose-950/50'}`}
            >
              <div className="truncate text-3xl font-bold" style={{ color: player.color }}>{player.name}</div>
              <div className="line-clamp-2 min-h-[2.4em] text-2xl break-words">
                {answerText(result.answer) || <span className="text-white/40">nav atbildes</span>}
              </div>
              <div className={`text-5xl font-black ${result.points > 0 ? 'text-gold' : 'text-rose-300'}`}>
                <Points value={result.points} />
              </div>
              <div className="truncate text-xl text-white/70">{result.note}</div>
            </div>
          ) : (
            <div key={player.id} className="grid min-w-0 grid-cols-1 place-content-center rounded-2xl border-2 border-white/15 bg-black/50 p-3 text-center">
              <div className="truncate text-3xl font-bold" style={{ color: player.color }}>{player.name}</div>
              <div className="text-6xl font-black text-white/30">?</div>
            </div>
          )
        })}
    </div>
  )
}

const Pointless = ({ round, players }: BodyProps) => {
  const { reveal } = round
  if (!reveal) {
    return (
      <>
        <Prompt>{round.prompt}</Prompt>
        <p className="text-4xl text-violet-200">{round.metric}</p>
        <div className="flex items-end gap-2" aria-hidden>
          {Array.from({ length: 25 }, (_, i) => (
            <span key={i} className="w-6 rounded-t-lg bg-gradient-to-t from-violet-900 to-violet-300" style={{ height: 20 + i * 7 }} />
          ))}
        </div>
        <p className="text-3xl text-white/60">1. vieta = 1 punkts … 100. vieta = 100 punkti</p>
      </>
    )
  }
  return (
    <>
      <h2 className="text-center text-4xl font-bold">{round.prompt}</h2>
      <div className="flex w-full items-stretch gap-8">
        <div className="w-[560px] shrink-0 rounded-3xl bg-violet-950/70 p-5">
          <div className="mb-2 text-3xl font-bold text-violet-300">Saraksta augšgals</div>
          {reveal.ranking!.map((r, i) => (
            <div key={r.id} className="flex animate-rise justify-between gap-3 border-t border-white/10 py-1 text-2xl" style={{ animationDelay: `${i * 0.12}s` }}>
              <span className="truncate">{r.label}</span>
              <span className="shrink-0 text-white/60">{r.value}</span>
            </div>
          ))}
          <div className="mt-3 rounded-xl bg-gold/15 p-3 text-3xl font-bold text-gold">{reveal.answer}</div>
        </div>
        <div className="flex min-w-0 flex-1 items-center">
          <Results round={round} players={players} columns={4} />
        </div>
      </div>
      <p className="text-2xl text-white/50">Avots: {reveal.source} · {reveal.explanation}</p>
    </>
  )
}

const Estimation = ({ round, players }: BodyProps) => (
  <>
    <Prompt>{round.prompt}</Prompt>
    {round.reveal ? (
      <>
        <div className="animate-pop text-[150px] leading-none font-black text-sky-300 drop-shadow-[0_0_40px_#38bdf880]">{round.reveal.answer}</div>
        <p className="max-w-[1500px] text-center text-3xl text-white/70">{round.reveal.explanation}</p>
        <p className="text-2xl text-sky-200/70">{round.reveal.scale}</p>
        <Results round={round} players={players} />
      </>
    ) : (
      <>
        <div className="rounded-[50px] border-4 border-sky-400/60 bg-sky-950/60 px-24 py-10 text-center shadow-[0_0_80px_#38bdf855]">
          <div className="text-8xl font-black tracking-widest text-sky-300">≈ ?</div>
          <div className="mt-4 text-5xl">Mērvienība: <b>{round.unit}</b></div>
        </div>
      </>
    )}
  </>
)

const Rank = ({ round, players }: BodyProps) => (
  <>
    <h2 className="px-10 text-center text-5xl font-bold text-balance">{round.prompt}</h2>
    <div className="rounded-full bg-emerald-400 px-10 py-2 text-4xl font-black text-emerald-950">
      TOP {RANK_TOP} · {directionText(round.direction!)}
    </div>
    {round.reveal ? (
      <>
        <ol className="grid w-full grid-cols-7 gap-3">
          {round.reveal.ranking!.map((r, i) => (
            <li
              key={r.id}
              className={`flex animate-rise flex-col items-center rounded-2xl border-2 p-3 text-center ${i < RANK_TOP ? 'border-emerald-400/70 bg-emerald-900/60' : 'border-white/10 bg-white/5 opacity-50'}`}
              style={{ animationDelay: `${i * 0.3}s` }}
            >
              <span className="text-5xl font-black text-gold">{i < RANK_TOP ? `${i + 1}.` : '—'}</span>
              <span className="text-2xl text-emerald-300">{round.items!.find((item) => item.id === r.id)!.letter}</span>
              <span className="min-h-[2.4em] text-3xl font-bold text-balance">{r.label}</span>
              <span className="text-2xl tabular-nums">{r.value}</span>
            </li>
          ))}
        </ol>
        <p className="max-w-[1500px] text-center text-2xl text-white/60">{round.reveal.explanation}</p>
        {round.results.length > 0 && <Results round={round} players={players} />}
      </>
    ) : (
      <>
        <p className="text-4xl text-emerald-200">{round.metric}</p>
        <div className="grid w-full grid-cols-7 gap-4">
          {round.items!.map((item, i) => (
            <div key={`${round.key}-${item.id}`} className="animate-pop rounded-3xl border-4 border-emerald-400/60 bg-emerald-950/70 p-4 text-center" style={{ animationDelay: `${i * 0.1}s` }}>
              <div className="text-6xl font-black text-emerald-300">{item.letter}</div>
              <div className="mt-4 min-h-[3.6em] text-3xl font-bold text-balance">{item.label}</div>
            </div>
          ))}
        </div>
      </>
    )}
  </>
)

const Mystery = ({ round, players }: BodyProps) => {
  const { reveal } = round
  if (reveal) {
    return (
      <>
        <div className="flex items-center gap-10">
          <GameImage src={reveal.image} alt={reveal.answer} className="max-h-[400px] max-w-[900px] animate-pop rounded-3xl border-4 border-pink-400/70" />
          <div className="max-w-[720px]">
            <div className="animate-rise text-7xl font-black text-pink-300">{reveal.answer}</div>
            <p className="mt-4 text-3xl text-white/80">{reveal.explanation}</p>
            <p className="mt-4 text-xl text-white/40">Foto: {reveal.credit}</p>
          </div>
        </div>
        <Results round={round} players={players} />
      </>
    )
  }
  return (
    <>
      <h2 className="text-5xl font-bold">{round.prompt}</h2>
      <div className="flex items-center gap-10">
        <div className="rounded-[36px] border-4 border-pink-400/60 p-2 shadow-[0_0_90px_#f472b655]">
          {round.image ? (
            <GameImage key={round.image} src={round.image} alt="" className="h-[619px] w-[1100px] rounded-3xl bg-black object-cover" />
          ) : (
            <div className="grid h-[619px] w-[1100px] place-items-center rounded-3xl bg-gradient-to-br from-pink-950 to-violet-950 text-[260px] font-black text-pink-300/60">?</div>
          )}
        </div>
        <ol className="space-y-3">
          {MYSTERY_POINTS.map((points, i) => (
            <li
              key={points}
              className={`w-72 rounded-2xl px-6 py-2 text-center transition-all duration-300 ${
                round.stage === i + 1 ? 'scale-110 bg-pink-500 text-white' : round.stage! > i + 1 ? 'bg-white/5 text-white/25 line-through' : 'bg-white/10 text-white/60'
              }`}
            >
              <span className="text-2xl">{i + 1}. posms</span>
              <div className="text-5xl font-black">{points}</div>
            </li>
          ))}
        </ol>
      </div>
    </>
  )
}

const Final = ({ round, players }: BodyProps) => (
  <>
    <div className="flex items-center gap-4 text-3xl">
      <span className="rounded-full bg-white/10 px-6 py-2">{round.category}</span>
      <span className="rounded-full bg-red-900/70 px-6 py-2">
        {'★'.repeat(round.difficulty!)} {DIFFICULTY[round.difficulty!]}
      </span>
      <span className="rounded-full bg-gold px-6 py-2 font-black text-amber-950">Likme līdz {round.maxPercent}% no bilances</span>
    </div>
    <Prompt>{round.prompt}</Prompt>
    {round.reveal ? (
      <>
        <div className="animate-pop text-center text-8xl font-black text-gold drop-shadow-[0_0_40px_#fbbf2480]">{round.reveal.answer}</div>
        <p className="max-w-[1500px] text-center text-3xl text-white/70">{round.reveal.explanation}</p>
        <Results round={round} players={players} />
      </>
    ) : (
      <div className="rounded-3xl border-4 border-gold/50 bg-black/50 px-20 py-10 text-center text-5xl">
        🤫 Atbildes un likmes ir <b className="text-gold">slepenas</b>
      </div>
    )}
  </>
)

const BODIES = { pointless: Pointless, estimation: Estimation, rank: Rank, mystery: Mystery, final: Final }

export const RoundScreen = ({ state }: { state: PublicState }) => {
  const round = state.round!
  const Body = BODIES[round.game]
  const style = GAMES[round.game]
  // Seat order stays fixed while the scores change.
  const players = [...state.players].sort((a, b) => a.name.localeCompare(b.name, 'lv'))
  const turn = state.players.find((p) => p.id === round.turnPlayerId)
  return (
    <div className="flex h-full flex-col px-14 py-8">
      <header className="flex h-[170px] shrink-0 items-center justify-between">
        <div className="w-[560px]">
          <div className="text-5xl font-black uppercase" style={{ color: style.accent }}>{style.name}</div>
          <div className="text-3xl text-white/60">Jautājums {round.number} no {round.count}</div>
        </div>
        <div className="text-center text-4xl font-bold">
          {round.phase === 'ready' && <span className="animate-glow text-white/80">Gatavojieties!</span>}
          {round.phase === 'closed' && <span className="text-gold">Atbildes slēgtas</span>}
          {round.phase === 'open' && turn && (
            <span>Gājiens: <b style={{ color: turn.color }}>{turn.name}</b></span>
          )}
        </div>
        <div className="flex w-[560px] justify-end">
          {round.phase === 'open' && round.timer && <TimerRing timer={round.timer} />}
        </div>
      </header>
      <main className="flex min-h-0 flex-1 flex-col items-center justify-center gap-7">
        <Body round={round} players={players} />
      </main>
      <footer className="mt-4 flex shrink-0 gap-4">
        {players.map((player) => (
          <PlayerChip
            key={player.id}
            player={player}
            locked={round.phase !== 'revealed' && round.lockedIds.includes(player.id)}
            active={round.turnPlayerId === player.id}
          />
        ))}
      </footer>
    </div>
  )
}
