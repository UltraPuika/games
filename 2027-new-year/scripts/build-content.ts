/**
 * Builds content/pack.json and content/media/ from the published sources.
 * Rankings are parsed from the source data, never typed by hand.
 * Run with `npm run content`; responses are cached in scripts/.cache.
 */
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { createInterface } from 'node:readline'
import { Readable } from 'node:stream'
import { fileURLToPath } from 'node:url'
import { createGunzip } from 'node:zlib'
import { parse, type HTMLElement } from 'node-html-parser'
import sharp from 'sharp'
import { validatePack } from '../src/domain/pack.ts'
import type { Pack, PointlessQuestion } from '../src/domain/types.ts'
import { BREEDS } from './breeds.ts'
import * as handmade from './questions.ts'

const project = join(dirname(fileURLToPath(import.meta.url)), '..')
const cacheDir = join(project, 'scripts', '.cache')
const mediaDir = join(project, 'content', 'media')
mkdirSync(cacheDir, { recursive: true })
mkdirSync(mediaDir, { recursive: true })

const today = new Date().toISOString().slice(0, 10)
const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms))
const problems: string[] = []

// ---------- Fetching ----------

const request = async (url: string, accept = '*/*'): Promise<Response> => {
  for (let attempt = 1; ; attempt++) {
    const response = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0 (GameNightContentBuilder/1.0; private party game)', Accept: accept },
    }).catch((error: Error) => {
      if (attempt >= 6) throw new Error(`${error.message} ${url}`)
      return null
    })
    if (response?.ok) return response
    if (response && (attempt >= 6 || (response.status !== 429 && response.status < 500))) throw new Error(`${response.status} ${url}`)
    const wait = Number(response?.headers.get('retry-after')) || attempt * 15
    console.log(`  ${response?.status ?? 'tīkla kļūda'}, gaida ${wait} s…`)
    await sleep(wait * 1000)
  }
}

const get = async (url: string, accept?: string): Promise<string> => {
  const file = join(cacheDir, createHash('sha1').update(url).digest('hex'))
  if (existsSync(file)) return readFileSync(file, 'utf8')
  await sleep(1200)
  const text = await (await request(url, accept)).text()
  writeFileSync(file, text)
  return text
}

const getJson = async <T = any>(url: string, accept = 'application/json'): Promise<T> => JSON.parse(await get(url, accept))

// ---------- Helpers ----------

const chunk = <T>(list: T[], size: number): T[][] =>
  Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size))

const unique = (names: (string | undefined)[]): string[] => [...new Set(names.map((n) => n?.trim()).filter((n): n is string => !!n))]

const num = (value: number, digits = 0) => value.toLocaleString('lv-LV', { maximumFractionDigits: digits })

const clean = (node: HTMLElement | undefined) => (node?.text ?? '').replace(/\[[^\]]*\]/g, '').replace(/\s+/g, ' ').trim()

const firstNumber = (text: string) => Number(/\d[\d,]*(\.\d+)?/.exec(text)?.[0].replace(/,/g, '') ?? NaN)

const cellRows = (doc: HTMLElement, selector = 'table tr') => doc.querySelectorAll(selector).map((tr) => tr.querySelectorAll('th, td'))

/** Competition ranking over a list sorted by the published value: equal values share a rank. */
const top100 = <T>(id: string, rows: T[], value: (row: T) => number) => {
  if (rows.length < 100) throw new Error(`${id}: tikai ${rows.length} rindas`)
  const sorted = [...rows].sort((a, b) => value(b) - value(a))
  if (sorted.length > 100 && value(sorted[100]) === value(sorted[99])) console.log(`  ${id}: neizšķirts 100. vietā`)
  let rank = 0
  return sorted.slice(0, 100).map((row, i) => {
    if (i === 0 || value(row) !== value(sorted[i - 1])) rank = i + 1
    return { row, rank }
  })
}

// ---------- Latvian names from Wikidata ----------

interface Names {
  lv?: string
  all: string[]
}

const capitalize = (text: string) => text[0].toLocaleUpperCase('lv') + text.slice(1)

const wikidataNames = async (ids: string[]): Promise<Map<string, Names>> => {
  const result = new Map<string, Names>()
  for (const group of chunk(unique(ids), 50)) {
    const data = await getJson(
      `https://www.wikidata.org/w/api.php?action=wbgetentities&format=json&props=labels|aliases&languages=lv|en&ids=${group.join('|')}`,
    )
    for (const [id, entity] of Object.entries<any>(data.entities ?? {})) {
      const label: string | undefined = entity.labels?.lv?.value
      const lv = label && capitalize(label)
      // Very short aliases (codes, abbreviations) match unrelated answers.
      const aliases = [...(entity.aliases?.lv ?? []), ...(entity.aliases?.en ?? [])].map((a: any) => a.value as string).filter((a) => a.length > 3)
      result.set(id, { lv, all: unique([lv, entity.labels?.en?.value, ...aliases]) })
    }
  }
  return result
}

/** Latvian and English names for English Wikipedia article titles. */
const namesForTitles = async (titles: string[]): Promise<Map<string, Names>> => {
  const qids = new Map<string, string>()
  for (const group of chunk(unique(titles), 50)) {
    const data = await getJson(
      `https://en.wikipedia.org/w/api.php?action=query&format=json&formatversion=2&redirects=1&prop=pageprops&ppprop=wikibase_item|disambiguation&titles=${encodeURIComponent(group.join('|'))}`,
    )
    const forward = new Map<string, string>()
    for (const step of [...(data.query.normalized ?? []), ...(data.query.redirects ?? [])]) forward.set(step.from, step.to)
    const pages = new Map<string, any>(data.query.pages.map((p: any) => [p.title, p.pageprops]))
    for (const title of group) {
      let target = title
      for (let i = 0; i < 3 && forward.has(target); i++) target = forward.get(target)!
      const props = pages.get(target)
      if (props?.wikibase_item && props.disambiguation === undefined) qids.set(title, props.wikibase_item)
    }
  }
  const names = await wikidataNames([...qids.values()])
  return new Map([...qids].flatMap(([title, qid]) => (names.has(qid) ? [[title, names.get(qid)!] as const] : [])))
}

// ---------- Sources ----------

const SPOTIFY = 'List_of_Spotify_streaming_records'
const ACTORS = 'https://www.the-numbers.com/box-office-star-records/worldwide/lifetime-acting/top-grossing-leading-stars'
const DOGS = 'https://www.akc.org/expert-advice/dog-breeds/most-popular-dog-breeds-2025/'
const COMPANIES = 'https://companiesmarketcap.com/'
const NAMES_DATASET = 'https://data.gov.lv/dati/dataset/personu-vardi'
const IMDB = 'https://datasets.imdbws.com/'
const FIFA = 'https://inside.fifa.com/fifa-rankings/world-ranking/men'
const FIFA_DATA = 'https://en.wikipedia.org/w/index.php?title=Module:SportsRankings/data/FIFA_World_Rankings&action=raw'
const PLACES = 'https://data.stat.gov.lv/api/v1/lv/OSP_PUB/START/POP/IR/IRS/IRS051'
const FORBES = 'https://www.forbes.com/real-time-billionaires/'
const WEBSITES = 'https://www.semrush.com/website/top/'

const wikiPage = async (title: string) => {
  const data = await getJson(
    `https://en.wikipedia.org/w/api.php?action=parse&format=json&formatversion=2&redirects=1&prop=text|revid&page=${encodeURIComponent(title)}`,
  )
  const doc = parse(data.parse.text)
  doc.querySelectorAll('style, sup, .reference, .sortkey, [style*="display:none"]').forEach((n) => n.remove())
  return { doc, url: `https://en.wikipedia.org/w/index.php?title=${title}&oldid=${data.parse.revid}` }
}

const spotify = async () => {
  const { doc, url } = await wikiPage(SPOTIFY)
  const rows = cellRows(doc.querySelectorAll('table.wikitable')[0], 'tr')
    .filter((c) => c.length >= 4 && /^\d+$/.test(clean(c[0])))
    .map((c) => ({ title: clean(c[1]).replace(/"/g, ''), artist: clean(c[2]), value: firstNumber(clean(c[3])) }))
  return { rows, url }
}

const actors = async () =>
  cellRows(parse(await get(ACTORS)))
    .filter((c) => /^\d+$/.test(clean(c[0])))
    .map((c) => ({ name: clean(c[1]), value: firstNumber(clean(c[2])), movies: clean(c[3]) }))

/** Number of people in the population register who have each given name. */
const givenNames = async () => {
  const data = await getJson('https://data.gov.lv/dati/api/3/action/package_show?id=personu-vardi')
  const latest = data.result.resources
    .filter((r: any) => /^Vardi-dz-\d{8}\.csv$/i.test(r.name))
    .sort((a: any, b: any) => b.name.localeCompare(a.name))[0]
  const counts = { VĪRIETIS: new Map<string, number>(), SIEVIETE: new Map<string, number>() }
  for (const line of (await get(latest.url)).split(/\r?\n/)) {
    const match = /^"(.*)","(VĪRIETIS|SIEVIETE)",(\d+)$/.exec(line)
    if (!match) continue
    const [, names, gender, count] = match
    const map = counts[gender as keyof typeof counts]
    for (const name of new Set(names.split(/\s+/))) {
      if (name.length < 2) continue
      const titled = name.split('-').map((part) => (part ? part[0] + part.slice(1).toLocaleLowerCase('lv') : part)).join('-')
      map.set(titled, (map.get(titled) ?? 0) + Number(count))
    }
  }
  const date = /(\d{4})(\d{2})(\d{2})/.exec(latest.name)!
  return { male: counts.VĪRIETIS, female: counts.SIEVIETE, date: `${date[1]}-${date[2]}-${date[3]}` }
}

// ---------- Pointless ----------

/** Streams one of IMDb's gzipped TSV files (the title list is too large to hold as one string). */
const imdbRows = async function* (file: string): AsyncGenerator<string[]> {
  const response = await request(`${IMDB}${file}`)
  const lines = createInterface({ input: Readable.fromWeb(response.body as never).pipe(createGunzip()), crlfDelay: Infinity })
  for await (const line of lines) yield line.split('\t')
}

const imdbTop = async (): Promise<{ imdb: string; title: string; year: string; value: number }[]> => {
  const file = join(cacheDir, 'imdb-most-voted.json')
  if (existsSync(file)) return JSON.parse(readFileSync(file, 'utf8'))
  const votes = new Map<string, number>()
  // Far below the 100th place, so no film in the top 100 is missed.
  for await (const [id, , count] of imdbRows('title.ratings.tsv.gz')) if (Number(count) > 200_000) votes.set(id, Number(count))
  const films = []
  for await (const [id, type, title, , , year] of imdbRows('title.basics.tsv.gz')) {
    if (type === 'movie' && votes.has(id)) films.push({ imdb: id, title, year, value: votes.get(id)! })
  }
  const top = films.sort((a, b) => b.value - a.value).slice(0, 110)
  writeFileSync(file, JSON.stringify(top))
  return top
}

const filmQuestion = async (): Promise<PointlessQuestion> => {
  const top = top100('p-imdb', await imdbTop(), (r) => r.value)
  const query = `SELECT ?imdb ?item WHERE { VALUES ?imdb { ${top.map((t) => `"${t.row.imdb}"`).join(' ')} } ?item wdt:P345 ?imdb. }`
  const found = await getJson(`https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(query)}`, 'application/sparql-results+json')
  const qids = new Map<string, string>(found.results.bindings.map((b: any) => [b.imdb.value, b.item.value.split('/').pop()]))
  const names = await wikidataNames([...qids.values()])
  return {
    id: 'p-imdb',
    prompt: 'Nosauc vienu no 100 filmām ar visvairāk balsīm IMDb.',
    metric: 'Lietotāju balsu skaits IMDb',
    datasetDate: `Skatīts ${today}`,
    sourceName: 'IMDb datu kopas',
    sourceUrl: IMDB,
    entries: top.map(({ row, rank }) => {
      const known = names.get(qids.get(row.imdb) ?? '')
      const name = known?.lv ?? row.title
      return { rank, name: `${name} (${row.year})`, aliases: unique([name, row.title, ...(known?.all ?? [])]), value: `${num(row.value / 1e6, 2)} milj. balsu` }
    }),
  }
}

/** Wikipedia article titles for the FIFA team names that differ from them. */
const FIFA_TITLES: Record<string, string> = {
  'IR Iran': 'Iran',
  'Korea Republic': 'South Korea',
  'China PR': 'China',
  'Congo DR': 'Democratic Republic of the Congo',
  USA: 'United States',
  "Côte d'Ivoire": 'Ivory Coast',
  'Cabo Verde': 'Cape Verde',
  'Aotearoa New Zealand': 'New Zealand',
  'Kyrgyz Republic': 'Kyrgyzstan',
  Czechia: 'Czech Republic',
  Türkiye: 'Turkey',
  Georgia: 'Georgia (country)',
  Palestine: 'State of Palestine',
}

const FIFA_ALIASES: Record<string, string[]> = {
  England: ['Anglija'],
  Scotland: ['Skotija'],
  Wales: ['Velsa'],
  'Northern Ireland': ['Ziemeļīrija'],
  'Republic of Ireland': ['Īrija', 'Ireland'],
  USA: ['ASV', 'Amerika', 'Savienotās Valstis'],
  'Korea Republic': ['Dienvidkoreja', 'South Korea'],
  "Côte d'Ivoire": ['Ziloņkaula Krasts', 'Kotdivuāra', 'Ivory Coast'],
  'Congo DR': ['Kongo DR', 'DR Kongo'],
  Netherlands: ['Nīderlande', 'Holande'],
  Palestine: ['Palestīna'],
  'China PR': ['Ķīna'],
  Czechia: ['Čehija'],
}

const fifaQuestion = async (): Promise<PointlessQuestion> => {
  const text = await get(FIFA_DATA)
  const rows = [...text.matchAll(/\{\s*"([^"]+)",\s*(\d+),\s*-?\d+,\s*([\d.]+)\s*\}/g)].map(([, team, rank, points]) => ({
    team,
    rank: Number(rank),
    points: Number(points),
  }))
  const updated = /data\.updated\s*=\s*\{\s*day = (\d+), month = '(\w+)',\s*year\s*=\s*(\d+)/.exec(text.replace(/\t/g, ''))
  if (!updated) throw new Error('p-fifa: nav datuma')
  const top = top100('p-fifa', rows, (r) => -r.rank)
  const names = await namesForTitles(top.map(({ row }) => FIFA_TITLES[row.team] ?? row.team))
  return {
    id: 'p-fifa',
    prompt: 'Nosauc vienu no 100 labākajām vīriešu futbola izlasēm pēc FIFA reitinga.',
    metric: 'Vieta FIFA reitingā (punkti)',
    datasetDate: `FIFA reitings, ${updated[1]} ${updated[2]} ${updated[3]}`,
    sourceName: 'FIFA / Coca-Cola pasaules reitings',
    sourceUrl: FIFA,
    entries: top.map(({ row, rank }) => {
      const known = names.get(FIFA_TITLES[row.team] ?? row.team)
      const name = FIFA_ALIASES[row.team]?.[0] ?? known?.lv ?? row.team
      const aliases = unique([...(FIFA_ALIASES[row.team] ?? []), ...(known?.all ?? []), row.team]).filter((a) => a !== name)
      return { rank, name, aliases, value: `${num(row.points, 2)} punkti` }
    }),
  }
}

/** Towns and parishes; the database only answers POST queries. */
const placesQuestion = async (): Promise<PointlessQuestion> => {
  const meta = await getJson(PLACES)
  const variable = (code: string) => meta.variables.find((v: any) => v.code === code)
  const areas = variable('AREA')
  // State cities stand alone; ".." marks the towns and parishes of a novads.
  const places = (areas.valueTexts as string[])
    .map((label, i) => ({ code: areas.values[i] as string, label }))
    .filter(({ label }) => label.startsWith('..') || !/novads|reģions|^Latvija$/.test(label))
  const total = variable('INDICATOR')
  const pick = (code: string, values: string[]) => ({ code, selection: { filter: 'item', values } })
  const response = await fetch(PLACES, {
    method: 'POST',
    body: JSON.stringify({
      query: [pick('INDICATOR', [total.values[total.valueTexts.indexOf('Pavisam')]]), pick('AREA', places.map((p) => p.code)), pick('TIME', ['2026'])],
      response: { format: 'json-stat2' },
    }),
  })
  if (!response.ok) throw new Error(`${response.status} ${PLACES}`)
  const data: any = await response.json()
  const rows = places
    .map((p) => ({ name: p.label.replace(/^\.\./, '').trim(), count: data.value[data.dimension.AREA.category.index[p.code]] as number | null }))
    .filter((p): p is { name: string; count: number } => !!p.count)
  return {
    id: 'p-places',
    prompt: 'Nosauc vienu no 100 lielākajām Latvijas pilsētām vai pagastiem pēc iedzīvotāju skaita.',
    metric: 'Iedzīvotāju skaits 2026. gada sākumā',
    datasetDate: '2026. gada 1. janvāris',
    sourceName: 'Centrālā statistikas pārvalde',
    sourceUrl: 'https://data.stat.gov.lv/pxweb/lv/OSP_PUB/START__POP__IR__IRS/IRS051/',
    entries: top100('p-places', rows, (r) => r.count).map(({ row, rank }) => {
      const bare = row.name.replace(/\s*\(.*\)$/, '')
      const aliases = unique([bare, bare.replace(/ pagasts$/, ' pag.')]).filter((a) => a !== row.name)
      return { rank, name: row.name, aliases, value: `${num(row.count)} iedz.` }
    }),
  }
}

const richQuestion = async (): Promise<PointlessQuestion> => {
  const data = await getJson('https://www.forbes.com/forbesapi/person/rtb/0/position/true.json?limit=110&fields=personName,finalWorth,position')
  const rows = (data.personList.personsLists as { personName: string; finalWorth: number }[]).map((p) => ({
    name: p.personName.replace(/\s*&\s*family$/i, '').trim(),
    value: p.finalWorth,
  }))
  const top = top100('p-rich', rows, (r) => r.value)
  const names = await namesForTitles(top.map((t) => t.row.name))
  const surname = (name: string) => name.split(' ').at(-1)!
  const shared = new Map<string, number>()
  for (const { row } of top) shared.set(surname(row.name), (shared.get(surname(row.name)) ?? 0) + 1)
  return {
    id: 'p-rich',
    prompt: 'Nosauc vienu no 100 bagātākajiem cilvēkiem pasaulē.',
    metric: 'Aptuvenā bagātība (USD)',
    datasetDate: `Skatīts ${today}`,
    sourceName: 'Forbes reāllaika miljardieru saraksts',
    sourceUrl: FORBES,
    entries: top.map(({ row, rank }) => {
      const last = shared.get(surname(row.name)) === 1 && surname(row.name).length >= 4 ? [surname(row.name)] : []
      const aliases = unique([...last, ...(names.get(row.name)?.all ?? [])]).filter((a) => a !== row.name)
      return { rank, name: row.name, aliases, value: `$${num(row.value / 1e3, 1)} mljrd.` }
    }),
  }
}

const wordQuestion = async (): Promise<PointlessQuestion> => {
  const { doc, url } = await wikiPage('Most_common_words_in_English')
  const rows = cellRows(doc.querySelectorAll('table.wikitable')[0], 'tr')
    .filter((c) => c.length >= 4 && /^\d+/.test(clean(c[2])))
    // "her" is listed as "29, 106"; its best place counts.
    .map((c) => ({ word: clean(c[0]), rank: parseInt(clean(c[2]), 10) }))
  return {
    id: 'p-words',
    prompt: 'Nosauc vienu no 100 biežāk lietotajiem angļu valodas vārdiem.',
    metric: 'Lietojuma biežums (Oxford English Corpus)',
    datasetDate: 'Oxford English Corpus reitings',
    sourceName: 'Wikipedia (Oxford English Corpus)',
    sourceUrl: url,
    entries: top100('p-words', rows, (r) => -r.rank).map(({ row, rank }) => ({ rank, name: row.word, aliases: [] })),
  }
}

const websiteQuestion = async (): Promise<PointlessQuestion> => {
  const html = await get(WEBSITES)
  const sites = [...html.matchAll(/"position":(\d+),"url":"https?:\/\/([^"/]+)/g)].slice(0, 100)
  const month = /(January|February|March|April|May|June|July|August|September|October|November|December) 20\d\d/.exec(html)?.[0]
  const taken = new Set<string>()
  return {
    id: 'p-websites',
    prompt: 'Nosauc vienu no 100 apmeklētākajām tīmekļa vietnēm pasaulē.',
    metric: 'Aptuvenais apmeklējumu skaits mēnesī',
    datasetDate: month ? `Semrush dati: ${month}` : `Skatīts ${today}`,
    sourceName: 'Semrush',
    sourceUrl: WEBSITES,
    entries: sites.map(([, position, domain]) => {
      // "amazon" means the largest amazon domain; the others need the full address.
      const base = domain.split('.')[0]
      const aliases = base.length > 1 && !taken.has(base) ? [base] : []
      taken.add(base)
      if (domain === 'x.com') aliases.push('X')
      return { rank: Number(position), name: domain, aliases }
    }),
  }
}

const songQuestion = async (): Promise<PointlessQuestion> => {
  const { rows, url } = await spotify()
  return {
    id: 'p-songs',
    prompt: 'Nosauc vienu no 100 visvairāk klausītajām dziesmām Spotify.',
    metric: 'Klausīšanās reižu skaits Spotify',
    datasetDate: `Skatīts ${today}`,
    sourceName: 'Wikipedia (Spotify dati)',
    sourceUrl: url,
    entries: top100('p-songs', rows, (r) => r.value).map(({ row, rank }) => {
      const short = row.title.replace(/\s*\(.*?\)/g, '').replace(/\s+-\s+.*$/, '').trim()
      return {
        rank,
        name: `${row.title} — ${row.artist}`,
        aliases: unique([row.title, short, `${row.title} ${row.artist}`, `${short} ${row.artist}`]),
        value: `${num(row.value, 3)} mljrd.`,
      }
    }),
  }
}

const actorQuestion = async (): Promise<PointlessQuestion> => {
  const top = top100('p-actors', await actors(), (r) => r.value)
  const title = (name: string) => name.replace(/, (Jr\.|Sr\.)/, ' $1')
  const names = await namesForTitles(top.map((t) => title(t.row.name)))
  return {
    id: 'p-actors',
    prompt: 'Nosauc vienu no 100 ienesīgāko filmu galveno lomu aktieriem vai aktrisēm.',
    metric: 'Filmu galvenajās lomās kopējie ieņēmumi pasaules kinoteātros (USD)',
    datasetDate: `Skatīts ${today}`,
    sourceName: 'The Numbers',
    sourceUrl: ACTORS,
    entries: top.map(({ row, rank }) => {
      const known = names.get(title(row.name))
      const short = row.name.replace(/,? (Jr\.|Sr\.)$/, '')
      // Latvian readers know the original spelling; Latvian transliterations are accepted too.
      return { rank, name: row.name, aliases: unique([short, ...(known?.all ?? [])]).filter((a) => a !== row.name), value: `$${num(row.value / 1e9, 2)} mljrd.` }
    }),
  }
}

const dogQuestion = async (): Promise<PointlessQuestion> => {
  const seen = new Set<string>()
  const rows = cellRows(parse(await get(DOGS)))
    .filter((c) => c.length === 2 && /^\d+$/.test(clean(c[0])))
    .map((c) => ({ rank: Number(clean(c[0])), breed: clean(c[1]) }))
    .filter((r) => !seen.has(r.breed) && !!seen.add(r.breed))
  const top = top100('p-dogs', rows, (r) => -r.rank)
  const titles = new Map(top.map(({ row }) => [row.breed, BREEDS[row.breed]?.wiki ?? row.breed]))
  const names = await namesForTitles([...titles.values()])
  return {
    id: 'p-dogs',
    prompt: 'Nosauc vienu no 100 populārākajām suņu šķirnēm (ASV, 2025).',
    metric: 'Vieta AKC reģistrēto suņu šķirņu reitingā',
    datasetDate: '2025. gada reitings',
    sourceName: 'American Kennel Club',
    sourceUrl: DOGS,
    entries: top.map(({ row, rank }) => {
      const known = names.get(titles.get(row.breed)!)
      const mine = BREEDS[row.breed]?.lv ?? []
      const name = mine[0] ?? known?.lv ?? row.breed
      return { rank, name, aliases: unique([...mine, row.breed, ...(known?.all ?? [])]).filter((a) => a !== name) }
    }),
  }
}

const companyQuestion = async (): Promise<PointlessQuestion> => {
  const rows = parse(await get(COMPANIES))
    .querySelectorAll('table tr')
    .map((tr) => {
      const name = clean(tr.querySelector('.company-name') ?? undefined)
      const cap = /\$\s*([\d.,]+)\s*([TB])/.exec(clean(tr))
      return { name, value: cap ? Number(cap[1].replace(/,/g, '')) * (cap[2] === 'T' ? 1e12 : 1e9) : 0 }
    })
    .filter((r) => r.name && r.value)
  return {
    id: 'p-companies',
    prompt: 'Nosauc vienu no 100 vērtīgākajiem uzņēmumiem pasaulē (pēc akciju tirgus vērtības).',
    metric: 'Tirgus kapitalizācija (USD)',
    datasetDate: `Skatīts ${today}`,
    sourceName: 'CompaniesMarketCap',
    sourceUrl: COMPANIES,
    entries: top100('p-companies', rows, (r) => r.value).map(({ row, rank }) => {
      // "Alphabet (Google)" is also accepted as either part.
      const parts = /^(.*?)\s*\((.*)\)$/.exec(row.name)
      return {
        rank,
        name: row.name,
        aliases: unique([...(parts ? [parts[1], parts[2]] : []), row.name.replace(/\s+(Group|Holdings?|Inc\.?|Corporation|Company|Platforms)$/i, '')]).filter((a) => a !== row.name),
        value: `$${num(row.value / 1e9)} mljrd.`,
      }
    }),
  }
}

const nameQuestion = (id: string, prompt: string, counts: Map<string, number>, date: string): PointlessQuestion => ({
  id,
  prompt,
  metric: 'Cilvēku skaits, kuriem tas ir vārds (arī viens no vairākiem)',
  datasetDate: `PMLP dati uz ${date}`,
  sourceName: 'PMLP, data.gov.lv',
  sourceUrl: NAMES_DATASET,
  entries: top100(id, [...counts], ([, count]) => count).map(({ row: [name, count], rank }) => ({ rank, name, aliases: [], value: `${num(count)} cilv.` })),
})

// ---------- World Bank ----------

const COUNTRY_ALIASES: Record<string, string[]> = {
  US: ['ASV', 'Amerika', 'Savienotās Valstis', 'USA', 'America'],
  GB: ['Lielbritānija', 'Britānija', 'Apvienotā Karaliste', 'UK', 'Great Britain', 'Britain'],
  KR: ['Dienvidkoreja', 'South Korea'],
  KP: ['Ziemeļkoreja', 'North Korea'],
  CD: ['Kongo DR', 'Kongo Demokrātiskā Republika', 'DR Kongo', 'DRC'],
  CG: ['Kongo Republika'],
  CI: ['Ziloņkaula Krasts', 'Kotdivuāra', 'Ivory Coast'],
  NL: ['Holande', 'Holland'],
  MM: ['Mjanma', 'Birma', 'Myanmar', 'Burma'],
  CZ: ['Čehija', 'Czech Republic'],
  AE: ['AAE', 'Emirāti', 'Apvienotie Arābu Emirāti', 'UAE'],
  RU: ['Krievija', 'Russia'],
  DO: ['Dominikāna', 'Dominikānas Republika'],
  PG: ['Papua Jaungvineja'],
}

const areaQuestion = async (): Promise<PointlessQuestion> => {
  const [, countryList] = await getJson('https://api.worldbank.org/v2/country?format=json&per_page=400')
  const [meta, values] = await getJson('https://api.worldbank.org/v2/country/all/indicator/AG.SRF.TOTL.K2?date=2022&format=json&per_page=400')
  const area = new Map<string, number>(values.filter((v: any) => v.value !== null).map((v: any) => [v.countryiso3code, v.value]))
  const rows = countryList.filter((c: any) => c.region.id !== 'NA' && area.has(c.id))
  const lv = new Intl.DisplayNames(['lv'], { type: 'region' })
  const en = new Intl.DisplayNames(['en'], { type: 'region' })
  const known = (display: Intl.DisplayNames, code: string) => {
    try {
      const name = display.of(code)
      return name === code ? undefined : name
    } catch {
      return undefined
    }
  }
  return {
    id: 'p-area',
    prompt: 'Nosauc vienu no 100 lielākajām valstīm vai teritorijām pēc platības.',
    metric: 'Kopējā platība (km²)',
    datasetDate: `2022. gada dati (atjaunināti ${meta.lastupdated})`,
    sourceName: 'Pasaules Banka',
    sourceUrl: 'https://data.worldbank.org/indicator/AG.SRF.TOTL.K2',
    entries: top100('p-area', rows, (c: any) => area.get(c.id)!).map(({ row, rank }) => {
      const name = known(lv, row.iso2Code) ?? row.name
      return {
        rank,
        name,
        aliases: unique([...(COUNTRY_ALIASES[row.iso2Code] ?? []), known(en, row.iso2Code), row.name]).filter((n) => n !== name),
        value: `${num(area.get(row.id)!)} km²`,
      }
    }),
  }
}

// ---------- Hand-written questions ----------

/** `rendered` checks the displayed page, for values that templates fill in. */
const checkFact = async (id: string, url: string, pattern: RegExp, rendered = false) => {
  const { hostname, pathname } = new URL(url)
  let text: string
  if (hostname.endsWith('wikipedia.org')) {
    const title = decodeURIComponent(pathname.replace('/wiki/', ''))
    const data = await getJson(
      `https://${hostname}/w/api.php?action=parse&format=json&formatversion=2&redirects=1&prop=${rendered ? 'text' : 'wikitext'}&page=${encodeURIComponent(title)}`,
    )
    if (rendered) {
      const doc = parse(data.parse?.text ?? '')
      doc.querySelectorAll('style, sup, .reference').forEach((n) => n.remove())
      text = doc.text
    } else text = data.parse?.wikitext ?? ''
  } else text = parse(await get(url)).text
  const match = pattern.exec(text)
  if (match) console.log(`  ✓ ${id}: …${text.slice(Math.max(0, match.index - 40), match.index + 60).replace(/\s+/g, ' ')}…`)
  else problems.push(`${id}: avotā ${url} neatrodas ${pattern}`)
}

const estimationQuestions = async () => {
  const result = []
  for (const { verify, rendered, ...q } of handmade.estimation as any[]) {
    await checkFact(q.id, q.sourceUrl, verify, rendered)
    // Default: ±0.2% of the answer scores full points, so more than 20% off scores nothing.
    result.push({ ...q, tolerance: q.tolerance ?? Number((q.answer * 0.002).toPrecision(4)) })
  }
  return result
}

const rankQuestions = async () => {
  const result = []
  for (const { items, ...q } of handmade.rank) {
    const built = []
    for (const { verify, verifyUrl, rendered, ...item } of items) {
      // AnAge prints the record as "Maximum longevity 392 years".
      if (verifyUrl) await checkFact(`${q.id}/${item.id}`, verifyUrl, verify ?? new RegExp(`longevity\\D{0,40}${String(item.value).replace('.', '\\.')}`, 'i'), rendered)
      built.push(item)
    }
    result.push({ ...q, items: built })
  }
  return result
}

const mysteryQuestions = async () => {
  const result = []
  for (const { commons, ...q } of handmade.mystery) {
    const data = await getJson(
      `https://commons.wikimedia.org/w/api.php?action=query&format=json&formatversion=2&prop=imageinfo&iiprop=url|extmetadata&iiurlwidth=3840&titles=${encodeURIComponent(`File:${commons}`)}`,
    )
    const info = data.query.pages[0].imageinfo?.[0]
    if (!info) throw new Error(`Commons: ${commons} nav atrasts`)
    const file = join(mediaDir, `${q.id}.jpg`)
    if (!existsSync(file)) {
      await sleep(3000)
      const original = Buffer.from(await (await request(info.thumburl)).arrayBuffer())
      // Some sources are WebP or PNG; store everything as JPEG.
      await sharp(original).flatten({ background: '#ffffff' }).jpeg({ quality: 92 }).toFile(file)
    }
    const meta = info.extmetadata
    const full = parse(meta.Artist?.value ?? 'Nezināms autors').text.replace(/\s+/g, ' ').trim()
    // Some uploaders put their licence terms in the author field.
    const artist = full.length > 80 ? full.split(/ \(| I'd /)[0] : full
    result.push({
      ...q,
      prompt: q.prompt ?? 'Kas redzams attēlā?',
      image: `/media/${q.id}.jpg`,
      credit: `${artist} / Wikimedia Commons, ${meta.LicenseShortName?.value ?? 'brīva licence'}`,
      sourceUrl: info.descriptionurl,
    })
  }
  return result
}

const finalQuestions = async () => {
  const result = []
  for (const { verify, ...q } of handmade.final) {
    await checkFact(q.id, q.sourceUrl, verify)
    result.push(q)
  }
  return result
}

// Alternates topics so that similar questions do not follow each other.
const pointlessQuestions = async () => {
  const people = await givenNames()
  const names = new Map(people.male)
  for (const [name, count] of people.female) names.set(name, (names.get(name) ?? 0) + count)
  return [
    nameQuestion('p-names', 'Nosauc vienu no 100 izplatītākajiem vīriešu un sieviešu vārdiem Latvijā.', names, people.date),
    await songQuestion(),
    await areaQuestion(),
    await companyQuestion(),
    await dogQuestion(),
    await filmQuestion(),
    await fifaQuestion(),
    await richQuestion(),
    await placesQuestion(),
    await actorQuestion(),
    await wordQuestion(),
    await websiteQuestion(),
  ]
}

const pointless = await pointlessQuestions()
const pack: Pack = {
  formatVersion: 1,
  title: '67 Jaungada ballīte',
  pointless,
  estimation: await estimationQuestions(),
  rank: await rankQuestions(),
  mystery: await mysteryQuestions(),
  final: await finalQuestions(),
}

const { errors, warnings } = validatePack(pack)
writeFileSync(join(project, 'content', 'pack.json'), `${JSON.stringify(pack, null, 1)}\n`)
console.log(`\nBrīdinājumi (${warnings.length}):\n  ${warnings.join('\n  ')}`)
console.log(`\nProblēmas (${problems.length}):\n  ${problems.join('\n  ')}`)
console.log(`\nKļūdas (${errors.length}):\n  ${errors.join('\n  ')}`)
if (errors.length || problems.length) process.exitCode = 1
