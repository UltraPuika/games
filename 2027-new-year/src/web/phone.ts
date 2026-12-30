/** A phone's connection to the TV tab, shared by all its requests and streams. */
import { Peer } from 'peerjs'
import { PEER_PREFIX, phoneRoom, toResponse, type Handlers, type ToPhone, type ToTv, type Transport } from './wire.ts'

const CONNECT_MS = 12_000
const PING_MS = 5000
const SILENT_MS = 15_000

interface Link {
  room: string
  seen: number
  send: (message: ToTv) => void
  pending: Map<number, { done: (response: Response) => void; fail: (error: Error) => void }>
  streams: Map<number, Handlers>
  drop: () => void
}

let current: { room: string; link: Promise<Link> } | null = null
let active: Link | null = null
let nextId = 0

const createLink = (room: string): Promise<Link> =>
  new Promise((done, fail) => {
    const peer = new Peer()
    let dropped = false
    let ping: ReturnType<typeof setInterval>
    const link: Link = {
      room,
      seen: Date.now(),
      send: () => {},
      pending: new Map(),
      streams: new Map(),
      drop: () => {
        if (dropped) return
        dropped = true
        clearTimeout(timeout)
        clearInterval(ping)
        if (current?.room === room) current = null
        if (active === link) active = null
        fail(new Error('connection'))
        link.pending.forEach((waiting) => waiting.fail(new Error('connection')))
        link.streams.forEach((stream) => stream.close())
        link.pending.clear()
        link.streams.clear()
        peer.destroy()
      },
    }
    const timeout = setTimeout(link.drop, CONNECT_MS)

    peer.on('error', link.drop)
    peer.on('open', () => {
      const connection = peer.connect(PEER_PREFIX + room, { reliable: true })
      connection.on('close', link.drop)
      connection.on('error', link.drop)
      connection.on('open', () => {
        clearTimeout(timeout)
        link.seen = Date.now()
        link.send = (message) => void connection.send(message)
        ping = setInterval(() => (Date.now() - link.seen > SILENT_MS ? link.drop() : link.send({ t: 'ping' })), PING_MS)
        active = link
        done(link)
      })
      connection.on('data', (data) => {
        link.seen = Date.now()
        const message = data as ToPhone
        if (message.t === 'pong') return
        if (message.t === 'res') {
          link.pending.get(message.id)?.done(toResponse(message.status, message.body))
          return void link.pending.delete(message.id)
        }
        const stream = link.streams.get(message.id)
        if (message.t === 'opened') stream?.open()
        else if (message.t === 'msg') stream?.message(message.data)
        else {
          link.streams.delete(message.id)
          stream?.close()
        }
      })
    })
  })

const connect = (): Promise<Link> => {
  const room = phoneRoom()
  if (current?.room !== room) {
    active?.drop()
    current = { room, link: createLink(room) }
  }
  return current.link
}

// A phone that slept usually holds a dead connection; replace it straight away.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && active && Date.now() - active.seen > PING_MS * 2) active.drop()
})

export const phone: Transport = {
  async request(path, options) {
    const link = await connect()
    const id = ++nextId
    return new Promise<Response>((done, fail) => {
      const timeout = setTimeout(() => {
        link.pending.delete(id)
        fail(new Error('timeout'))
      }, 60_000)
      link.pending.set(id, {
        done: (response) => {
          clearTimeout(timeout)
          done(response)
        },
        fail: (error) => {
          clearTimeout(timeout)
          fail(error)
        },
      })
      link.send({ t: 'req', id, path, method: options?.method ?? 'GET', token: options?.headers?.['X-Host-Token'], body: options?.body })
    })
  },
  open(path, handlers) {
    const id = ++nextId
    let link: Link | undefined
    let closed = false
    connect()
      .then((connected) => {
        if (closed) return
        link = connected
        link.streams.set(id, handlers)
        link.send({ t: 'open', id, path })
      })
      .catch(() => handlers.close())
    return () => {
      closed = true
      if (link?.streams.delete(id)) link.send({ t: 'close', id })
    }
  },
}
