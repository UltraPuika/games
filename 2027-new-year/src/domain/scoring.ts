import { matchPointless, matchesAnswer, parseNumber } from './matching.ts'
import type { GameId, MysteryGuess, Pack, RankQuestion, Round, Submission } from './types.ts'

export const MYSTERY_POINTS = [100, 80, 60, 40, 20]
export const WAGER_PERCENT = [20, 20, 25, 25, 30, 30, 35, 40, 40, 45, 50, 50, 55, 60, 65, 70, 75, 80, 90, 100]
/** Difficulty (1–4) expected at each position of the final. */
export const FINAL_DIFFICULTY = [1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 2, 2, 2, 2, 3, 3, 3, 3, 3, 3]
export const MAX_STAGE = MYSTERY_POINTS.length
/** Rank It!: seven items are offered and only the first five places are scored. */
export const RANK_ITEMS = 7
export const RANK_TOP = 5

export const pointlessPoints = (rank: number | null | undefined): number =>
  rank && rank >= 1 && rank <= 100 ? rank : 0

/**
 * 100 points within one tolerance of the answer, one point less for every further
 * tolerance, and nothing beyond 100 tolerances.
 */
export const estimationPoints = (estimate: number | null, answer: number, tolerance: number): number => {
  if (estimate === null || !Number.isFinite(estimate) || !(tolerance > 0)) return 0
  // The epsilon keeps decimal rounding noise from costing a point exactly on a boundary.
  const steps = Math.max(1, Math.ceil(Math.abs(estimate - answer) / tolerance - 1e-9))
  return steps > 100 ? 0 : 101 - steps
}

export const correctOrder = (question: RankQuestion): string[] =>
  [...question.items]
    .sort((a, b) => (question.direction === 'asc' ? a.value - b.value : b.value - a.value))
    .map((item) => item.id)

export const rankPoints = (order: string[] | undefined, correct: string[]): number => {
  const top = correct.slice(0, RANK_TOP)
  return (order ?? []).slice(0, RANK_TOP).reduce((total, id, position) => {
    const target = top.indexOf(id)
    if (target < 0) return total
    const distance = Math.abs(target - position)
    return total + (distance === 0 ? 20 : distance === 1 ? 10 : 0)
  }, 0)
}

export const mysteryPoints = (correct: boolean, stage: number | undefined): number =>
  correct ? (MYSTERY_POINTS[(stage ?? MAX_STAGE) - 1] ?? 0) : 0

/** All of a player's Mystery Picture guesses, oldest stage first. */
export const mysteryGuesses = (submission: Submission | undefined): MysteryGuess[] =>
  submission
    ? [...(submission.earlier ?? []), { stage: submission.stage ?? MAX_STAGE, text: submission.text, verdict: submission.verdict }]
    : []

export const isRightGuess = (accepted: string[], guess: MysteryGuess): boolean =>
  guess.verdict ? guess.verdict.accept : matchesAnswer(accepted, guess.text)

export const wagerPercent = (index: number, count = WAGER_PERCENT.length): number =>
  count === 1 ? 100 : (WAGER_PERCENT[index] ?? 100)

export const maxWager = (balance: number, questionIndex: number, count?: number): number => {
  if (balance <= 0) return 0
  const percent = wagerPercent(questionIndex, count)
  // The 1-point minimum outranks rounding down for very small balances.
  return Math.max(1, Math.floor((balance * percent) / 100))
}

export const finalPoints = (correct: boolean, wager: number | undefined): number => {
  if (!wager) return 0
  return correct ? wager : -wager
}

export interface Result {
  points: number
  /** True when the answer counts as right (for Estimation and Rank It!: earned any points). */
  correct: boolean
  answer: string
  note: string
  wager?: number
}

const formatNumber = (value: number): string => value.toLocaleString('lv-LV', { maximumFractionDigits: 3 })

export const scoreSubmission = (
  pack: Pack,
  game: GameId,
  index: number,
  submission: Submission | undefined,
  round?: Pick<Round, 'phase'>,
): Result => {
  // A draft that was never locked does not count once submissions are closed.
  const sub = submission && (submission.locked || round?.phase === 'open') ? submission : undefined
  const answer = sub?.text.trim() ?? ''
  const verdict = sub?.verdict
  switch (game) {
    case 'pointless': {
      const { entries } = pack.pointless[index]
      const entry = !sub
        ? null
        : verdict
          ? verdict.accept
            ? (entries.find((e) => e.rank === verdict.rank) ?? matchPointless(entries, answer).entry)
            : null
          : matchPointless(entries, answer).entry
      const points = pointlessPoints(entry?.rank)
      return { points, correct: points > 0, answer, note: entry ? `${entry.rank}. vieta: ${entry.name}` : 'Nav Top 100' }
    }
    case 'estimation': {
      const question = pack.estimation[index]
      let value = sub ? parseNumber(answer) : null
      // In billions, a fully written number ("17 000 000 000" or "17 mljrd") means the same.
      if (value !== null && question.unit.startsWith('mljrd') && value >= 1e6) value /= 1e9
      const points = verdict?.accept === false ? 0 : estimationPoints(value, question.answer, question.tolerance)
      const note = value === null ? 'Nav atbildes' : `Kļūda: ${formatNumber(Math.abs(value - question.answer))}`
      return { points, correct: points > 0, answer: value === null ? answer : formatNumber(value), note }
    }
    case 'rank': {
      const question = pack.rank[index]
      const correct = correctOrder(question)
      const order = sub?.order
      const points = rankPoints(order, correct)
      const exact = (order ?? []).slice(0, RANK_TOP).filter((id, i) => correct[i] === id).length
      return {
        points,
        correct: points > 0,
        answer: (order ?? []).map((id) => question.items.find((i) => i.id === id)?.label ?? '?').join(' → '),
        note: order ? `${exact} no ${RANK_TOP} precīzi` : 'Nav atbildes',
      }
    }
    case 'mystery': {
      // One guess per stage; the first right one counts. An unlocked draft is dropped once closed.
      const guesses = mysteryGuesses(submission).slice(0, sub ? undefined : -1)
      const right = guesses.find((g) => isRightGuess(pack.mystery[index].answers, g))
      const guess = right ?? guesses.at(-1)
      const points = mysteryPoints(!!right, right?.stage)
      return { points, correct: !!right, answer: guess?.text.trim() ?? '', note: guess ? `${guess.stage}. posms` : 'Nav atbildes' }
    }
    case 'final': {
      const correct = !!sub && (verdict ? verdict.accept : matchesAnswer(pack.final[index].answers, answer))
      const wager = sub?.wager ?? 0
      return {
        points: finalPoints(correct, wager),
        correct,
        answer,
        wager,
        note: wager ? `Likme: ${wager}` : 'Bez likmes',
      }
    }
  }
}
