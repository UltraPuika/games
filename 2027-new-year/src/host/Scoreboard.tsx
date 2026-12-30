import { useState } from 'react'
import { standings } from '../domain/session.ts'
import { useHost } from './store.ts'

export const Scoreboard = () => {
  const { session, dispatch } = useHost()
  const [editing, setEditing] = useState<string | null>(null)
  const [delta, setDelta] = useState('')
  const [reason, setReason] = useState('')
  const rows = standings(session)
  return (
    <aside className="space-y-4">
      <section className="card">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-xl font-bold">Kopvērtējums</h2>
          <button className={`btn ${session.showLeaderboard ? '!bg-royal' : ''}`} onClick={() => dispatch({ type: 'toggleLeaderboard' })}>
            {session.showLeaderboard ? 'Paslēpt TV' : 'Rādīt TV (L)'}
          </button>
        </div>
        <ul>
          {rows.map((p) => (
            <li key={p.id} className="border-t border-white/10 py-1">
              <div className="flex items-center gap-2">
                <span className="w-6 text-white/50">{p.place}.</span>
                <span className="size-3 rounded-full" style={{ background: p.color }} />
                <span className="flex-1 truncate">{p.name}</span>
                <b className="text-gold tabular-nums">{p.score}</b>
                <button className="btn !px-2 !py-0" title="Koriģēt punktus" onClick={() => setEditing(editing === p.id ? null : p.id)}>±</button>
              </div>
              {editing === p.id && (
                <form
                  className="mt-1 flex gap-1"
                  onSubmit={(e) => {
                    e.preventDefault()
                    dispatch({ type: 'adjustScore', playerId: p.id, delta: Number(delta), label: reason ? `${p.name}: ${reason}` : `${p.name}: korekcija` })
                    setEditing(null)
                    setDelta('')
                    setReason('')
                  }}
                >
                  <input className="field w-20" type="number" step={1} value={delta} onChange={(e) => setDelta(e.target.value)} placeholder="+/−" autoFocus />
                  <input className="field flex-1" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Iemesls" />
                  <button className="btn">OK</button>
                </form>
              )}
            </li>
          ))}
        </ul>
      </section>
      <section className="card">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-xl font-bold">Vēsture</h2>
          <button className="btn" disabled={!session.history.some((e) => !e.undone)} onClick={() => dispatch({ type: 'undo' })}>
            Atsaukt (U)
          </button>
        </div>
        <ul className="max-h-72 overflow-auto text-sm">
          {[...session.history].reverse().map((entry) => (
            <li key={entry.id} className="flex items-center gap-2 border-t border-white/10 py-1">
              <span className={`flex-1 ${entry.undone ? 'text-white/35 line-through' : ''}`}>{entry.label}</span>
              <button className="btn !px-2 !py-0" onClick={() => dispatch(entry.undone ? { type: 'redo', entryId: entry.id } : { type: 'undo', entryId: entry.id })}>
                {entry.undone ? 'Atjaunot' : 'Atsaukt'}
              </button>
            </li>
          ))}
        </ul>
      </section>
    </aside>
  )
}
