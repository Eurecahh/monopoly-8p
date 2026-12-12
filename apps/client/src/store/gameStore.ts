import { createContext, createElement, useCallback, useContext, useEffect, useMemo, useReducer, useRef } from 'react'
import type { Dispatch, ReactNode } from 'react'
import { MAX_PROPERTY_LEVEL } from '@monopoly/shared'
import type { ClientMessage, GameState, ItemCardType, LobbyRoomInfo, ServerMessage, TileDef } from '@monopoly/shared'
import { playSound, setSoundEnabled, unlockSound } from './sound'
import type { GameSound } from './sound'

export type ConnectionStatus = 'disconnected' | 'connecting' | 'connected'
export type SpeedMultiplier = 0 | 1 | 2 | 4
export type ChatMessage = Extract<ServerMessage, { type: 'chat' }>
export type SendMessage = (message: ClientMessage) => boolean | void

export interface ClientGameState {
  invite: string | null
  offline: boolean
  connectionStatus: ConnectionStatus
  serverUrl: string
  rooms: LobbyRoomInfo[]
  roomId: string | null
  playerId: string | null
  sessionToken: string | null
  gameState: GameState | null
  chatMessages: ChatMessage[]
  selectedTileId: number | null
  pendingCard: ItemCardType | null
  speedMultiplier: SpeedMultiplier
  soundEnabled: boolean
  autoFollow: boolean
  errorMessage: string | null
  decisionStartedAt: number
}

export type GameStoreAction =
  | { type: 'set_connection_status'; status: ConnectionStatus }
  | { type: 'set_server_url'; serverUrl: string }
  | { type: 'receive'; message: ServerMessage; receivedAt: number }
  | { type: 'leave_room' }
  | { type: 'select_tile'; tileId: number | null }
  | { type: 'set_pending_card'; cardType: ItemCardType | null }
  | { type: 'set_speed_multiplier'; speedMultiplier: SpeedMultiplier }
  | { type: 'set_sound_enabled'; enabled: boolean }
  | { type: 'set_auto_follow'; enabled: boolean }
  | { type: 'set_error'; message: string | null }

export const initialGameStoreState: ClientGameState = {
  invite: null,
  offline: false,
  connectionStatus: 'disconnected',
  serverUrl: 'ws://localhost:3001',
  rooms: [],
  roomId: null,
  playerId: null,
  sessionToken: null,
  gameState: null,
  chatMessages: [],
  selectedTileId: null,
  pendingCard: null,
  speedMultiplier: 1,
  soundEnabled: true,
  autoFollow: true,
  errorMessage: null,
  decisionStartedAt: 0,
}

export function getDecisionPlayer(state: GameState) {
  const playerId = state.phase === 'awaiting_auction' ? state.auction?.currentBidderId
    : state.phase === 'awaiting_trade' ? state.tradeOffer?.toPlayerId : state.currentPlayerId
  return state.players.find(player => player.id === playerId)
}

function decisionKey(state: GameState): string {
  const player = getDecisionPlayer(state)
  return JSON.stringify([state.roomId, state.turnNumber, state.phase, player?.id,
    player?.isBot || player?.autoManaged, state.auction?.highestBid, state.tradeOffer?.id])
}

export function canManageTurn(state: GameState, playerId: string | null): boolean {
  return state.status === 'playing' && playerId !== null && state.currentPlayerId === playerId
    && state.players.some(player => player.id === playerId && !player.bankrupt)
    && (state.phase === 'waiting_roll' || state.phase === 'awaiting_buy' || state.phase === 'turn_end')
}

export function canUseCard(state: GameState, playerId: string | null, cardType: ItemCardType): boolean {
  if (!canManageTurn(state, playerId)) return false
  const player = state.players.find(candidate => candidate.id === playerId)!
  if (!player.cards.includes(cardType)) return false
  if (cardType === 'free_rent') return !player.freeRentShield
  if (cardType === 'remote_dice' || cardType === 'teleport') {
    return state.phase !== 'awaiting_buy' && player.jailTurns === 0 && player.hospitalTurns === 0
      && (state.phase !== 'turn_end' || state.lastRoll !== null)
  }
  return true
}

export function isTileTargetCard(card: ItemCardType | null): card is 'roadblock' | 'teleport' | 'build_upgrade' {
  return card === 'roadblock' || card === 'teleport' || card === 'build_upgrade'
}

export function isPlayerTargetCard(card: ItemCardType | null): card is 'turtle' | 'tax_audit' {
  return card === 'turtle' || card === 'tax_audit'
}

export function getHighlightedTileIds(
  state: GameState | null,
  playerId: string | null,
  pendingCard: ItemCardType | null,
  tiles: readonly TileDef[],
): number[] {
  if (!state || !isTileTargetCard(pendingCard) || !canUseCard(state, playerId, pendingCard)) return []
  return tiles.filter(tile => {
    const property = state.properties[tile.id]
    switch (pendingCard) {
      case 'roadblock': return !property?.hasRoadblock
      case 'teleport': return true
      case 'build_upgrade':
        return tile.type === 'property' && property !== undefined && property.ownerId === playerId
          && !property.mortgaged && property.level < MAX_PROPERTY_LEVEL
    }
  }).map(tile => tile.id)
}

function leaveRoom(state: ClientGameState): ClientGameState {
  return { ...state, roomId: null, playerId: null, sessionToken: null, gameState: null,
    chatMessages: [], selectedTileId: null, pendingCard: null, errorMessage: null, decisionStartedAt: 0 }
}

function receive(state: ClientGameState, message: ServerMessage, receivedAt: number): ClientGameState {
  switch (message.type) {
    case 'room_list': return { ...state, rooms: message.rooms }
    case 'room_left': return leaveRoom(state)
    case 'room_joined': {
      if (state.roomId === message.roomId && state.playerId === message.playerId) {
        return { ...state, sessionToken: message.sessionToken, errorMessage: null }
      }
      return { ...state, roomId: message.roomId, playerId: message.playerId, sessionToken: message.sessionToken,
        gameState: null, chatMessages: [], selectedTileId: null, pendingCard: null, errorMessage: null, decisionStartedAt: 0 }
    }
    case 'state_sync': {
      if (state.roomId && state.roomId !== message.state.roomId) return state
      const game = message.state
      const previous = state.gameState
      const phaseChanged = !previous || decisionKey(previous) !== decisionKey(game)
      const pendingCard = state.pendingCard && canUseCard(game, state.playerId, state.pendingCard) ? state.pendingCard : null
      const purchase = game.pendingPurchaseTileId
      const selectedTileId = game.currentPlayerId === state.playerId && purchase !== null && phaseChanged
        ? purchase : state.selectedTileId
      return { ...state, gameState: game, pendingCard, selectedTileId,
        decisionStartedAt: phaseChanged ? receivedAt : state.decisionStartedAt }
    }
    case 'chat': return { ...state, chatMessages: [...state.chatMessages, message].slice(-200) }
    case 'error': return { ...state, errorMessage: message.message }
    default: return state
  }
}

export function gameStoreReducer(state: ClientGameState, action: GameStoreAction): ClientGameState {
  switch (action.type) {
    case 'set_connection_status':
      return action.status === state.connectionStatus ? state : {
        ...state, connectionStatus: action.status,
        pendingCard: action.status === 'connected' ? state.pendingCard : null,
        rooms: action.status === 'connected' ? state.rooms : [],
      }
    case 'set_server_url': return { ...state, serverUrl: action.serverUrl }
    case 'receive': return receive(state, action.message, action.receivedAt)
    case 'leave_room': return leaveRoom(state)
    case 'select_tile': return { ...state, selectedTileId: action.tileId }
    case 'set_pending_card': return { ...state, pendingCard: action.cardType }
    case 'set_speed_multiplier': return { ...state, speedMultiplier: action.speedMultiplier }
    case 'set_sound_enabled': return { ...state, soundEnabled: action.enabled }
    case 'set_auto_follow': return { ...state, autoFollow: action.enabled }
    case 'set_error': return { ...state, errorMessage: action.message }
  }
}

function getStateSound(previous: GameState, current: GameState): GameSound | undefined {
  if (previous.roomId !== current.roomId || previous.status !== 'playing') return
  if (current.status === 'finished') return 'victory'
  if (current.players.some(player => {
    const before = previous.players.find(candidate => candidate.id === player.id)
    return before && (player.jailTurns > before.jailTurns || player.hospitalTurns > before.hospitalTurns || (!before.bankrupt && player.bankrupt))
  })) return 'alert'
  if (current.players.some(player => player.cards.length < (previous.players.find(candidate => candidate.id === player.id)?.cards.length ?? 0))) return 'card'
  const properties = Object.values(current.properties)
  if (properties.some(property => property && property.level > (previous.properties[property.tileId]?.level ?? 0))) return 'upgrade'
  if (properties.some(property => property?.ownerId && !previous.properties[property.tileId]?.ownerId)) return 'purchase'
  if (current.lastRoll && (!previous.lastRoll || current.turnNumber !== previous.turnNumber
    || current.lastRoll.dice.join(',') !== previous.lastRoll.dice.join(','))) return 'dice'
}

export interface GameStore {
  state: ClientGameState
  dispatch: Dispatch<GameStoreAction>
  sendMessage: (message: ClientMessage) => boolean
  handleServerMessage: (message: ServerMessage) => void
  selectTile: (tileId: number | null, tiles: readonly TileDef[]) => void
}

export interface GameStoreProviderProps {
  children: ReactNode
  sendMessage: SendMessage
  initialState?: Partial<ClientGameState>
}

const GameStoreContext = createContext<GameStore | null>(null)

export function GameStoreProvider({ children, sendMessage: send, initialState }: GameStoreProviderProps) {
  const [state, dispatch] = useReducer(gameStoreReducer, { ...initialGameStoreState, ...initialState })
  const previousState = useRef<GameState | null>(null)
  const previousError = useRef<string | null>(null)

  useEffect(() => {
    setSoundEnabled(state.soundEnabled)
    if (!state.soundEnabled) return
    window.addEventListener('pointerdown', unlockSound)
    window.addEventListener('keydown', unlockSound)
    return () => {
      window.removeEventListener('pointerdown', unlockSound)
      window.removeEventListener('keydown', unlockSound)
    }
  }, [state.soundEnabled])

  useEffect(() => {
    const previous = previousState.current
    const sound = state.errorMessage && state.errorMessage !== previousError.current ? 'alert'
      : previous && state.gameState ? getStateSound(previous, state.gameState) : undefined
    if (sound) playSound(sound)
    previousState.current = state.gameState
    previousError.current = state.errorMessage
  }, [state.gameState, state.errorMessage])

  const sendMessage = useCallback((message: ClientMessage) => {
    if (send(message) !== false) return true
    dispatch({ type: 'set_error', message: '消息发送失败，请检查服务器连接。' })
    return false
  }, [send])

  const handleServerMessage = useCallback((message: ServerMessage) => {
    dispatch({ type: 'receive', message, receivedAt: Date.now() })
  }, [])

  const selectTile = useCallback((tileId: number | null, tiles: readonly TileDef[]) => {
    dispatch({ type: 'select_tile', tileId })
    const { pendingCard, playerId, gameState } = state
    if (tileId !== null && isTileTargetCard(pendingCard)
      && getHighlightedTileIds(gameState, playerId, pendingCard, tiles).includes(tileId)
      && sendMessage({ type: 'use_card', cardType: pendingCard, targetTileId: tileId })) {
      dispatch({ type: 'set_pending_card', cardType: null })
    }
  }, [sendMessage, state])

  const value = useMemo(() => ({ state, dispatch, sendMessage, handleServerMessage, selectTile }),
    [state, sendMessage, handleServerMessage, selectTile])
  return createElement(GameStoreContext.Provider, { value }, children)
}

export function useGameStore(): GameStore {
  const store = useContext(GameStoreContext)
  if (!store) throw new Error('useGameStore requires GameStoreProvider')
  return store
}
