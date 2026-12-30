import { describe, expect, it } from 'vitest'
import { EXPIRY_GRACE_MS, scoresOf, turnPlayerId } from './session.ts'
import { MAX_STAGE } from './scoring.ts'
import { Show } from './testPack.ts'

/** Final starting with everyone on 2000 points. */
const finalShow = () => {
  const show = new Show().goTo(4)
  for (const player of show.session.players) show.do({ type: 'adjustScore', playerId: player.id, delta: 2000, label: 'start' })
  return show
}

const balances = (show: Show) => show.session.players.map((p) => scoresOf(show.session)[p.id])

describe('final wagering', () => {
  it('adds, subtracts, penalises a blank locked answer and leaves non-wagers alone', () => {
    const show = finalShow().next()
    show.send(0, 'SECRET-answer', { wager: 400 }).send(1, 'nepareizi', { wager: 400 }).send(2, '', { wager: 100 }).send(3, 'SECRET-answer')
    expect(show.session.round!.phase).toBe('closed')
    show.next()
    while (!show.session.round!.scored) show.next()
    expect(balances(show)).toEqual([2400, 1600, 1900, 2000])
  })

  it('rejects wagers over the limit and changes to locked submissions', () => {
    const show = finalShow().next()
    show.send(0, 'a', { wager: 401 })
    expect(show.submission(0)).toBeUndefined()
    show.send(0, 'a', { wager: 400 }).send(0, 'b', { wager: 1 })
    expect(show.submission(0)).toMatchObject({ text: 'a', wager: 400 })
    show.do({ type: 'unlock', playerId: show.id(0) }).send(0, 'b', { wager: 1 })
    expect(show.submission(0)).toMatchObject({ text: 'b', wager: 1 })
  })

  it('ignores submissions for a restarted question', () => {
    const show = finalShow().next()
    const oldKey = show.session.round!.key
    show.do({ type: 'restartQuestion' }).next()
    show.do({ type: 'submit', playerId: show.id(0), roundKey: oldKey, source: 'player', text: 'x' })
    expect(show.submission(0)).toBeUndefined()
  })

  it('takes the limit for each question from the balance at its start', () => {
    const show = finalShow().next()
    show.send(0, 'SECRET-answer', { wager: 400 }).do({ type: 'closeRound' }, { type: 'revealAnswer' }, { type: 'applyScores' }, { type: 'nextQuestion' }, { type: 'openRound' })
    show.send(0, 'x', { wager: 481 })
    expect(show.submission(0)).toBeUndefined()
    show.send(0, 'x', { wager: 480 })
    expect(show.submission(0).wager).toBe(480)
  })

  it('allows the full balance on a one-question practice final', () => {
    const show = finalShow()
    show.pack.final.splice(1)
    show.next().send(0, 'SECRET-answer', { wager: 2000 })
    expect(show.session.round!.index).toBe(0)
    expect(show.submission(0).wager).toBe(2000)
  })
})

describe('scoring history', () => {
  const scored = () => {
    const show = new Show().goTo(1).next()
    show.send(0, '98765').send(1, '103765').send(2, '0').do({ type: 'closeRound' }, { type: 'revealAnswer' }, { type: 'applyScores' })
    return show
  }

  it('re-scores after a host correction without counting twice', () => {
    const show = scored()
    expect(balances(show)).toEqual([100, 51, 0, 0])
    show.do({ type: 'applyScores' }).send(2, '98765', { source: 'host' })
    expect(balances(show)).toEqual([100, 51, 100, 0])
  })

  it('undoes and redoes a scoring step', () => {
    const show = scored()
    const entry = show.session.history[0].id
    show.do({ type: 'undo' })
    expect(balances(show)).toEqual([0, 0, 0, 0])
    expect(show.session.round!.scored).toBe(false)
    show.do({ type: 'applyScores' }, { type: 'redo', entryId: entry })
    expect(balances(show)).toEqual([100, 51, 0, 0])
  })

  it('accepts a billion-unit answer written in full', () => {
    const show = new Show().goTo(1)
    show.pack.estimation[0] = { ...show.pack.estimation[0], answer: 17.28, tolerance: 0.0346, unit: 'mljrd. skatījumu' }
    show.next().send(0, '17,28').send(1, '17280000000').send(2, '17,28 mljrd').do({ type: 'closeRound' }, { type: 'revealAnswer' }, { type: 'applyScores' })
    expect(balances(show)).toEqual([100, 100, 100, 0])
  })

  it('removes a restarted game from the totals', () => {
    const show = scored().do({ type: 'restartGame' })
    expect(show.session.step).toBe('intro')
    expect(balances(show)).toEqual([0, 0, 0, 0])
  })
})

describe('round flow', () => {
  it('closes on expiry only after the grace period, and drops unlocked drafts', () => {
    const show = new Show().goTo(1).next()
    show.now = show.session.timer!.endsAt!
    show.do({ type: 'tick' })
    expect(show.session.round!.phase).toBe('open')
    show.now += EXPIRY_GRACE_MS
    show.do({ type: 'tick' })
    expect(show.session.round!.phase).toBe('closed')
    show.send(0, '1')
    expect(show.submission(0)).toBeUndefined()
  })

  it('keeps the time left across pause and resume', () => {
    const show = new Show().goTo(1).next()
    show.now += 10_000
    show.do({ type: 'pause' })
    const left = show.session.timer!.remainingMs
    show.now += 60_000
    show.do({ type: 'tick' }, { type: 'resume' })
    expect(show.session.round!.phase).toBe('open')
    expect(show.session.timer!.endsAt! - show.now).toBe(left)
  })

  it('gives one mystery guess per stage, keeps the first right one and waits for the host', () => {
    const show = new Show().goTo(3).next()
    show.send(0, 'zemene').send(1, 'cits').send(2, 'zemenīte').send(3, 'cits')
    // Everyone has guessed, but only the host moves the picture on.
    expect(show.session.round!.phase).toBe('open')
    show.next()
    show.send(1, 'zemene').send(1, 'cits').send(0, 'cits').send(2, 'cits')
    while (show.session.round!.stage < MAX_STAGE) show.next()
    show.now = show.session.timer!.endsAt! + EXPIRY_GRACE_MS
    show.do({ type: 'tick' })
    expect(show.session.round!.phase).toBe('open')
    show.do({ type: 'verdict', playerId: show.id(2), verdict: { accept: true }, stage: 1 })
    show.next().next().next()
    expect(balances(show)).toEqual([100, 80, 100, 0])
  })

  it('accepts exactly five different items in Rank It!', () => {
    const show = new Show().goTo(2).next()
    show.send(0, '', { order: ['i0', 'i1', 'i2', 'i3'] }).send(0, '', { order: ['i0', 'i0', 'i1', 'i2', 'i3'] })
    expect(show.submission(0)).toBeUndefined()
    show.send(0, '', { order: ['i0', 'i1', 'i2', 'i3', 'i6'] })
    expect(show.submission(0).locked).toBe(true)
  })

  it('lets only the active player answer in turn mode', () => {
    const show = new Show()
    show.do({ type: 'setSettings', settings: { pointlessMode: 'turns' } }).goTo(0).next()
    show.send(1, 'alias 5')
    expect(show.submission(1)).toBeUndefined()
    show.send(0, 'alias 5')
    expect(turnPlayerId(show.session, show.session.round!)).toBe(show.id(1))
    show.now = show.session.timer!.endsAt! + EXPIRY_GRACE_MS
    show.do({ type: 'tick' })
    expect(turnPlayerId(show.session, show.session.round!)).toBe(show.id(2))
    show.send(2, 'alias 7').send(3, 'alias 9')
    expect(show.session.round!.phase).toBe('closed')
  })

  it('plays a whole show through to the winner within the per-game caps', () => {
    const show = new Show().do({ type: 'startShow' })
    const perGame: number[] = []
    for (let guard = 0; show.session.step !== 'winner' && guard < 1600; guard++) {
      const { round, step } = show.session
      if (round?.phase === 'open' && !round.submissions[show.id(0)]) {
        const answer = { pointless: 'alias 100', estimation: '98765', rank: '', mystery: 'Zemene', final: 'Venēra' }[round.game]
        show.send(0, answer, { order: round.game === 'rank' ? ['i0', 'i1', 'i2', 'i3', 'i4'] : undefined, wager: round.game === 'final' ? 1 : undefined })
        continue
      }
      if (step === 'leaderboard') perGame.push(scoresOf(show.session)[show.id(0)])
      show.next()
    }
    expect(show.session.step).toBe('winner')
    expect(perGame).toEqual([1200, 2400, 3600, 4800])
    expect(scoresOf(show.session)[show.id(0)]).toBe(4820)
  })

  it('keeps played games in place when reordering', () => {
    const show = new Show().goTo(1)
    show.do({ type: 'setOrder', order: ['mystery', 'rank', 'estimation', 'pointless'] })
    expect(show.session.order).toEqual(['pointless', 'estimation', 'mystery', 'rank'])
  })
})
