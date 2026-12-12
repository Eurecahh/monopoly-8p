import type { RoomSettings } from './types/game.js'

export const PROTOCOL_VERSION = 1
export const MAX_PLAYERS = 8
export const MIN_PLAYERS = 2
export const BOARD_SIZE = 40
export const DEFAULT_STARTING_CASH = 15000
export const PASS_START_BONUS = 2000
export const MAX_HAND_CARDS = 6
export const MAX_PROPERTY_LEVEL = 5
export const JAIL_BAIL = 500

export const DEFAULT_ROOM_SETTINGS: Readonly<RoomSettings> = {
  mapId: 0,
  maxPlayers: MAX_PLAYERS,
  startingCash: DEFAULT_STARTING_CASH,
  turnTimeLimitSeconds: 60,
  auctionTimeLimitSeconds: 20,
  tradeTimeLimitSeconds: 30,
}
