import { useEffect } from 'react'
import { primaryStep } from '../domain/session.ts'
import { useHost } from './store.ts'

/** Keyboard control for when the host panel is used on a computer. */
export const useShortcuts = () => {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return
      if ((event.target as HTMLElement).closest('input, textarea, select, button, a, summary')) return
      const { session, pack, dispatch } = useHost.getState()
      if (!pack) return
      const key = event.key.toLowerCase()
      if (key === ' ' || key === 'enter') {
        // Starting the show stays a deliberate click.
        const step = session.step === 'lobby' ? null : primaryStep(session, pack)
        if (step) void dispatch(...step.actions)
      } else if (key === 'p') void dispatch({ type: session.timer?.endsAt ? 'pause' : 'resume' })
      else if (key === '+' || key === '=') void dispatch({ type: 'addTime', seconds: 10 })
      else if (key === '-') void dispatch({ type: 'addTime', seconds: -10 })
      else if (key === 'u') void dispatch({ type: 'undo' })
      else if (key === 'l') void dispatch({ type: 'toggleLeaderboard' })
      else if (key === 'm') void dispatch({ type: 'setSettings', settings: { muted: !session.settings.muted } })
      else if (key === 's' && session.round && confirm('Izlaist šo jautājumu? Tas netiks vērtēts.')) void dispatch({ type: 'skipQuestion' })
      else if (key === 'r' && session.round && confirm('Sākt šo jautājumu no jauna?')) void dispatch({ type: 'restartQuestion' })
      else return
      event.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
}
