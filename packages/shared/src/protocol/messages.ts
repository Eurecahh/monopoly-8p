import type { GameState, ItemCardType, RoomSettings, TradeAssets } from '../types/game.js'

export interface LobbyRoomInfo {
  roomId: string
  roomName: string
  hostName: string
  playerCount: number
  maxPlayers: number
  status: GameState['status']
}

export type ClientMessage =
  | { type: 'create_room'; roomName: string; playerName: string; settings?: Partial<RoomSettings> }
  | { type: 'join_room'; roomId: string; playerName: string }
  | { type: 'leave_room' }
  | { type: 'reconnect'; roomId: string; sessionToken: string }
  | { type: 'select_character'; characterId: string }
  | { type: 'set_ready'; ready: boolean }
  | { type: 'add_bot'; characterId?: string }
  | { type: 'remove_bot'; playerId: string }
  | { type: 'update_settings'; settings: Partial<RoomSettings> }
  | { type: 'start_game' }
  | { type: 'roll_dice' }
  | { type: 'buy_property' }
  | { type: 'skip_property' }
  | { type: 'upgrade_property'; tileId: number }
  | { type: 'mortgage_property'; tileId: number }
  | { type: 'redeem_property'; tileId: number }
  | {
    type: 'use_card'
    cardType: ItemCardType
    targetTileId?: number
    targetPlayerId?: string
    diceValue?: number
  }
  | { type: 'buy_card'; cardType: ItemCardType }
  | { type: 'auction_bid'; amount: number }
  | { type: 'auction_pass' }
  | { type: 'offer_trade'; toPlayerId: string; offered: TradeAssets; requested: TradeAssets }
  | { type: 'respond_trade'; offerId: string; accept: boolean }
  | { type: 'cancel_trade'; offerId: string }
  | { type: 'end_turn' }
  | { type: 'set_auto_managed'; autoManaged: boolean }
  | { type: 'declare_bankruptcy' }
  | { type: 'chat'; message: string }
  | { type: 'ping'; nonce: number }

export type ServerMessage =
  | { type: 'welcome'; protocolVersion: number }
  | { type: 'room_list'; rooms: LobbyRoomInfo[] }
  | { type: 'room_joined'; roomId: string; playerId: string; sessionToken: string }
  | { type: 'room_left'; roomId: string }
  | { type: 'state_sync'; state: GameState }
  | { type: 'error'; code: string; message: string }
  | { type: 'chat'; playerId: string; playerName: string; message: string; timestamp: number }
  | { type: 'pong'; nonce: number }
