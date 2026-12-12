import { JAIL_BAIL, MAX_HAND_CARDS, MAX_PROPERTY_LEVEL, PASS_START_BONUS } from '@monopoly/shared'
import type { EventCardEffect, GameState, PlayerState, TileDef } from '@monopoly/shared'
import { calculateRent, pay } from './economy.js'
import { randomInt } from './rng.js'
import { inSeatOrder, isPurchasable, logEvent } from './state.js'
import type { EngineContent, EngineState } from './state.js'

function drawInt(state: GameState, upperExclusive: number): number {
  const draw = randomInt(state.rngState, upperExclusive)
  state.rngState = draw.rngState
  return draw.value
}

function dicePair(state: GameState): [number, number] {
  return [drawInt(state, 6) + 1, drawInt(state, 6) + 1]
}

function collectStart(state: GameState, player: PlayerState): void {
  player.cash += PASS_START_BONUS
  logEvent(state, `${player.name} 经过起点，获得 ${PASS_START_BONUS}。`, player.id)
}

export function walk(state: GameState, player: PlayerState, steps: number, tiles: readonly TileDef[]): void {
  let index = tiles.findIndex((tile) => tile.id === player.position)
  if (index === -1) return
  const direction = Math.sign(steps)
  for (let step = 0; step < Math.abs(steps); step += 1) {
    index = (index + direction + tiles.length) % tiles.length
    const tile = tiles[index]
    player.position = tile.id
    if (direction > 0 && tile.type === 'start') collectStart(state, player)
    const property = state.properties[tile.id]
    if (property?.hasRoadblock) {
      if (isPurchasable(tile)) property.hasRoadblock = false
      else delete state.properties[tile.id]
      logEvent(state, `${player.name} 在 ${tile.name} 遇到路障。`, player.id)
      break
    }
  }
}

function enterJail(state: GameState, player: PlayerState, tiles: readonly TileDef[]): void {
  const jail = tiles.find((tile) => tile.type === 'jail')
  if (jail) player.position = jail.id
  player.jailTurns = 1
  player.consecutiveDoubles = 0
  state.extraRoll = false
  logEvent(state, `${player.name} 进入监狱。`, player.id)
}

function enterHospital(state: GameState, player: PlayerState, tiles: readonly TileDef[]): void {
  const hospital = tiles.find((tile) => tile.type === 'hospital')
  if (hospital) player.position = hospital.id
  player.hospitalTurns = 1
  player.consecutiveDoubles = 0
  state.extraRoll = false
  logEvent(state, `${player.name} 住院，下一回合休息。`, player.id)
}

function applyEventEffect(state: EngineState, player: PlayerState, effect: EventCardEffect, tiles: readonly TileDef[]): boolean {
  switch (effect.type) {
    case 'cash':
    case 'cash_per_asset':
    case 'cash_per_card':
    case 'cash_per_pip':
    case 'cash_percent': {
      let amount = effect.amount
      if (effect.type === 'cash_per_asset') {
        amount *= Object.values(state.properties).filter(property => property?.ownerId === player.id && !property.mortgaged).length
      } else if (effect.type === 'cash_per_card') {
        amount *= player.cards.length
      } else if (effect.type === 'cash_per_pip') {
        const die = drawInt(state, 6) + 1
        amount *= die
        logEvent(state, `事件骰掷出 ${die} 点。`, player.id)
      } else if (effect.type === 'cash_percent') {
        amount = Math.trunc(player.cash * amount / 100)
      }
      if (effect.type !== 'cash') {
        logEvent(state, `${player.name} 本次${amount < 0 ? '需支付' : '获得'} ${Math.abs(amount)} 元。`, player.id)
      }
      if (amount < 0) pay(state, player, -amount, tiles)
      else player.cash += amount
      return false
    }
    case 'cash_per_player':
      for (const other of inSeatOrder(state, player)) {
        if (other.id === player.id || other.bankrupt) continue
        if (effect.amount < 0) pay(state, player, -effect.amount, tiles, other)
        else pay(state, other, effect.amount, tiles, player)
        if (player.bankrupt || state.status === 'finished') break
      }
      return false
    case 'move_to': {
      const from = tiles.findIndex((tile) => tile.id === player.position)
      const to = tiles.findIndex((tile) => tile.id === effect.tileId)
      const start = tiles.findIndex((tile) => tile.type === 'start')
      if (to === -1) return false
      if (effect.collectStartBonus && start !== -1) {
        const toStart = (start - from + tiles.length) % tiles.length
        const toDestination = (to - from + tiles.length) % tiles.length
        if (to === start || (toStart > 0 && toStart <= toDestination)) collectStart(state, player)
      }
      player.position = effect.tileId
      return true
    }
    case 'move_by':
      walk(state, player, effect.steps, tiles)
      return true
    case 'go_to_jail':
      enterJail(state, player, tiles)
      return false
    case 'go_to_hospital':
      enterHospital(state, player, tiles)
      return false
    case 'property_repairs': {
      let cost = 0
      for (const property of Object.values(state.properties)) {
        if (property?.ownerId !== player.id) continue
        cost += property.level === 5 ? effect.perHotel : property.level * effect.perHouse
      }
      pay(state, player, cost, tiles)
      return false
    }
    case 'receive_item':
      player.cash += effect.bonus ?? 0
      if (player.cards.length < MAX_HAND_CARDS) player.cards.push(effect.cardType)
      return false
  }
}

export function settleLanding(state: EngineState, player: PlayerState, content: Required<EngineContent>): void {
  state.pendingUpgradeTileId = null
  const { tiles, eventCards } = content
  state.phase = 'turn_end'
  // Custom boards and decks can send a player around a cycle of landing effects.
  for (let remaining = tiles.length + eventCards.length; remaining > 0; remaining -= 1) {
    const tile = tiles.find((candidate) => candidate.id === player.position)
    if (!tile) return
    logEvent(state, `${player.name} 到达 ${tile.name}。`, player.id)
    if (isPurchasable(tile)) {
      const property = state.properties[tile.id]
      if (!property) return
      if (property.ownerId === null) {
        state.pendingPurchaseTileId = tile.id
        state.phase = 'awaiting_buy'
        return
      }
      if (property.mortgaged) return
      if (property.ownerId === player.id) {
        if (tile.type === 'property' && property.level < MAX_PROPERTY_LEVEL) state.pendingUpgradeTileId = tile.id
        return
      }
      const owner = state.players.find((candidate) => candidate.id === property.ownerId && !candidate.bankrupt)
      if (!owner) return
      if (player.freeRentShield) {
        player.freeRentShield = false
        logEvent(state, `${player.name} 使用免租护盾抵消了租金。`, player.id)
        return
      }
      const dice = state.lastRoll?.dice ?? (tile.type === 'utility' ? dicePair(state) : [])
      const rent = calculateRent(state, tile, tiles, dice.reduce((sum, die) => sum + die, 0))
      logEvent(state, `${player.name} 需向 ${owner.name} 支付租金 ${rent}。`, player.id)
      pay(state, player, rent, tiles, owner)
      return
    }
    switch (tile.type) {
      case 'tax':
        logEvent(state, `${player.name} 需缴税 ${tile.amount}。`, player.id)
        pay(state, player, tile.amount, tiles)
        return
      case 'chance':
      case 'fate': {
        const deck = eventCards.filter((card) => card.deck === tile.type)
        if (deck.length === 0) return
        const card = deck[drawInt(state, deck.length)]
        logEvent(state, `${player.name} 抽到「${card.name}」。${card.description}`, player.id)
        if (!applyEventEffect(state, player, card.effect, tiles)) return
        break
      }
      case 'portal': {
        const destination = tiles.find((candidate) => candidate.id === tile.destinationTileId)
        if (!destination) return
        player.position = destination.id
        if (destination.type === 'portal') {
          // The default portals are paired, so arriving through a portal cannot send the player back.
          logEvent(state, `${player.name} 传送至 ${destination.name}。`, player.id)
          return
        }
        break
      }
      case 'go_to_jail':
        enterJail(state, player, tiles)
        return
      case 'hospital':
        enterHospital(state, player, tiles)
        return
      default:
        return
    }
  }
}

export function rollDice(state: EngineState, player: PlayerState, content: Required<EngineContent>): void {
  state.pendingUpgradeTileId = null
  state.phase = 'turn_end'
  state.extraRoll = false
  if (player.hospitalTurns > 0) {
    player.hospitalTurns -= 1
    logEvent(state, `${player.name} 在医院休息，跳过掷骰。`, player.id)
    return
  }
  const dice = dicePair(state)
  const doubles = dice[0] === dice[1]
  state.lastRoll = { dice, steps: 0 }
  logEvent(state, `${player.name} 掷出 ${dice[0]} 和 ${dice[1]}。`, player.id)
  if (player.jailTurns > 0) {
    if (!doubles && player.jailTurns < 3) {
      player.jailTurns += 1
      return
    }
    if (!doubles) {
      logEvent(state, `${player.name} 需支付保释金 ${JAIL_BAIL}。`, player.id)
      pay(state, player, JAIL_BAIL, content.tiles)
      if (player.bankrupt) return
    }
    player.jailTurns = 0
    logEvent(state, `${player.name} 出狱。`, player.id)
  } else {
    player.consecutiveDoubles = doubles ? player.consecutiveDoubles + 1 : 0
    if (player.consecutiveDoubles === 3) {
      enterJail(state, player, content.tiles)
      return
    }
    state.extraRoll = doubles
  }
  const steps = player.turtleTurns > 0 ? 1 : dice[0] + dice[1]
  state.lastRoll.steps = steps
  walk(state, player, steps, content.tiles)
  settleLanding(state, player, content)
}
