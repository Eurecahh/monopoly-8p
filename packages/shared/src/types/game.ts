export type TileType =
  | 'start'
  | 'property'
  | 'railroad'
  | 'utility'
  | 'tax'
  | 'chance'
  | 'fate'
  | 'card_shop'
  | 'jail'
  | 'hospital'
  | 'free_parking'
  | 'go_to_jail'
  | 'portal'

export type ColorGroup =
  | 'brown'
  | 'lightblue'
  | 'pink'
  | 'orange'
  | 'red'
  | 'yellow'
  | 'green'
  | 'darkblue'
  | 'railroad'
  | 'utility'

export type PropertyLevel = 0 | 1 | 2 | 3 | 4 | 5

interface TileBase {
  id: number
  name: string
}

interface PurchasableTile {
  price: number
  mortgageValue: number
}

export type TileDef = TileBase & (
  | (PurchasableTile & {
    type: 'property'
    colorGroup: Exclude<ColorGroup, 'railroad' | 'utility'>
    buildCost: number
    rents: readonly [number, number, number, number, number, number]
  })
  | (PurchasableTile & {
    type: 'railroad'
    colorGroup: 'railroad'
    rents: readonly [number, number, number, number]
  })
  | (PurchasableTile & {
    type: 'utility'
    colorGroup: 'utility'
    rentMultipliers: readonly [number, number]
  })
  | { type: 'tax'; amount: number }
  | { type: 'portal'; destinationTileId: number }
  | { type: Exclude<TileType, 'property' | 'railroad' | 'utility' | 'tax' | 'portal'> }
)

export interface CharacterDef {
  id: string
  name: string
  color: string
  symbol: string
}

export type ItemCardType =
  | 'remote_dice'
  | 'roadblock'
  | 'turtle'
  | 'free_rent'
  | 'equal_wealth'
  | 'build_upgrade'
  | 'tax_audit'
  | 'teleport'

export interface ItemCardDef {
  type: ItemCardType
  name: string
  description: string
  price: number
}

export type EventCardEffect =
  | { type: 'cash' | 'cash_per_asset' | 'cash_per_card' | 'cash_per_pip' | 'cash_percent'; amount: number }
  | { type: 'cash_per_player'; amount: number }
  | { type: 'move_to'; tileId: number; collectStartBonus: boolean }
  | { type: 'move_by'; steps: number }
  | { type: 'go_to_jail' }
  | { type: 'go_to_hospital' }
  | { type: 'property_repairs'; perHouse: number; perHotel: number }
  | { type: 'receive_item'; cardType: ItemCardType; bonus?: number }

export interface EventCardDef {
  id: string
  deck: 'chance' | 'fate'
  name: string
  description: string
  effect: EventCardEffect
}

export interface PropertyState {
  tileId: number
  ownerId: string | null
  level: PropertyLevel
  mortgaged: boolean
  hasRoadblock: boolean
}

export interface PlayerState {
  id: string
  name: string
  characterId: string | null
  color: string
  seatIndex: number
  isBot: boolean
  connected: boolean
  ready: boolean
  autoManaged: boolean
  position: number
  cash: number
  bankrupt: boolean
  jailTurns: number
  hospitalTurns: number
  turtleTurns: number
  freeRentShield: boolean
  cards: ItemCardType[]
  consecutiveDoubles: number
}

export type TurnPhase =
  | 'waiting_roll'
  | 'awaiting_buy'
  | 'awaiting_auction'
  | 'awaiting_trade'
  | 'turn_end'
  | 'game_over'

export interface DiceRoll {
  dice: number[]
  steps: number
}

export interface AuctionState {
  tileId: number
  currentBidderId: string
  activeBidderIds: string[]
  highestBid: number
  highestBidderId: string | null
}

export interface TradeAssets {
  cash: number
  tileIds: number[]
}

export interface TradeOffer {
  id: string
  fromPlayerId: string
  toPlayerId: string
  offered: TradeAssets
  requested: TradeAssets
}

export interface GameLogEntry {
  id: number
  turnNumber: number
  message: string
  playerId?: string
}

export interface RoomSettings {
  mapId: number
  maxPlayers: number
  startingCash: number
  turnTimeLimitSeconds: number
  auctionTimeLimitSeconds: number
  tradeTimeLimitSeconds: number
}

export interface GameState {
  roomId: string
  roomName: string
  hostId: string
  status: 'lobby' | 'playing' | 'finished'
  settings: RoomSettings
  players: PlayerState[]
  properties: Partial<Record<number, PropertyState>>
  currentPlayerId: string | null
  turnNumber: number
  phase: TurnPhase | null
  lastRoll: DiceRoll | null
  extraRoll: boolean
  pendingPurchaseTileId: number | null
  pendingUpgradeTileId: number | null
  auction: AuctionState | null
  tradeOffer: TradeOffer | null
  log: GameLogEntry[]
  winnerId: string | null
  seed: number
  rngState: number
}
