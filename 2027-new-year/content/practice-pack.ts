import names from './practice-names.json' with { type: 'json' }
import type { Pack, PointlessQuestion, RankQuestion } from '../src/domain/types.ts'

const wiki = (title: string, lang = 'en') => `https://${lang}.wikipedia.org/wiki/${title}`
const commons = (file: string) => `https://commons.wikimedia.org/wiki/File:${file}`

const nameRanking = (group: number, id: string, label: string): PointlessQuestion => {
  let rank = 0
  let previous: number | undefined
  return {
    id,
    prompt: `Nosauc vienu no 100 izplatītākajiem ${label} vārdiem Latvijā.`,
    metric: 'Personu skaits',
    datasetDate: 'PMLP dati uz 2026-07-01',
    sourceName: 'PMLP / Latvijas Atvērto datu portāls',
    sourceUrl: 'https://data.gov.lv/dati/dataset/personu-vardi',
    entries: names[group].map(([name, count], i) => {
      if (count !== previous) rank = i + 1
      previous = Number(count)
      return { name: String(name), rank, aliases: [], value: `${count}` }
    }),
  }
}

const items = (rows: [string, number][]): RankQuestion['items'] =>
  rows.map(([label, value], i) => ({ id: String.fromCharCode(65 + i), label, value }))

export const practicePack: Pack = {
  formatVersion: 1,
  title: '67 Jaungada ballīte — izmēģinājums',
  pointless: [
    nameRanking(0, 'practice-p1', 'vīriešu'),
  ],
  estimation: [
    {
      id: 'practice-m3', prompt: 'Kurā gadā sāka pārdot pirmo iPhone?', answer: 2007, unit: 'gads', tolerance: 0.25,
      sourceUrl: wiki('IPhone_(1st_generation)'), explanation: 'ASV pirmo iPhone sāka pārdot 2007. gada 29. jūnijā.',
    },
  ],
  rank: [
    {
      id: 'practice-s7', prompt: 'Sakārto piecas spēļu konsoles no senākās līdz jaunākajai pēc to pirmās izlaišanas.',
      metric: 'Pirmā izlaišana', direction: 'asc', unit: 'gads', sourceUrl: wiki('List_of_home_video_game_consoles'),
      explanation: 'Skaitām pirmo izlaišanu jebkurā tirgū, nevis Latvijas izlaišanas gadu.',
      items: items([['PlayStation 2', 2000], ['Nintendo Switch', 2017], ['Atari 2600', 1977], ['Sega Mega Drive', 1988], ['Xbox 360', 2005], ['Nintendo 64', 1996], ['PlayStation 4', 2013]]),
    },
  ],
  mystery: [
    {
      id: 'practice-b2', prompt: 'Kas redzams attēlā?', answers: ['Rubika kubs', 'Rubik’s Cube'],
      image: '/media/practice-cube.svg', crops: [7, 4, 2.5, 1.4, 1].map((zoom) => ({ x: 0.5, y: 0.5, zoom })),
      credit: 'Booyabazooka / Wikimedia Commons, CC BY-SA 3.0', sourceUrl: commons('Rubik%27s_cube.svg'),
      explanation: 'Klasiskajam Rubika kubam katrā skaldnē ir 3 × 3 laukumiņi.',
    },
  ],
  final: [
    {
      id: 'practice-f3', category: 'Vēsture', difficulty: 1, prompt: 'Kā nebija īstajām vikingu kaujas ķiverēm?',
      answers: ['Ragu', 'Ragi', 'Ragiem'], sourceUrl: wiki('Viking_Age_arms_and_armour#Helmets'),
      explanation: 'Vikingu kaujas ķiveres ar ragiem ir populārās kultūras tēls.',
    },
  ],
}
