import type { GameId } from '../domain/types.ts'

export interface GameStyle {
  name: string
  tagline: string
  rules: string[]
  accent: string
  deep: string
}

export const GAMES: Record<GameId, GameStyle> = {
  pointless: {
    name: 'Pointless',
    tagline: 'Jo dziļāk sarakstā, jo vērtīgāk',
    rules: ['Nosauc atbildi no Top 100 saraksta', 'Punkti = vieta sarakstā (100. vieta = 100 punkti)', 'Ārpus Top 100 = 0 punkti'],
    accent: '#a78bfa',
    deep: '#4c1d95',
  },
  estimation: {
    name: 'Minēšanas spēle',
    tagline: 'Cik tuvu vari trāpīt?',
    rules: ['Ieraksti skaitli norādītajā mērvienībā', 'Gandrīz precīzi = 100 punkti, tālāk punkti strauji krīt', 'Ļoti garām (parasti virs 20%) = 0 punkti'],
    accent: '#38bdf8',
    deep: '#075985',
  },
  rank: {
    name: 'Saranžē!',
    tagline: 'No septiņiem izvēlies pieci',
    rules: ['No 7 variantiem sakārto TOP 5 pareizā secībā', 'Precīza vieta = 20 punkti', 'Par vienu vietu garām = 10 punkti'],
    accent: '#34d399',
    deep: '#065f46',
  },
  mystery: {
    name: 'Noslēpumainā bilde',
    tagline: 'Atpazīsti, pirms redzams viss',
    rules: ['Katrā posmā viens minējums', 'Posmi: 100 → 80 → 60 → 40 → 20 punkti', 'Skaitās pirmais pareizais minējums'],
    accent: '#f472b6',
    deep: '#831843',
  },
  final: {
    name: 'Pārliecības spēle',
    tagline: 'Fināls: izplatīti maldi — cik pārliecināts esi?',
    rules: ['Atbildi un slepeni liec likmi', 'Pareizi: +likme. Nepareizi vai tukši: −likme', 'Likmes limits aug no 20% līdz 100%'],
    accent: '#fbbf24',
    deep: '#7f1d1d',
  },
}

export const DIFFICULTY = ['', 'Viegls', 'Vidējs', 'Grūts', 'Ļoti grūts']

export const directionText = (direction: 'asc' | 'desc'): string =>
  direction === 'asc' ? '▲ No mazākā uz lielāko' : '▼ No lielākā uz mazāko'
