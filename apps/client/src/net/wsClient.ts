import type { ClientMessage, ServerMessage } from '@monopoly/shared'
import type { ConnectionStatus } from '../store/gameStore'

const SERVER_KEY = 'monopoly.serverUrl'
const SESSION_KEY = 'monopoly.roomSession'
const HEARTBEAT_MS = 25_000
const CONNECT_TIMEOUT_MS = 10_000
const MAX_RETRIES = 5

interface RoomSession {
  serverUrl: string
  roomId: string
  sessionToken: string
}

export interface ConnectionHandlers {
  onStatus: (status: ConnectionStatus) => void
  onMessage: (message: ServerMessage) => void
  onLeaveRoom: () => void
  onError: (message: string | null) => void
}

function readStorage(storage: 'localStorage' | 'sessionStorage', key: string): string | null {
  try {
    return window[storage].getItem(key)
  } catch {
    return null
  }
}

function writeStorage(storage: 'localStorage' | 'sessionStorage', key: string, value: string | null) {
  try {
    if (value === null) window[storage].removeItem(key)
    else window[storage].setItem(key, value)
  } catch {
    // The live connection can still be used when browser storage is unavailable.
  }
}

function readSession(): RoomSession | null {
  try {
    const session = JSON.parse(readStorage('sessionStorage', SESSION_KEY) ?? 'null')
    if (session && typeof session.serverUrl === 'string' && typeof session.roomId === 'string'
      && typeof session.sessionToken === 'string') return session
  } catch {
    return null
  }
  return null
}

export function manualServer() {
  return import.meta.env.MODE === 'ios' || window.location.hostname === 'game.localhost'
}

function getDefaultServerUrl(): string {
  if (manualServer()) return ''
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
  return `${protocol}//${window.location.hostname || 'localhost'}:3001`
}

export class WsClient {
  private session = readSession()
  private socket?: WebSocket
  private retryTimer?: number
  private connectTimer?: number
  private heartbeatTimer?: number
  private pendingPing?: number
  private retryCount = 0
  private ready = false
  private leavingRoom = false
  private handlers?: ConnectionHandlers

  serverUrl = this.session?.serverUrl ?? readStorage('localStorage', SERVER_KEY) ?? getDefaultServerUrl()

  start(handlers: ConnectionHandlers): () => void {
    this.handlers = handlers
    queueMicrotask(() => {
      if (this.handlers === handlers && (this.session || !manualServer())) this.connect(this.serverUrl)
    })
    return () => {
      this.stopSocket()
      this.handlers = undefined
    }
  }

  connect = (serverUrl: string): void => {
    if (this.leavingRoom || (this.session && this.session.serverUrl !== serverUrl)) this.clearRoom()
    this.serverUrl = serverUrl
    writeStorage('localStorage', SERVER_KEY, serverUrl)
    this.retryCount = 0
    this.handlers?.onError(null)
    this.openSocket()
  }

  returnToLobby = (): void => {
    if (this.leavingRoom) return
    if (this.session && this.send({ type: 'leave_room' })) {
      this.leavingRoom = true
      writeStorage('sessionStorage', SESSION_KEY, null)
      return
    }
    this.clearRoom()
    this.connect(this.serverUrl)
  }

  send = (message: ClientMessage): boolean => {
    if (!this.ready || this.socket?.readyState !== WebSocket.OPEN) return false
    this.socket.send(JSON.stringify(message))
    return true
  }

  private clearRoom(): void {
    this.session = null
    this.leavingRoom = false
    writeStorage('sessionStorage', SESSION_KEY, null)
    this.handlers?.onLeaveRoom()
  }

  private openSocket(): void {
    this.stopSocket()
    this.handlers?.onStatus('connecting')
    let socket: WebSocket
    try {
      socket = new WebSocket(this.serverUrl)
    } catch {
      this.handlers?.onStatus('disconnected')
      this.handlers?.onError('服务器地址无效，请检查后重新连接。')
      return
    }
    this.socket = socket
    this.connectTimer = window.setTimeout(() => this.retry(), CONNECT_TIMEOUT_MS)
    let rejoining = false
    socket.onopen = () => {
      if (this.socket !== socket) return
      if (this.session) {
        rejoining = true
        const { roomId, sessionToken } = this.session
        socket.send(JSON.stringify({ type: 'reconnect', roomId, sessionToken } satisfies ClientMessage))
      }
    }

    socket.onmessage = event => {
      if (this.socket !== socket) return
      let message: ServerMessage
      try {
        message = JSON.parse(event.data) as ServerMessage
        if (typeof message?.type !== 'string') throw new TypeError()
      } catch {
        this.handlers?.onError('无法读取服务器消息。')
        return
      }
      if (message.type === 'pong' && message.nonce === this.pendingPing) this.pendingPing = undefined
      if (message.type === 'room_joined') {
        const { roomId, sessionToken } = message
        this.session = { serverUrl: this.serverUrl, roomId, sessionToken }
        writeStorage('sessionStorage', SESSION_KEY, JSON.stringify(this.session))
      } else if (message.type === 'room_left') {
        this.clearRoom()
      } else if (message.type === 'error' && rejoining) {
        this.returnToLobby()
        this.handlers?.onError(message.message)
        return
      }

      this.handlers?.onMessage(message)
      if (!this.ready && (rejoining ? message.type === 'state_sync' : message.type === 'room_list')) {
        rejoining = false
        this.ready = true
        this.retryCount = 0
        window.clearTimeout(this.connectTimer)
        this.handlers?.onStatus('connected')
        this.heartbeatTimer = window.setInterval(() => {
          if (this.pendingPing !== undefined || socket.readyState !== WebSocket.OPEN) {
            this.retry()
          } else {
            this.pendingPing = Date.now()
            this.send({ type: 'ping', nonce: this.pendingPing })
          }
        }, HEARTBEAT_MS)
      }
    }

    socket.onclose = () => {
      if (this.socket === socket) this.retry()
    }
  }

  private retry(): void {
    this.stopSocket()
    if (this.leavingRoom) this.clearRoom()
    if (this.retryCount === MAX_RETRIES) {
      this.handlers?.onStatus('disconnected')
      this.handlers?.onError('连接已中断，自动重连失败。')
      return
    }
    this.handlers?.onStatus('connecting')
    this.retryTimer = window.setTimeout(() => this.openSocket(), 1_000 * 2 ** this.retryCount)
    this.retryCount += 1
  }

  private stopSocket(): void {
    window.clearTimeout(this.retryTimer)
    window.clearTimeout(this.connectTimer)
    window.clearInterval(this.heartbeatTimer)
    this.pendingPing = undefined
    this.ready = false
    const socket = this.socket
    this.socket = undefined
    if (socket && socket.readyState < WebSocket.CLOSING) socket.close()
  }
}
