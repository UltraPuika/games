/** Host-only: projects private state onto the public shapes, field by field. Runs on the server. */
import { MYSTERY_POINTS, correctOrder, mysteryGuesses, scoreSubmission, wagerPercent } from '../domain/scoring.ts'
import { currentGame, gamesOf, hasAnswered, isTurnMode, questionCount, standings, turnPlayerId, wagerLimit } from '../domain/session.ts'
import type { Pack, Round, Session, Timer } from '../domain/types.ts'
import type { Choice, PlayerView, PublicPlayer, PublicResult, PublicReveal, PublicRound, PublicState, PublicTimer } from './protocol.ts'

export const LETTERS = 'ABCDEFG'

export const formatNumber = (value: number): string => value.toLocaleString('lv-LV', { maximumFractionDigits: 3 })

export const formatValue = (value: number, unit: string): string => {
  // Years are not grouped with thousands separators.
  const text = unit.toLowerCase().endsWith('gads') ? String(value) : formatNumber(value)
  return unit ? `${text} ${unit}` : text
}

/** The server renders the current crop, so the original never reaches a phone early. */
export const imageUrl = (round: Round, stage: number | 'full'): string =>
  `/api/image?round=${encodeURIComponent(round.key)}&v=${stage}`

export const estimationScale = (answer: number, tolerance: number, unit: string): string => {
  if (unit === 'gads') {
    return `Precīzi = 100 p. · katrs gads garām ≈ −${formatNumber(1 / tolerance)} p. · vairāk nekā ${formatNumber(tolerance * 100)} gadi = 0 p.`
  }
  const percent = (error: number) => `${formatNumber(Math.round((error / answer) * 1000) / 10)}%`
  return `Kļūda līdz ${percent(tolerance)} = 100 p. · virs ${percent(tolerance * 100)} = 0 p.`
}

const publicTimer = (timer: Timer | null): PublicTimer | null =>
  timer && { endsAt: timer.endsAt, remainingMs: timer.remainingMs, durationMs: timer.durationMs }

export const roundItems = (pack: Pack, round: Round): Choice[] =>
  round.itemOrder.map((id, i) => ({
    id,
    letter: LETTERS[i],
    label: pack.rank[round.index].items.find((item) => item.id === id)!.label,
  }))

const promptOf = (pack: Pack, round: Round): string => pack[round.game][round.index].prompt

export const revealOf = (pack: Pack, round: Round): PublicReveal => {
  const { index } = round
  switch (round.game) {
    case 'pointless': {
      const q = pack.pointless[index]
      const best = q.entries[q.entries.length - 1]
      return {
        answer: `${best.rank}. vieta: ${best.name}`,
        explanation: `${q.metric} (${q.datasetDate})`,
        source: q.sourceName,
        sourceUrl: q.sourceUrl,
        ranking: q.entries.slice(0, 5).map((e) => ({ id: String(e.rank), label: `${e.rank}. ${e.name}`, value: e.value ?? '' })),
      }
    }
    case 'estimation': {
      const q = pack.estimation[index]
      return {
        answer: formatValue(q.answer, q.unit),
        explanation: q.explanation,
        source: new URL(q.sourceUrl).hostname,
        sourceUrl: q.sourceUrl,
        scale: estimationScale(q.answer, q.tolerance, q.unit),
      }
    }
    case 'rank': {
      const q = pack.rank[index]
      const ranking = correctOrder(q).map((id) => {
        const item = q.items.find((i) => i.id === id)!
        return { id, label: item.label, value: item.display ?? formatValue(item.value, q.unit) }
      })
      return { answer: ranking.map((r) => r.label).join(' → '), explanation: q.explanation, source: new URL(q.sourceUrl).hostname, sourceUrl: q.sourceUrl, ranking }
    }
    case 'mystery': {
      const q = pack.mystery[index]
      return { answer: q.answers[0], explanation: q.explanation, source: new URL(q.sourceUrl).hostname, sourceUrl: q.sourceUrl, image: imageUrl(round, 'full'), credit: q.credit }
    }
    case 'final': {
      const q = pack.final[index]
      return { answer: q.answers[0], explanation: q.explanation, source: new URL(q.sourceUrl).hostname, sourceUrl: q.sourceUrl }
    }
  }
}

const resultOf = (pack: Pack, round: Round, playerId: string): PublicResult => {
  const r = scoreSubmission(pack, round.game, round.index, round.submissions[playerId], round)
  return { playerId, answer: r.answer, note: r.note, points: r.points, correct: r.correct, ...(round.game === 'final' ? { wager: r.wager } : {}) }
}

const publicRound = (session: Session, pack: Pack, round: Round): PublicRound => {
  const { game, index, phase } = round
  const result: PublicRound = {
    key: round.key,
    game,
    number: index + 1,
    count: questionCount(pack, game),
    phase,
    prompt: promptOf(pack, round),
    timer: publicTimer(session.timer),
    lockedIds: session.players.filter((p) => hasAnswered(round, p.id)).map((p) => p.id),
    turnPlayerId: turnPlayerId(session, round),
    turnMode: isTurnMode(session, round),
    results: [],
  }
  if (game === 'pointless') result.metric = pack.pointless[index].metric
  if (game === 'estimation') result.unit = pack.estimation[index].unit
  if (game === 'rank') {
    result.metric = pack.rank[index].metric
    result.direction = pack.rank[index].direction
    result.items = roundItems(pack, round)
  }
  if (game === 'mystery') {
    result.stage = round.stage
    result.stagePoints = MYSTERY_POINTS[round.stage - 1]
    if (phase === 'open' || phase === 'closed') result.image = imageUrl(round, round.stage)
  }
  if (game === 'final') {
    result.category = pack.final[index].category
    result.difficulty = pack.final[index].difficulty
    result.maxPercent = wagerPercent(index, pack.final.length)
  }
  if (phase === 'revealed') {
    result.reveal = revealOf(pack, round)
    result.results = session.players.filter((p) => round.shown.includes(p.id)).map((p) => resultOf(pack, round, p.id))
  }
  return result
}

const publicPlayers = (session: Session): PublicPlayer[] =>
  standings(session).map((p) => ({ id: p.id, name: p.name, color: p.color, score: p.score, place: p.place }))

export const toPublicState = (
  session: Session,
  pack: Pack,
  extras: { joinUrl: string; connectedIds: string[] },
): PublicState => ({
  step: session.step,
  gameIndex: session.gameIndex,
  games: gamesOf(session),
  players: publicPlayers(session),
  showLeaderboard: session.showLeaderboard,
  joinUrl: extras.joinUrl,
  connectedIds: extras.connectedIds,
  muted: session.settings.muted,
  volume: session.settings.volume,
  round: session.round ? publicRound(session, pack, session.round) : null,
})

export const toPlayerView = (session: Session, pack: Pack, playerId: string): PlayerView | null => {
  const me = publicPlayers(session).find((p) => p.id === playerId)
  if (!me) return null
  const round = session.round
  const view: PlayerView = {
    playerId,
    name: me.name,
    color: me.color,
    score: me.score,
    place: me.place,
    step: session.step,
    game: session.step === 'lobby' ? null : currentGame(session),
    round: null,
  }
  if (!round) return view
  const { game, index, phase } = round
  const submission = round.submissions[playerId]
  const turnId = turnPlayerId(session, round)
  const locked = hasAnswered(round, playerId)
  const items = game === 'rank' ? roundItems(pack, round) : undefined
  view.round = {
    key: round.key,
    game,
    number: index + 1,
    count: questionCount(pack, game),
    phase,
    prompt: promptOf(pack, round),
    timer: publicTimer(session.timer),
    canSubmit: phase === 'open' && !locked && (!isTurnMode(session, round) || turnId === playerId),
    locked,
    turnMode: isTurnMode(session, round),
    turnName: session.players.find((p) => p.id === turnId)?.name ?? null,
    items,
    mine: locked
      ? {
          answer: submission!.order
            ? submission!.order.map((id) => items!.find((i) => i.id === id)?.label).join(' → ')
            : submission!.text,
          wager: submission!.wager,
        }
      : null,
    result: phase === 'revealed' && round.shown.includes(playerId) ? resultOf(pack, round, playerId) : null,
  }
  if (game === 'estimation') view.round.unit = pack.estimation[index].unit
  if (game === 'rank') {
    view.round.metric = pack.rank[index].metric
    view.round.direction = pack.rank[index].direction
  }
  if (game === 'mystery') {
    view.round.stage = round.stage
    view.round.stagePoints = MYSTERY_POINTS[round.stage - 1]
    view.round.earlier = mysteryGuesses(submission)
      .filter((g) => g.stage < round.stage)
      .map((g) => ({ stage: g.stage, answer: g.text }))
    if (phase !== 'ready') view.round.image = imageUrl(round, phase === 'revealed' ? 'full' : round.stage)
  }
  if (game === 'final') {
    view.round.balance = round.balances[playerId] ?? me.score
    view.round.maxWager = wagerLimit(session, pack, round, playerId)
    view.round.maxPercent = wagerPercent(index, pack.final.length)
  }
  return view
}
