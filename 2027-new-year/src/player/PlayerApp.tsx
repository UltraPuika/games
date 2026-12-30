import { useEffect, useRef, useState } from 'react'
import { parseNumber } from '../domain/matching.ts'
import { MAX_STAGE, RANK_TOP } from '../domain/scoring.ts'
import { GameImage } from '../shared/GameImage.tsx'
import { GAMES, directionText } from '../shared/games.ts'
import { request } from '../shared/net.ts'
import type { PlayerSubmission, PlayerView } from '../shared/protocol.ts'
import { seconds, useCountdown } from '../shared/useCountdown.ts'
import { localTimer, useServerSocket } from '../shared/useServerSocket.ts'
import { RankList } from './RankList.tsx'

const TOKEN_KEY = 'spelu-vakars.player'

type Round = NonNullable<PlayerView['round']>

const post = (path: string, body: unknown) =>
  request(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })

const Join = ({ onJoin }: { onJoin: (token: string) => void }) => {
  const [players, setPlayers] = useState<{ id: string; name: string; color: string; taken: boolean }[] | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    const load = () =>
      request('/api/player/roster')
        .then((r) => r.json())
        .then((data) => {
          setPlayers(data.players)
          setError('')
        })
        .catch(() => setError('Nevar sazināties ar vadītāja datoru.'))
    void load()
    const id = setInterval(load, 2000)
    return () => clearInterval(id)
  }, [])

  const join = async (playerId: string) => {
    const response = await post('/api/player/join', { playerId })
    const data = await response.json()
    if (response.ok) onJoin(data.token)
    else setError(data.error)
  }

  return (
    <div className="space-y-3">
      <h1 className="text-center text-3xl font-black">Kas tu esi?</h1>
      {players?.length === 0 && <p className="text-center text-white/60">Gaidām, kad vadītājs pievienos spēlētājus…</p>}
      {players?.map((p) => (
        <button key={p.id} disabled={p.taken} onClick={() => void join(p.id)} className="btn w-full !py-4 !text-2xl" style={{ borderColor: p.color }}>
          {p.name} {p.taken && <span className="text-sm">(aizņemts)</span>}
        </button>
      ))}
      {error && <p className="text-center text-rose-300">{error}</p>}
    </div>
  )
}

const Countdown = ({ round }: { round: Round }) => {
  const left = useCountdown(round.timer)
  if (round.phase !== 'open' || !round.timer) return null
  return <span className={`text-3xl font-black tabular-nums ${left <= 5000 ? 'text-rose-400' : 'text-electric'}`}>{seconds(left)}</span>
}

const AnswerForm = ({ round, onSubmit }: { round: Round; onSubmit: (data: PlayerSubmission) => Promise<boolean> }) => {
  const [text, setText] = useState('')
  const [order, setOrder] = useState(round.items ?? [])
  const [wager, setWager] = useState(0)
  const [dirty, setDirty] = useState(false)
  const [status, setStatus] = useState<'' | 'sending' | 'failed'>('')
  const left = useCountdown(round.timer)

  const max = round.maxWager ?? 0
  const amount = Math.min(wager, max)

  const send = async () => {
    setStatus('sending')
    const ok = await onSubmit({
      roundKey: round.key,
      text: round.game === 'rank' ? '' : text,
      order: round.game === 'rank' ? order.slice(0, RANK_TOP).map((i) => i.id) : undefined,
      wager: round.game === 'final' && amount > 0 ? amount : undefined,
    })
    setStatus(ok ? '' : 'failed')
  }

  // Time is up: send what the player has entered. Pictures have no deadline; the host closes them.
  const expired = round.timer?.endsAt != null && left === 0
  const auto = useRef(false)
  useEffect(() => {
    if (!expired || !dirty || auto.current || round.game === 'mystery') return
    auto.current = true
    void send()
  }, [expired])

  const change = <T,>(setter: (value: T) => void) => (value: T) => {
    setter(value)
    setDirty(true)
  }
  const empty = round.game !== 'rank' && !text.trim()
  const number = round.game === 'estimation' ? parseNumber(text) : null
  const invalid =
    status === 'sending' ||
    (round.game === 'final' ? empty && amount === 0 : empty) ||
    (round.game === 'estimation' && number === null)

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault()
        if (invalid) return
        if (round.game === 'final' && empty && !confirm(`Atbilde ir tukša — zaudēsi likmi ${amount}. Turpināt?`)) return
        void send()
      }}
    >
      {round.game === 'rank' ? (
        <>
          <p className="text-center font-bold text-emerald-300">
            Sakārto TOP {RANK_TOP} · {directionText(round.direction!)}
          </p>
          <RankList items={order} top={RANK_TOP} onChange={change(setOrder)} disabled={status === 'sending'} />
        </>
      ) : (
        <label className="block">
          <span className="text-white/60">Tava atbilde{round.unit ? ` (${round.unit})` : ''}</span>
          <input
            className="field mt-1 w-full !py-3 !text-2xl"
            value={text}
            onChange={(e) => change(setText)(e.target.value)}
            inputMode={round.game === 'estimation' ? 'decimal' : 'text'}
            autoComplete="off"
            autoCorrect="off"
            maxLength={120}
          />
          {round.game === 'estimation' && text && (
            <span className="text-sm text-white/60">{number === null ? 'Ievadi skaitli' : `Tu raksti: ${number.toLocaleString('lv-LV', { maximumFractionDigits: 3 })}`}</span>
          )}
        </label>
      )}

      {round.game === 'final' && (
        <fieldset className="rounded-2xl border-2 border-gold/50 p-3">
          <legend className="px-2 text-gold">
            Likme (līdz {round.maxPercent}% no {round.balance})
          </legend>
          {max === 0 ? (
            <p className="text-center text-white/60">Tev nav punktu, ko likt.</p>
          ) : (
            <>
              <input
                className="field w-full text-center !text-4xl font-black !text-gold"
                type="number"
                inputMode="numeric"
                min={0}
                max={max}
                value={amount}
                onChange={(e) => change(setWager)(Math.max(0, Math.min(max, Math.floor(Number(e.target.value) || 0))))}
                aria-label="Likme"
              />
              <input className="mt-3 w-full accent-amber-400" type="range" min={0} max={max} value={amount} onChange={(e) => change(setWager)(Number(e.target.value))} aria-label="Likmes slīdnis" />
              <div className="mt-2 grid grid-cols-4 gap-2">
                {[['Bez', 0], ['¼', Math.ceil(max / 4)], ['½', Math.ceil(max / 2)], ['Max', max]].map(([label, value]) => (
                  <button key={label} type="button" className="btn !py-2" onClick={() => change(setWager)(value as number)}>{label}</button>
                ))}
              </div>
              <p className="mt-2 text-center text-sm text-white/60">Maksimums: {max}</p>
            </>
          )}
        </fieldset>
      )}

      {round.game === 'mystery' && (
        <p className="text-center text-pink-300">
          Šajā posmā viens minējums — par pareizu atbildi {round.stagePoints} punkti. Skaitās pirmais pareizais.
        </p>
      )}
      <button className="btn-primary w-full !py-4 !text-2xl" disabled={invalid}>
        {status === 'sending' ? 'Sūta…' : '🔒 Apstiprināt'}
      </button>
      {status === 'failed' && <p className="text-center text-rose-300">Neizdevās nosūtīt. Mēģini vēlreiz!</p>}
    </form>
  )
}

const RoundView = ({ round, onSubmit }: { round: Round; onSubmit: (data: PlayerSubmission) => Promise<boolean> }) => {
  const { result, mine } = round
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <span className="font-bold" style={{ color: GAMES[round.game].accent }}>
          {GAMES[round.game].name} · {round.number}/{round.count}
        </span>
        <Countdown round={round} />
      </div>
      <h1 className="text-2xl font-bold text-balance">{round.prompt}</h1>
      {round.metric && round.phase !== 'revealed' && <p className="text-white/60">{round.metric}</p>}
      {round.image && <GameImage key={round.image} src={round.image} alt="Noslēpumainā bilde" className="w-full rounded-2xl border-2 border-pink-400/60 bg-black" />}
      {!result && !!round.earlier?.length && (
        <ul className="rounded-2xl bg-white/8 p-3 text-white/70">
          {round.earlier.map((g) => (
            <li key={g.stage}>{g.stage}. posms: {g.answer || '(tukša)'}</li>
          ))}
        </ul>
      )}

      {result ? (
        <div className={`rounded-2xl p-5 text-center ${result.correct ? 'bg-emerald-800/60' : 'bg-rose-900/60'}`}>
          <p className="text-lg">{result.answer || 'Nav atbildes'}</p>
          <p className="text-6xl font-black text-gold">{result.points > 0 ? '+' : ''}{result.points}</p>
          <p className="text-white/70">{result.note}</p>
        </div>
      ) : mine ? (
        <div className="rounded-2xl border-2 border-emerald-400/60 p-5 text-center">
          <p className="text-emerald-300">✓ Iesniegts</p>
          <p className="text-2xl font-bold">{mine.answer || '(bez atbildes)'}</p>
          {round.game === 'final' && <p className="text-gold">Likme: {mine.wager ?? 'nav'}</p>}
          {round.game === 'mystery' && round.phase === 'open' && round.stage! < MAX_STAGE && (
            <p className="text-white/60">Nākamajā posmā varēsi minēt vēlreiz.</p>
          )}
        </div>
      ) : round.canSubmit ? (
        <AnswerForm key={`${round.key}:${round.stage}`} round={round} onSubmit={onSubmit} />
      ) : (
        <p className="rounded-2xl bg-white/8 p-5 text-center text-xl">
          {round.phase === 'ready'
            ? 'Gatavojies!'
            : round.phase === 'open' && round.turnMode
              ? `Tagad atbild ${round.turnName}. Gaidi savu gājienu.`
              : round.phase === 'revealed'
                ? 'Skaties ekrānā! 👀'
                : 'Atbildes slēgtas.'}
        </p>
      )}
    </div>
  )
}

const Connected = ({ token, onLeave }: { token: string; onLeave: () => void }) => {
  const [view, setView] = useState<PlayerView | null>(null)
  const online = useServerSocket(`/ws/player?token=${encodeURIComponent(token)}`, {
    view: (next: PlayerView | null) => setView(next && { ...next, round: localTimer(next.round) }),
    kicked: () => onLeave(),
  })

  const submit = async (data: PlayerSubmission) => {
    try {
      const response = await post('/api/player/submit', { token, data })
      if (response.status === 401) onLeave()
      return response.ok && (await response.json()).accepted
    } catch {
      return false
    }
  }

  if (!view) return <p className="text-center text-xl">{online ? 'Savienojas…' : 'Nav savienojuma, mēģinu vēlreiz…'}</p>

  return (
    <div className="space-y-5">
      <header className="flex items-center justify-between border-b border-white/10 pb-2">
        <b className="text-xl" style={{ color: view.color }}>{view.name}</b>
        <span className="text-xl font-black text-gold">{view.score} p.</span>
      </header>
      {!online && <p className="rounded-lg bg-rose-900 p-2 text-center">Savienojums pārtrūcis…</p>}
      {view.round ? (
        <RoundView round={view.round} onSubmit={submit} />
      ) : (
        <div className="space-y-2 py-10 text-center text-xl">
          {view.step === 'winner' ? (
            <p className="text-3xl font-black text-gold">{view.place === 1 ? '🏆 Tu uzvarēji!' : `Tava vieta: ${view.place}.`}</p>
          ) : view.step === 'leaderboard' ? (
            <p>Tu esi {view.place}. vietā.</p>
          ) : view.step === 'intro' && view.game ? (
            <>
              <p className="text-3xl font-black" style={{ color: GAMES[view.game].accent }}>{GAMES[view.game].name}</p>
              {GAMES[view.game].rules.map((rule) => <p key={rule} className="text-base text-white/70">{rule}</p>)}
            </>
          ) : (
            <p>Esi iekšā! Gaidām šova sākumu.</p>
          )}
        </div>
      )}
      <button
        className="btn mx-auto block !text-xs opacity-60"
        onClick={() => {
          if (!confirm('Atvienoties un izvēlēties citu vārdu?')) return
          void post('/api/player/leave', { token }).finally(onLeave)
        }}
      >
        Mainīt spēlētāju
      </button>
    </div>
  )
}

const PlayerApp = () => {
  const [token, setToken] = useState(() => localStorage.getItem(TOKEN_KEY))
  const join = (value: string) => {
    localStorage.setItem(TOKEN_KEY, value)
    setToken(value)
  }
  const leave = () => {
    localStorage.removeItem(TOKEN_KEY)
    setToken(null)
  }
  return (
    <main className="mx-auto min-h-screen max-w-md p-4">
      {token ? <Connected token={token} onLeave={leave} /> : <Join onJoin={join} />}
    </main>
  )
}

export default PlayerApp
