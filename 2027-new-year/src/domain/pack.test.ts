import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { practicePack } from '../../content/practice-pack.ts'
import { createRenderer } from '../../server/images.ts'
import { matchPointless, matchesAnswer } from './matching.ts'
import { parsePack, validatePack } from './pack.ts'
import { estimationPoints } from './scoring.ts'
import { testPack } from './testPack.ts'

describe('pack validation', () => {
  it('rejects broken packs with a readable reason', () => {
    expect(validatePack(testPack()).errors).toEqual([])
    const short = testPack()
    short.pointless[0].entries.pop()
    short.rank[1].items[0].value = short.rank[1].items[1].value
    short.estimation[2].tolerance = 0
    short.final[0].difficulty = 4
    expect(validatePack(short).errors).toHaveLength(4)
    expect(parsePack('{').errors).toEqual(['Fails nav derīgs JSON.'])
  })
})

describe('included question pack', () => {
  const { pack, errors } = parsePack(readFileSync('content/pack.json', 'utf8'))

  it('passes validation and ships every picture', () => {
    expect(errors).toEqual([])
    for (const q of pack!.mystery) expect(existsSync(`content${q.image}`)).toBe(true)
  })

  describe('practice question pack', () => {
    it('has one different question for each game and is not valid as a live pack', () => {
      const live = parsePack(readFileSync('content/pack.json', 'utf8')).pack!
      expect(validatePack(practicePack, true).errors).toEqual([])
      expect(validatePack(practicePack).errors).toHaveLength(5)
      for (const game of ['pointless', 'estimation', 'rank', 'mystery', 'final'] as const) {
        expect(practicePack[game]).toHaveLength(1)
        const liveIds = live[game].map((q) => q.id)
        for (const q of practicePack[game]) expect(liveIds).not.toContain(q.id)
      }
      const livePrompts = [...live.pointless, ...live.estimation, ...live.rank, ...live.final].map((q) => q.prompt)
      for (const q of [...practicePack.pointless, ...practicePack.estimation, ...practicePack.rank, ...practicePack.final]) {
        expect(livePrompts).not.toContain(q.prompt)
      }
    })

    it('scores year guesses by distance, not as a percentage of the year', () => {
      for (const q of practicePack.estimation.filter((e) => e.unit === 'gads')) {
        expect(estimationPoints(q.answer - 1, q.answer, q.tolerance)).toBe(97)
        expect(estimationPoints(q.answer - 30, q.answer, q.tolerance)).toBe(0)
      }
    })

    it('renders all five stages of its picture from bundled files', async () => {
      const render = createRenderer('content')
      for (const q of practicePack.mystery) {
        const images = await Promise.all(q.crops.map((crop) => render(q.image, crop)))
        expect(new Set(images.map((image) => image.toString('base64'))).size).toBe(5)
      }
    })
  })

  it('accepts the listed names of its own answers', () => {
    for (const q of pack!.mystery) for (const answer of q.answers) expect(matchesAnswer(q.answers, answer)).toBe(true)
    // Latvian country names typed without diacritics still match.
    const countries = pack!.pointless.find((q) => q.id === 'p-area')!.entries
    expect(matchPointless(countries, 'indija').entry?.name).toBe('Indija')
    expect(matchPointless(countries, 'ASV').entry?.name).toBe('Amerikas Savienotās Valstis')
    expect(matchPointless(countries, 'vacija').entry?.name).toBe('Vācija')
  })
})
