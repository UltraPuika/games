import { FINAL_DIFFICULTY } from './scoring.ts'
import { createSession, primaryStep, reduce, type Action } from './session.ts'
import type { Pack, Session } from './types.ts'

const range = (n: number) => Array.from({ length: n }, (_, i) => i)

/** Synthetic pack whose secret strings are easy to search for in serialized output. */
export const testPack = (): Pack => ({
  formatVersion: 1,
  title: 'Tests',
  pointless: range(12).map((q) => ({
    id: `p${q}`,
    prompt: `Pointless ${q}`,
    metric: 'Metrika',
    datasetDate: '2024',
    sourceName: 'Avots',
    sourceUrl: 'https://example.org/p',
    entries: range(100).map((i) => ({ rank: i + 1, name: `SECRET-entry-${i + 1}`, aliases: [`alias ${i + 1}`] })),
  })),
  estimation: range(12).map((q) => ({
    id: `e${q}`,
    prompt: `Estimate ${q}`,
    answer: 98765,
    unit: 'm',
    tolerance: 100,
    sourceUrl: 'https://example.org/e',
    explanation: 'SECRET-explanation',
  })),
  rank: range(12).map((q) => ({
    id: `r${q}`,
    prompt: `Rank ${q}`,
    metric: 'Metrika',
    direction: 'asc' as const,
    unit: 'x',
    sourceUrl: 'https://example.org/r',
    explanation: 'SECRET-explanation',
    items: range(7).map((i) => ({ id: `i${i}`, label: `Item ${i}`, value: 7771 + i })),
  })),
  mystery: range(12).map((q) => ({
    id: `m${q}`,
    prompt: 'What is it?',
    image: `/media/m${q}.jpg`,
    crops: range(5).map((i) => ({ x: 0.5, y: 0.5, zoom: 10 - i * 2 })),
    answers: ['SECRET-subject', 'Zemene'],
    explanation: 'SECRET-explanation',
    credit: 'SECRET-credit',
    sourceUrl: 'https://example.org/m',
  })),
  final: range(20).map((i) => ({
    id: `f${i}`,
    category: 'Kategorija',
    difficulty: FINAL_DIFFICULTY[i] as 1 | 2 | 3 | 4,
    prompt: `Final ${i}`,
    answers: ['SECRET-answer', 'Venēra'],
    explanation: 'SECRET-explanation',
    sourceUrl: 'https://example.org/f',
  })),
})

export class Show {
  pack = testPack()
  session: Session = createSession()
  now = 1_000_000

  constructor(names = ['Anna', 'Bruno', 'Cēzars', 'Dace']) {
    for (const name of names) this.do({ type: 'addPlayer', name })
  }

  do(...actions: Action[]) {
    for (const action of actions) this.session = reduce(this.session, this.pack, action, ++this.now)
    return this
  }

  next() {
    return this.do(...primaryStep(this.session, this.pack)!.actions)
  }

  id(index: number) {
    return this.session.players[index].id
  }

  send(player: number, text: string, extra: { wager?: number; order?: string[]; source?: 'host' } = {}) {
    return this.do({
      type: 'submit',
      playerId: this.id(player),
      roundKey: this.session.round!.key,
      source: extra.source ?? 'player',
      text,
      wager: extra.wager,
      order: extra.order,
    })
  }

  /** Skips forward to the given game's first question, still unopened. */
  goTo(gameIndex: number) {
    if (this.session.step === 'lobby') this.do({ type: 'startShow' })
    while (this.session.gameIndex < gameIndex) this.do({ type: 'skipGame' })
    return this.do({ type: 'startGame' })
  }

  submission(player: number) {
    return this.session.round!.submissions[this.id(player)]
  }
}
