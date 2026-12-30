import { create } from 'zustand'
import { createSession, type Action } from '../domain/session.ts'
import type { Pack, Session } from '../domain/types.ts'
import { request } from '../shared/net.ts'
import type { HostSnapshot } from '../shared/protocol.ts'

const TOKEN_KEY = 'spelu-vakars.host'

interface HostStore {
  token: string | null
  session: Session
  pack: Pack | null
  loaded: boolean
  connectedIds: string[]
  joinUrls: string[]
  joinUrl: string
  packImported: boolean
  /** True while an action is on its way, to stop a double tap advancing twice. */
  busy: boolean
  failed: boolean
  dispatch: (...actions: Action[]) => Promise<void>
}

export const setToken = (token: string | null) => {
  if (token) localStorage.setItem(TOKEN_KEY, token)
  else localStorage.removeItem(TOKEN_KEY)
  useHost.setState({ token, loaded: false })
}

export const hostPost = async (path: string, body: unknown): Promise<Response> => {
  const response = await request(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Host-Token': useHost.getState().token ?? '' },
    body: JSON.stringify(body),
  })
  if (response.status === 401) setToken(null)
  return response
}

export const login = async (pin: string): Promise<string> => {
  try {
    const response = await request('/api/host/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin }),
    })
    const data = await response.json()
    if (!response.ok) return data.error
    setToken(data.token)
    return ''
  } catch {
    return 'Nevar sazināties ar spēles datoru.'
  }
}

export const useHost = create<HostStore>()((set, get) => ({
  token: localStorage.getItem(TOKEN_KEY),
  session: createSession(),
  pack: null,
  loaded: false,
  connectedIds: [],
  joinUrls: [],
  joinUrl: '',
  packImported: false,
  busy: false,
  failed: false,
  dispatch: async (...actions) => {
    if (!actions.length || get().busy) return
    set({ busy: true })
    try {
      const response = await hostPost('/api/host/action', { actions })
      set({ failed: !response.ok })
    } catch {
      set({ failed: true })
    } finally {
      set({ busy: false })
    }
  },
}))

/** Shifts the server's timestamps onto this phone's clock. */
export const receiveSnapshot = ({ now, session, ...rest }: HostSnapshot) => {
  const offset = now - Date.now()
  const local = (time: number | null) => (time === null ? null : time - offset)
  useHost.setState({
    ...rest,
    loaded: true,
    session: {
      ...session,
      timer: session.timer && { ...session.timer, endsAt: local(session.timer.endsAt) },
      gameStartedAt: local(session.gameStartedAt),
      showStartedAt: local(session.showStartedAt),
    },
  })
}
