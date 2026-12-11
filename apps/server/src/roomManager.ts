import { randomBytes, randomInt, randomUUID } from 'node:crypto'
import { addPlayer, applyAction, createGameState, removePlayer } from '@monopoly/engine'
import type { EngineState } from '@monopoly/engine'
import { PROTOCOL_VERSION } from '@monopoly/shared'
import type { ClientMessage, LobbyRoomInfo, ServerMessage } from '@monopoly/shared'
import { WebSocket } from 'ws'
import type { RawData } from 'ws'
import { TurnScheduler } from './turnScheduler.js'

const EMPTY_ROOM_TIMEOUT_MS = 10 * 60 * 1000
const MAX_CHAT_LENGTH = 200

interface Connection {
  socket: WebSocket
  membership?: { room: Room; session: PlayerSession }
}

interface PlayerSession {
  playerId: string
  token: string
  connection?: Connection
}

interface Room {
  state: EngineState
  sessions: Map<string, PlayerSession>
  scheduler: TurnScheduler
  emptyRoomTimer?: ReturnType<typeof setTimeout>
}

function send(socket: WebSocket, message: ServerMessage): void {
  if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message))
}

function sendError(socket: WebSocket, code: string, message: string): void {
  send(socket, { type: 'error', code, message })
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function readMessage(data: RawData, isBinary: boolean): ClientMessage | null {
  if (isBinary) return null
  try {
    const buffer = Buffer.isBuffer(data) ? data : Array.isArray(data) ? Buffer.concat(data) : Buffer.from(data)
    const value: unknown = JSON.parse(buffer.toString('utf8'))
    if (isRecord(value) && typeof value.type === 'string') return value as ClientMessage
  } catch {
    return null
  }
  return null
}

function plainText(value: unknown): string {
  return typeof value === 'string' ? value.replace(/<[^<>]*>|[<>]/g, '').trim() : ''
}

export class RoomManager {
  private readonly rooms = new Map<string, Room>()
  private readonly connections = new Set<Connection>()

  constructor(private readonly botDelayMs: number) {}

  get roomCount(): number {
    return this.rooms.size
  }

  connect(socket: WebSocket): void {
    const connection: Connection = { socket }
    this.connections.add(connection)
    socket.on('message', (data, isBinary) => this.receive(connection, data, isBinary))
    socket.on('close', () => this.disconnect(connection))
    socket.on('error', () => socket.terminate())
    send(socket, { type: 'welcome', protocolVersion: PROTOCOL_VERSION })
    send(socket, this.roomList())
  }

  close(): void {
    for (const room of this.rooms.values()) this.destroyRoom(room)
    for (const { socket } of this.connections) socket.terminate()
    this.connections.clear()
  }

  private receive(connection: Connection, data: RawData, isBinary: boolean): void {
    const { socket, membership } = connection
    if (socket.readyState !== WebSocket.OPEN) return
    const message = readMessage(data, isBinary)
    if (!message) return sendError(socket, 'invalid_message', '无法读取这条消息。')

    switch (message.type) {
      case 'ping':
        if (Number.isFinite(message.nonce)) send(socket, { type: 'pong', nonce: message.nonce })
        else sendError(socket, 'invalid_message', '心跳编号无效。')
        return
      case 'create_room':
      case 'join_room':
      case 'reconnect':
        if (membership) {
          if (message.type !== 'reconnect' || message.roomId !== membership.room.state.roomId
            || message.sessionToken !== membership.session.token) {
            return sendError(socket, 'already_in_room', '你已经在一个房间内。')
          }
        }
        return this.enterRoom(connection, message)
    }

    if (!membership) return sendError(socket, 'not_in_room', '请先加入房间。')
    if (message.type === 'leave_room') return this.leaveRoom(connection, membership)
    const { room, session } = membership
    if (message.type === 'chat') {
      const chat = Array.from(plainText(message.message)).slice(0, MAX_CHAT_LENGTH).join('')
      if (!chat) return sendError(socket, 'invalid_chat', '请输入聊天内容。')
      const player = room.state.players.find((candidate) => candidate.id === session.playerId)!
      return this.broadcastRoom(room, {
        type: 'chat', playerId: player.id, playerName: player.name, message: chat, timestamp: Date.now(),
      })
    }

    if (message.type === 'offer_trade' && isRecord(message.offered) && isRecord(message.requested)) {
      // The engine stores trade assets on the public state; retain only protocol fields.
      message.offered = { cash: message.offered.cash, tileIds: message.offered.tileIds }
      message.requested = { cash: message.requested.cash, tileIds: message.requested.tileIds }
    }
    const result = applyAction(room.state, session.playerId, message)
    if (!result.ok) return sendError(socket, result.code, result.message)
    this.updateState(room, result.state)
  }

  private enterRoom(connection: Connection, message: Extract<ClientMessage, {
    type: 'create_room' | 'join_room' | 'reconnect'
  }>): void {
    const { socket } = connection
    if (message.type === 'create_room') {
      const roomName = plainText(message.roomName)
      const playerName = plainText(message.playerName)
      if (!roomName || !playerName) return sendError(socket, 'invalid_name', '请输入房间名和玩家名。')
      if (message.settings !== undefined && !isRecord(message.settings)) {
        return sendError(socket, 'invalid_settings', '房间设置无效。')
      }
      const session = this.newSession()
      let roomId: string
      do {
        roomId = randomInt(36 ** 6).toString(36).toUpperCase().padStart(6, '0')
      } while (this.rooms.has(roomId))

      let state: EngineState
      try {
        state = createGameState({
          roomId, roomName, hostId: session.playerId, hostName: playerName,
          settings: message.settings, seed: randomInt(2 ** 32),
        })
      } catch (error) {
        if (error instanceof RangeError) return sendError(socket, 'invalid_settings', error.message)
        throw error
      }
      const room: Room = {
        state,
        sessions: new Map([[session.token, session]]),
        scheduler: new TurnScheduler(this.botDelayMs, (next) => this.updateState(room, next)),
      }
      this.rooms.set(roomId, room)
      this.attach(connection, room, session)
      this.syncRoom(room)
      this.broadcastRoomList()
      return
    }

    const room = this.rooms.get(message.roomId)
    if (!room) return sendError(socket, 'room_not_found', '找不到这个房间。')
    if (message.type === 'join_room') {
      const playerName = plainText(message.playerName)
      if (!playerName) return sendError(socket, 'invalid_name', '请输入玩家名。')
      const session = this.newSession()
      const result = addPlayer(room.state, session.playerId, playerName)
      if (!result.ok) return sendError(socket, result.code, result.message)
      room.sessions.set(session.token, session)
      this.attach(connection, room, session)
      this.updateState(room, result.state)
      return
    }

    const session = room.sessions.get(message.sessionToken)
    if (!session) return sendError(socket, 'invalid_session', '重连凭证无效。')
    const previous = session.connection
    if (previous && previous !== connection) {
      previous.membership = undefined
      previous.socket.terminate()
    }
    this.attach(connection, room, session)
    this.updateConnectionState(room, session.playerId, true)
    clearTimeout(room.emptyRoomTimer)
    room.emptyRoomTimer = undefined
  }

  private newSession(): PlayerSession {
    return { playerId: randomUUID(), token: randomBytes(32).toString('base64url') }
  }

  private attach(connection: Connection, room: Room, session: PlayerSession): void {
    session.connection = connection
    connection.membership = { room, session }
    send(connection.socket, {
      type: 'room_joined', roomId: room.state.roomId, playerId: session.playerId, sessionToken: session.token,
    })
  }

  private leaveRoom(connection: Connection, { room, session }: NonNullable<Connection['membership']>): void {
    const { state } = room
    const removal = state.status === 'lobby' ? removePlayer(state, session.playerId) : undefined
    if (removal && !removal.ok) return sendError(connection.socket, removal.code, removal.message)

    connection.membership = undefined
    session.connection = undefined
    room.sessions.delete(session.token)

    if (removal) {
      if (removal.state.players.some((player) => !player.isBot)) this.updateState(room, removal.state, false)
      else this.destroyRoom(room)
    } else if (room.sessions.size === 0 || (state.status === 'finished'
      && ![...room.sessions.values()].some((player) => player.connection))) {
      this.destroyRoom(room)
    } else {
      const players = state.players.map((player) => (
        player.id === session.playerId
          ? { ...player, connected: false, autoManaged: state.status === 'playing' || player.autoManaged }
          : player
      ))
      this.updateState(room, { ...state, players }, false)
      if (state.status === 'playing') this.scheduleEmptyRoomCleanup(room)
    }

    send(connection.socket, { type: 'room_left', roomId: state.roomId })
    this.broadcastRoomList()
  }

  private disconnect(connection: Connection): void {
    this.connections.delete(connection)
    const { membership } = connection
    if (!membership) return
    connection.membership = undefined
    const { room, session } = membership
    session.connection = undefined
    if (room.state.status === 'lobby') {
      room.sessions.delete(session.token)
      if (room.sessions.size === 0) {
        this.destroyRoom(room)
        this.broadcastRoomList()
        return
      }
      const result = removePlayer(room.state, session.playerId)
      if (result.ok) this.updateState(room, result.state)
      return
    }

    this.updateConnectionState(room, session.playerId, false)
    this.scheduleEmptyRoomCleanup(room)
  }

  private scheduleEmptyRoomCleanup(room: Room): void {
    if (![...room.sessions.values()].some((player) => player.connection)) {
      room.emptyRoomTimer = setTimeout(() => {
        this.destroyRoom(room)
        this.broadcastRoomList()
      }, EMPTY_ROOM_TIMEOUT_MS)
    }
  }

  private updateConnectionState(room: Room, playerId: string, connected: boolean): void {
    const players = room.state.players.map((player) => (
      player.id === playerId ? { ...player, connected, autoManaged: !connected } : player
    ))
    this.updateState(room, { ...room.state, players })
  }

  private updateState(room: Room, state: EngineState, broadcastList = true): void {
    const previous = room.state
    room.state = state
    this.syncRoom(room)
    if (broadcastList && (state.status !== previous.status || state.settings.maxPlayers !== previous.settings.maxPlayers
      || state.hostId !== previous.hostId || state.players.length !== previous.players.length)) this.broadcastRoomList()
  }

  private destroyRoom(room: Room): void {
    this.rooms.delete(room.state.roomId)
    room.scheduler.close()
    clearTimeout(room.emptyRoomTimer)
    for (const session of room.sessions.values()) {
      if (session.connection) {
        this.connections.delete(session.connection)
        session.connection.membership = undefined
        session.connection.socket.terminate()
      }
    }
    room.sessions.clear()
  }

  private syncRoom(room: Room): void {
    const { tradeResumePhase: _tradeResumePhase, ...state } = room.state
    this.broadcastRoom(room, { type: 'state_sync', state })
    room.scheduler.sync(room.state)
  }

  private broadcastRoom(room: Room, message: ServerMessage): void {
    const data = JSON.stringify(message)
    for (const { connection } of room.sessions.values()) {
      if (connection?.socket.readyState === WebSocket.OPEN) connection.socket.send(data)
    }
  }

  private broadcastRoomList(): void {
    const message = this.roomList()
    for (const connection of this.connections) {
      if (!connection.membership) send(connection.socket, message)
    }
  }

  private roomList(): Extract<ServerMessage, { type: 'room_list' }> {
    const rooms = Array.from(this.rooms.values(), ({ state }): LobbyRoomInfo => ({
      roomId: state.roomId,
      roomName: state.roomName,
      hostName: state.players.find((player) => player.id === state.hostId)?.name ?? '',
      playerCount: state.players.length,
      maxPlayers: state.settings.maxPlayers,
      status: state.status,
    }))
    return { type: 'room_list', rooms }
  }
}
