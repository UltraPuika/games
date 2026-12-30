import { describe, expect, it } from 'vitest'
import { matchPointless, matchesAnswer, parseNumber } from './matching.ts'
import { estimationPoints, finalPoints, maxWager, mysteryPoints, pointlessPoints, rankPoints } from './scoring.ts'

describe('Pointless', () => {
  it('awards the rank itself, and nothing outside the Top 100', () => {
    expect([1, 2, 50, 100, 101, null].map(pointlessPoints)).toEqual([1, 2, 50, 100, 0, 0])
  })

  const entries = [
    { rank: 1, name: 'Ķīna', aliases: ['China'] },
    { rank: 2, name: 'Nigēra', aliases: ['Niger'] },
    { rank: 3, name: 'Nigērija', aliases: ['Nigeria'] },
    { rank: 4, name: 'Stay', aliases: [] },
    { rank: 5, name: 'Stay', aliases: [] },
  ]

  it('accepts aliases and missing diacritics', () => {
    expect(matchPointless(entries, ' kina ').entry?.rank).toBe(1)
    expect(matchPointless(entries, 'CHINA').entry?.rank).toBe(1)
    expect(matchPointless(entries, 'nigerija').entry?.rank).toBe(3)
  })

  it('only suggests near misses and ambiguous names', () => {
    const typo = matchPointless(entries, 'Nigerja')
    expect(typo.entry).toBeNull()
    expect(typo.suggestions.map((e) => e.rank)).toContain(3)
    expect(matchPointless(entries, 'Stay')).toMatchObject({ entry: null, suggestions: [{ rank: 4 }, { rank: 5 }] })
    expect(matchPointless(entries, '').suggestions).toEqual([])
  })
})

describe('Estimation', () => {
  it('gives 100 within one tolerance and one point less per further tolerance', () => {
    expect(estimationPoints(330, 330, 1)).toBe(100)
    expect(estimationPoints(331, 330, 1)).toBe(100)
    expect(estimationPoints(328.5, 330, 1)).toBe(99)
    expect(estimationPoints(340, 330, 1)).toBe(91)
    expect(estimationPoints(430, 330, 1)).toBe(1)
    expect(estimationPoints(430.5, 330, 1)).toBe(0)
    expect(estimationPoints(9999, 330, 1)).toBe(0)
    // Decimal noise must not cost a point exactly on a boundary.
    expect(estimationPoints(9.6, 9.58, 0.02)).toBe(100)
    expect(estimationPoints(null, 330, 1)).toBe(0)
  })

  it('parses Latvian and English number formats', () => {
    expect(parseNumber('1 872 000')).toBe(1_872_000)
    expect(parseNumber('368,5')).toBe(368.5)
    expect(parseNumber('368.5')).toBe(368.5)
    expect(parseNumber('1.872.000')).toBe(1_872_000)
    expect(parseNumber('1,872,000')).toBe(1_872_000)
    expect(parseNumber('1,9 milj.')).toBe(1_900_000)
    expect(parseNumber('40 tūkst')).toBe(40_000)
    expect(parseNumber('25 000 €')).toBe(25_000)
    expect(parseNumber('€24,6 tūkst.')).toBe(24_600)
    expect(parseNumber('daudz')).toBeNull()
    expect(parseNumber('')).toBeNull()
  })
})

describe('Rank It!', () => {
  const correct = ['a', 'b', 'c', 'd', 'e', 'f', 'g']

  it('scores only the true top five: 20 for an exact place, 10 for one off', () => {
    expect(rankPoints(['a', 'b', 'c', 'd', 'e'], correct)).toBe(100)
    expect(rankPoints(['b', 'a', 'c', 'd', 'e'], correct)).toBe(80)
    expect(rankPoints(['e', 'd', 'c', 'b', 'a'], correct)).toBe(20)
    // Sixth and seventh never earn points, even next to fifth place.
    expect(rankPoints(['a', 'b', 'c', 'd', 'f'], correct)).toBe(80)
    expect(rankPoints(['f', 'g', 'a', 'b', 'c'], correct)).toBe(0)
    expect(rankPoints(undefined, correct)).toBe(0)
  })
})

describe('Mystery Picture', () => {
  it('pays less at each reveal stage', () => {
    expect([1, 2, 3, 4, 5].map((stage) => mysteryPoints(true, stage))).toEqual([100, 80, 60, 40, 20])
    expect(mysteryPoints(false, 1)).toBe(0)
  })
})

describe('Final', () => {
  it('limits wagers by question, allowing all-in only on the last', () => {
    const limits = Array.from({ length: 20 }, (_, q) => maxWager(2000, q))
    expect(limits.slice(0, 4)).toEqual([400, 400, 500, 500])
    expect(limits.slice(-3)).toEqual([1600, 1800, 2000])
    expect(limits.every((limit, q) => q === 0 || limit >= limits[q - 1])).toBe(true)
  })

  it('rounds down, keeps a 1 point minimum and blocks empty balances', () => {
    expect(maxWager(999, 0)).toBe(199)
    expect(maxWager(3, 0)).toBe(1)
    expect(maxWager(0, 7)).toBe(0)
    expect(maxWager(-5, 7)).toBe(0)
  })

  it('adds or subtracts the wager', () => {
    expect(finalPoints(true, 400)).toBe(400)
    expect(finalPoints(false, 400)).toBe(-400)
    expect(finalPoints(true, undefined)).toBe(0)
  })

  it('accepts listed alternatives', () => {
    expect(matchesAnswer(['Venēra', 'Venus'], 'venera')).toBe(true)
    expect(matchesAnswer(['3', 'Trīs'], 'tris')).toBe(true)
    expect(matchesAnswer(['3'], '3.0')).toBe(true)
    expect(matchesAnswer(['Venēra'], 'Mars')).toBe(false)
    expect(matchesAnswer(['Venēra'], '')).toBe(false)
  })
})
