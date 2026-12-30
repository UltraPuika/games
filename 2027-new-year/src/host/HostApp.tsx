import { useEffect, useState } from 'react'
import { GAME_MINUTES, MIN_PLAYERS, gamesOf, primaryStep } from '../domain/session.ts'
import type { Pack } from '../domain/types.ts'
import { GAMES } from '../shared/games.ts'
import { isWeb } from '../shared/net.ts'
import { clock, useCountdown } from '../shared/useCountdown.ts'
import { useServerSocket } from '../shared/useServerSocket.ts'
import { QuestionBrowser } from './QuestionBrowser.tsx'
import { RoundPanel } from './RoundPanel.tsx'
import { Scoreboard } from './Scoreboard.tsx'
import { GameOrder, Options, PackTools, Players } from './Setup.tsx'
import { useShortcuts } from './shortcuts.ts'
import { hostPost, login, receiveSnapshot, useHost } from './store.ts'
import { Submissions } from './SubmissionCards.tsx'

const Login = () => {
  const linkPin = new URLSearchParams(location.hash.split('?')[1]).get('pin') ?? ''
  const [pin, setPin] = useState(linkPin)
  const [error, setError] = useState('')
  const [checking, setChecking] = useState(true)

  // A scanned host link carries the PIN; the game PC itself needs none.
  useEffect(() => {
    // On the website no phone is the game PC, so an empty try would only count as a wrong PIN.
    if (isWeb && !linkPin) return setChecking(false)
    void login(linkPin).then((message) => {
      setError(linkPin ? message : '')
      setChecking(false)
    })
  }, [])

  if (checking) return <p className="p-8 text-xl">Savienojas…</p>
  return (
    <form
      className="mx-auto max-w-xs space-y-4 p-6 pt-16"
      onSubmit={(e) => {
        e.preventDefault()
        void login(pin).then(setError)
      }}
    >
      <h1 className="text-center text-2xl font-black">Vadītāja PIN</h1>
      <p className="text-center text-sm text-white/60">
        {isWeb ? 'PIN redzams TV lapā, nospiežot «Vadītāja saite».' : 'PIN redzams datora terminālī, kur palaista spēle.'}
      </p>
      <input
        className="field w-full text-center !text-3xl tracking-widest"
        inputMode="numeric"
        autoComplete="off"
        maxLength={6}
        value={pin}
        onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
        aria-label="PIN"
      />
      <button className="btn-primary w-full" disabled={pin.length !== 6}>Ieiet</button>
      {error && <p className="text-center text-rose-300">{error}</p>}
    </form>
  )
}

const Clocks = () => {
  const { gameStartedAt, showStartedAt, step, gameIndex, order } = useHost((s) => s.session)
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [])
  if (!showStartedAt) return null
  const budget = GAME_MINUTES[[...order, 'final' as const][gameIndex]] * 60_000
  return (
    <span className="flex gap-3 text-xs tabular-nums">
      {step === 'round' && gameStartedAt && (
        <span className={now - gameStartedAt > budget ? 'font-bold text-rose-300' : ''}>
          Spēle {clock(now - gameStartedAt)}/{clock(budget)}
        </span>
      )}
      <span className="text-white/60">Šovs {clock(now - showStartedAt)}</span>
    </span>
  )
}

const TABS = [
  ['game', 'Spēle'],
  ['scores', 'Punkti'],
  ['questions', 'Jautājumi'],
  ['settings', 'Iestatījumi'],
] as const

type Tab = (typeof TABS)[number][0]

const Header = ({ tab, onTab, online }: { tab: Tab; onTab: (tab: Tab) => void; online: boolean }) => {
  const { session, failed, dispatch } = useHost()
  const { step, gameIndex } = session
  const game = step === 'lobby' ? null : gamesOf(session)[gameIndex]
  return (
    <header className="sticky top-0 z-10 border-b border-white/10 bg-night/95 px-3 pt-2 backdrop-blur">
      <div className="mx-auto max-w-3xl">
        <div className="flex items-center justify-between gap-2">
          <b className="truncate text-lg" style={{ color: game ? GAMES[game].accent : undefined }}>
            {game ? GAMES[game].name : 'Vadītāja panelis'}
          </b>
          <Clocks />
          {step !== 'lobby' && (
            <button
              className="btn-danger !px-2 !py-1 !text-xs whitespace-nowrap"
              onClick={() => {
                if (!confirm('Beigt šovu un dzēst visus punktus? Spēlētāji paliks.')) return
                void dispatch({ type: 'resetShow' })
                onTab('game')
              }}
            >
              ⏹ Beigt
            </button>
          )}
          <span className={`text-xs ${online && !failed ? 'text-emerald-300' : 'text-rose-300'}`}>
            {online && !failed ? '●' : '● nav savienojuma'}
          </span>
        </div>
        <nav className="mt-1 grid grid-cols-4">
          {TABS.map(([id, label]) => (
            <button
              key={id}
              className={`cursor-pointer border-b-2 py-2 text-sm font-bold ${tab === id ? 'border-electric text-white' : 'border-transparent text-white/50'}`}
              onClick={() => onTab(id)}
            >
              {label}
            </button>
          ))}
        </nav>
      </div>
    </header>
  )
}

const JoinInfo = () => {
  const { joinUrls, joinUrl } = useHost()
  return (
    <section className="card">
      <h2 className="mb-2 text-lg font-bold">Spēlētāju telefoni</h2>
      {joinUrl ? (
        <>
          <p className="text-sm text-white/60">QR kods ir TV ekrānā. Adrese:</p>
          <select
            className="field mt-1 w-full"
            value={joinUrl}
            aria-label="Spēlētāju adrese"
            onChange={(e) => void hostPost('/api/host/join-url', { url: e.target.value })}
          >
            {joinUrls.map((url) => <option key={url}>{url}</option>)}
          </select>
        </>
      ) : (
        <p className="text-amber-300">Datoram nav tīkla adreses.</p>
      )}
    </section>
  )
}

const GameTab = ({ pack }: { pack: Pack }) => {
  const { session } = useHost()
  const { step, round, players } = session
  if (step === 'lobby') {
    return (
      <>
        <Players />
        <JoinInfo />
      </>
    )
  }
  if (step === 'winner') {
    return (
      <section className="card text-center">
        <h2 className="text-2xl font-bold text-gold">Šovs noslēdzies! 🏆</h2>
        <p className="text-white/60">Uzvarētājs redzams TV ekrānā.</p>
      </section>
    )
  }
  if (round) {
    return (
      <>
        <RoundPanel pack={pack} round={round} />
        <Submissions round={round} pack={pack} />
      </>
    )
  }
  const game = gamesOf(session)[session.gameIndex]
  return (
    <section className="card">
      <h2 className="text-xl font-bold">{step === 'intro' ? GAMES[game].name : 'Kopvērtējums TV ekrānā'}</h2>
      <ul className="mt-2 list-inside list-disc text-white/70">
        {step === 'intro' ? GAMES[game].rules.map((rule) => <li key={rule}>{rule}</li>) : <li>Spēlētāji: {players.length}</li>}
      </ul>
    </section>
  )
}

const SettingsTab = () => {
  const { session, dispatch } = useHost()
  const { settings, step } = session
  return (
    <>
      <section className="card flex flex-wrap items-center gap-3">
        <button className="btn" onClick={() => void dispatch({ type: 'setSettings', settings: { muted: !settings.muted } })}>
          {settings.muted ? '🔇 TV skaņa izslēgta' : '🔊 TV skaņa'}
        </button>
        <input
          className="flex-1"
          type="range"
          min={0}
          max={1}
          step={0.1}
          defaultValue={settings.volume}
          aria-label="Skaļums"
          onPointerUp={(e) => void dispatch({ type: 'setSettings', settings: { volume: Number(e.currentTarget.value) } })}
        />
      </section>
      {step !== 'lobby' && step !== 'winner' && (
        <section className="card flex flex-wrap gap-2">
          <button className="btn-danger" onClick={() => confirm('Sākt šo spēli no jauna? Tās punkti tiks atsaukti.') && void dispatch({ type: 'restartGame' })}>
            ↺ Spēli no jauna
          </button>
          {(step === 'intro' || step === 'round') && (
            <button className="btn-danger" onClick={() => confirm('Izlaist visu šo spēli?') && void dispatch({ type: 'skipGame' })}>
              ⏭ Izlaist spēli
            </button>
          )}
        </section>
      )}
      <GameOrder />
      <Options />
      {step !== 'lobby' && <Players />}
      <PackTools />
    </>
  )
}

/** The next step and the timer, always within thumb's reach. */
const ActionBar = ({ pack }: { pack: Pack }) => {
  const { session, busy, dispatch } = useHost()
  const left = useCountdown(session.timer)
  const step = primaryStep(session, pack)
  const running = session.round?.phase === 'open' && session.timer
  return (
    <footer className="fixed inset-x-0 bottom-0 z-10 border-t border-white/10 bg-night/95 p-3 backdrop-blur">
      <div className="mx-auto max-w-3xl space-y-2">
        {running && (
          <div className="flex items-center justify-between gap-2">
            <span className={`w-16 text-3xl font-black tabular-nums ${left <= 5000 ? 'text-rose-300' : ''}`}>{clock(left + 999)}</span>
            <button className="btn flex-1" onClick={() => void dispatch({ type: session.timer?.endsAt ? 'pause' : 'resume' })}>
              {session.timer!.endsAt ? '⏸ Pauze' : '▶ Turpināt'}
            </button>
            <button className="btn" onClick={() => void dispatch({ type: 'addTime', seconds: -10 })}>−10 s</button>
            <button className="btn" onClick={() => void dispatch({ type: 'addTime', seconds: 10 })}>+10 s</button>
          </div>
        )}
        {step && (
          <button
            className="btn-primary w-full !py-4 !text-xl"
            disabled={busy}
            onClick={(e) => {
              e.currentTarget.blur()
              if (session.step === 'lobby' && session.players.length < MIN_PLAYERS && !confirm(`Spēlētāju ir mazāk par ${MIN_PLAYERS}. Sākt tik un tā?`)) return
              void dispatch(...step.actions)
            }}
          >
            {step.label}
          </button>
        )}
      </div>
    </footer>
  )
}

const Panel = () => {
  const token = useHost((s) => s.token)!
  const pack = useHost((s) => s.pack)
  const loaded = useHost((s) => s.loaded)
  const [tab, setTab] = useState<Tab>('game')
  const online = useServerSocket(`/ws/host?token=${token}`, {
    pack: (next: Pack) => useHost.setState({ pack: next }),
    snapshot: receiveSnapshot,
    // An outdated token cannot open the stream; a rejected action then asks for the PIN again.
    error: () => void hostPost('/api/host/action', { actions: [] }).catch(() => {}),
  })
  useShortcuts()

  if (!pack || !loaded) return <p className="p-8 text-xl">Savienojas…</p>
  return (
    <div className="min-h-screen pb-44">
      <Header tab={tab} onTab={setTab} online={online} />
      <main className="mx-auto max-w-3xl space-y-3 p-3">
        {tab === 'game' && <GameTab pack={pack} />}
        {tab === 'scores' && <Scoreboard />}
        {tab === 'questions' && <QuestionBrowser pack={pack} />}
        {tab === 'settings' && <SettingsTab />}
      </main>
      <ActionBar pack={pack} />
    </div>
  )
}

const HostApp = () => {
  const token = useHost((s) => s.token)
  return token ? <Panel /> : <Login />
}

export default HostApp
