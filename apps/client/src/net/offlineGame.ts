import { addBot, applyAction, createGameState, TurnScheduler } from '@monopoly/engine'
import type { EngineState } from '@monopoly/engine'
import type { ClientMessage } from '@monopoly/shared'
import type { ConnectionHandlers } from './wsClient'

export class OfflineGame {
  private game: EngineState
  private handlers?: ConnectionHandlers
  private scheduler = new TurnScheduler(550, state => this.sync(state))

  constructor(hostName: string, mapId: number) {
    const room = createGameState({
      roomId: 'local', roomName: '离线对战', hostId: 'me', hostName, settings: { mapId },
      seed: crypto.getRandomValues(new Uint32Array(1))[0],
    })
    const result = addBot(room, room.hostId)
    if (!result.ok) throw new Error(result.message)
    this.game = result.state
  }

  start(handlers: ConnectionHandlers) {
    this.handlers = handlers
    handlers.onStatus('connected')
    handlers.onMessage({ type: 'room_joined', roomId: this.game.roomId, playerId: this.game.hostId, sessionToken: '' })
    this.sync(this.game)
    return () => {
      this.scheduler.close()
      this.handlers = undefined
    }
  }

  send = (message: ClientMessage) => {
    const result = applyAction(this.game, this.game.hostId, message)
    if (result.ok) this.sync(result.state)
    else this.handlers?.onError(result.message)
    return true
  }

  private sync(state: EngineState) {
    this.game = state
    this.handlers?.onMessage({ type: 'state_sync', state })
    this.scheduler.sync(state)
  }
}
