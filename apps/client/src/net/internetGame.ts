import { RoomManager } from '@monopoly/engine'
import type { ClientMessage, ServerMessage } from '@monopoly/shared'
import { randomCode, Relay } from './relay'
import type { ConnectionHandlers } from './wsClient'

type Peer = ReturnType<RoomManager['connect']>
type Joined = Extract<ServerMessage, { type: 'room_joined' }>
type Snapshot = Extract<ServerMessage, { type: 'state_sync' }>
type Packet =
  | { type: 'join'; name: string }
  | { type: 'action'; action: ClientMessage }
  | { type: 'pulse'; revision: number }
  | { type: 'reply'; to: string; message: ServerMessage }
  | { type: 'sync'; revision: number; message: Snapshot }
  | { type: 'chat'; message: Extract<ServerMessage, { type: 'chat' }> }
  | { type: 'closed' }

interface Guest {
  lastSeen: number
  joined?: Joined
  peer?: Peer
}

export interface InternetOptions {
  name: string
  mapId: number
  code?: string
}

export class InternetGame {
  readonly code: string
  readonly host: boolean
  private readonly id = randomCode()
  private owner?: Peer
  private relay?: Relay<Packet>

  constructor(private options: InternetOptions, private exit: (message?: string) => void) {
    this.code = options.code || randomCode()
    this.host = !options.code
  }

  start(handlers: ConnectionHandlers) {
    const relay = this.relay = new Relay<Packet>(this.id, this.host)
    const rooms = new RoomManager(550)
    const guests = new Map<string, Guest>()
    const { name, mapId } = this.options
    let roomId = ''
    let snapshot: Snapshot | undefined
    let revision = 0
    let joined = false
    let synced = false
    let available = false
    let lastContact = Date.now()
    let disconnectedAt = Date.now()
    handlers.onStatus('connecting')

    const sync = () => {
      if (snapshot) relay.send({ type: 'sync', revision, message: snapshot })
    }
    const hostReceive = (message: ServerMessage) => {
      if (message.type === 'error' && !roomId) return this.exit(message.message)
      if (message.type === 'room_joined') roomId = message.roomId
      if (message.type === 'state_sync') {
        snapshot = { ...message, state: { ...message.state, log: message.state.log.slice(-100) } }
        revision++
        sync()
      }
      if (message.type === 'chat') relay.send({ type: 'chat', message })
      handlers.onMessage(message)
    }

    function accept(id: string, guest: Guest, playerName: string) {
      const reply = (message: ServerMessage) => {
        if (message.type === 'room_joined') {
          guest.joined = message
          relay.send({ type: 'reply', to: id, message: { ...message, sessionToken: '' } })
        } else if (message.type === 'error') {
          relay.send({ type: 'reply', to: id, message })
        }
      }
      if (guest.peer && guest.joined) {
        reply(guest.joined)
        sync()
        return
      }
      guest.peer = rooms.connect({ send: reply, terminate: () => { guest.peer = undefined } })
      guest.peer.receive(guest.joined
        ? { type: 'reconnect', roomId, sessionToken: guest.joined.sessionToken }
        : { type: 'join_room', roomId, playerName: playerName.slice(0, 24) })
      if (guest.joined) guests.set(id, guest)
      else guest.peer.disconnect()
    }

    function fromGuest(id: string, packet: Packet) {
      const guest = guests.get(id)
      if (guest) guest.lastSeen = Date.now()
      if (packet.type === 'join' && typeof packet.name === 'string') {
        accept(id, guest ?? { lastSeen: Date.now() }, packet.name)
      } else if (packet.type === 'pulse') {
        if (!guest?.peer) relay.send({ type: 'reply', to: id, message: { type: 'room_left', roomId } })
        else if (packet.revision !== revision) sync()
      } else if (packet.type === 'action' && guest?.peer) {
        const { action } = packet
        if (!action || ['create_room', 'join_room', 'reconnect'].includes(action.type)) return
        guest.peer.receive(action)
        if (action.type === 'leave_room') {
          guest.peer.disconnect()
          guests.delete(id)
        }
      }
    }

    const join = () => relay.send({ type: 'join', name })
    const fromHost = (packet: Packet) => {
      lastContact = Date.now()
      if (packet.type === 'closed') return this.exit('房主已解散房间。')
      if (packet.type === 'reply' && packet.to === this.id) {
        const message = packet.message
        if (message.type === 'room_left') return join()
        if (message.type === 'error' && !synced) return this.exit(message.message)
        if (message.type === 'room_joined') joined = true
        handlers.onMessage(message)
      } else if (joined && packet.type === 'sync') {
        synced = true
        revision = packet.revision
        handlers.onMessage(packet.message)
        handlers.onStatus('connected')
      } else if (joined && packet.type === 'chat') {
        handlers.onMessage(packet.message)
      } else if (packet.type === 'pulse' && !joined) join()
    }

    const ready = () => {
      available = true
      lastContact = Date.now()
      if (!this.host) {
        join()
        return
      }
      if (!this.owner) {
        this.owner = rooms.connect({ send: hostReceive, terminate: () => {} })
        this.owner.receive({ type: 'create_room', playerName: name, roomName: name + '的房间', settings: { mapId } })
      } else sync()
      handlers.onStatus('connected')
    }
    const offline = () => {
      if (available) disconnectedAt = Date.now()
      available = false
      synced = false
      handlers.onStatus('connecting')
    }
    void relay.open(this.code, ready, offline, (id, packet) => {
      if (this.host) fromGuest(id, packet)
      else fromHost(packet)
    }).catch(() => {
      if (this.relay === relay) this.exit('无法启用加密联机，请使用最新版 Safari 或安卓客户端打开。')
    })

    const timer = window.setInterval(() => {
      const now = Date.now()
      if (!available) {
        if (now - disconnectedAt > 30000) this.exit('两条联机线路均未接通，请切换 Wi-Fi 或手机流量后重试。')
        return
      }
      if (this.host) {
        for (const [id, guest] of guests) {
          if (!guest.peer || now - guest.lastSeen < 22000) continue
          guest.peer.disconnect()
          guest.peer = undefined
          if (snapshot?.state.status === 'lobby') guests.delete(id)
        }
      } else {
        if (now - lastContact > (joined ? 40000 : 15000)) {
          return this.exit(joined ? '房主连接超时，对局已断开。' : '找不到房间，请确认邀请码和房主网络。')
        }
        if (!synced) return join()
        if (now - lastContact > 15000) {
          handlers.onStatus('connecting')
          return join()
        }
      }
      relay.send({ type: 'pulse', revision })
    }, 5000)

    return () => {
      window.clearInterval(timer)
      relay.send(this.host ? { type: 'closed' } : { type: 'action', action: { type: 'leave_room' } })
      relay.close()
      rooms.close()
      this.relay = undefined
      this.owner = undefined
    }
  }

  send = (action: ClientMessage) => {
    if (this.owner) {
      this.owner.receive(action)
      return true
    }
    return this.relay?.send({ type: 'action', action }) ?? false
  }
}
