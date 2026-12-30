/**
 * Links phones to the TV across any networks through free public MQTT relays. No device
 * needs to reach another directly. Each phone agrees its own key with the TV (ECDH), so
 * neither the relay nor other players can read what passes through.
 */
import mqtt, { type MqttClient } from 'mqtt'

/** In order of preference: the second is rate limited and only a fallback. */
const RELAYS = ['wss://broker.hivemq.com:8884/mqtt', 'wss://broker.emqx.io:8084/mqtt']
const CHUNK = 100_000
const ANSWER_MS = 8000
const HELLO = 0
const DATA = 1
const RESET = 2
const CURVE = { name: 'ECDH', namedCurve: 'P-256' }
const QOS = { qos: 1 } as const

export interface Connection {
  id: string
  send: (message: unknown) => void
  close: () => void
  onData: ((message: unknown) => void) | null
  onClose: (() => void) | null
}

type Bytes = Uint8Array<ArrayBuffer>

const encoder = new TextEncoder()
const decoder = new TextDecoder()

const concat = (...parts: Bytes[]): Bytes => {
  const all = new Uint8Array(parts.reduce((length, part) => length + part.length, 0))
  let at = 0
  for (const part of parts) {
    all.set(part, at)
    at += part.length
  }
  return all
}

const publish = (client: MqttClient, topic: string, frame: Bytes) => void client.publish(topic, frame as unknown as Buffer, QOS)

/** Hashed, so that someone browsing the relay does not see room codes. */
const topicBase = async (room: string) => {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(`jaungada67:${room}`)))
  return `jaungada67/${[...hash.slice(0, 16)].map((b) => b.toString(16).padStart(2, '0')).join('')}`
}

const createKeys = async () => {
  const pair = await crypto.subtle.generateKey(CURVE, false, ['deriveBits'])
  return { pair, hello: concat(new Uint8Array([HELLO]), new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey))) }
}

const sharedKey = async (pair: CryptoKeyPair, hello: Bytes, room: string) => {
  const theirs = await crypto.subtle.importKey('raw', hello.slice(1), CURVE, false, [])
  const secret = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: theirs }, pair.privateKey, 256))
  const material = await crypto.subtle.digest('SHA-256', concat(secret, encoder.encode(room)))
  return crypto.subtle.importKey('raw', material, 'AES-GCM', false, ['encrypt', 'decrypt'])
}

/** Encrypts messages and splits large ones, keeping their order. */
const createChannel = (key: CryptoKey, write: (frame: Bytes) => void, deliver: (message: unknown) => void) => {
  let sending = Promise.resolve()
  let receiving = Promise.resolve()
  let nextId = 0
  const partial = new Map<number, { chunks: Bytes[]; left: number }>()

  return {
    send(message: unknown) {
      sending = sending
        .then(async () => {
          const iv = crypto.getRandomValues(new Uint8Array(12))
          const sealed = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoder.encode(JSON.stringify(message)))
          const whole = concat(iv, new Uint8Array(sealed))
          const id = ++nextId
          const count = Math.ceil(whole.length / CHUNK)
          for (let index = 0; index < count; index++) {
            const header = new Uint8Array(9)
            const view = new DataView(header.buffer)
            view.setUint8(0, DATA)
            view.setUint32(1, id)
            view.setUint16(5, index)
            view.setUint16(7, count)
            write(concat(header, whole.subarray(index * CHUNK, (index + 1) * CHUNK)))
          }
        })
        .catch((error) => console.warn(error))
    },
    receive(frame: Bytes) {
      const view = new DataView(frame.buffer)
      const id = view.getUint32(1)
      const index = view.getUint16(5)
      const count = view.getUint16(7)
      let message = partial.get(id)
      if (!message) partial.set(id, (message = { chunks: [], left: count }))
      if (message.chunks[index]) return
      message.chunks[index] = frame.slice(9)
      if (--message.left) return
      partial.delete(id)
      const whole = concat(...message.chunks)
      receiving = receiving
        .then(async () => {
          const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: whole.slice(0, 12) }, key, whole.slice(12))
          deliver(JSON.parse(decoder.decode(plain)))
        })
        // Not sealed with our key: somebody else's message.
        .catch(() => {})
    },
  }
}

/** The TV's side: answers phones on every relay that can be reached. */
export const listen = async (room: string, onConnection: (connection: Connection) => void, onStatus: (online: boolean) => void) => {
  const [base, keys] = await Promise.all([topicBase(room), createKeys()])
  const online = new Set<MqttClient>()

  for (const url of RELAYS) {
    const client = mqtt.connect(url, { reconnectPeriod: 3000, connectTimeout: 10_000 })
    const phones = new Map<string, Promise<{ connection: Connection; receive: (frame: Bytes) => void }>>()
    const write = (id: string, frame: Bytes) => publish(client, `${base}/phone/${id}`, frame)
    const forget = (id: string) => {
      const phone = phones.get(id)
      phones.delete(id)
      void phone?.then(({ connection }) => connection.onClose?.())
    }

    const greet = async (id: string, hello: Bytes) => {
      const key = await sharedKey(keys.pair, hello, room)
      const connection: Connection = {
        id,
        send: (message) => channel.send(message),
        close: () => {
          if (!phones.has(id)) return
          write(id, new Uint8Array([RESET]))
          forget(id)
        },
        onData: null,
        onClose: null,
      }
      const channel = createChannel(key, (frame) => write(id, frame), (message) => connection.onData?.(message))
      onConnection(connection)
      return { connection, receive: channel.receive }
    }

    client.on('connect', () => {
      client.subscribe(`${base}/tv/+`, QOS)
      online.add(client)
      onStatus(true)
    })
    client.on('close', () => {
      online.delete(client)
      onStatus(online.size > 0)
    })
    client.on('error', (error) => console.warn(url, error.message))
    client.on('message', (topic, payload) => {
      const id = topic.slice(topic.lastIndexOf('/') + 1)
      const frame = new Uint8Array(payload)
      if (frame[0] === RESET) return forget(id)
      if (frame[0] === HELLO) {
        if (!phones.has(id)) {
          const phone = greet(id, frame)
          phones.set(id, phone)
          phone.catch(() => phones.delete(id))
        }
        return write(id, keys.hello)
      }
      const phone = phones.get(id)
      // Sent with a key from before the TV page was reloaded: ask the phone to connect again.
      if (!phone) return write(id, new Uint8Array([RESET]))
      void phone.then(({ receive }) => receive(frame))
    })
  }
}

const dialThrough = (url: string, room: string): Promise<Connection> =>
  new Promise((done, fail) => {
    const id = crypto.randomUUID()
    const client = mqtt.connect(url, { reconnectPeriod: 0, connectTimeout: ANSWER_MS })
    let channel: ReturnType<typeof createChannel> | undefined
    let repeat: ReturnType<typeof setInterval>
    let base = ''
    let closed = false

    const connection: Connection = {
      id,
      send: (message) => channel?.send(message),
      close: () => {
        if (closed) return
        closed = true
        clearTimeout(timeout)
        clearInterval(repeat)
        if (client.connected) publish(client, `${base}/tv/${id}`, new Uint8Array([RESET]))
        client.end()
        fail(new Error('connection'))
        connection.onClose?.()
      },
      onData: null,
      onClose: null,
    }
    const timeout = setTimeout(connection.close, ANSWER_MS)

    Promise.all([topicBase(room), createKeys()])
      .then(([topic, keys]) => {
        base = topic
        let greeted = false
        const hello = () =>
          void client.subscribeAsync(`${base}/phone/${id}`, QOS).then(() => {
            const send = () => publish(client, `${base}/tv/${id}`, keys.hello)
            send()
            // The relay drops it if the TV is not listening yet.
            repeat = setInterval(send, 1500)
          })
        if (client.connected) hello()
        else client.once('connect', hello)
        client.on('message', (_, payload) => {
          const frame = new Uint8Array(payload)
          if (frame[0] === RESET) return connection.close()
          if (frame[0] !== HELLO) return channel?.receive(frame)
          if (greeted) return
          greeted = true
          clearInterval(repeat)
          void sharedKey(keys.pair, frame, room).then((key) => {
            if (closed) return
            clearTimeout(timeout)
            channel = createChannel(
              key,
              (data) => publish(client, `${base}/tv/${id}`, data),
              (message) => connection.onData?.(message),
            )
            done(connection)
          })
        })
      })
      .catch(connection.close)

    client.on('close', connection.close)
    client.on('error', connection.close)
  })

/** The phone's side: the first relay on which the TV answers. */
export const dial = async (room: string): Promise<Connection> => {
  for (const url of RELAYS) {
    try {
      return await dialThrough(url, room)
    } catch {
      // Try the next relay.
    }
  }
  throw new Error('connection')
}
