import { MAX_STAGE, RANK_TOP, maxWager, mysteryGuesses, scoreSubmission } from './scoring.ts'
import { GAMES } from '../shared/games.ts'
import { QUAL_GAMES } from './types.ts'
import type {
  GameId,
  HistoryEntry,
  Pack,
  QualGameId,
  Round,
  Session,
  Settings,
  Submission,
  Timer,
  Verdict,
} from './types.ts'

export const MAX_PLAYERS = 8
export const MIN_PLAYERS = 4
/** Lets a phone's automatic "time is up" submission arrive before the round closes. */
export const EXPIRY_GRACE_MS = 1500

export const PLAYER_COLORS = [
  '#38bdf8', '#f472b6', '#4ade80', '#fb923c',
  '#a78bfa', '#facc15', '#f87171', '#2dd4bf',
]

export const GAME_MINUTES: Record<GameId, number> = {
  pointless: 12,
  estimation: 12,
  rank: 14,
  mystery: 14,
  final: 25,
}

export type Action =
  | { type: 'addPlayer'; name: string }
  | { type: 'renamePlayer'; id: string; name: string }
  | { type: 'removePlayer'; id: string }
  | { type: 'setOrder'; order: QualGameId[] }
  | { type: 'setSettings'; settings: Partial<Settings> }
  | { type: 'startShow' }
  | { type: 'resetShow' }
  | { type: 'startGame' }
  | { type: 'openRound' }
  | { type: 'closeRound' }
  | { type: 'reopenRound' }
  | { type: 'nextStage' }
  | { type: 'nextTurn' }
  | { type: 'revealAnswer' }
  | { type: 'showNextPlayer' }
  | { type: 'showAll' }
  | { type: 'applyScores' }
  | { type: 'nextQuestion' }
  | { type: 'restartQuestion' }
  | { type: 'skipQuestion' }
  | { type: 'restartGame' }
  | { type: 'skipGame' }
  | { type: 'nextGame' }
  | { type: 'toggleLeaderboard' }
  | {
      type: 'submit'
      playerId: string
      roundKey: string
      source: 'player' | 'host'
      text: string
      order?: string[]
      wager?: number
      stage?: number
    }
  | { type: 'unlock'; playerId: string }
  | { type: 'verdict'; playerId: string; verdict: Verdict | undefined; stage?: number }
  | { type: 'pause' }
  | { type: 'resume' }
  | { type: 'addTime'; seconds: number }
  | { type: 'tick' }
  | { type: 'adjustScore'; playerId: string; delta: number; label: string }
  | { type: 'undo'; entryId?: string }
  | { type: 'redo'; entryId: string }

export const createSession = (): Session => ({
  players: [],
  order: [...QUAL_GAMES],
  settings: {
    pointlessMode: 'simultaneous',
    seconds: { pointless: 60, pointlessTurn: 60, estimation: 60, rank: 90, mysteryStage: 60, final: 60 },
    muted: false,
    volume: 0.6,
  },
  step: 'lobby',
  gameIndex: 0,
  round: null,
  timer: null,
  history: [],
  showLeaderboard: false,
  gameStartedAt: null,
  showStartedAt: null,
  seq: 1,
})

export const gamesOf = (session: Session): GameId[] => [...session.order, 'final']

export const currentGame = (session: Session): GameId => gamesOf(session)[session.gameIndex]

export const questionCount = (pack: Pack, game: GameId): number => pack[game].length

export const questionKey = (game: GameId, index: number): string => `${game}:${index}`

export const scoresOf = (session: Session): Record<string, number> => {
  const scores: Record<string, number> = Object.fromEntries(session.players.map((p) => [p.id, 0]))
  for (const entry of session.history) {
    if (entry.undone) continue
    for (const [id, delta] of Object.entries(entry.deltas)) {
      if (id in scores) scores[id] += delta
    }
  }
  return scores
}

export const standings = (session: Session) => {
  const scores = scoresOf(session)
  const sorted = [...session.players]
    .map((player) => ({ ...player, score: scores[player.id] }))
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name, 'lv'))
  return sorted.map((row) => ({ ...row, place: sorted.findIndex((r) => r.score === row.score) + 1 }))
}

export const isTurnMode = (session: Session, round: Round): boolean =>
  round.game === 'pointless' && session.settings.pointlessMode === 'turns'

export const turnPlayerId = (session: Session, round: Round): string | null =>
  isTurnMode(session, round) && round.phase === 'open' ? (round.turnOrder[round.turnIndex] ?? null) : null

/** Whether the player has locked an answer; in Mystery Picture, one for the current stage. */
export const hasAnswered = (round: Round, playerId: string): boolean => {
  const submission = round.submissions[playerId]
  return !!submission?.locked && (round.game !== 'mystery' || submission.stage === round.stage)
}

/** Stores a guess for one stage; the guess from the latest stage stays on top. */
const withGuess = (existing: Submission | undefined, stage: number, text: string): Submission => {
  // A guess the host unlocked is withdrawn.
  const kept = mysteryGuesses(existing).slice(0, existing?.locked === false ? -1 : undefined)
  const guesses = [...kept.filter((g) => g.stage !== stage), { stage, text, verdict: undefined }].sort((a, b) => a.stage - b.stage)
  const latest = guesses.pop()!
  return { ...latest, earlier: guesses, locked: true }
}

export const wagerLimit = (session: Session, pack: Pack, round: Round, playerId: string): number =>
  maxWager(round.balances[playerId] ?? scoresOf(session)[playerId] ?? 0, round.index, pack.final.length)

const roundSeconds = (session: Session, round: Round): number => {
  const { seconds } = session.settings
  if (round.game === 'mystery') return seconds.mysteryStage
  if (isTurnMode(session, round)) return seconds.pointlessTurn
  return seconds[round.game]
}

const startTimer = (seconds: number, now: number): Timer => ({
  durationMs: seconds * 1000,
  remainingMs: seconds * 1000,
  endsAt: now + seconds * 1000,
})

const stopTimer = (timer: Timer | null, now: number): Timer | null =>
  timer && { ...timer, remainingMs: timer.endsAt ? Math.max(0, timer.endsAt - now) : timer.remainingMs, endsAt: null }

const shuffle = (ids: string[], seed: number): string[] => {
  const result = [...ids]
  let state = seed
  for (let i = result.length - 1; i > 0; i--) {
    state = (state * 48271) % 2147483647
    const j = state % (i + 1)
    ;[result[i], result[j]] = [result[j], result[i]]
  }
  return result
}

const newRound = (session: Session, pack: Pack, index: number, now: number): Session => {
  const game = currentGame(session)
  const seq = session.seq + 1
  let itemOrder: string[] = []
  if (game === 'rank') {
    const ids = pack.rank[index].items.map((i) => i.id)
    itemOrder = shuffle(ids, (now % 2147483646) + 1)
  }
  const ids = session.players.map((p) => p.id)
  const start = ids.length ? index % ids.length : 0
  return {
    ...session,
    seq,
    step: 'round',
    showLeaderboard: false,
    timer: null,
    round: {
      key: `${game}:${index}:${seq}:${now}`,
      game,
      index,
      phase: 'ready',
      submissions: {},
      shown: [],
      scored: false,
      stage: 1,
      itemOrder,
      balances: scoresOf(session),
      turnOrder: [...ids.slice(start), ...ids.slice(0, start)],
      turnIndex: 0,
    },
  }
}

const closeRound = (session: Session, now: number): Session =>
  session.round?.phase === 'open'
    ? { ...session, round: { ...session.round, phase: 'closed' }, timer: stopTimer(session.timer, now) }
    : session

const advanceTurn = (session: Session, now: number): Session => {
  const round = session.round!
  let turnIndex = round.turnIndex + 1
  while (turnIndex < round.turnOrder.length && round.submissions[round.turnOrder[turnIndex]]?.locked) turnIndex++
  const next = { ...session, round: { ...round, turnIndex } }
  if (turnIndex >= round.turnOrder.length) return closeRound(next, now)
  return { ...next, timer: startTimer(session.settings.seconds.pointlessTurn, now) }
}

const applyScores = (session: Session, pack: Pack, now: number): Session => {
  const round = session.round
  if (!round || round.phase !== 'revealed') return session
  const key = questionKey(round.game, round.index)
  const deltas: Record<string, number> = {}
  for (const player of session.players) {
    deltas[player.id] = scoreSubmission(pack, round.game, round.index, round.submissions[player.id], round).points
  }
  const entry: HistoryEntry = {
    id: `h${session.seq}`,
    at: now,
    game: round.game,
    questionKey: key,
    label: `${GAME_NAMES[round.game]}: ${round.index + 1}. jautājums`,
    deltas,
    undone: false,
  }
  return {
    ...session,
    seq: session.seq + 1,
    history: [...session.history.filter((e) => e.questionKey !== key || e.undone), entry],
    round: { ...round, scored: true, shown: session.players.map((p) => p.id) },
  }
}

export const GAME_NAMES: Record<GameId, string> = {
  pointless: GAMES.pointless.name,
  estimation: GAMES.estimation.name,
  rank: GAMES.rank.name,
  mystery: GAMES.mystery.name,
  final: GAMES.final.name,
}

const undoWhere = (session: Session, matches: (e: HistoryEntry) => boolean): Session => ({
  ...session,
  history: session.history.map((e) => (matches(e) ? { ...e, undone: true } : e)),
})

/** Marks the active round as unscored when its history entry is no longer active. */
const syncScored = (session: Session): Session => {
  const round = session.round
  if (!round) return session
  const key = questionKey(round.game, round.index)
  const scored = session.history.some((e) => e.questionKey === key && !e.undone)
  return scored === round.scored ? session : { ...session, round: { ...round, scored } }
}

const advanceGame = (session: Session): Session => {
  const gameIndex = session.gameIndex + 1
  const done = gameIndex >= gamesOf(session).length
  return {
    ...session,
    step: done ? 'winner' : 'intro',
    gameIndex: done ? session.gameIndex : gameIndex,
    round: null,
    timer: null,
    showLeaderboard: false,
    gameStartedAt: null,
  }
}

const afterQuestion = (session: Session, pack: Pack, now: number): Session => {
  const { game, index } = session.round!
  if (index + 1 < questionCount(pack, game)) return newRound(session, pack, index + 1, now)
  return {
    ...session,
    step: game === 'final' ? 'winner' : 'leaderboard',
    round: null,
    timer: null,
    showLeaderboard: false,
  }
}

const submit = (session: Session, pack: Pack, action: Extract<Action, { type: 'submit' }>, now: number): Session => {
  const round = session.round
  const { playerId, source } = action
  if (!round || round.key !== action.roundKey) return session
  if (!session.players.some((p) => p.id === playerId)) return session
  const existing = round.submissions[playerId]
  const turns = isTurnMode(session, round)
  if (source === 'player') {
    if (round.phase !== 'open' || hasAnswered(round, playerId)) return session
    if (turns && turnPlayerId(session, round) !== playerId) return session
  }

  const submission: Submission = { text: action.text.slice(0, 120), locked: true }
  if (round.game === 'rank') {
    const ids = pack.rank[round.index].items.map((i) => i.id)
    const order = action.order ?? []
    if (order.length !== RANK_TOP || new Set(order).size !== RANK_TOP || !order.every((id) => ids.includes(id))) return session
    submission.order = order
  }
  if (round.game === 'mystery') {
    const stage = source === 'host' ? (action.stage ?? round.stage) : round.stage
    Object.assign(submission, withGuess(existing, Math.min(Math.max(1, stage), round.stage, MAX_STAGE), submission.text))
  }
  if (round.game === 'final' && action.wager) {
    const limit = wagerLimit(session, pack, round, playerId)
    if (!Number.isInteger(action.wager) || action.wager < 1 || action.wager > limit) return session
    submission.wager = action.wager
  }

  let next: Session = {
    ...session,
    round: { ...round, submissions: { ...round.submissions, [playerId]: submission } },
  }
  if (round.scored) return applyScores(next, pack, now)
  if (round.phase !== 'open') return next
  if (turns) return turnPlayerId(session, round) === playerId ? advanceTurn(next, now) : next
  // Mystery Picture stays open until the host moves it on.
  const everyone = round.game !== 'mystery' && next.players.every((p) => next.round!.submissions[p.id]?.locked)
  if (everyone) next = closeRound(next, now)
  return next
}

export const reduce = (session: Session, pack: Pack, action: Action, now: number): Session => {
  const { round, step } = session
  switch (action.type) {
    case 'addPlayer': {
      const name = action.name.trim().slice(0, 20)
      if (!name || session.players.length >= MAX_PLAYERS) return session
      if (session.players.some((p) => p.name.toLowerCase() === name.toLowerCase())) return session
      const color = PLAYER_COLORS.find((c) => !session.players.some((p) => p.color === c))!
      return { ...session, seq: session.seq + 1, players: [...session.players, { id: `p${session.seq}-${now}`, name, color }] }
    }
    case 'renamePlayer': {
      const name = action.name.slice(0, 20)
      return { ...session, players: session.players.map((p) => (p.id === action.id ? { ...p, name } : p)) }
    }
    case 'removePlayer': {
      const next = { ...session, players: session.players.filter((p) => p.id !== action.id) }
      if (!round) return next
      const submissions = { ...round.submissions }
      delete submissions[action.id]
      const turnOrder = round.turnOrder.filter((id) => id !== action.id)
      const removedTurn = round.turnOrder.indexOf(action.id)
      const turnIndex = removedTurn >= 0 && removedTurn < round.turnIndex ? round.turnIndex - 1 : round.turnIndex
      return { ...next, round: { ...round, submissions, turnOrder, turnIndex, shown: round.shown.filter((id) => id !== action.id) } }
    }
    case 'setOrder': {
      // Games already played (or being played) keep their place.
      const fixed = step === 'lobby' ? 0 : step === 'intro' ? session.gameIndex : session.gameIndex + 1
      const done = session.order.slice(0, fixed)
      const rest = action.order.filter((g, i) => QUAL_GAMES.includes(g) && !done.includes(g) && action.order.indexOf(g) === i)
      return { ...session, order: [...done, ...rest] }
    }
    case 'setSettings':
      return { ...session, settings: { ...session.settings, ...action.settings } }
    case 'startShow':
      if (step !== 'lobby' || !session.players.length) return session
      return { ...session, step: 'intro', gameIndex: 0, history: [], showStartedAt: now, showLeaderboard: false }
    case 'resetShow':
      return { ...session, step: 'lobby', gameIndex: 0, round: null, timer: null, history: [], showStartedAt: null, gameStartedAt: null, showLeaderboard: false }
    case 'startGame':
      return step === 'intro' ? newRound({ ...session, gameStartedAt: now }, pack, 0, now) : session
    case 'openRound': {
      if (round?.phase !== 'ready') return session
      const opened: Round = { ...round, phase: 'open', balances: scoresOf(session), turnIndex: 0 }
      const next = { ...session, round: opened, showLeaderboard: false }
      return { ...next, timer: startTimer(roundSeconds(next, opened), now) }
    }
    case 'closeRound':
      return closeRound(session, now)
    case 'reopenRound': {
      if (round?.phase !== 'closed') return session
      const reopened: Round = { ...round, phase: 'open' }
      if (isTurnMode(session, reopened)) {
        const first = reopened.turnOrder.findIndex((id) => !reopened.submissions[id]?.locked)
        if (first < 0) return session
        reopened.turnIndex = first
      }
      return { ...session, round: reopened, timer: startTimer(roundSeconds(session, reopened), now) }
    }
    case 'nextStage': {
      if (round?.game !== 'mystery' || round.phase !== 'open' || round.stage >= MAX_STAGE) return session
      return { ...session, round: { ...round, stage: round.stage + 1 }, timer: startTimer(session.settings.seconds.mysteryStage, now) }
    }
    case 'nextTurn':
      return round && turnPlayerId(session, round) ? advanceTurn(session, now) : session
    case 'revealAnswer':
      if (round?.phase !== 'closed') return session
      return { ...session, round: { ...round, phase: 'revealed' }, showLeaderboard: false }
    case 'showNextPlayer': {
      if (round?.phase !== 'revealed') return session
      // Lowest balance first keeps the leader's result for last.
      const next = [...session.players]
        .sort((a, b) => (round.balances[a.id] ?? 0) - (round.balances[b.id] ?? 0))
        .find((p) => !round.shown.includes(p.id))
      return next ? { ...session, round: { ...round, shown: [...round.shown, next.id] } } : session
    }
    case 'showAll':
      if (round?.phase !== 'revealed') return session
      return { ...session, round: { ...round, shown: session.players.map((p) => p.id) } }
    case 'applyScores':
      return applyScores(session, pack, now)
    case 'nextQuestion':
      return round?.phase === 'revealed' && round.scored ? afterQuestion(session, pack, now) : session
    case 'restartQuestion': {
      if (!round) return session
      const key = questionKey(round.game, round.index)
      return newRound(undoWhere(session, (e) => e.questionKey === key), pack, round.index, now)
    }
    case 'skipQuestion':
      return round ? afterQuestion(session, pack, now) : session
    case 'restartGame': {
      if (step === 'lobby') return session
      const game = currentGame(session)
      return {
        ...undoWhere(session, (e) => e.game === game),
        step: 'intro',
        round: null,
        timer: null,
        showLeaderboard: false,
        gameStartedAt: null,
      }
    }
    case 'skipGame':
      return step === 'intro' || step === 'round' ? advanceGame(session) : session
    case 'nextGame':
      return step === 'leaderboard' ? advanceGame(session) : session
    case 'toggleLeaderboard':
      return { ...session, showLeaderboard: !session.showLeaderboard }
    case 'submit':
      return submit(session, pack, action, now)
    case 'unlock': {
      const submission = round?.submissions[action.playerId]
      if (!round || !submission || round.phase === 'revealed') return session
      const submissions = { ...round.submissions, [action.playerId]: { ...submission, locked: false } }
      return { ...session, round: { ...round, submissions } }
    }
    case 'verdict': {
      const submission = round?.submissions[action.playerId]
      if (!round || !submission) return session
      // Mystery Picture: a stage picks which of the player's guesses is judged.
      const judged: Submission =
        action.stage !== undefined && action.stage !== submission.stage
          ? { ...submission, earlier: submission.earlier?.map((g) => (g.stage === action.stage ? { ...g, verdict: action.verdict } : g)) }
          : { ...submission, verdict: action.verdict }
      const submissions = { ...round.submissions, [action.playerId]: judged }
      const next = { ...session, round: { ...round, submissions } }
      return round.scored ? applyScores(next, pack, now) : next
    }
    case 'pause':
      return session.timer?.endsAt ? { ...session, timer: stopTimer(session.timer, now) } : session
    case 'resume': {
      const timer = session.timer
      if (round?.phase !== 'open' || !timer || timer.endsAt || timer.remainingMs <= 0) return session
      return { ...session, timer: { ...timer, endsAt: now + timer.remainingMs } }
    }
    case 'addTime': {
      const timer = session.timer
      if (round?.phase !== 'open' || !timer) return session
      const left = timer.endsAt ? Math.max(0, timer.endsAt - now) : timer.remainingMs
      const remainingMs = Math.max(0, left + action.seconds * 1000)
      const wasRunning = timer.endsAt !== null || timer.remainingMs <= 0
      return {
        ...session,
        timer: {
          durationMs: Math.max(timer.durationMs, remainingMs),
          remainingMs,
          endsAt: wasRunning ? now + remainingMs : null,
        },
      }
    }
    case 'tick': {
      const endsAt = session.timer?.endsAt
      if (round?.phase !== 'open' || !endsAt || now < endsAt + EXPIRY_GRACE_MS) return session
      if (isTurnMode(session, round)) return advanceTurn(session, now)
      // The host alone decides when Mystery Picture moves on or closes.
      if (round.game === 'mystery') return { ...session, timer: stopTimer(session.timer, now) }
      return closeRound(session, now)
    }
    case 'adjustScore': {
      if (!Number.isInteger(action.delta) || !action.delta) return session
      const entry: HistoryEntry = {
        id: `h${session.seq}`,
        at: now,
        label: action.label.trim() || 'Manuāla korekcija',
        deltas: { [action.playerId]: action.delta },
        undone: false,
      }
      return { ...session, seq: session.seq + 1, history: [...session.history, entry] }
    }
    case 'undo': {
      const target = action.entryId ?? [...session.history].reverse().find((e) => !e.undone)?.id
      return target ? syncScored(undoWhere(session, (e) => e.id === target)) : session
    }
    case 'redo': {
      const target = session.history.find((e) => e.id === action.entryId)
      if (!target) return session
      const history = session.history.map((e) => {
        if (e.id === target.id) return { ...e, undone: false }
        return target.questionKey && e.questionKey === target.questionKey ? { ...e, undone: true } : e
      })
      return syncScored({ ...session, history })
    }
    // Actions arrive over the network, so an unknown type must not wipe the show.
    default:
      return session
  }
}

export interface NextStep {
  label: string
  actions: Action[]
}

/** The single "what happens next" button that drives the show. */
export const primaryStep = (session: Session, pack: Pack): NextStep | null => {
  const { round, step } = session
  if (step === 'lobby') return session.players.length ? { label: 'Sākt šovu', actions: [{ type: 'startShow' }] } : null
  if (step === 'intro') return { label: `Sākt: ${GAME_NAMES[currentGame(session)]}`, actions: [{ type: 'startGame' }] }
  if (step === 'leaderboard') return { label: 'Nākamā spēle', actions: [{ type: 'nextGame' }] }
  if (!round) return null
  if (round.phase === 'ready') return { label: 'Sākt laiku', actions: [{ type: 'openRound' }] }
  if (round.phase === 'open') {
    if (round.game === 'mystery' && round.stage < MAX_STAGE) {
      return { label: `Rādīt ${round.stage + 1}. posmu`, actions: [{ type: 'nextStage' }] }
    }
    return { label: 'Slēgt atbildes', actions: [{ type: 'closeRound' }] }
  }
  if (round.phase === 'closed') return { label: 'Atklāt pareizo atbildi', actions: [{ type: 'revealAnswer' }] }
  if (!round.scored) {
    const remaining = session.players.length - round.shown.length
    if (round.game === 'final' && remaining > 0) {
      return { label: `Atklāt nākamo spēlētāju (${remaining})`, actions: [{ type: 'showNextPlayer' }] }
    }
    return {
      label: round.game === 'final' ? 'Piešķirt punktus' : 'Parādīt rezultātus un piešķirt punktus',
      actions: [{ type: 'applyScores' }],
    }
  }
  const last = round.index + 1 >= questionCount(pack, round.game)
  const label = !last ? 'Nākamais jautājums' : round.game === 'final' ? 'Paziņot uzvarētāju!' : 'Rādīt kopvērtējumu'
  return { label, actions: [{ type: 'nextQuestion' }] }
}
