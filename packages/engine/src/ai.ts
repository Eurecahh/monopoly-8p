import { MAX_PROPERTY_LEVEL } from '@monopoly/shared'
import type { ClientMessage, GameState, PlayerState, PropertyLevel, TileDef, TradeAssets } from '@monopoly/shared'
import { calculateRent } from './economy.js'
import { inSeatOrder, isPurchasable, resolveContent } from './state.js'
import type { EngineContent } from './state.js'

function propertyValue(state: GameState, player: PlayerState, tile: TileDef, tiles: readonly TileDef[]): number {
  if (!isPurchasable(tile)) return 0
  const property = state.properties[tile.id]
  const group = tiles.filter((other) => isPurchasable(other) && other.colorGroup === tile.colorGroup && other.id !== tile.id)
  const owned = group.filter((other) => state.properties[other.id]?.ownerId === player.id).length
  const groupPremium = owned > 0 ? (owned === group.length ? 0.45 : 0.15 * owned) : 0
  const buildings = tile.type === 'property' ? (property?.level ?? 0) * tile.buildCost : 0
  const mortgage = property?.mortgaged ? Math.ceil(tile.mortgageValue * 1.1) : 0
  return tile.price * (1 + groupPremium) + buildings - mortgage
}

function assessAssets(state: GameState, owner: PlayerState, buyer: PlayerState, assets: TradeAssets, tiles: readonly TileDef[]): number | null {
  if (owner.cash < assets.cash) return null
  let value = assets.cash
  for (const tileId of assets.tileIds) {
    const tile = tiles.find((candidate) => candidate.id === tileId)
    if (!tile || state.properties[tileId]?.ownerId !== owner.id) return null
    value += propertyValue(state, buyer, tile, tiles)
  }
  return value
}

function findUpgrade(state: GameState, player: PlayerState, tiles: readonly TileDef[]): number | undefined {
  let candidate: number | undefined
  let bestGain = -1
  for (const tile of tiles) {
    if (tile.type !== 'property') continue
    const property = state.properties[tile.id]
    if (property?.ownerId !== player.id || property.mortgaged || property.level >= MAX_PROPERTY_LEVEL) continue
    const nextLevel = (property.level + 1) as PropertyLevel
    const increase = calculateRent(state, tile, tiles, 0, nextLevel) - calculateRent(state, tile, tiles, 0)
    const score = increase / Math.max(1, tile.buildCost)
    if (score > bestGain) {
      candidate = tile.id
      bestGain = score
    }
  }
  return candidate
}

function chooseCard(state: GameState, player: PlayerState, tiles: readonly TileDef[], reserve: number): ClientMessage | null {
  if (player.cards.length === 0) return null
  const opponents = state.players.filter((other) => other.id !== player.id && !other.bankrupt)
  const richest = opponents.reduce<PlayerState | undefined>((leader, other) => !leader || other.cash > leader.cash ? other : leader, undefined)
  if (player.cards.includes('equal_wealth')) {
    const average = (player.cash + opponents.reduce((sum, other) => sum + other.cash, 0)) / (opponents.length + 1)
    if (average - player.cash > reserve * 0.2) return { type: 'use_card', cardType: 'equal_wealth' }
  }
  if (player.cards.includes('build_upgrade')) {
    const tileId = findUpgrade(state, player, tiles)
    if (tileId !== undefined) return { type: 'use_card', cardType: 'build_upgrade', targetTileId: tileId }
  }
  if (richest && player.cards.includes('tax_audit') && richest.cash >= reserve * 2) {
    return { type: 'use_card', cardType: 'tax_audit', targetPlayerId: richest.id }
  }
  if (richest && player.cards.includes('turtle') && richest.turtleTurns === 0 && richest.jailTurns === 0 && richest.hospitalTurns === 0) {
    return { type: 'use_card', cardType: 'turtle', targetPlayerId: richest.id }
  }
  const position = tiles.findIndex((tile) => tile.id === player.position)
  if (position === -1) return null
  if (player.cards.includes('roadblock')) {
    const following = inSeatOrder(state, player).find((other) => (
      other.id !== player.id && !other.bankrupt && other.jailTurns === 0 && other.hospitalTurns === 0
    ))
    if (following) {
      const index = tiles.findIndex((tile) => tile.id === following.position)
      const tile = tiles[(index + 1) % tiles.length]
      if (index >= 0 && !state.properties[tile.id]?.hasRoadblock
        && (tile.type === 'tax' || tile.type === 'go_to_jail' || tile.type === 'hospital'
          || (state.properties[tile.id]?.ownerId === player.id && !state.properties[tile.id]?.mortgaged))) {
        return { type: 'use_card', cardType: 'roadblock', targetTileId: tile.id }
      }
    }
  }
  if (player.jailTurns > 0 || player.hospitalTurns > 0) return null
  if (player.cards.includes('free_rent') && !player.freeRentShield) {
    for (let step = 1; step <= 12; step += 1) {
      const tile = tiles[(position + step) % tiles.length]
      const owner = state.properties[tile.id]?.ownerId
      if (owner && owner !== player.id && calculateRent(state, tile, tiles, step) >= reserve * 0.2) {
        return { type: 'use_card', cardType: 'free_rent' }
      }
      if (state.properties[tile.id]?.hasRoadblock || player.turtleTurns > 0) break
    }
  }
  const canTeleport = player.cards.includes('teleport')
  const canChooseSteps = player.cards.includes('remote_dice')
  if (!canTeleport && !canChooseSteps) return null
  let best: ClientMessage | null = null
  let bestValue = 0
  let remoteReachable = canChooseSteps
  const maxSteps = Math.max(canTeleport ? tiles.length - 1 : 0, canChooseSteps ? 12 : 0)
  for (let step = 1; step <= maxSteps; step += 1) {
    const tile = tiles[(position + step) % tiles.length]
    if (isPurchasable(tile) && state.properties[tile.id]?.ownerId === null && player.cash >= tile.price + reserve / 2) {
      const premium = propertyValue(state, player, tile, tiles) - tile.price
      if (premium > bestValue) {
        if (step <= 12 && remoteReachable) {
          best = { type: 'use_card', cardType: 'remote_dice', diceValue: step }
          bestValue = premium
        } else if (canTeleport) {
          best = { type: 'use_card', cardType: 'teleport', targetTileId: tile.id }
          bestValue = premium
        }
      }
    }
    if (state.properties[tile.id]?.hasRoadblock) {
      if (!canTeleport) break
      remoteReachable = false
    }
  }
  return best
}

export function decideBotAction(state: GameState, playerId: string, content?: EngineContent): ClientMessage | null {
  if (state.status !== 'playing') return null
  const player = state.players.find((candidate) => candidate.id === playerId && !candidate.bankrupt)
  if (!player) return null
  const { tiles } = resolveContent(content, state.settings.mapId)
  const reserve = Math.max(100, state.settings.startingCash * 0.15)
  if (state.phase === 'awaiting_auction') {
    const auction = state.auction
    if (!auction || auction.currentBidderId !== playerId) return null
    const tile = tiles.find((candidate) => candidate.id === auction.tileId)
    if (!tile || !isPurchasable(tile)) return { type: 'auction_pass' }
    const limit = Math.floor(Math.min(propertyValue(state, player, tile, tiles) * 0.95, player.cash - reserve / 2))
    const increment = Math.max(1, Math.floor(tile.price * 0.08))
    if (auction.highestBid >= limit) return { type: 'auction_pass' }
    return { type: 'auction_bid', amount: Math.min(limit, auction.highestBid + increment) }
  }
  if (state.phase === 'awaiting_trade') {
    const offer = state.tradeOffer
    if (!offer || offer.toPlayerId !== playerId) return null
    const sender = state.players.find((other) => other.id === offer.fromPlayerId && !other.bankrupt)
    let accept = false
    if (sender) {
      const incoming = assessAssets(state, sender, player, offer.offered, tiles)
      const outgoing = assessAssets(state, player, player, offer.requested, tiles)
      const opponentGain = assessAssets(state, player, sender, offer.requested, tiles)
      if (incoming !== null && outgoing !== null && opponentGain !== null) {
        const threshold = offer.requested.tileIds.length > 0 ? Math.max(outgoing, opponentGain * 0.9) : outgoing
        accept = incoming >= threshold && (offer.requested.cash <= offer.offered.cash
          || player.cash + offer.offered.cash - offer.requested.cash >= reserve / 2)
      }
    }
    return { type: 'respond_trade', offerId: offer.id, accept }
  }
  if (state.currentPlayerId !== playerId) return null
  switch (state.phase) {
    case 'waiting_roll':
      return chooseCard(state, player, tiles, reserve) ?? { type: 'roll_dice' }
    case 'awaiting_buy': {
      const tile = tiles.find((candidate) => candidate.id === state.pendingPurchaseTileId)
      if (tile && isPurchasable(tile)) {
        const groupPremium = propertyValue(state, player, tile, tiles) - tile.price
        if (player.cash >= tile.price && player.cash - tile.price >= Math.max(0, reserve - groupPremium)) return { type: 'buy_property' }
      }
      return { type: 'skip_property' }
    }
    case 'turn_end': {
      const tileId = state.pendingUpgradeTileId
      if (tileId !== null && player.position === tileId) {
        const tile = tiles.find((candidate) => candidate.id === tileId)
        const property = state.properties[tileId]
        if (tile?.type === 'property' && property?.ownerId === playerId && !property.mortgaged
          && property.level < MAX_PROPERTY_LEVEL && player.cash - tile.buildCost >= reserve) {
          return { type: 'upgrade_property', tileId }
        }
      }
      return { type: 'end_turn' }
    }
    default:
      return null
  }
}
