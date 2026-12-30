import { useState } from 'react'
import { normalize } from '../domain/matching.ts'
import { RANK_TOP, correctOrder } from '../domain/scoring.ts'
import type { GameId, Pack, PointlessQuestion } from '../domain/types.ts'
import { GameImage } from '../shared/GameImage.tsx'
import { estimationScale, formatValue } from '../shared/publicState.ts'
import { useHost } from './store.ts'

const PointlessList = ({ question }: { question: PointlessQuestion }) => {
  const [search, setSearch] = useState('')
  const needle = normalize(search)
  const shown = question.entries.filter((e) => !needle || [e.name, ...e.aliases].some((n) => normalize(n).includes(needle)))
  return (
    <details>
      <summary className="cursor-pointer text-electric">Visas 100 atbildes</summary>
      <input className="field my-2 w-full" placeholder="Meklēt sarakstā…" value={search} onChange={(e) => setSearch(e.target.value)} />
      <ol className="max-h-64 overflow-auto text-sm sm:columns-2">
        {shown.map((e, i) => (
          <li key={i}>
            <b className="text-gold">{e.rank}.</b> {e.name} <span className="text-white/40">{e.value}</span>
          </li>
        ))}
      </ol>
    </details>
  )
}

interface Props {
  pack: Pack
  game: GameId
  index: number
  /** Item letters as shown on screens during a Rank It! round. */
  letterOf?: (itemId: string) => string | undefined
}

/** The answer, accepted alternatives and source of one question. Private to the host. */
export const QuestionDetails = ({ pack, game, index, letterOf }: Props) => {
  const token = useHost((s) => s.token)
  const question = pack[game][index]
  const source = game === 'pointless' ? pack.pointless[index].sourceName : new URL(question.sourceUrl).hostname
  return (
    <div className="rounded-xl border border-dashed border-amber-300/40 bg-amber-300/5 p-3">
      <div className="mb-1 text-xs font-bold tracking-widest text-amber-300 uppercase">Tikai vadītājam</div>
      {game === 'pointless' && (
        <>
          <div>{pack.pointless[index].metric} · {pack.pointless[index].datasetDate}</div>
          <PointlessList question={pack.pointless[index]} />
        </>
      )}
      {game === 'estimation' && (
        <>
          <div className="text-lg">
            Pareizā atbilde: <b>{formatValue(pack.estimation[index].answer, pack.estimation[index].unit)}</b>
          </div>
          <div className="text-sm text-white/60">
            {estimationScale(pack.estimation[index].answer, pack.estimation[index].tolerance, pack.estimation[index].unit)}
          </div>
        </>
      )}
      {game === 'rank' && (
        <ol>
          {correctOrder(pack.rank[index]).map((id, i) => {
            const item = pack.rank[index].items.find((x) => x.id === id)!
            const letter = letterOf?.(id)
            return (
              <li key={id} className={i < RANK_TOP ? '' : 'text-white/40'}>
                {i < RANK_TOP ? `${i + 1}.` : '—'} {letter && <b>{letter} · </b>}
                {item.label} — {item.display ?? formatValue(item.value, pack.rank[index].unit)}
              </li>
            )
          })}
        </ol>
      )}
      {(game === 'mystery' || game === 'final') && (
        <div className="flex flex-wrap items-center gap-3">
          {game === 'mystery' && <GameImage src={`/api/host/image?index=${index}&token=${token}`} alt="" className="h-24 rounded-lg" />}
          <div>
            <div className="text-lg font-bold">{pack[game][index].answers[0]}</div>
            <div className="text-sm text-white/60">Pieņemamas arī: {pack[game][index].answers.slice(1).join(', ') || '—'}</div>
          </div>
        </div>
      )}
      {'explanation' in question && <p className="mt-1 text-sm text-white/70">{question.explanation}</p>}
      <a className="text-sm text-electric underline" href={question.sourceUrl} target="_blank" rel="noreferrer">
        Avots: {source}
      </a>
    </div>
  )
}
