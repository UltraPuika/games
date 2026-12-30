import { useState } from 'react'
import { MYSTERY_POINTS } from '../domain/scoring.ts'
import { gamesOf } from '../domain/session.ts'
import { QUAL_GAMES, type GameId, type Pack } from '../domain/types.ts'
import { GameImage } from '../shared/GameImage.tsx'
import { DIFFICULTY, GAMES, directionText } from '../shared/games.ts'
import { QuestionDetails } from './QuestionDetails.tsx'
import { useHost } from './store.ts'

const Question = ({ pack, game, index, current }: { pack: Pack; game: GameId; index: number; current: boolean }) => {
  const token = useHost((s) => s.token)
  // Contents (and pictures) load only once the question is opened.
  const [open, setOpen] = useState(false)
  return (
    <li className={`rounded-xl border ${current ? 'border-electric' : 'border-white/10'} bg-black/20`}>
      <details onToggle={(e) => setOpen(e.currentTarget.open)}>
        <summary className="cursor-pointer p-3">
          <b className="mr-1" style={{ color: GAMES[game].accent }}>{index + 1}.</b> {pack[game][index].prompt}
          {game === 'mystery' && <span className="text-white/50"> — {pack.mystery[index].answers[0]}</span>}
          {current && <span className="ml-2 rounded-full bg-electric px-2 text-xs font-bold text-night">tagad</span>}
        </summary>
        {open && (
          <div className="space-y-2 px-3 pb-3">
            {game === 'rank' && (
              <p className="text-sm text-white/60">
                TOP 5 · {directionText(pack.rank[index].direction)} · {pack.rank[index].metric}
              </p>
            )}
            {game === 'final' && (
              <p className="text-sm text-white/60">
                {pack.final[index].category} · {DIFFICULTY[pack.final[index].difficulty]}
              </p>
            )}
            {game === 'mystery' && (
              <div className="grid grid-cols-2 gap-2">
                {MYSTERY_POINTS.map((points, stage) => (
                  <figure key={stage}>
                    <GameImage src={`/api/host/image?index=${index}&stage=${stage + 1}&token=${token}`} alt={`${stage + 1}. posms`} className="w-full rounded-lg" />
                    <figcaption className="text-center text-xs text-white/50">{stage + 1}. posms · {points} p.</figcaption>
                  </figure>
                ))}
              </div>
            )}
            <QuestionDetails pack={pack} game={game} index={index} />
          </div>
        )}
      </details>
    </li>
  )
}

export const QuestionBrowser = ({ pack }: { pack: Pack }) => {
  const session = useHost((s) => s.session)
  const playing = session.round
  const [game, setGame] = useState<GameId>(playing?.game ?? gamesOf(session)[session.gameIndex])
  return (
    <section className="card space-y-3">
      <div className="flex flex-wrap gap-2">
        {([...QUAL_GAMES, 'final'] as GameId[]).map((id) => (
          <button
            key={id}
            className="btn"
            style={game === id ? { background: GAMES[id].accent, color: '#070a1c' } : undefined}
            onClick={() => setGame(id)}
          >
            {GAMES[id].name} ({pack[id].length})
          </button>
        ))}
      </div>
      <ol className="space-y-2">
        {pack[game].map((q, index) => (
          <Question key={`${game}:${q.id}`} pack={pack} game={game} index={index} current={playing?.game === game && playing.index === index} />
        ))}
      </ol>
    </section>
  )
}
