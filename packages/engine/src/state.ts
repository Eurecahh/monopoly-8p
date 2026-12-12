import { CHARACTERS, MAPS, EVENT_CARDS, ITEM_CARDS } from '@monopoly/shared'
import type {
  CharacterDef, EventCardDef, GameLogEntry, GameState, ItemCardDef, PlayerState, TileDef, TurnPhase,
} from '@monopoly/shared'

export interface EngineContent {
  tiles?: readonly TileDef[]
  characters?: readonly CharacterDef[]
  itemCards?: readonly ItemCardDef[]
  eventCards?: readonly EventCardDef[]
}

export type EngineState = GameState & {
  tradeResumePhase?: Exclude<TurnPhase, 'awaiting_auction' | 'awaiting_trade' | 'game_over'>
}

export type EngineEvent = GameLogEntry

export type ActionResult =
  | { ok: true; state: EngineState; events: EngineEvent[] }
  | { ok: false; code: string; message: string }

export function resolveContent(content: EngineContent = {}, mapId = 0): Required<EngineContent> {
  return {
    tiles: content.tiles ? [...content.tiles].sort((left, right) => left.id - right.id) : MAPS[mapId].tiles,
    characters: content.characters ?? CHARACTERS,
    itemCards: content.itemCards ?? ITEM_CARDS,
    eventCards: content.eventCards ?? EVENT_CARDS,
  }
}

export function success(previous: GameState, state: EngineState): ActionResult {
  return { ok: true, state, events: state.log.slice(previous.log.length) }
}

export function failure(code: string, message: string): Extract<ActionResult, { ok: false }> {
  return { ok: false, code, message }
}

export function logEvent(state: GameState, message: string, playerId?: string): void {
  const id = (state.log.at(-1)?.id ?? 0) + 1
  state.log.push({ id, turnNumber: state.turnNumber, message, ...(playerId === undefined ? {} : { playerId }) })
}

export function isInteger(value: unknown, min: number, max = Number.MAX_SAFE_INTEGER): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max
}

export function isPurchasable(tile: TileDef): tile is Extract<TileDef, { price: number }> {
  return tile.type === 'property' || tile.type === 'railroad' || tile.type === 'utility'
}

export function ownsColorGroup(state: GameState, playerId: string, tile: TileDef, tiles: readonly TileDef[]): boolean {
  return tile.type === 'property' && tiles.every((other) => (
    other.type !== 'property' || other.colorGroup !== tile.colorGroup || state.properties[other.id]?.ownerId === playerId
  ))
}

export function inSeatOrder(state: GameState, after: PlayerState): PlayerState[] {
  const ordered = [...state.players].sort((left, right) => left.seatIndex - right.seatIndex)
  const index = ordered.indexOf(after)
  return [...ordered.slice(index + 1), ...ordered.slice(0, index + 1)]
}

export function restoreTradePhase(state: EngineState): void {
  state.tradeOffer = null
  state.phase = state.tradeResumePhase ?? (state.pendingPurchaseTileId === null ? 'turn_end' : 'awaiting_buy')
  delete state.tradeResumePhase
}

export function advanceTurn(state: EngineState, current: PlayerState): void {
  current.consecutiveDoubles = 0
  current.turtleTurns = Math.max(0, current.turtleTurns - 1)
  const next = inSeatOrder(state, current).find((player) => !player.bankrupt)
  state.currentPlayerId = next?.id ?? null
  state.turnNumber += 1
  state.phase = 'waiting_roll'
  state.lastRoll = null
  state.extraRoll = false
  state.pendingPurchaseTileId = null
  state.pendingUpgradeTileId = null
}
