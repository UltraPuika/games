import { mkdtempSync, rmSync } from 'node:fs'
import { createServer, type IncomingMessage, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createApp, isLocalRequest } from './app.ts'

const request = (remoteAddress: string, host: string, origin?: string) =>
  ({ socket: { remoteAddress }, headers: { host, origin } }) as unknown as IncomingMessage

describe('local requests', () => {
  it('are only same-origin requests from the game PC', () => {
    expect(isLocalRequest(request('127.0.0.1', 'localhost:4173'))).toBe(true)
    expect(isLocalRequest(request('::1', 'localhost:4173', 'http://localhost:4173'))).toBe(true)
    expect(isLocalRequest(request('192.168.1.20', 'localhost:4173'))).toBe(false)
    expect(isLocalRequest(request('127.0.0.1', 'evil.example:4173'))).toBe(false)
    expect(isLocalRequest(request('127.0.0.1', 'localhost:4173', 'http://evil.example'))).toBe(false)
  })
})

const listen = async (app: ReturnType<typeof createApp>, internet: boolean) => {
  const server = createServer((req, res) => void (app.handle(req, res, internet) || res.writeHead(404).end()))
  server.on('upgrade', (req, socket, head) => app.upgrade(req, socket, head) || socket.destroy())
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  return { server, base: `http://127.0.0.1:${(server.address() as AddressInfo).port}` }
}

const stopServer = (server: Server) => {
  server.closeAllConnections()
  server.close()
}

describe('game server, seen from phones', () => {
  const dataDir = mkdtempSync(join(tmpdir(), 'game-night-'))
  let app: ReturnType<typeof createApp>
  let server: Server
  let base = ''
  let token = ''

  const start = async () => {
    app = createApp({ contentDir: 'content', dataDir, isLocal: () => false })
    ;({ server, base } = await listen(app, false))
  }

  const stop = () => {
    app.close()
    stopServer(server)
  }

  beforeAll(start)
  afterAll(() => {
    stop()
    rmSync(dataDir, { recursive: true, force: true })
  })

  const post = (path: string, body: unknown, host = false, at = base) =>
    fetch(at + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(host ? { 'X-Host-Token': token } : {}) },
      body: JSON.stringify(body),
    })

  /** Connects and returns the data of the first message with the given name. */
  const firstMessage = (path: string, event: string) =>
    new Promise<any>((done, fail) => {
      const socket = new WebSocket(base.replace('http', 'ws') + path)
      socket.onerror = () => fail(new Error('refused'))
      socket.onmessage = (message) => {
        const parsed = JSON.parse(String(message.data))
        if (parsed.event !== event) return
        socket.close()
        done(parsed.data)
      }
    })

  const act = (...actions: object[]) => post('/api/host/action', { actions }, true)
  const session = async () => (await firstMessage(`/ws/host?token=${token}`, 'snapshot')).session
  const tvState = () => firstMessage('/ws/tv', 'state')

  it('lets the host in only with the PIN', async () => {
    expect((await act({ type: 'addPlayer', name: 'Anna' })).status).toBe(401)
    await expect(firstMessage('/ws/host?token=guess', 'snapshot')).rejects.toThrow('refused')
    expect((await post('/api/host/login', { pin: '' })).status).toBe(401)
    const response = await post('/api/host/login', { pin: app.pin })
    token = (await response.json()).token
    expect((await act({ type: 'addPlayer', name: 'Anna' }, { type: 'addPlayer', name: 'Bruno' })).status).toBe(204)
    expect((await session()).players).toHaveLength(2)
  })

  it('gives a name to one phone and records its answer without showing it on TV', async () => {
    const [anna] = (await session()).players
    const { token: phone } = await (await post('/api/player/join', { playerId: anna.id })).json()
    expect((await post('/api/player/join', { playerId: anna.id })).status).toBe(409)

    await act({ type: 'startShow' }, { type: 'skipGame' }, { type: 'startGame' }, { type: 'openRound' })
    const view = await firstMessage(`/ws/player?token=${phone}`, 'view')
    const data = { roundKey: view.round.key, text: '1234567' }
    expect(await (await post('/api/player/submit', { token: phone, data })).json()).toEqual({ accepted: true })
    expect(await (await post('/api/player/submit', { token: phone, data })).json()).toEqual({ accepted: false })
    expect((await session()).round.submissions[anna.id].text).toBe('1234567')
    expect(JSON.stringify(await tvState())).not.toContain('1234567')
    expect((await post('/api/player/submit', { token: 'nope', data })).status).toBe(401)
  })

  it('serves only the mystery crop that is on screen', async () => {
    await act({ type: 'skipGame' }, { type: 'skipGame' }, { type: 'startGame' })
    const key = encodeURIComponent((await session()).round.key)
    const image = async (v: string) => (await fetch(`${base}/api/image?round=${key}&v=${v}`)).status
    expect(await image('1')).toBe(404)
    await act({ type: 'openRound' })
    const crop = await fetch(`${base}/api/image?round=${key}&v=1`)
    expect([crop.status, crop.headers.get('content-type')]).toEqual([200, 'image/jpeg'])
    expect(await image('2')).toBe(403)
    expect(await image('full')).toBe(403)
    expect((await fetch(`${base}/media/m-freedom.jpg`)).status).toBe(404)
    expect((await fetch(`${base}/api/host/image?index=0&stage=5`)).status).toBe(401)
    expect((await fetch(`${base}/api/host/image?index=0&stage=5&token=${token}`)).status).toBe(200)
    await act({ type: 'closeRound' }, { type: 'revealAnswer' })
    expect(await image('full')).toBe(200)
  })

  it('keeps the show, the PIN and phone claims over a restart', async () => {
    const pin = app.pin
    const before = await session()
    stop()
    await start()
    expect(app.pin).toBe(pin)
    expect((await session()).round.key).toBe(before.round.key)
    expect((await post('/api/player/join', { playerId: before.players[0].id })).status).toBe(409)
  })

  it('sends players to the public address while the tunnel is open', async () => {
    app.setPublicUrl('https://party.trycloudflare.com')
    expect((await tvState()).joinUrl).toBe('https://party.trycloudflare.com/#/play')
    app.setPublicUrl('')
    expect((await tvState()).joinUrl).not.toContain('trycloudflare')
  })

  it('locks out PIN guessing', async () => {
    for (let i = 0; i < 5; i++) expect((await post('/api/host/login', { pin: '000000' })).status).toBe(401)
    expect((await post('/api/host/login', { pin: app.pin })).status).toBe(429)
  })
})

describe('tunnel traffic', () => {
  const dataDir = mkdtempSync(join(tmpdir(), 'game-night-'))
  let app: ReturnType<typeof createApp>
  let server: Server
  let base = ''

  beforeAll(async () => {
    app = createApp({ contentDir: 'content', dataDir })
    ;({ server, base } = await listen(app, true))
  })
  afterAll(() => {
    app.close()
    stopServer(server)
    rmSync(dataDir, { recursive: true, force: true })
  })

  const login = (pin: string, client: string) =>
    fetch(`${base}/api/host/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': client },
      body: JSON.stringify({ pin }),
    })

  it('needs the PIN although it arrives from this PC, and caps guessing across addresses', async () => {
    expect((await login('', 'a')).status).toBe(401)
    expect((await login(app.pin, 'b')).status).toBe(200)
    for (let i = 1; i < 30; i++) await login('000000', `client-${i}`)
    expect((await login(app.pin, 'fresh')).status).toBe(429)
  })
})
