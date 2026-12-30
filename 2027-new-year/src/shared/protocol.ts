/**
 * Everything the server sends to the TV and to players. Their code imports only from
 * here, so it has no access to the question pack or private submissions.
 */
import type { GameId, RoundPhase, Session, Step } from '../domain/types.ts'

export interface PublicPlayer {
  id: string
  name: string
  color: string
  score: number
  place: number
}

export interface PublicTimer {
  endsAt: number | null
  remainingMs: number
  durationMs: number
}

export interface Choice {
  id: string
  letter: string
  label: string
}

export interface PublicResult {
  playerId: string
  answer: string
  note: string
  points: number
  correct: boolean
  wager?: number
}

export interface PublicReveal {
  answer: string
  explanation: string
  source: string
  sourceUrl: string
  ranking?: { id: string; label: string; value: string }[]
  image?: string
  credit?: string
  /** Estimation: how the error translates into points. */
  scale?: string
}

export interface PublicRound {
  key: string
  game: GameId
  number: number
  count: number
  phase: RoundPhase
  prompt: string
  timer: PublicTimer | null
  lockedIds: string[]
  turnPlayerId: string | null
  turnMode: boolean
  metric?: string
  unit?: string
  direction?: 'asc' | 'desc'
  items?: Choice[]
  stage?: number
  stagePoints?: number
  image?: string
  category?: string
  difficulty?: number
  maxPercent?: number
  reveal?: PublicReveal
  results: PublicResult[]
}

export interface PublicState {
  step: Step
  gameIndex: number
  games: GameId[]
  players: PublicPlayer[]
  showLeaderboard: boolean
  joinUrl: string
  connectedIds: string[]
  muted: boolean
  volume: number
  round: PublicRound | null
}

export interface PlayerView {
  playerId: string
  name: string
  color: string
  score: number
  place: number
  step: Step
  game: GameId | null
  round: {
    key: string
    game: GameId
    number: number
    count: number
    phase: RoundPhase
    prompt: string
    timer: PublicTimer | null
    canSubmit: boolean
    locked: boolean
    turnMode: boolean
    turnName: string | null
    unit?: string
    metric?: string
    direction?: 'asc' | 'desc'
    items?: Choice[]
    stage?: number
    stagePoints?: number
    image?: string
    /** Mystery Picture: the player's own guesses from previous stages. */
    earlier?: { stage: number; answer: string }[]
    balance?: number
    maxWager?: number
    maxPercent?: number
    mine: { answer: string; wager?: number } | null
    result: PublicResult | null
  } | null
}

export interface PlayerSubmission {
  roundKey: string
  text: string
  order?: string[]
  wager?: number
}

/** Everything the host screen needs; only sent to an authenticated host. */
export interface HostSnapshot {
  session: Session
  connectedIds: string[]
  joinUrls: string[]
  joinUrl: string
  packImported: boolean
  now: number
}
