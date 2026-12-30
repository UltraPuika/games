/**
 * The show itself, without any networking: the host's phone sends actions, and the TV and
 * players' phones receive only the public projections of the resulting state. It runs in
 * the Node server, or in the TV's browser tab on the static website.
 */
import { validatePack } from '../domain/pack.ts'
import { createSession, reduce, type Action } from '../domain/session.ts'
import type { Crop, Pack, Session } from '../domain/types.ts'
import type { HostSnapshot, PublicTimer } from '../shared/protocol.ts'
import { toPlayerView, toPublicState } from '../shared/publicState.ts'

const MAX_PIN_FAILURES = 5
/** Caps guessing from many internet addresses at once. */
const MAX_INTERNET_PIN_FAILURES = 30

export interface Saved {
  session: Session
  claims: [token: string, playerId: string][]
  hostKey: string
  pin: string
  joinUrl: string
}

export interface Channel {
  send: (message: string) => void
  close: () => void
}

export interface Client {
  /** The game computer itself, which needs no PIN. */
  trusted: boolean
  internet: boolean
  address: string
}

export interface GameRequest {
  method: string
  url: URL
  hostToken: unknown
  readBody: (limit?: number) => Promise<any>
  client: Client
}

/** An `image` reply is rendered by the caller, which knows how to draw pictures. */
export type Reply = { status: number; body?: unknown } | { image: string; crop: Crop | null }

export interface GameOptions {
  defaultPack: Pack
  imported: Pack | null
  practice: boolean
  saved: Partial<Saved> | null
  joinUrls: () => string[]
  /** Called after every change; the caller decides when to write. */
  save: () => void
  savePack: (pack: Pack | null) => void
}

const randomPin = () => String(100_000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900_000))

const freshState = (): Saved => ({
  session: createSession(),
  claims: [],
  hostKey: crypto.randomUUID(),
  pin: randomPin(),
  joinUrl: '',
})

/** Clients' clocks cannot be trusted, so the time left is recalculated whenever it is sent. */
const withTimeLeft = <T extends { timer: PublicTimer | null }>(round: T | null): T | null => {
  const timer = round?.timer
  if (!round || !timer?.endsAt) return round
  return { ...round, timer: { ...timer, remainingMs: Math.max(0, timer.endsAt - Date.now()) } }
}

const emit = (channel: Channel, event: string, data: unknown) => channel.send(JSON.stringify({ event, data }))

export const createGame = (options: GameOptions) => {
  const { defaultPack, practice } = options
  let saved: Saved = { ...freshState(), ...options.saved }
  let imported = options.imported
  const pack = () => imported ?? defaultPack

  const claims = new Map(saved.claims)
  const hostStreams = new Set<Channel>()
  const tvStreams = new Set<Channel>()
  const playerStreams = new Map<Channel, string>()
  const failures = new Map<string, { count: number; until: number }>()
  let internetFailures: number[] = []

  const connectedIds = () => [...new Set(playerStreams.values())]
  const joinUrl = () => {
    const urls = options.joinUrls()
    return urls.includes(saved.joinUrl) ? saved.joinUrl : (urls[0] ?? '')
  }

  const snapshot = (): HostSnapshot => ({
    session: saved.session,
    connectedIds: connectedIds(),
    joinUrls: options.joinUrls(),
    joinUrl: joinUrl(),
    packImported: !!imported,
    now: Date.now(),
  })

  const publicState = () => {
    const state = toPublicState(saved.session, pack(), { joinUrl: joinUrl(), connectedIds: connectedIds() })
    return { ...state, round: withTimeLeft(state.round) }
  }

  const playerView = (playerId: string) => {
    const view = toPlayerView(saved.session, pack(), playerId)
    return view && { ...view, round: withTimeLeft(view.round) }
  }

  const broadcast = () => {
    if (hostStreams.size) {
      const data = snapshot()
      hostStreams.forEach((s) => emit(s, 'snapshot', data))
    }
    if (tvStreams.size) {
      const data = publicState()
      tvStreams.forEach((s) => emit(s, 'state', data))
    }
    for (const [stream, playerId] of playerStreams) emit(stream, 'view', playerView(playerId))
  }

  const release = (playerId: string) => {
    for (const [token, id] of claims) if (id === playerId) claims.delete(token)
    for (const [stream, id] of playerStreams) {
      if (id !== playerId) continue
      playerStreams.delete(stream)
      emit(stream, 'kicked', {})
      stream.close()
    }
    options.save()
  }

  const apply = (actions: Action[]): boolean => {
    const now = Date.now()
    const next = actions.reduce((session, action) => reduce(session, pack(), action, now), saved.session)
    if (next === saved.session) return false
    saved = { ...saved, session: next }
    for (const id of new Set(claims.values())) if (!next.players.some((p) => p.id === id)) release(id)
    options.save()
    broadcast()
    return true
  }

  /** Only what the TV is showing right now: the current stage, or the original after the reveal. */
  const stageImage = (url: URL): Reply => {
    const round = saved.session.round
    const stage = url.searchParams.get('v')
    if (!round || round.game !== 'mystery' || round.key !== url.searchParams.get('round') || round.phase === 'ready') {
      return { status: 404 }
    }
    const question = pack().mystery[round.index]
    if (stage === 'full') return round.phase === 'revealed' ? { image: question.image, crop: null } : { status: 403 }
    const number = Number(stage)
    if (!Number.isInteger(number) || number < 1 || number > round.stage) return { status: 403 }
    return { image: question.image, crop: question.crops[number - 1] }
  }

  const login = async ({ readBody, client }: GameRequest): Promise<Reply> => {
    const { pin } = await readBody()
    const granted = { status: 200, body: { token: saved.hostKey } }
    if (client.trusted) return granted
    const { address, internet } = client
    const record = failures.get(address)
    internetFailures = internetFailures.filter((at) => at > Date.now() - 600_000)
    const blocked = record && record.count >= MAX_PIN_FAILURES && Date.now() < record.until
    if (blocked || (internet && internetFailures.length >= MAX_INTERNET_PIN_FAILURES)) {
      return { status: 429, body: { error: 'Pārāk daudz mēģinājumu. Uzgaidi.' } }
    }
    if (pin !== saved.pin) {
      // A new window starts once the previous lock has expired.
      const count = record && Date.now() < record.until ? record.count + 1 : 1
      failures.set(address, { count, until: Date.now() + 60_000 })
      if (internet) internetFailures.push(Date.now())
      return { status: 401, body: { error: 'Nepareizs PIN.' } }
    }
    failures.delete(address)
    return granted
  }

  const hostRoute = async (request: GameRequest): Promise<Reply> => {
    const { method, url, readBody } = request
    const route = url.pathname
    if (route === '/api/host/login' && method === 'POST') return login(request)
    const token = method === 'GET' ? url.searchParams.get('token') : request.hostToken
    if (token !== saved.hostKey) return { status: 401, body: { error: 'Nepieciešams PIN.' } }

    if (method === 'GET') {
      if (route === '/api/host/pack') return { status: 200, body: pack() }
      if (route === '/api/host/image') {
        const question = pack().mystery[Number(url.searchParams.get('index'))]
        const stage = url.searchParams.get('stage')
        const crop = stage ? question?.crops[Number(stage) - 1] : null
        return question && crop !== undefined ? { image: question.image, crop } : { status: 404 }
      }
      return { status: 404 }
    }

    const body = await readBody(route === '/api/host/pack' ? 30_000_000 : undefined)
    if (route === '/api/host/action') {
      const actions = (body.actions as any[]).filter((a) => typeof a?.type === 'string' && a.type !== 'tick')
      // Only players' phones may submit as a player.
      apply(actions.map((a) => (a.type === 'submit' ? { ...a, source: 'host' } : a)))
      return { status: 204 }
    }
    if (route === '/api/host/pack') {
      if (saved.session.step !== 'lobby') return { status: 409, body: { errors: ['Komplektu var mainīt tikai pirms šova.'] } }
      const check = body.pack === null ? { errors: [], warnings: [] } : validatePack(body.pack, practice)
      if (check.errors.length) return { status: 400, body: check }
      options.savePack(body.pack)
      imported = body.pack
      hostStreams.forEach((s) => emit(s, 'pack', pack()))
      broadcast()
      return { status: 200, body: { warnings: check.warnings } }
    }
    if (route === '/api/host/release') {
      release(body.playerId)
      broadcast()
      return { status: 204 }
    }
    if (route === '/api/host/join-url') {
      saved = { ...saved, joinUrl: String(body.url) }
      options.save()
      broadcast()
      return { status: 204 }
    }
    return { status: 404 }
  }

  const playerRoute = async ({ method, url, readBody }: GameRequest): Promise<Reply> => {
    const route = url.pathname
    if (route === '/api/player/roster') {
      const taken = new Set(claims.values())
      const players = saved.session.players.map(({ id, name, color }) => ({ id, name, color, taken: taken.has(id) }))
      return { status: 200, body: { players } }
    }
    if (method !== 'POST') return { status: 404 }
    const body = await readBody()
    if (route === '/api/player/join') {
      if (!saved.session.players.some((p) => p.id === body.playerId)) return { status: 404, body: { error: 'Spēlētājs nav atrasts.' } }
      if ([...claims.values()].includes(body.playerId)) {
        return { status: 409, body: { error: 'Šis vārds jau ir aizņemts. Vadītājs to var atbrīvot.' } }
      }
      const token = crypto.randomUUID()
      claims.set(token, body.playerId)
      options.save()
      return { status: 200, body: { token } }
    }
    const playerId = claims.get(body.token)
    if (!playerId) return { status: 401, body: { error: 'Pievienojies no jauna.' } }
    if (route === '/api/player/leave') {
      release(playerId)
      broadcast()
      return { status: 204 }
    }
    if (route === '/api/player/submit') {
      const data = body.data ?? {}
      const accepted =
        typeof data.roundKey === 'string' &&
        typeof data.text === 'string' &&
        apply([
          {
            type: 'submit',
            source: 'player',
            playerId,
            roundKey: data.roundKey,
            text: data.text,
            order: Array.isArray(data.order) ? data.order : undefined,
            wager: typeof data.wager === 'number' ? data.wager : undefined,
          },
        ])
      return { status: 200, body: { accepted } }
    }
    return { status: 404 }
  }

  return {
    get pin() {
      return saved.pin
    },
    state: (): Saved => ({ ...saved, claims: [...claims] }),
    hasHost: () => hostStreams.size > 0,
    async handle(request: GameRequest): Promise<Reply> {
      const { pathname } = request.url
      if (pathname.startsWith('/api/host/')) return hostRoute(request)
      if (pathname.startsWith('/api/player/')) return playerRoute(request)
      if (pathname === '/api/image') return stageImage(request.url)
      return { status: 404 }
    },
    canConnect: (path: string, token: string) =>
      path === '/ws/tv' || path === '/ws/player' || (path === '/ws/host' && token === saved.hostKey),
    /** Starts streaming to a screen; returns what to call once it has gone. */
    connect(path: string, token: string, channel: Channel): () => void {
      if (path === '/ws/host') {
        hostStreams.add(channel)
        emit(channel, 'pack', pack())
        emit(channel, 'snapshot', snapshot())
        return () => void hostStreams.delete(channel)
      }
      if (path === '/ws/tv') {
        tvStreams.add(channel)
        emit(channel, 'state', publicState())
        return () => void tvStreams.delete(channel)
      }
      const playerId = claims.get(token)
      if (!playerId) {
        emit(channel, 'kicked', {})
        channel.close()
        return () => {}
      }
      playerStreams.set(channel, playerId)
      broadcast()
      return () => {
        if (playerStreams.delete(channel)) broadcast()
      }
    },
    tick: () => void apply([{ type: 'tick' }]),
    /** Changes the address shown to players; an empty string restores the default. */
    setJoinUrl(url: string) {
      saved = { ...saved, joinUrl: url }
      options.save()
      broadcast()
    },
  }
}
