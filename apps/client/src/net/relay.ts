import { connect, type MqttClient } from 'mqtt'

const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const encoder = new TextEncoder()
const decoder = new TextDecoder()

export function randomCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  return Array.from(bytes, byte => alphabet[byte % alphabet.length]).join('')
}

export function normalizeCode(input: string) {
  const code = input.toUpperCase().replace(/[\s-]/g, '')
  return code.length === 16 && [...code].every(char => alphabet.includes(char)) ? code : ''
}

export function formatCode(code: string) {
  return code.match(/.{4}/g)?.join('-') ?? code
}

function base64(bytes: Uint8Array) {
  let binary = ''
  for (let i = 0; i < bytes.length; i += 16384) binary += String.fromCharCode(...bytes.subarray(i, i + 16384))
  return btoa(binary)
}

const digest = (text: string) => crypto.subtle.digest('SHA-256', encoder.encode(text))

export async function roomTopic(code: string) {
  // MQTT reserves + for wildcards and / for topic boundaries.
  const hash = base64(new Uint8Array(await digest('room/' + code)))
  return 'monopoly8p/v1/' + hash.replaceAll('/', '_').replaceAll('+', '-')
}

interface Envelope<T> {
  sender: string
  seq: number
  body: T
}

export class Relay<T> {
  private client?: MqttClient
  private key!: CryptoKey
  private outbound = ''
  private seq = 0
  private stopped = false
  private sending = Promise.resolve()
  private receiving = Promise.resolve()
  private seen = new Map<string, number>()

  constructor(private readonly sender: string, private readonly host: boolean) {}

  async open(code: string, ready: () => void, offline: () => void, receive: (id: string, body: T) => void) {
    const topic = await roomTopic(code)
    this.key = await crypto.subtle.importKey('raw', await digest('key/' + code), 'AES-GCM', false, ['encrypt', 'decrypt'])
    if (this.stopped) return
    this.outbound = topic + (this.host ? '/down' : '/up')
    const inbound = topic + (this.host ? '/up' : '/down')
    const client = this.client = connect({
      protocol: 'wss', path: '/mqtt',
      servers: [{ host: 'broker-cn.emqx.io', port: 8084 }, { host: 'broker.emqx.io', port: 8084 }],
      keepalive: 12, reconnectPeriod: 1000, connectTimeout: 6000, resubscribe: false,
    })
    let subscriptionTimer: number | undefined
    client.on('connect', () => {
      // MQTT's connectTimeout stops at CONNACK, before the room subscription is confirmed.
      const stream = client.stream
      subscriptionTimer = window.setTimeout(() => stream.destroy(), 5000)
      client.subscribe(inbound, { qos: 1 }, (error, grants) => {
        if (this.stopped || stream !== client.stream) return
        window.clearTimeout(subscriptionTimer)
        if (error || !grants?.length || grants[0].qos === 128) stream.destroy()
        else ready()
      })
    })
    client.on('close', () => {
      window.clearTimeout(subscriptionTimer)
      if (!this.stopped) offline()
    })
    client.on('error', () => { if (!this.stopped && !client.connected) offline() })
    client.on('message', (path, payload, packet) => {
      if (path !== inbound || packet.retain || payload.length > 256000) return
      // Crypto promises may finish out of order. Apply each room update in delivery order.
      this.receiving = this.receiving.then(async () => {
        if (this.stopped) return
        const bytes = Uint8Array.from(atob(payload.toString()), char => char.charCodeAt(0))
        const data = await crypto.subtle.decrypt({
          name: 'AES-GCM', iv: bytes.subarray(0, 12), additionalData: encoder.encode(path),
        }, this.key, bytes.subarray(12))
        const { sender, seq, body } = JSON.parse(decoder.decode(data)) as Envelope<T>
        if (this.stopped || seq <= (this.seen.get(sender) ?? 0)) return
        this.seen.set(sender, seq)
        receive(sender, body)
      }).catch(() => { /* Ignore unauthenticated or malformed packets from the public broker. */ })
    })
  }

  send(body: T) {
    if (this.stopped || !this.client?.connected) return false
    const plain = encoder.encode(JSON.stringify({ sender: this.sender, seq: ++this.seq, body }))
    this.sending = this.sending.then(async () => {
      const iv = crypto.getRandomValues(new Uint8Array(12))
      const encrypted = await crypto.subtle.encrypt({
        name: 'AES-GCM', iv, additionalData: encoder.encode(this.outbound),
      }, this.key, plain)
      const bytes = new Uint8Array(12 + encrypted.byteLength)
      bytes.set(iv)
      bytes.set(new Uint8Array(encrypted), 12)
      this.client?.publish(this.outbound, base64(bytes), { qos: 1 })
    })
    return true
  }

  close() {
    this.stopped = true
    void this.sending.finally(() => {
      const client = this.client
      if (!client) return
      const timer = window.setTimeout(() => client.end(true), 1500)
      client.end(!client.connected, () => window.clearTimeout(timer))
    })
  }
}
