import { expect } from 'vitest'
import type { ClientMessage, ItemCardType } from '@monopoly/shared'
import { addPlayer, applyAction, createGameState } from '../src/index.js'
import type { ActionResult, EngineContent, EngineState } from '../src/index.js'

export const HOST = 'player-0'
export const GUEST = 'player-1'

export function accepted(result: ActionResult): EngineState {
  if (!result.ok) throw new Error(`${result.code}: ${result.message}`)
  return result.state
}

export function act(
  state: EngineState, action: ClientMessage, playerId = HOST, content?: EngineContent,
): EngineState {
  return accepted(applyAction(state, playerId, action, content))
}

export function reject(state: EngineState, playerId: string, action: ClientMessage, code: string): void {
  const snapshot = structuredClone(state)
  expect(applyAction(state, playerId, action)).toMatchObject({ ok: false, code })
  expect(state).toEqual(snapshot)
}

export function lobby(count = 1, seed = 0): EngineState {
  let state = createGameState({ roomId: 'room', roomName: 'Test Room', hostId: HOST, hostName: 'Host', seed })
  for (let seat = 1; seat < count; seat += 1) {
    state = accepted(addPlayer(state, `player-${seat}`, `Player ${seat}`))
  }
  return state
}

export function game(count = 2, seed = 0): EngineState {
  let state = lobby(count, seed)
  for (const guest of state.players.slice(1)) state = act(state, { type: 'set_ready', ready: true }, guest.id)
  return act(state, { type: 'start_game' })
}

export function player(state: EngineState, id = HOST) {
  const found = state.players.find((candidate) => candidate.id === id)
  if (!found) throw new Error(`Unknown player ${id}`)
  return found
}

export function giveCard(state: EngineState, cardType: ItemCardType, playerId = HOST): EngineState {
  const next = structuredClone(state)
  player(next, playerId).cards.push(cardType)
  return next
}

export function walkWithCard(state: EngineState, diceValue: number, playerId = HOST): EngineState {
  return act(giveCard(state, 'remote_dice', playerId), { type: 'use_card', cardType: 'remote_dice', diceValue }, playerId)
}

export function landOn(state: EngineState, targetTileId: number, playerId = HOST, content?: EngineContent): EngineState {
  return act(giveCard(state, 'teleport', playerId), { type: 'use_card', cardType: 'teleport', targetTileId }, playerId, content)
}
