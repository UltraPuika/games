import { useState } from 'react'
import { matchPointless, parseNumber } from '../domain/matching.ts'
import { RANK_TOP, isRightGuess, mysteryGuesses, scoreSubmission } from '../domain/scoring.ts'
import { hasAnswered, turnPlayerId, wagerLimit } from '../domain/session.ts'
import type { Pack, Player, Round, Submission, Verdict } from '../domain/types.ts'
import { formatNumber, roundItems } from '../shared/publicState.ts'
import { useHost } from './store.ts'

interface CardProps {
  player: Player
  round: Round
  pack: Pack
}

const lettersOf = (pack: Pack, round: Round, order: string[] | undefined) =>
  (order ?? []).map((id) => roundItems(pack, round).find((i) => i.id === id)?.letter).join('')

const EditForm = ({ player, round, pack, done }: CardProps & { done: () => void }) => {
  const { session, dispatch } = useHost()
  const submission: Submission | undefined = round.submissions[player.id]
  const { game } = round
  const guessAt = (stage: number) => mysteryGuesses(submission).find((g) => g.stage === stage)?.text ?? ''
  const [text, setText] = useState(
    game === 'rank' ? lettersOf(pack, round, submission?.order) : game === 'mystery' ? guessAt(round.stage) : (submission?.text ?? ''),
  )
  const [wager, setWager] = useState(submission?.wager?.toString() ?? '')
  const [stage, setStage] = useState(round.stage)
  const [error, setError] = useState('')
  const limit = game === 'final' ? wagerLimit(session, pack, round, player.id) : 0

  const save = () => {
    let order: string[] | undefined
    if (game === 'rank') {
      const items = roundItems(pack, round)
      const letters = [...text.toUpperCase()].filter((c) => items.some((i) => i.letter === c))
      if (letters.length !== RANK_TOP || new Set(letters).size !== RANK_TOP) return setError(`Ieraksti ${RANK_TOP} dažādus burtus.`)
      order = letters.map((letter) => items.find((i) => i.letter === letter)!.id)
    }
    const amount = wager.trim() ? Number(wager) : 0
    if (game === 'final' && (!Number.isInteger(amount) || amount < 0 || amount > limit)) return setError(`Likme: 0–${limit}`)
    void dispatch({
      type: 'submit',
      source: 'host',
      playerId: player.id,
      roundKey: round.key,
      text: game === 'rank' ? '' : text,
      order,
      wager: amount || undefined,
      stage: game === 'mystery' ? stage : undefined,
    })
    done()
  }

  return (
    <form
      noValidate
      className="mt-2 flex flex-wrap items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault()
        save()
      }}
    >
      <input
        className="field w-0 min-w-40 flex-1"
        value={text}
        autoFocus
        onChange={(e) => setText(e.target.value)}
        placeholder={game === 'rank' ? 'Burti, piem. CABDE' : 'Atbilde'}
        aria-label={`${player.name} atbilde`}
      />
      {game === 'final' && (
        <input
          className="field w-28"
          inputMode="numeric"
          value={wager}
          onChange={(e) => setWager(e.target.value)}
          placeholder={`Likme ≤ ${limit}`}
          aria-label={`${player.name} likme`}
          disabled={limit === 0}
        />
      )}
      {game === 'mystery' && (
        <select
          className="field"
          value={stage}
          onChange={(e) => {
            setStage(Number(e.target.value))
            setText(guessAt(Number(e.target.value)))
          }}
          aria-label="Posms"
        >
          {Array.from({ length: round.stage }, (_, i) => <option key={i} value={i + 1}>{i + 1}. posms</option>)}
        </select>
      )}
      <button className="btn !bg-royal">Saglabāt</button>
      {game === 'estimation' && text && (
        <span className="text-xs text-white/50">{parseNumber(text) === null ? 'Nav skaitlis' : `= ${formatNumber(parseNumber(text)!)}`}</span>
      )}
      {error && <span className="w-full text-sm text-rose-300">{error}</span>}
    </form>
  )
}

const Card = ({ player, round, pack }: CardProps) => {
  const { session, connectedIds, dispatch } = useHost()
  const [editing, setEditing] = useState(false)
  const submission: Submission | undefined = round.submissions[player.id]
  const { game, index, phase } = round

  const result = scoreSubmission(pack, game, index, submission, { phase: 'open' })
  const counts = submission && (submission.locked || phase === 'open' || !!submission.earlier?.length)
  const locked = hasAnswered(round, player.id)
  const setVerdict = (verdict: Verdict | undefined, stage?: number) => void dispatch({ type: 'verdict', playerId: player.id, verdict, stage })
  const match = game === 'pointless' && submission?.text ? matchPointless(pack.pointless[index].entries, submission.text) : null
  const isTurn = turnPlayerId(session, round) === player.id
  const answer =
    game === 'rank'
      ? lettersOf(pack, round, submission?.order).split('').join(' ')
      : submission?.text || (submission ? '(tukša atbilde)' : '')

  return (
    <li className={`rounded-xl border p-3 ${isTurn ? 'border-royal bg-royal/20' : 'border-white/10 bg-black/20'}`}>
      <div className="flex items-center gap-2">
        <span className="size-3 shrink-0 rounded-full" style={{ background: player.color }} />
        <b className="truncate">{player.name}</b>
        <span className="text-xs text-white/50">
          {locked ? '🔒' : isTurn ? '🎤 gājiens' : connectedIds.includes(player.id) ? 'gaida…' : 'nav tālruņa'}
        </span>
        <b className={`ml-auto text-lg ${result.points > 0 ? 'text-gold' : result.points < 0 ? 'text-rose-300' : 'text-white/40'}`}>
          {counts ? `${result.points > 0 ? '+' : ''}${result.points}` : '—'}
        </b>
      </div>
      {game === 'mystery' &&
        mysteryGuesses(submission).map((g) => {
          const right = isRightGuess(pack.mystery[index].answers, g)
          return (
            <div key={g.stage} className="mt-1 flex items-center gap-2">
              <span className="text-xs text-white/50">{g.stage}. posms</span>
              <span className="flex-1 text-lg break-all">{g.text || '(tukša)'}</span>
              <button className={`btn ${right ? '!bg-emerald-600' : ''}`} onClick={() => setVerdict({ accept: true }, g.stage)}>✓</button>
              <button className={`btn ${right ? '' : '!bg-rose-700'}`} onClick={() => setVerdict({ accept: false }, g.stage)}>✗</button>
              {g.verdict && <button className="btn" onClick={() => setVerdict(undefined, g.stage)}>Auto</button>}
            </div>
          )
        })}
      {game !== 'mystery' && answer && (
        <div className="mt-1 flex flex-wrap items-baseline gap-x-2">
          <span className="text-lg break-all">{answer}</span>
          <span className="text-xs text-white/50">{result.note}</span>
        </div>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {counts && game === 'pointless' && (
          <>
            {match && !match.entry && !submission.verdict &&
              match.suggestions.map((s) => (
                <button key={s.rank} className="btn !border-amber-300/60" onClick={() => setVerdict({ accept: true, rank: s.rank })}>
                  {s.rank}. {s.name}?
                </button>
              ))}
            <select
              className="field w-40 text-sm"
              aria-label={`${player.name} vērtējums`}
              value={submission.verdict ? (submission.verdict.accept ? String(submission.verdict.rank) : 'no') : ''}
              onChange={(e) => {
                const value = e.target.value
                setVerdict(value === '' ? undefined : value === 'no' ? { accept: false } : { accept: true, rank: Number(value) })
              }}
            >
              <option value="">Automātiski</option>
              <option value="no">Noraidīt</option>
              {pack.pointless[index].entries.map((e, i) => <option key={i} value={e.rank}>Pieņemt: {e.rank}. {e.name}</option>)}
            </select>
          </>
        )}
        {counts && game === 'final' && (
          <>
            <button className={`btn ${result.correct ? '!bg-emerald-600' : ''}`} onClick={() => setVerdict({ accept: true })}>✓</button>
            <button className={`btn ${result.correct ? '' : '!bg-rose-700'}`} onClick={() => setVerdict({ accept: false })}>✗</button>
            {submission.verdict && <button className="btn" onClick={() => setVerdict(undefined)}>Auto</button>}
          </>
        )}
        {counts && game === 'estimation' && (
          <button className={`btn ${submission.verdict ? '!bg-rose-700' : ''}`} onClick={() => setVerdict(submission.verdict ? undefined : { accept: false })}>
            {submission.verdict ? 'Noraidīta' : 'Noraidīt'}
          </button>
        )}
        {phase !== 'ready' && (
          <button className="btn ml-auto" aria-label={`Ievadīt ${player.name} atbildi`} onClick={() => setEditing(!editing)}>
            ✎
          </button>
        )}
        {locked && phase !== 'revealed' && (
          <button className="btn" onClick={() => void dispatch({ type: 'unlock', playerId: player.id })}>Atbloķēt</button>
        )}
      </div>
      {game === 'final' && (
        <div className="mt-1 text-xs text-white/50">
          Bilance {round.balances[player.id] ?? 0}, limits {wagerLimit(session, pack, round, player.id)}
        </div>
      )}
      {editing && <EditForm player={player} round={round} pack={pack} done={() => setEditing(false)} />}
    </li>
  )
}

export const Submissions = ({ round, pack }: { round: Round; pack: Pack }) => {
  const players = useHost((s) => s.session.players)
  return (
    <section className="card">
      <h2 className="mb-2 text-lg font-bold">
        Atbildes {players.filter((p) => hasAnswered(round, p.id)).length}/{players.length}
      </h2>
      <ul className="grid gap-2 sm:grid-cols-2">
        {players.map((player) => <Card key={`${round.key}:${player.id}`} player={player} round={round} pack={pack} />)}
      </ul>
    </section>
  )
}
