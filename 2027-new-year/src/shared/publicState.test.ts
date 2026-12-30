import { describe, expect, it } from 'vitest'
import { toPlayerView, toPublicState } from './publicState.ts'
import { Show } from '../domain/testPack.ts'

const extras = { joinUrl: 'http://192.168.1.2:4173/#/play', connectedIds: [] }

const tvJson = (show: Show) => JSON.stringify(toPublicState(show.session, show.pack, extras))
const phoneJson = (show: Show, player: number) => JSON.stringify(toPlayerView(show.session, show.pack, show.id(player)))

/** Answers, explanations and other players' inputs that must stay private until reveal. */
const SECRETS = ['SECRET', '98765', 'PRIVATE-guess', '"wager"', '7771', '"answers"', '"entries"', '/media/']

const expectPrivate = (json: string) => {
  for (const secret of SECRETS) expect(json).not.toContain(secret)
}

describe('public state', () => {
  it.each([0, 1, 2, 3, 4])('leaks nothing before the reveal in game %i', (gameIndex) => {
    const show = new Show().goTo(gameIndex)
    if (gameIndex === 4) show.do({ type: 'adjustScore', playerId: show.id(0), delta: 500, label: 'start' })
    const check = () => {
      expectPrivate(tvJson(show))
      expectPrivate(phoneJson(show, 1))
    }
    check()
    show.next()
    check()
    show.send(0, 'PRIVATE-guess', {
      wager: gameIndex === 4 ? 77 : undefined,
      order: gameIndex === 2 ? ['i4', 'i3', 'i2', 'i1', 'i0'] : undefined,
    })
    check()
    show.do({ type: 'closeRound' })
    check()
  })

  it('shows final results one player at a time', () => {
    const show = new Show().goTo(4)
    show.do({ type: 'adjustScore', playerId: show.id(0), delta: 500, label: 'start' }).next()
    show.send(0, 'PRIVATE-guess', { wager: 100 }).send(1, 'PRIVATE-other').do({ type: 'closeRound' }, { type: 'revealAnswer' })
    expect(tvJson(show)).toContain('SECRET-answer')
    expect(tvJson(show)).not.toContain('PRIVATE')
    // Lowest balance first, so the leader (player 0) is still hidden.
    show.next()
    expect(tvJson(show)).toContain('PRIVATE-other')
    expect(tvJson(show)).not.toContain('PRIVATE-guess')
  })

  it('shows a phone only its own wager', () => {
    const show = new Show().goTo(4)
    show.do({ type: 'adjustScore', playerId: show.id(0), delta: 500, label: 'start' }).next()
    show.send(0, 'PRIVATE-guess', { wager: 100 })
    expect(phoneJson(show, 0)).toContain('PRIVATE-guess')
    expect(phoneJson(show, 1)).not.toContain('PRIVATE-guess')
  })

  it('gives the mystery crop to TV and phones only once the round opens', () => {
    const show = new Show().goTo(3)
    expect(tvJson(show)).not.toContain('/api/image')
    expect(phoneJson(show, 0)).not.toContain('/api/image')
    show.next()
    expect(tvJson(show)).toContain('&v=1')
    expect(phoneJson(show, 0)).toContain('&v=1')
  })
})
