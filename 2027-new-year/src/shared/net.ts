/**
 * How screens reach the game: the Node server, or on the static website
 * (`vite build --mode pages`) the TV's browser tab, which phones reach over WebRTC.
 */
export const isWeb = import.meta.env.MODE === 'pages'

export interface RequestOptions {
  method?: string
  headers?: Record<string, string>
  body?: string
}

export interface Socket {
  onopen: (() => void) | null
  onmessage: ((message: { data: string }) => void) | null
  onclose: (() => void) | null
  close: () => void
}

const transport = () => import('../web/transport.ts').then((m) => m.transport())

export const request = (path: string, options?: RequestOptions): Promise<Response> =>
  isWeb ? transport().then((t) => t.request(path, options)) : fetch(path, options)

const webSocketLike = (path: string): Socket => {
  let close: (() => void) | undefined
  let closed = false
  const socket: Socket = {
    onopen: null,
    onmessage: null,
    onclose: null,
    close: () => {
      closed = true
      close?.()
    },
  }
  transport()
    .then((t) => {
      if (closed) return
      close = t.open(path, {
        open: () => socket.onopen?.(),
        message: (data) => socket.onmessage?.({ data }),
        close: () => socket.onclose?.(),
      })
    })
    .catch(() => socket.onclose?.())
  return socket
}

export const openSocket = (path: string): Socket =>
  isWeb ? webSocketLike(path) : (new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}${path}`) as unknown as Socket)
