import { MAX_STAGE } from '../domain/scoring.ts'
import { questionCount, turnPlayerId } from '../domain/session.ts'
import type { Action } from '../domain/session.ts'
import type { Pack, Round } from '../domain/types.ts'
import { DIFFICULTY, GAMES, directionText } from '../shared/games.ts'
import { roundItems } from '../shared/publicState.ts'
import { QuestionDetails } from './QuestionDetails.tsx'
import { useHost } from './store.ts'

const PHASES = { ready: 'Gatavs', open: 'Notiek atbildes', closed: 'Atbildes slēgtas', revealed: 'Atbilde atklāta' }

export const RoundPanel = ({ pack, round }: { pack: Pack; round: Round }) => {
  const { session, dispatch } = useHost()
  const run = (action: Action) => () => void dispatch(action)

  return (
    <section className="card space-y-3">
      <h2 className="text-lg font-bold" style={{ color: GAMES[round.game].accent }}>
        {GAMES[round.game].name} · {round.index + 1}/{questionCount(pack, round.game)}
        <span className="ml-2 rounded-full bg-white/10 px-3 py-1 text-xs text-white">
          {round.scored ? 'Punkti piešķirti' : PHASES[round.phase]}
        </span>
        {round.game === 'mystery' && <span className="ml-2 text-sm text-white/60">{round.stage}. posms</span>}
        {round.game === 'final' && <span className="ml-2 text-sm text-white/60">{DIFFICULTY[pack.final[round.index].difficulty]}</span>}
      </h2>
      <p className="text-xl font-semibold">{pack[round.game][round.index].prompt}</p>
      {round.game === 'rank' && (
        <p className="text-sm">
          <span className="text-white/60">TOP 5, {directionText(pack.rank[round.index].direction)}: </span>
          {roundItems(pack, round).map((i) => `${i.letter}) ${i.label}`).join('   ')}
        </p>
      )}
      <QuestionDetails
        key={round.key}
        pack={pack}
        game={round.game}
        index={round.index}
        letterOf={round.game === 'rank' ? (id) => roundItems(pack, round).find((i) => i.id === id)?.letter : undefined}
      />
      <div className="flex flex-wrap items-center gap-2">
        {round.phase === 'open' && round.game === 'mystery' && round.stage < MAX_STAGE && (
          <button className="btn" onClick={run({ type: 'closeRound' })}>Slēgt atbildes</button>
        )}
        {turnPlayerId(session, round) && <button className="btn" onClick={run({ type: 'nextTurn' })}>Izlaist gājienu</button>}
        {round.phase === 'closed' && <button className="btn" onClick={run({ type: 'reopenRound' })}>Atvērt vēlreiz</button>}
        {round.phase === 'revealed' && !round.scored && (
          <>
            {round.game !== 'final' && <button className="btn" onClick={run({ type: 'showNextPlayer' })}>Rādīt pa vienam</button>}
            <button className="btn" onClick={run({ type: 'showAll' })}>Rādīt visus</button>
          </>
        )}
        <button className="btn-danger" onClick={() => confirm('Sākt šo jautājumu no jauna?') && void dispatch({ type: 'restartQuestion' })}>
          ↺ No jauna
        </button>
        <button className="btn-danger" onClick={() => confirm('Izlaist šo jautājumu?') && void dispatch({ type: 'skipQuestion' })}>
          ⏭ Izlaist
        </button>
      </div>
    </section>
  )
}
