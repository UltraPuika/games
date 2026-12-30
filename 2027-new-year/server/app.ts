/**
 * The game server: HTTP, WebSockets and files around the show in `src/game`.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { networkInterfaces } from 'node:os'
import { join } from 'node:path'
import type { Duplex } from 'node:stream'
import { WebSocketServer, type WebSocket } from 'ws'
import { practicePack } from '../content/practice-pack.ts'
import { validatePack } from '../src/domain/pack.ts'
import type { Pack } from '../src/domain/types.ts'
import { createGame, type Saved } from '../src/game/game.ts'
import { createRenderer } from './images.ts'

const LOCAL_NAMES = new Set(['localhost', '127.0.0.1', '[::1]'])
const HEARTBEAT_MS = 20_000

/** True for requests made by a browser on this PC itself. */
export const isLocalRequest = (req: IncomingMessage): boolean => {
  const address = req.socket.remoteAddress ?? ''
  if (!(address === '::1' || address.startsWith('127.') || address.startsWith('::ffff:127.'))) return false
  // Checking Host and Origin blocks DNS rebinding and cross-site requests from a browser on this PC.
  const host = req.headers.host ?? ''
  if (!LOCAL_NAMES.has(host.replace(/:\d+$/, ''))) return false
  const origin = req.headers.origin
  return !origin || origin === `http://${host}`
}

export const lanAddresses = (): string[] =>
  Object.values(networkInterfaces())
    .flat()
    .filter((i) => i && i.family === 'IPv4' && !i.internal)
    .map((i) => i!.address)
    // Home routers hand out 192.168.x.x; list those before virtual adapters.
    .sort((a, b) => Number(b.startsWith('192.168.')) - Number(a.startsWith('192.168.')))

const readJson = (file: string): any => JSON.parse(readFileSync(file, 'utf8'))

const writeAtomic = (file: string, data: unknown) => {
  writeFileSync(`${file}.tmp`, JSON.stringify(data))
  renameSync(`${file}.tmp`, file)
}

const send = (res: ServerResponse, status: number, body?: unknown): void => {
  if (body === undefined) return void res.writeHead(status).end()
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }).end(JSON.stringify(body))
}

const readBody = (req: IncomingMessage, limit = 200_000): Promise<any> =>
  new Promise((done, fail) => {
    // A JSON content type forces a CORS preflight, which this server never approves.
    if (!req.headers['content-type']?.startsWith('application/json')) return fail(new Error('content-type'))
    const chunks: Buffer[] = []
    let size = 0
    req.on('data', (chunk: Buffer) => {
      size += chunk.length
      if (size > limit) req.destroy()
      else chunks.push(chunk)
    })
    req.on('end', () => {
      try {
        done(JSON.parse(Buffer.concat(chunks).toString('utf8')))
      } catch (error) {
        fail(error)
      }
    })
    req.on('error', fail)
  })

export interface AppOptions {
  contentDir: string
  dataDir: string
  practice?: boolean
  /** Port used in the links shown to phones; taken from requests when omitted. */
  port?: number
  isLocal?: (req: IncomingMessage) => boolean
}

export const createApp = ({ contentDir, dataDir, practice = false, port: fixedPort, isLocal = isLocalRequest }: AppOptions) => {
  const defaultPack = practice ? practicePack : readJson(join(contentDir, 'pack.json')) as Pack
  if (practice) {
    const { errors } = validatePack(defaultPack, true)
    if (errors.length) throw new Error(errors.join('\n'))
  }
  mkdirSync(dataDir, { recursive: true })
  const stateFile = join(dataDir, 'state.json')
  const importedFile = join(dataDir, 'pack.json')
  const render = createRenderer(contentDir)

  let restored: Saved | null = null
  if (existsSync(stateFile)) {
    try {
      const data = readJson(stateFile)
      if (!Array.isArray(data.session?.players)) throw new Error('shape')
      restored = data
    } catch {
      console.warn('Saglabāto spēli neizdevās nolasīt; sāku no jauna.')
      renameSync(stateFile, join(dataDir, `state.broken-${Date.now()}.json`))
    }
  }
  let imported: Pack | null = null
  if (existsSync(importedFile)) {
    try {
      const data = readJson(importedFile)
      const { errors } = validatePack(data, practice)
      if (errors.length) console.warn('Importētais komplekts nav derīgs:', errors.join('\n'))
      else imported = data
    } catch {
      console.warn('Importēto komplektu neizdevās nolasīt.')
    }
  }

  let port = fixedPort ?? 0
  let publicUrl = ''

  let saveTimer: NodeJS.Timeout | undefined
  const flush = () => {
    clearTimeout(saveTimer)
    saveTimer = undefined
    try {
      writeAtomic(stateFile, game.state())
    } catch (error) {
      console.warn('Neizdevās saglabāt spēli:', (error as Error).message)
    }
  }

  const game = createGame({
    defaultPack,
    imported,
    practice,
    saved: restored,
    joinUrls: () => [
      ...(publicUrl ? [`${publicUrl}/#/play`] : []),
      ...lanAddresses().map((ip) => `http://${ip}:${port}/#/play`),
    ],
    save: () => (saveTimer ??= setTimeout(flush, 200)),
    savePack: (pack) => {
      if (pack) writeAtomic(importedFile, pack)
      else if (existsSync(importedFile)) unlinkSync(importedFile)
    },
  })

  const sockets = new WebSocketServer({ noServer: true, maxPayload: 1024 })

  // Drops phones that vanished without closing, and keeps tunnel connections from idling out.
  const alive = new WeakSet<WebSocket>()
  const heartbeat = setInterval(() => {
    for (const socket of sockets.clients) {
      if (!alive.delete(socket)) socket.terminate()
      else socket.ping()
    }
  }, HEARTBEAT_MS)
  heartbeat.unref()

  const ticker = setInterval(game.tick, 250)
  ticker.unref()

  const route = async (req: IncomingMessage, res: ServerResponse, url: URL, internet: boolean) => {
    const reply = await game.handle({
      method: req.method ?? 'GET',
      url,
      hostToken: req.headers['x-host-token'],
      readBody: (limit) => readBody(req, limit),
      client: {
        trusted: !internet && isLocal(req),
        internet,
        // Behind the tunnel every request comes from this PC; Cloudflare names the real client.
        address: internet ? String(req.headers['cf-connecting-ip'] ?? 'tunnel') : (req.socket.remoteAddress ?? ''),
      },
    })
    if (!('image' in reply)) return send(res, reply.status, reply.body)
    const data = await render(reply.image, reply.crop)
    res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'no-store' }).end(data)
  }

  const connect = (socket: WebSocket, path: string, token: string) => {
    alive.add(socket)
    socket.on('pong', () => alive.add(socket))
    socket.on('error', () => socket.terminate())
    const disconnect = game.connect(path, token, { send: (message) => socket.send(message), close: () => socket.close() })
    socket.on('close', disconnect)
  }

  return {
    get pin() {
      return game.pin
    },
    /**
     * Returns false for requests the game does not own. `internet` marks requests that
     * arrived through the public tunnel, which are never treated as coming from this PC.
     */
    handle(req: IncomingMessage, res: ServerResponse, internet = false): boolean {
      const url = new URL(req.url ?? '/', 'http://game')
      if (!url.pathname.startsWith('/api/')) return false
      if (!fixedPort && !internet) port = req.socket.localPort ?? port
      route(req, res, url, internet).catch((error) => {
        console.warn(url.pathname, (error as Error).message)
        if (!res.headersSent) send(res, 400, { error: 'Nederīgs pieprasījums.' })
      })
      return true
    },
    /** WebSocket upgrades; returns false for paths the game does not own. */
    upgrade(req: IncomingMessage, stream: Duplex, head: Buffer): boolean {
      const url = new URL(req.url ?? '/', 'http://game')
      const path = url.pathname
      if (path !== '/ws/host' && path !== '/ws/tv' && path !== '/ws/player') return false
      const token = url.searchParams.get('token') ?? ''
      if (!game.canConnect(path, token)) {
        stream.end('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n')
        return true
      }
      sockets.handleUpgrade(req, stream, head, (socket) => connect(socket, path, token))
      return true
    },
    /** The tunnel's address, once known; players are then sent there by default. */
    setPublicUrl(url: string) {
      publicUrl = url
      game.setJoinUrl(url ? `${url}/#/play` : '')
    },
    close() {
      clearInterval(ticker)
      clearInterval(heartbeat)
      for (const socket of sockets.clients) socket.terminate()
      if (saveTimer) flush()
    },
  }
}
