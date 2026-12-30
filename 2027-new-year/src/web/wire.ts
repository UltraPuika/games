/** Messages between the TV tab and phones, and the room code that links them. */
import type { RequestOptions } from '../shared/net.ts'

export interface Handlers {
  open: () => void
  message: (data: string) => void
  close: () => void
}

export interface Transport {
  request: (path: string, options?: RequestOptions) => Promise<Response>
  /** Returns what closes the stream. */
  open: (path: string, handlers: Handlers) => () => void
}

export type ToTv =
  | { t: 'req'; id: number; method: string; path: string; token?: string; body?: string }
  | { t: 'open'; id: number; path: string }
  | { t: 'close'; id: number }
  | { t: 'ping' }

export type ToPhone =
  | { t: 'res'; id: number; status: number; body: string }
  | { t: 'opened'; id: number }
  | { t: 'msg'; id: number; data: string }
  | { t: 'closed'; id: number }
  | { t: 'pong' }

export const PEER_PREFIX = 'jaungada-67-'
export const ROOM_LENGTH = 6
const JOINED_KEY = 'jb67.joined'

export const toResponse = (status: number, body: string): Response => new Response(status === 204 ? null : body, { status })

export const isPhoneRoute = () => /^#\/(host|play)/.test(location.hash)

/** The room a phone belongs to: from the scanned link, otherwise the one used before. */
export const phoneRoom = (): string => {
  const linked = new URLSearchParams(location.hash.split('?')[1]).get('room')
  if (!linked) return localStorage.getItem(JOINED_KEY) ?? ''
  const room = linked.toUpperCase()
  localStorage.setItem(JOINED_KEY, room)
  return room
}

export const setPhoneRoom = (room: string) => {
  if (room) localStorage.setItem(JOINED_KEY, room)
  else localStorage.removeItem(JOINED_KEY)
  // Drop the old room from the address, or it would win over the new one.
  history.replaceState(null, '', location.hash.split('?')[0])
}
