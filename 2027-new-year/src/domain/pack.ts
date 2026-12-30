import { QUAL_GAMES } from './types.ts'
import type { GameId, Pack } from './types.ts'
import { normalize } from './matching.ts'
import { FINAL_DIFFICULTY, MAX_STAGE, RANK_ITEMS, correctOrder } from './scoring.ts'

export const QUESTION_COUNTS: Record<GameId, number> = {
  pointless: 12,
  estimation: 12,
  rank: 12,
  mystery: 12,
  final: 20,
}

export interface PackCheck {
  errors: string[]
  warnings: string[]
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isText = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0

const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)

const isWebUrl = (value: unknown): boolean => isText(value) && /^https?:\/\/[^\s]+$/.test(value) && URL.canParse(value)

const isImage = (value: unknown): boolean => isText(value) && /^(\/media\/[\w.-]+$|https?:\/\/|data:image\/)/.test(value)

export const PRACTICE_QUESTION_COUNT = 1

export const validatePack = (input: unknown, practice = false): PackCheck => {
  const errors: string[] = []
  const warnings: string[] = []
  const done = () => ({ errors, warnings })
  if (!isObject(input)) return { errors: ['Fails nesatur JSON objektu.'], warnings }
  if (input.formatVersion !== 1) errors.push('formatVersion jābūt 1.')
  if (!isText(input.title)) errors.push('Trūkst nosaukuma (title).')

  const ids = new Set<string>()
  const need = (where: string, ok: boolean, message: string) => {
    if (!ok) errors.push(`${where}: ${message}`)
  }

  for (const game of [...QUAL_GAMES, 'final'] as GameId[]) {
    const list = input[game]
    const count = practice ? PRACTICE_QUESTION_COUNT : QUESTION_COUNTS[game]
    if (!Array.isArray(list) || list.length !== count) {
      errors.push(`${game}: jābūt tieši ${count} jautājumiem.`)
      continue
    }
    list.forEach((q: unknown, index) => {
      const where = `${game} #${index + 1}`
      if (!isObject(q)) return void errors.push(`${where}: nav objekts.`)
      need(where, isText(q.id) && !ids.has(q.id as string), 'trūkst unikāla id.')
      ids.add(q.id as string)
      need(where, isText(q.prompt), 'trūkst jautājuma (prompt).')
      need(where, isWebUrl(q.sourceUrl), 'nederīgs avota URL (sourceUrl).')
      if (game !== 'pointless') need(where, isText(q.explanation), 'trūkst skaidrojuma.')

      if (game === 'pointless') {
        need(where, isText(q.metric) && isText(q.datasetDate) && isText(q.sourceName), 'trūkst metric, datasetDate vai sourceName.')
        const entries = q.entries
        if (!Array.isArray(entries) || entries.length !== 100) return void errors.push(`${where}: sarakstā jābūt tieši 100 atbildēm.`)
        const names = new Map<string, number>()
        let previous = 0
        for (const [i, entry] of entries.entries()) {
          if (!isObject(entry) || !isText(entry.name) || !Array.isArray(entry.aliases) || !entry.aliases.every((a) => typeof a === 'string')) {
            return void errors.push(`${where}: ${i + 1}. ieraksts ir nederīgs.`)
          }
          // Ties share a rank; otherwise the rank equals the position in the list.
          if (entry.rank !== i + 1 && !(i > 0 && entry.rank === previous)) {
            return void errors.push(`${where}: ${i + 1}. ieraksta vieta (rank) neatbilst secībai.`)
          }
          previous = entry.rank as number
          for (const name of new Set([entry.name, ...(entry.aliases as string[])].map(normalize))) {
            const other = names.get(name)
            if (name && other !== undefined) warnings.push(`${where}: "${name}" atbilst ${other}. un ${previous}. vietai — jāvērtē vadītājam.`)
            names.set(name, previous)
          }
        }
      }
      if (game === 'estimation') {
        need(where, isNumber(q.answer), 'answer jābūt skaitlim.')
        need(where, isNumber(q.tolerance) && q.tolerance > 0, 'tolerance jābūt pozitīvai.')
        need(where, typeof q.unit === 'string', 'trūkst mērvienības (unit).')
      }
      if (game === 'rank') {
        need(where, q.direction === 'asc' || q.direction === 'desc', "direction jābūt 'asc' vai 'desc'.")
        need(where, isText(q.metric) && typeof q.unit === 'string', 'trūkst metric vai unit.')
        const items = q.items
        if (!Array.isArray(items) || items.length !== RANK_ITEMS || !items.every((i) => isObject(i) && isText(i.id) && isText(i.label) && isNumber(i.value))) {
          return void errors.push(`${where}: vajag ${RANK_ITEMS} vienumus ar id, label un skaitlisku value.`)
        }
        need(where, new Set(items.map((i) => i.id)).size === RANK_ITEMS, 'vienumu id jābūt unikāliem.')
        need(where, new Set(items.map((i) => i.value)).size === RANK_ITEMS, 'vērtībām jābūt atšķirīgām.')
        need(where, correctOrder(q as never).length === RANK_ITEMS, 'secību nevar noteikt.')
      }
      if (game === 'mystery') {
        need(where, isImage(q.image), 'image jābūt /media/…, http(s) vai data:image adresei.')
        need(where, isText(q.credit), 'trūkst attēla autora (credit).')
        need(
          where,
          Array.isArray(q.crops) && q.crops.length === MAX_STAGE && q.crops.every((c) => isObject(c) && isNumber(c.x) && isNumber(c.y) && isNumber(c.zoom) && c.zoom >= 1 && c.x >= 0 && c.x <= 1 && c.y >= 0 && c.y <= 1),
          `vajag ${MAX_STAGE} izgriezumus (x, y no 0 līdz 1; zoom ≥ 1).`,
        )
      }
      if (game === 'mystery' || game === 'final') {
        need(where, Array.isArray(q.answers) && q.answers.length > 0 && q.answers.every(isText), 'vajag vismaz vienu pieņemamu atbildi (answers).')
      }
      if (game === 'final') {
        const difficulty = practice ? index + 1 : FINAL_DIFFICULTY[index]
        need(where, q.difficulty === difficulty, `grūtībai (difficulty) jābūt ${difficulty}.`)
        need(where, isText(q.category), 'trūkst kategorijas.')
      }
    })
  }
  return done()
}

export const parsePack = (json: string): { pack?: Pack } & PackCheck => {
  let data: unknown
  try {
    data = JSON.parse(json)
  } catch {
    return { errors: ['Fails nav derīgs JSON.'], warnings: [] }
  }
  const check = validatePack(data)
  return check.errors.length ? check : { ...check, pack: data as Pack }
}
