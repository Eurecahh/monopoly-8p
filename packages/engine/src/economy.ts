import type { GameState, PlayerState, PropertyLevel, TileDef } from '@monopoly/shared'
import { advanceTurn, inSeatOrder, isPurchasable, logEvent, ownsColorGroup, restoreTradePhase } from './state.js'
import type { EngineState } from './state.js'

export function calculateRent(state: GameState, tile: TileDef, tiles: readonly TileDef[], diceTotal: number, level?: PropertyLevel): number {
  const property = state.properties[tile.id]
  if (!property?.ownerId || property.mortgaged) return 0
  switch (tile.type) {
    case 'property': {
      const base = tile.rents[level ?? property.level]
      return ownsColorGroup(state, property.ownerId, tile, tiles) ? Math.round(base * 1.5) : base
    }
    case 'railroad': {
      const count = tiles.filter((other) => other.type === 'railroad' && state.properties[other.id]?.ownerId === property.ownerId).length
      return tile.rents[Math.min(count, tile.rents.length) - 1]
    }
    case 'utility': {
      const ownsBoth = tiles.some((other) => other.id !== tile.id && other.type === 'utility'
        && state.properties[other.id]?.ownerId === property.ownerId)
      return diceTotal * tile.rentMultipliers[ownsBoth ? 1 : 0]
    }
    default:
      return 0
  }
}

export function buyProperty(state: GameState, player: PlayerState, tileId: number, price: number): void {
  const property = state.properties[tileId]
  if (!property) return
  player.cash -= price
  property.ownerId = player.id
  logEvent(state, `${player.name} 花费 ${price} 购买了地产。`, player.id)
}

export function advanceAuction(state: EngineState, previousBidder: PlayerState): void {
  const auction = state.auction
  if (!auction) return
  if (auction.activeBidderIds.length === 0 || (auction.activeBidderIds.length === 1 && auction.highestBidderId !== null)) {
    const winner = state.players.find((player) => player.id === auction.highestBidderId)
    if (winner) buyProperty(state, winner, auction.tileId, auction.highestBid)
    else logEvent(state, '竞拍流拍。')
    state.auction = null
    const current = state.players.find((player) => player.id === state.currentPlayerId)
    if (current?.bankrupt) advanceTurn(state, current)
    else state.phase = 'turn_end'
    return
  }
  const next = inSeatOrder(state, previousBidder).find((player) => (
    auction.activeBidderIds.includes(player.id) && player.id !== auction.highestBidderId
  ))
  if (next) auction.currentBidderId = next.id
}

export function finishBankruptcy(state: EngineState, player: PlayerState, creditor?: PlayerState): void {
  player.bankrupt = true
  if (creditor) creditor.cash += player.cash
  player.cash = 0
  player.cards = []
  player.jailTurns = 0
  player.hospitalTurns = 0
  player.turtleTurns = 0
  player.freeRentShield = false
  player.consecutiveDoubles = 0
  for (const property of Object.values(state.properties)) {
    if (!property || property.ownerId !== player.id) continue
    property.ownerId = creditor?.id ?? null
    if (!creditor) {
      property.level = 0
      property.mortgaged = false
    }
  }
  logEvent(state, `${player.name} 破产。`, player.id)
  const survivors = state.players.filter((candidate) => !candidate.bankrupt)
  if (survivors.length <= 1) {
    state.status = 'finished'
    state.phase = 'game_over'
    state.winnerId = survivors[0]?.id ?? null
    state.currentPlayerId = null
    state.pendingPurchaseTileId = null
    state.pendingUpgradeTileId = null
    state.auction = null
    state.tradeOffer = null
    state.extraRoll = false
    delete state.tradeResumePhase
    if (survivors[0]) logEvent(state, `${survivors[0].name} 获胜。`, survivors[0].id)
    return
  }
  if (state.tradeOffer && (state.tradeOffer.fromPlayerId === player.id || state.tradeOffer.toPlayerId === player.id)) {
    restoreTradePhase(state)
  }
  const auction = state.auction
  if (auction) {
    const wasBidder = auction.activeBidderIds.includes(player.id)
    auction.activeBidderIds = auction.activeBidderIds.filter((bidder) => bidder !== player.id)
    if (auction.highestBidderId === player.id) {
      auction.highestBid = 0
      auction.highestBidderId = null
    }
    const currentBidder = state.players.find((candidate) => candidate.id === auction.currentBidderId)
    if (wasBidder && currentBidder) {
      if (currentBidder.id === player.id) advanceAuction(state, player)
      else if (auction.activeBidderIds.length === 1 && auction.highestBidderId !== null) {
        advanceAuction(state, currentBidder)
      }
    }
  } else if (player.id === state.currentPlayerId) {
    advanceTurn(state, player)
  }
}

export function pay(state: EngineState, player: PlayerState, amount: number, tiles: readonly TileDef[], creditor?: PlayerState): void {
  if (player.cash < amount) {
    const mortgageable = tiles.filter(isPurchasable).filter((tile) => {
      const property = state.properties[tile.id]
      return property?.ownerId === player.id && !property.mortgaged
    })
    mortgageable.sort((left, right) => state.properties[left.id]!.level - state.properties[right.id]!.level)
    for (const tile of mortgageable) {
      const property = state.properties[tile.id]!
      if (tile.type === 'property' && property.level > 0) {
        player.cash += Math.floor(tile.buildCost * property.level / 2)
        property.level = 0
        logEvent(state, `${player.name} 出售了 ${tile.name} 的建筑。`, player.id)
        if (player.cash >= amount) break
      }
      property.mortgaged = true
      player.cash += tile.mortgageValue
      logEvent(state, `${player.name} 抵押了 ${tile.name}。`, player.id)
      if (player.cash >= amount) break
    }
  }
  if (player.cash < amount) {
    finishBankruptcy(state, player, creditor)
    return
  }
  player.cash -= amount
  if (creditor) creditor.cash += amount
}
