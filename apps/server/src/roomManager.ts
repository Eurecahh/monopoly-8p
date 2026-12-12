import type { RoomManager } from '@monopoly/engine'
import type { ClientMessage } from '@monopoly/shared'
import { WebSocket } from 'ws'
import type { RawData } from 'ws'

function readMessage(data: RawData, isBinary: boolean): ClientMessage | null {
  if (isBinary) return null
  try {
    const buffer = Buffer.isBuffer(data) ? data : Array.isArray(data) ? Buffer.concat(data) : Buffer.from(data)
    const value: unknown = JSON.parse(buffer.toString('utf8'))
    if (value && typeof value === 'object' && 'type' in value && typeof value.type === 'string') return value as ClientMessage
  } catch {
    return null
  }
  return null
}

export function connectSocket(rooms: RoomManager, socket: WebSocket) {
  const peer = rooms.connect({
    send: message => {
      if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message))
    },
    terminate: () => socket.terminate(),
  })
  socket.on('message', (data, isBinary) => peer.receive(readMessage(data, isBinary)))
  socket.on('close', peer.disconnect)
  socket.on('error', () => socket.terminate())
}
