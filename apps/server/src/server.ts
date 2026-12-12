import { once } from 'node:events'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { WebSocketServer } from 'ws'
import { RoomManager } from '@monopoly/engine'
import { connectSocket } from './roomManager.js'

export interface MonopolyServerOptions {
  port?: number
  host?: string
  botDelayMs?: number
}

export async function createMonopolyServer({
  port = 3001, host = '0.0.0.0', botDelayMs = 350,
}: MonopolyServerOptions = {}) {
  if (!Number.isFinite(botDelayMs) || botDelayMs < 0) throw new RangeError('电脑行动延迟必须是非负数。')
  const rooms = new RoomManager(botDelayMs)
  const server = createServer((request, response) => {
    response.setHeader('Access-Control-Allow-Origin', '*')
    if (request.method === 'GET' && request.url?.split('?', 1)[0] === '/health') {
      response.setHeader('Content-Type', 'application/json; charset=utf-8')
      response.end(JSON.stringify({ ok: true, rooms: rooms.roomCount }))
      return
    }
    response.writeHead(404).end()
  })

  server.listen(port, host)
  await once(server, 'listening')
  const wss = new WebSocketServer({ server, maxPayload: 16 * 1024 })
  wss.on('connection', (socket) => connectSocket(rooms, socket))

  let closing: Promise<void> | undefined
  function close(): Promise<void> {
    if (closing) return closing
    closing = Promise.all([
      new Promise<void>((resolve, reject) => wss.close((error) => error ? reject(error) : resolve())),
      new Promise<void>((resolve, reject) => {
        server.close((error) => error ? reject(error) : resolve())
        server.closeAllConnections()
      }),
    ]).then(() => undefined)
    rooms.close()
    return closing
  }

  return { server, wss, port: (server.address() as AddressInfo).port, close, getRoomCount: () => rooms.roomCount }
}
