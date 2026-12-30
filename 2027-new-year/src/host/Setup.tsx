import { useRef, useState } from 'react'
import { MAX_PLAYERS, MIN_PLAYERS } from '../domain/session.ts'
import { QUAL_GAMES, type Settings } from '../domain/types.ts'
import { GAMES } from '../shared/games.ts'
import { hostPost, useHost } from './store.ts'

export const Players = () => {
  const { session, connectedIds, dispatch } = useHost()
  const [name, setName] = useState('')
  return (
    <section className="card">
      <h2 className="mb-3 text-xl font-bold">
        Spēlētāji ({session.players.length}/{MAX_PLAYERS})
      </h2>
      <form
        className="mb-3 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          dispatch({ type: 'addPlayer', name })
          setName('')
        }}
      >
        <input className="field flex-1" value={name} onChange={(e) => setName(e.target.value)} placeholder="Vārds" maxLength={20} />
        <button className="btn" disabled={!name.trim() || session.players.length >= MAX_PLAYERS}>
          Pievienot
        </button>
      </form>
      <ul className="space-y-2">
        {session.players.map((p) => (
          <li key={p.id} className="flex flex-wrap items-center gap-2">
            <span className="size-4 rounded-full" style={{ background: p.color }} />
            <input
              key={p.name}
              className="field w-0 flex-1"
              defaultValue={p.name}
              maxLength={20}
              aria-label="Spēlētāja vārds"
              onBlur={(e) => e.target.value !== p.name && dispatch({ type: 'renamePlayer', id: p.id, name: e.target.value })}
            />
            <span className={`text-xs ${connectedIds.includes(p.id) ? 'text-emerald-300' : 'text-white/40'}`}>
              {connectedIds.includes(p.id) ? '● tel.' : '○'}
            </span>
            <button className="btn" title="Ļauj šo vārdu izvēlēties citā tālrunī" onClick={() => void hostPost('/api/host/release', { playerId: p.id })}>
              Atbrīvot
            </button>
            <button className="btn-danger" aria-label={`Noņemt ${p.name}`} onClick={() => confirm(`Noņemt spēlētāju ${p.name}?`) && dispatch({ type: 'removePlayer', id: p.id })}>
              ✕
            </button>
          </li>
        ))}
      </ul>
      {session.players.length < MIN_PLAYERS && <p className="mt-3 text-sm text-amber-300">Šovs paredzēts {MIN_PLAYERS}–{MAX_PLAYERS} spēlētājiem.</p>}
    </section>
  )
}

export const GameOrder = () => {
  const { session, dispatch } = useHost()
  const { order, step, gameIndex } = session
  const fixed = step === 'lobby' ? 0 : step === 'intro' ? gameIndex : gameIndex + 1
  const move = (from: number, to: number) => {
    const next = [...order]
    ;[next[from], next[to]] = [next[to], next[from]]
    dispatch({ type: 'setOrder', order: next })
  }
  return (
    <section className="card">
      <h2 className="mb-3 text-xl font-bold">Spēļu secība</h2>
      <ol className="space-y-1">
        {order.map((game, i) => (
          <li key={game} className="flex items-center gap-2">
            <span className="w-6 text-white/50">{i + 1}.</span>
            <span className={`flex-1 font-semibold ${i < fixed ? 'text-white/40' : ''}`}>{GAMES[game].name}</span>
            <button className="btn" disabled={i <= fixed} onClick={() => move(i, i - 1)} aria-label="Uz augšu">↑</button>
            <button className="btn" disabled={i < fixed || i === order.length - 1} onClick={() => move(i, i + 1)} aria-label="Uz leju">↓</button>
            <button className="btn-danger" disabled={i < fixed} onClick={() => dispatch({ type: 'setOrder', order: order.filter((g) => g !== game) })}>
              Izņemt
            </button>
          </li>
        ))}
        {QUAL_GAMES.filter((g) => !order.includes(g)).map((game) => (
          <li key={game} className="flex items-center gap-2 text-white/40">
            <span className="w-6">–</span>
            <span className="flex-1">{GAMES[game].name}</span>
            <button className="btn" onClick={() => dispatch({ type: 'setOrder', order: [...order, game] })}>Pievienot</button>
          </li>
        ))}
        <li className="flex gap-2 pt-1 font-semibold text-gold">
          <span className="w-6">★</span> {GAMES.final.name} (vienmēr pēdējā)
        </li>
      </ol>
    </section>
  )
}

const TIMERS: [keyof Settings['seconds'], string][] = [
  ['pointless', 'Pointless'],
  ['pointlessTurn', 'Pointless gājiens'],
  ['estimation', 'Minēšana'],
  ['rank', 'Saranžē!'],
  ['mysteryStage', 'Bildes posms'],
  ['final', 'Fināls'],
]

export const Options = () => {
  const { session, dispatch, pack } = useHost()
  const { settings } = session
  return (
    <section className="card">
      <h2 className="mb-3 text-xl font-bold">Iestatījumi</h2>
      <label className="mb-3 flex items-center gap-2">
        <span className="w-40">Pointless režīms</span>
        <select
          className="field"
          value={settings.pointlessMode}
          onChange={(e) => dispatch({ type: 'setSettings', settings: { pointlessMode: e.target.value as Settings['pointlessMode'] } })}
        >
          <option value="simultaneous">Visi vienlaikus</option>
          <option value="turns">Pa gājieniem</option>
        </select>
      </label>
      {settings.pointlessMode === 'turns' && pack && (
        <p className="mb-3 text-sm text-amber-300">
          Ar {Math.max(session.players.length, 4)} spēlētājiem gājieni aizņem līdz{' '}
          {Math.round((Math.max(session.players.length, 4) * settings.seconds.pointlessTurn * pack.pointless.length) / 60)} min — vairāk par laiku vienlaikus režīmā.
        </p>
      )}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {TIMERS.map(([key, label]) => (
          <label key={key} className="text-sm text-white/70">
            {label}, s
            <input
              key={settings.seconds[key]}
              type="number"
              min={5}
              max={600}
              className="field mt-1 w-full"
              defaultValue={settings.seconds[key]}
              onBlur={(e) => {
                const value = Math.max(1, Number(e.target.value) || settings.seconds[key])
                if (value !== settings.seconds[key]) void dispatch({ type: 'setSettings', settings: { seconds: { ...settings.seconds, [key]: value } } })
              }}
            />
          </label>
        ))}
      </div>
    </section>
  )
}

export const PackTools = () => {
  const { pack, packImported, session } = useHost()
  const input = useRef<HTMLInputElement>(null)
  const [messages, setMessages] = useState<string[]>([])
  const locked = session.step !== 'lobby'

  const download = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(pack)], { type: 'application/json' }))
    Object.assign(document.createElement('a'), { href: url, download: 'jautajumu-komplekts.json' }).click()
    setTimeout(() => URL.revokeObjectURL(url), 10_000)
  }

  const change = async (next: unknown) => {
    const response = await hostPost('/api/host/pack', { pack: next })
    const result = await response.json()
    if (!response.ok) return setMessages(['Fails netika importēts:', ...(result.errors ?? [result.error]).slice(0, 15)])
    setMessages([
      next ? 'Komplekts importēts.' : 'Atjaunots iekļautais komplekts.',
      ...(result.warnings.length ? [`${result.warnings.length} brīdinājumi par neviennozīmīgām atbildēm.`] : []),
    ])
  }

  const load = async (file: File) => {
    let data: unknown
    try {
      data = JSON.parse(await file.text())
    } catch {
      return setMessages(['Fails nav derīgs JSON.'])
    }
    await change(data)
  }

  return (
    <section className="card">
      <h2 className="mb-1 text-xl font-bold">Jautājumu komplekts</h2>
      <p className="mb-3 text-sm text-white/60">
        {pack!.title} — {packImported ? 'importēts' : 'iekļautais'}
      </p>
      <div className="flex flex-wrap gap-2">
        <button className="btn" onClick={download}>Eksportēt JSON</button>
        <button className="btn" disabled={locked} onClick={() => input.current!.click()}>Importēt JSON</button>
        {packImported && <button className="btn" disabled={locked} onClick={() => void change(null)}>Atjaunot iekļauto</button>}
        <input
          ref={input}
          type="file"
          accept=".json,application/json"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0]
            if (file) void load(file)
            e.target.value = ''
          }}
        />
      </div>
      {locked && <p className="mt-2 text-sm text-white/50">Komplektu var mainīt tikai pirms šova.</p>}
      {messages.length > 0 && (
        <ul className="mt-3 space-y-1 text-sm text-amber-200">
          {messages.map((m, i) => <li key={i}>{m}</li>)}
        </ul>
      )}
    </section>
  )
}
