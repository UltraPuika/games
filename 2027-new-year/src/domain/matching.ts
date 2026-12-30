import type { PointlessEntry } from './types.ts'

export const normalize = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/\p{Mn}/gu, '')
    .toLowerCase()
    .replace(/&/g, ' un ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/^the /, '')

const squash = (text: string): string => normalize(text).replace(/ /g, '')

/**
 * Parses numbers as typed in Latvian or English: "37 400 000", "37,4", "1.000.000", "3,5 milj".
 * A single "," or "." is always a decimal separator.
 */
export const parseNumber = (raw: string): number | null => {
  let text = raw.trim().toLowerCase().replace(/[\s'’]/g, '').replace(/€|eiro|eur/g, '')
  let factor = 1
  const suffix = /(tūkst(?:oši|ošu)?|tukst|milj(?:ards|ardi|ardu)|mljrd|miljrd|milj(?:ons|oni|onu)?|mlj)\.?$/.exec(text)
  if (suffix) {
    const word = suffix[1]
    factor = /^t/.test(word) ? 1e3 : /^(miljard|mljrd|miljrd)/.test(word) ? 1e9 : 1e6
    text = text.slice(0, suffix.index)
  }
  const commas = text.split(',').length - 1
  const dots = text.split('.').length - 1
  if (commas && dots) {
    const decimal = text.lastIndexOf(',') > text.lastIndexOf('.') ? ',' : '.'
    text = text.split(decimal === ',' ? '.' : ',').join('').replace(',', '.')
  } else if (commas > 1) text = text.split(',').join('')
  else if (dots > 1) text = text.split('.').join('')
  else text = text.replace(',', '.')
  if (!/^-?(\d+(\.\d*)?|\.\d+)$/.test(text)) return null
  return Number(text) * factor
}

const editDistance = (a: string, b: string): number => {
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const current = [i]
    for (let j = 1; j <= b.length; j++) {
      current[j] = Math.min(
        previous[j] + 1,
        current[j - 1] + 1,
        previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      )
    }
    previous = current
  }
  return previous[b.length]
}

const looksLike = (input: string, candidate: string): boolean => {
  const allowed = input.length >= 9 ? 2 : input.length >= 4 ? 1 : 0
  if (allowed && Math.abs(input.length - candidate.length) <= allowed) {
    if (editDistance(input, candidate) <= allowed) return true
  }
  return input.length >= 4 && candidate.includes(input)
}

export interface PointlessMatch {
  entry: PointlessEntry | null
  /** Near misses for the host to confirm. They never score automatically. */
  suggestions: PointlessEntry[]
}

export const matchPointless = (entries: PointlessEntry[], text: string): PointlessMatch => {
  const input = squash(text)
  if (!input) return { entry: null, suggestions: [] }
  const names = (e: PointlessEntry) => [e.name, ...e.aliases].map(squash)
  const exact = entries.filter((e) => names(e).includes(input))
  if (exact.length === 1) return { entry: exact[0], suggestions: [] }
  const primary = exact.filter((e) => squash(e.name) === input)
  if (primary.length === 1) return { entry: primary[0], suggestions: [] }
  if (exact.length) return { entry: null, suggestions: exact }
  return {
    entry: null,
    suggestions: entries.filter((e) => names(e).some((n) => looksLike(input, n))).slice(0, 4),
  }
}

export const matchesAnswer = (accepted: string[], text: string): boolean => {
  const input = squash(text)
  if (!input) return false
  const number = parseNumber(text)
  return accepted.some(
    (answer) => squash(answer) === input || (number !== null && parseNumber(answer) === number),
  )
}
