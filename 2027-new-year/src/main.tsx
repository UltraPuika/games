import { StrictMode, Suspense, lazy, useSyncExternalStore, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { isWeb } from './shared/net.ts'

// Separate chunks: each screen loads only its own code.
const HostApp = lazy(() => import('./host/HostApp.tsx'))
const TvApp = lazy(() => import('./tv/TvApp.tsx'))
const PlayerApp = lazy(() => import('./player/PlayerApp.tsx'))
const Room = lazy(() => import('./web/Room.tsx'))

const subscribe = (notify: () => void) => {
  window.addEventListener('hashchange', notify)
  return () => window.removeEventListener('hashchange', notify)
}

const isLocal = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)

const phoneScreen = (screen: ReactNode) => (isWeb ? <Room>{screen}</Room> : screen)

const App = () => {
  const route = useSyncExternalStore(subscribe, () => location.hash)
  if (route.startsWith('#/host')) return phoneScreen(<HostApp />)
  if (route.startsWith('#/play')) return phoneScreen(<PlayerApp />)
  // The game PC shows the TV screen; phones arriving from the network are players.
  // The website's front page is the TV, as players and the host have links of their own.
  if (route.startsWith('#/tv') || isLocal || isWeb) return <TvApp />
  return <PlayerApp />
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Suspense fallback={<p className="p-8 text-xl">Ielādē…</p>}>
      <App />
    </Suspense>
  </StrictMode>,
)
