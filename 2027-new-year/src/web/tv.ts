/**
 * On the static website the TV's tab is the game server: it keeps the show in
 * localStorage and answers phones over WebRTC, using PeerJS to find each other.
 * Closing the tab stops the game until it is opened again.
 */
import { Peer, type DataConnection } from 'peerjs'
import { createGame, type Client } from '../game/game.ts'
import type { Pack } from '../domain/types.ts'
import { render } from './render.ts'
import { PEER_PREFIX, ROOM_LENGTH, toResponse, type ToPhone, type ToTv, type Transport } from './wire.ts'

const ROOM_KEY = 'jb67.room'
const STATE_KEY = 'jb67.state'
const PACK_KEY = 'jb67.pack'
const SILENT_MS = 30_000

const newRoom = () => {
  // No 0/O or 1/I, so the code can be typed from the TV.
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  return [...crypto.getRandomValues(new Uint8Array(ROOM_LENGTH))].map((n) => letters[n % letters.length]).join('')
}

const room = localStorage.getItem(ROOM_KEY) ?? newRoom()
localStorage.setItem(ROOM_KEY, room)

const link = (route: string) => `${location.origin}${location.pathname}#/${route}?room=${room}`

const read = (key: string): any => {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null')
  } catch {
    return null
  }
}

let problem = ''
/** Why the game has not started or phones cannot connect; empty while all is well. */
export const tvProblem = () => problem

/** Claims the room's address first, so that a second TV tab cannot run the same game. */
const openRoom = (): Promise<Peer> =>
  new Promise((done) => {
    const peer = new Peer(PEER_PREFIX + room)
    let opened = false
    peer.on('open', () => {
      opened = true
      problem = ''
      done(peer)
    })
    peer.on('error', (error) => {
      if (opened) return console.warn(error.type, error.message)
      problem =
        error.type === 'unavailable-id'
          ? 'Spēle jau ir atvērta citā cilnē vai vēl aizveras. Mēģinu vēlreiz…'
          : 'Nevar sasniegt savienojuma serveri. Pārbaudi internetu; mēģinu vēlreiz…'
      peer.destroy()
      setTimeout(() => done(openRoom()), 3000)
    })
    peer.on('disconnected', () => {
      if (!opened) return
      problem = 'Pazudis savienojums ar internetu; jauni tālruņi nevar pievienoties.'
      setTimeout(() => !peer.destroyed && peer.reconnect(), 3000)
    })
    window.addEventListener('pagehide', () => peer.destroy())
  })

const parseBody = async (body: string | undefined, limit = 200_000) => {
  if (body === undefined || body.length > limit) throw new Error('body')
  return JSON.parse(body)
}

const start = async () => {
  const peer = await openRoom()
  const response = await fetch('content/pack.json', { cache: 'no-cache' })
  const defaultPack = (await response.json()) as Pack

  let timer: ReturnType<typeof setTimeout> | undefined
  const flush = () => {
    clearTimeout(timer)
    timer = undefined
    try {
      localStorage.setItem(STATE_KEY, JSON.stringify(game.state()))
    } catch (error) {
      console.warn('Neizdevās saglabāt spēli:', (error as Error).message)
    }
  }
  const game = createGame({
    defaultPack,
    imported: read(PACK_KEY),
    practice: false,
    saved: read(STATE_KEY),
    joinUrls: () => [link('play')],
    save: () => (timer ??= setTimeout(flush, 200)),
    savePack: (pack) => {
      if (!pack) return localStorage.removeItem(PACK_KEY)
      try {
        localStorage.setItem(PACK_KEY, JSON.stringify(pack))
      } catch {
        // Too large to keep: it then lasts until the TV page is reloaded.
        localStorage.removeItem(PACK_KEY)
      }
    },
  })
  setInterval(game.tick, 250)
  window.addEventListener('pagehide', () => timer && flush())

  const handle = async (method: string, path: string, token: string | undefined, body: string | undefined, client: Client) => {
    const reply = await game.handle({
      method,
      url: new URL(path, 'http://game'),
      hostToken: token,
      readBody: (limit) => parseBody(body, limit),
      client,
    })
    if ('image' in reply) return { status: 200, body: await render(reply.image, reply.crop) }
    return { status: reply.status, body: reply.body === undefined ? '' : JSON.stringify(reply.body) }
  }

  const serve = (connection: DataConnection) => {
    const streams = new Map<number, () => void>()
    let seen = Date.now()
    const reply = (message: ToPhone) => {
      if (connection.open) void connection.send(message)
    }
    const drop = () => {
      clearInterval(watchdog)
      streams.forEach((disconnect) => disconnect())
      streams.clear()
      connection.close()
    }
    // A sleeping or vanished phone does not always close its connection.
    const watchdog = setInterval(() => Date.now() - seen > SILENT_MS && drop(), 5000)

    connection.on('close', drop)
    connection.on('error', drop)
    connection.on('data', (data) => {
      seen = Date.now()
      const message = data as ToTv
      if (message.t === 'ping') return reply({ t: 'pong' })
      if (message.t === 'close') {
        streams.get(message.id)?.()
        return void streams.delete(message.id)
      }
      if (message.t === 'open') {
        const { id } = message
        const url = new URL(message.path, 'http://game')
        const token = url.searchParams.get('token') ?? ''
        if (!game.canConnect(url.pathname, token)) return reply({ t: 'closed', id })
        reply({ t: 'opened', id })
        const channel = { send: (text: string) => reply({ t: 'msg', id, data: text }), close: () => reply({ t: 'closed', id }) }
        return void streams.set(id, game.connect(url.pathname, token, channel))
      }
      const { id, method, path, token, body } = message
      void handle(method, path, token, body, { trusted: false, internet: true, address: connection.peer })
        .catch(() => ({ status: 400, body: JSON.stringify({ error: 'Nederīgs pieprasījums.' }) }))
        .then((result) => reply({ t: 'res', id, ...result }))
    })
  }
  peer.on('connection', serve)

  return { game, handle }
}

const started = start()

export const hostAccess = async () => {
  const { game } = await started
  return { url: `${link('host')}&pin=${game.pin}`, pin: game.pin, connected: game.hasHost() }
}

export const tv: Transport = {
  async request(path, options) {
    const { handle } = await started
    const result = await handle(options?.method ?? 'GET', path, options?.headers?.['X-Host-Token'], options?.body, {
      trusted: true,
      internet: false,
      address: 'tv',
    })
    return toResponse(result.status, result.body)
  },
  open(path, handlers) {
    let disconnect: (() => void) | undefined
    let closed = false
    void started.then(({ game }) => {
      if (closed) return
      const url = new URL(path, 'http://game')
      handlers.open()
      disconnect = game.connect(url.pathname, url.searchParams.get('token') ?? '', { send: handlers.message, close: handlers.close })
    })
    return () => {
      closed = true
      disconnect?.()
    }
  },
}
