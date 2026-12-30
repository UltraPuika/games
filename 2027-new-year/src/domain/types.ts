export const QUAL_GAMES = ['pointless', 'estimation', 'rank', 'mystery'] as const

export type QualGameId = (typeof QUAL_GAMES)[number]
export type GameId = QualGameId | 'final'

export interface PointlessEntry {
  rank: number
  name: string
  aliases: string[]
  value?: string
}

export interface PointlessQuestion {
  id: string
  prompt: string
  metric: string
  datasetDate: string
  sourceName: string
  sourceUrl: string
  entries: PointlessEntry[]
}

export interface EstimationQuestion {
  id: string
  prompt: string
  answer: number
  unit: string
  tolerance: number
  sourceUrl: string
  explanation: string
}

export interface RankItem {
  id: string
  label: string
  value: number
  /** Shown instead of the number, e.g. a date. */
  display?: string
}

export interface RankQuestion {
  id: string
  prompt: string
  metric: string
  direction: 'asc' | 'desc'
  unit: string
  sourceUrl: string
  explanation: string
  items: RankItem[]
}

/** Centre of the visible area (0..1 of the image) and magnification factor. */
export interface Crop {
  x: number
  y: number
  zoom: number
}

export interface MysteryQuestion {
  id: string
  prompt: string
  image: string
  crops: Crop[]
  answers: string[]
  explanation: string
  credit: string
  sourceUrl: string
}

export interface FinalQuestion {
  id: string
  category: string
  difficulty: 1 | 2 | 3 | 4
  prompt: string
  answers: string[]
  explanation: string
  sourceUrl: string
}

export interface Pack {
  formatVersion: 1
  title: string
  pointless: PointlessQuestion[]
  estimation: EstimationQuestion[]
  rank: RankQuestion[]
  mystery: MysteryQuestion[]
  final: FinalQuestion[]
}

export interface Player {
  id: string
  name: string
  color: string
}

/** Host's manual judgement; `rank` picks the Pointless list entry being accepted. */
export type Verdict = { accept: true; rank?: number } | { accept: false }

export interface Submission {
  text: string
  order?: string[]
  wager?: number
  /** Mystery Picture reveal stage at the moment of locking. */
  stage?: number
  /** Mystery Picture guesses from previous stages, oldest first. */
  earlier?: MysteryGuess[]
  locked: boolean
  verdict?: Verdict
}

export interface MysteryGuess {
  stage: number
  text: string
  verdict?: Verdict
}

export type RoundPhase = 'ready' | 'open' | 'closed' | 'revealed'

export interface Round {
  /** Changes on every restart so that late phone submissions are rejected. */
  key: string
  game: GameId
  index: number
  phase: RoundPhase
  submissions: Record<string, Submission>
  /** Players whose results are visible on the TV. */
  shown: string[]
  scored: boolean
  stage: number
  itemOrder: string[]
  /** Balances at the start of a final question; wager limits are based on these. */
  balances: Record<string, number>
  turnOrder: string[]
  turnIndex: number
}

export interface Timer {
  durationMs: number
  remainingMs: number
  endsAt: number | null
}

export interface HistoryEntry {
  id: string
  at: number
  label: string
  game?: GameId
  /** `game:questionIndex` for question scoring; absent for manual adjustments. */
  questionKey?: string
  deltas: Record<string, number>
  undone: boolean
}

export interface Settings {
  pointlessMode: 'simultaneous' | 'turns'
  seconds: {
    pointless: number
    pointlessTurn: number
    estimation: number
    rank: number
    mysteryStage: number
    final: number
  }
  muted: boolean
  volume: number
}

export type Step = 'lobby' | 'intro' | 'round' | 'leaderboard' | 'winner'

export interface Session {
  players: Player[]
  order: QualGameId[]
  settings: Settings
  step: Step
  gameIndex: number
  round: Round | null
  timer: Timer | null
  history: HistoryEntry[]
  showLeaderboard: boolean
  gameStartedAt: number | null
  showStartedAt: number | null
  seq: number
}
