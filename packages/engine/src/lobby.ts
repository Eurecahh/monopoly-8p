import { DEFAULT_ROOM_SETTINGS, MAPS, MAX_PLAYERS, MIN_PLAYERS } from '@monopoly/shared'
import type { CharacterDef, GameState, PlayerState, RoomSettings } from '@monopoly/shared'
import { failure, isInteger, isPurchasable, logEvent, resolveContent, success } from './state.js'
import type { ActionResult, EngineContent, EngineState } from './state.js'

export interface CreateGameStateOptions {
  roomId: string
  roomName: string
  hostId: string
  hostName: string
  settings?: Partial<RoomSettings>
  seed?: number
}

function normalizeSettings(current: RoomSettings, patch: Partial<RoomSettings>, headcount: number): RoomSettings | null {
  const settings = { ...current }
  for (const key of Object.keys(current) as (keyof RoomSettings)[]) {
    if (Object.hasOwn(patch, key)) settings[key] = patch[key] as number
  }
  if (!isInteger(settings.mapId, 0, MAPS.length - 1)
    || !isInteger(settings.maxPlayers, Math.max(MIN_PLAYERS, headcount), MAX_PLAYERS)
    || !isInteger(settings.startingCash, 0)
    || !isInteger(settings.turnTimeLimitSeconds, 1)
    || !isInteger(settings.auctionTimeLimitSeconds, 1)
    || !isInteger(settings.tradeTimeLimitSeconds, 1)) return null
  return settings
}

function makePlayer(state: GameState, id: string, name: string, position: number, isBot: boolean): PlayerState {
  let seatIndex = 0
  while (state.players.some((player) => player.seatIndex === seatIndex)) seatIndex += 1
  return {
    id, name, seatIndex, isBot, position,
    characterId: null, color: '#64748b', connected: true, ready: isBot, autoManaged: isBot,
    cash: state.settings.startingCash, bankrupt: false, jailTurns: 0, hospitalTurns: 0,
    turtleTurns: 0, freeRentShield: false, cards: [], consecutiveDoubles: 0,
  }
}

function setCharacter(player: PlayerState, character: CharacterDef): void {
  player.characterId = character.id
  player.color = character.color
}

export function createGameState(options: CreateGameStateOptions, content?: EngineContent): EngineState {
  const { roomId, roomName, hostId, hostName, seed = 0 } = options
  const settings = normalizeSettings(DEFAULT_ROOM_SETTINGS, options.settings ?? {}, 1)
  if (!settings) throw new RangeError('房间设置无效。')
  if (!Number.isSafeInteger(seed)) throw new RangeError('随机种子必须为整数。')
  const { tiles } = resolveContent(content, settings.mapId)
  const state: EngineState = {
    roomId, roomName, hostId, settings, seed, rngState: seed >>> 0,
    status: 'lobby', players: [], properties: {}, currentPlayerId: null, turnNumber: 0,
    phase: null, lastRoll: null, extraRoll: false, pendingPurchaseTileId: null, pendingUpgradeTileId: null,
    auction: null, tradeOffer: null, log: [], winnerId: null,
  }
  const start = tiles.find((tile) => tile.type === 'start')
  state.players.push(makePlayer(state, hostId, hostName, start?.id ?? 0, false))
  return state
}

export function addPlayer(state: GameState, playerId: string, name: string, content?: EngineContent): ActionResult {
  if (state.status !== 'lobby') return failure('invalid_phase', '游戏已经开始。')
  if (state.players.some((player) => player.id === playerId)) return failure('duplicate_player', '该玩家已在房间中。')
  if (state.players.length >= state.settings.maxPlayers) return failure('room_full', '房间已满。')
  const next = structuredClone(state)
  const start = resolveContent(content, state.settings.mapId).tiles.find((tile) => tile.type === 'start')
  if (!next.players.some((player) => player.id === next.hostId && !player.isBot)) next.hostId = playerId
  next.players.push(makePlayer(next, playerId, name, start?.id ?? 0, false))
  return success(state, next)
}

export function removePlayer(state: GameState, playerId: string, _content?: EngineContent): ActionResult {
  if (state.status !== 'lobby') return failure('invalid_phase', '游戏已经开始。')
  if (!state.players.some((player) => player.id === playerId)) return failure('player_not_found', '找不到该玩家。')
  const next = structuredClone(state)
  next.players = next.players.filter((player) => player.id !== playerId)
  if (next.hostId === playerId) {
    const ordered = [...next.players].sort((left, right) => left.seatIndex - right.seatIndex)
    next.hostId = (ordered.find((player) => !player.isBot) ?? ordered[0])?.id ?? ''
  }
  return success(state, next)
}

export function selectCharacter(state: GameState, playerId: string, characterId: string, content?: EngineContent): ActionResult {
  if (state.status !== 'lobby') return failure('invalid_phase', '游戏已经开始。')
  const character = resolveContent(content, state.settings.mapId).characters.find((candidate) => candidate.id === characterId)
  if (!character || state.players.some((player) => player.id !== playerId && player.characterId === characterId)) {
    return failure('invalid_character', '该角色不存在或已被选择。')
  }
  const next = structuredClone(state)
  const player = next.players.find((candidate) => candidate.id === playerId)
  if (!player) return failure('player_not_found', '找不到该玩家。')
  setCharacter(player, character)
  return success(state, next)
}

export function setPlayerReady(state: GameState, playerId: string, ready: boolean, _content?: EngineContent): ActionResult {
  if (state.status !== 'lobby') return failure('invalid_phase', '游戏已经开始。')
  if (typeof ready !== 'boolean') return failure('invalid_ready', '准备状态无效。')
  const next = structuredClone(state)
  const player = next.players.find((candidate) => candidate.id === playerId)
  if (!player) return failure('player_not_found', '找不到该玩家。')
  player.ready = ready
  return success(state, next)
}

export function addBot(state: GameState, hostId: string, characterId?: string, content?: EngineContent): ActionResult {
  if (state.status !== 'lobby') return failure('invalid_phase', '游戏已经开始。')
  if (hostId !== state.hostId) return failure('host_only', '仅房主可以添加电脑玩家。')
  if (state.players.length >= state.settings.maxPlayers) return failure('room_full', '房间已满。')
  const { characters, tiles } = resolveContent(content, state.settings.mapId)
  const character = characters.find((candidate) => (
    (characterId === undefined || candidate.id === characterId)
    && !state.players.some((player) => player.characterId === candidate.id)
  ))
  if (!character) return failure('invalid_character', '没有符合条件的可用角色。')
  let number = 1
  while (state.players.some((player) => player.id === `bot-${number}`)) number += 1
  const next = structuredClone(state)
  const start = tiles.find((tile) => tile.type === 'start')
  const bot = makePlayer(next, `bot-${number}`, `电脑 ${number}`, start?.id ?? 0, true)
  setCharacter(bot, character)
  next.players.push(bot)
  return success(state, next)
}

export function removeBot(state: GameState, hostId: string, playerId: string, content?: EngineContent): ActionResult {
  if (state.status !== 'lobby') return failure('invalid_phase', '游戏已经开始。')
  if (hostId !== state.hostId) return failure('host_only', '仅房主可以移除电脑玩家。')
  if (!state.players.some((player) => player.id === playerId && player.isBot)) {
    return failure('player_not_found', '找不到该电脑玩家。')
  }
  return removePlayer(state, playerId, content)
}

export function updateRoomSettings(state: GameState, hostId: string, patch: Partial<RoomSettings>, _content?: EngineContent): ActionResult {
  if (state.status !== 'lobby') return failure('invalid_phase', '游戏已经开始。')
  if (hostId !== state.hostId) return failure('host_only', '仅房主可以修改房间设置。')
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return failure('invalid_settings', '房间设置无效。')
  const settings = normalizeSettings(state.settings, patch, state.players.length)
  if (!settings) return failure('invalid_settings', '房间设置无效。')
  const next = structuredClone(state)
  next.settings = settings
  for (const player of next.players) player.cash = settings.startingCash
  return success(state, next)
}

export function startGame(state: GameState, hostId: string, content?: EngineContent): ActionResult {
  if (state.status !== 'lobby') return failure('invalid_phase', '游戏已经开始。')
  if (hostId !== state.hostId) return failure('host_only', '仅房主可以开始游戏。')
  if (state.players.length < MIN_PLAYERS || state.players.length > Math.min(MAX_PLAYERS, state.settings.maxPlayers)) {
    return failure('invalid_player_count', '开局人数需符合房间设置，且在 2 到 8 人之间。')
  }
  if (state.players.some((player) => !player.isBot && player.id !== hostId && !player.ready)) {
    return failure('players_not_ready', '还有玩家未准备。')
  }
  const { tiles, characters } = resolveContent(content, state.settings.mapId)
  const start = tiles.find((tile) => tile.type === 'start')
  if (!start) return failure('invalid_board', '棋盘缺少起点。')
  const next = structuredClone(state)
  next.players.sort((left, right) => left.seatIndex - right.seatIndex)
  const usedCharacters = new Set<string>()
  for (const player of next.players) {
    if (player.characterId === null) continue
    const character = characters.find((candidate) => candidate.id === player.characterId)
    if (!character || usedCharacters.has(character.id)) return failure('invalid_character', '玩家角色无效或重复。')
    usedCharacters.add(character.id)
    setCharacter(player, character)
  }
  for (const player of next.players) {
    if (player.characterId === null) {
      const character = characters.find((candidate) => !usedCharacters.has(candidate.id))
      if (!character) return failure('invalid_character', '可用角色数量不足。')
      setCharacter(player, character)
      usedCharacters.add(character.id)
    }
    player.position = start.id
    player.cash = next.settings.startingCash
  }
  for (const tile of tiles) {
    if (isPurchasable(tile)) {
      next.properties[tile.id] = { tileId: tile.id, ownerId: null, level: 0, mortgaged: false, hasRoadblock: false }
    }
  }
  next.status = 'playing'
  next.phase = 'waiting_roll'
  next.turnNumber = 1
  next.currentPlayerId = next.players[0].id
  logEvent(next, '游戏开始。')
  return success(state, next)
}
