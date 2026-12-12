import { MAX_HAND_CARDS, MAX_PROPERTY_LEVEL } from '@monopoly/shared'
import type { ClientMessage, GameState, PlayerState, PropertyLevel, TradeAssets } from '@monopoly/shared'
import { advanceAuction, buyProperty, finishBankruptcy, pay } from './economy.js'
import { addBot, removeBot, selectCharacter, setPlayerReady, startGame, updateRoomSettings } from './lobby.js'
import { rollDice, settleLanding, walk } from './movement.js'
import {
  advanceTurn, failure, inSeatOrder, isInteger, isPurchasable, logEvent,
  resolveContent, restoreTradePhase, success,
} from './state.js'
import type { ActionResult, EngineContent, EngineState } from './state.js'

function useCard(
  state: EngineState,
  player: PlayerState,
  action: Extract<ClientMessage, { type: 'use_card' }>,
  content: Required<EngineContent>,
): ReturnType<typeof failure> | undefined {
  const index = player.cards.indexOf(action.cardType)
  if (index === -1) return failure('card_not_owned', '玩家没有这张道具卡。')
  const moving = action.cardType === 'remote_dice' || action.cardType === 'teleport'
  if (moving && (state.phase === 'awaiting_buy' || player.jailTurns > 0 || player.hospitalTurns > 0
    || (state.phase === 'turn_end' && state.lastRoll === null))) {
    return failure('invalid_phase', '当前无法使用移动道具。')
  }
  const tile = content.tiles.find((candidate) => candidate.id === action.targetTileId)
  const property = tile && state.properties[tile.id]
  const target = state.players.find((candidate) => candidate.id === action.targetPlayerId && !candidate.bankrupt)
  const name = content.itemCards.find((card) => card.type === action.cardType)?.name ?? action.cardType
  player.cards.splice(index, 1)
  logEvent(state, `${player.name} 使用了「${name}」。`, player.id)
  switch (action.cardType) {
    case 'remote_dice':
      if (!isInteger(action.diceValue, 1, 12)) return failure('invalid_dice', '遥控骰子的步数必须为 1 到 12。')
      state.pendingUpgradeTileId = null
      state.lastRoll = { dice: [action.diceValue], steps: action.diceValue }
      walk(state, player, action.diceValue, content.tiles)
      settleLanding(state, player, content)
      break
    case 'roadblock':
      if (!tile || property?.hasRoadblock) return failure('invalid_target', '目标格无效或已有路障。')
      state.properties[tile.id] = property ?? { tileId: tile.id, ownerId: null, level: 0, mortgaged: false, hasRoadblock: false }
      state.properties[tile.id]!.hasRoadblock = true
      break
    case 'turtle':
      if (!target || target.id === player.id) return failure('invalid_target', '请选择另一位仍在游戏中的玩家。')
      target.turtleTurns += 3
      break
    case 'free_rent':
      if (player.freeRentShield) return failure('invalid_target', '玩家已有免租护盾。')
      player.freeRentShield = true
      break
    case 'equal_wealth': {
      const players = state.players.filter((candidate) => !candidate.bankrupt)
        .sort((left, right) => left.seatIndex - right.seatIndex)
      const total = players.reduce((sum, candidate) => sum + candidate.cash, 0)
      const share = Math.floor(total / players.length)
      let remainder = total % players.length
      for (const candidate of players) {
        candidate.cash = share
        if (remainder > 0) {
          candidate.cash += 1
          remainder -= 1
        }
      }
      break
    }
    case 'build_upgrade':
      if (tile?.type !== 'property' || property?.ownerId !== player.id || property.mortgaged || property.level >= MAX_PROPERTY_LEVEL) {
        return failure('invalid_property', '请选择一块可升级的自有未抵押地产。')
      }
      property.level = (property.level + 1) as PropertyLevel
      break
    case 'tax_audit':
      if (!target || target.id === player.id) return failure('invalid_target', '请选择另一位仍在游戏中的玩家。')
      pay(state, target, Math.floor(target.cash * 0.15), content.tiles)
      break
    case 'teleport':
      if (!tile) return failure('invalid_target', '请选择棋盘上的目标格。')
      state.pendingUpgradeTileId = null
      player.position = tile.id
      settleLanding(state, player, content)
      break
  }
}

function validTradeAssets(state: GameState, player: PlayerState, assets: TradeAssets): boolean {
  return !!assets && isInteger(assets.cash, 0, player.cash) && Array.isArray(assets.tileIds)
    && new Set(assets.tileIds).size === assets.tileIds.length
    && [...assets.tileIds].every((tileId) => isInteger(tileId, 0) && state.properties[tileId]?.ownerId === player.id)
}

export function applyAction(state: GameState, playerId: string, action: ClientMessage, content?: EngineContent): ActionResult {
  if (!action || typeof action !== 'object') return failure('invalid_action', '无法识别该游戏动作。')
  switch (action.type) {
    case 'select_character': return selectCharacter(state, playerId, action.characterId, content)
    case 'set_ready': return setPlayerReady(state, playerId, action.ready, content)
    case 'add_bot': return addBot(state, playerId, action.characterId, content)
    case 'remove_bot': return removeBot(state, playerId, action.playerId, content)
    case 'update_settings': return updateRoomSettings(state, playerId, action.settings, content)
    case 'start_game': return startGame(state, playerId, content)
    case 'create_room':
    case 'join_room':
    case 'leave_room':
    case 'reconnect':
    case 'chat':
    case 'ping':
      return failure('invalid_action', '该消息不属于游戏动作。')
  }
  if (state.status === 'finished' || (state.status === 'lobby' && action.type !== 'set_auto_managed')) {
    return failure('invalid_phase', '当前游戏状态下无法执行此动作。')
  }
  const next: EngineState = structuredClone(state)
  const player = next.players.find((candidate) => candidate.id === playerId && !candidate.bankrupt)
  if (!player) return failure('player_not_found', '找不到仍在游戏中的玩家。')
  const ownTurn = next.currentPlayerId === playerId
  const manageablePhase = next.phase === 'waiting_roll' || next.phase === 'awaiting_buy' || next.phase === 'turn_end'
  const board = resolveContent(content, state.settings.mapId)
  switch (action.type) {
    case 'roll_dice':
      if (!ownTurn || next.phase !== 'waiting_roll') return failure('invalid_phase', '当前无法掷骰。')
      rollDice(next, player, board)
      break
    case 'buy_property':
    case 'skip_property': {
      if (!ownTurn || next.phase !== 'awaiting_buy') return failure('invalid_phase', '当前没有待购买的地产。')
      const tile = board.tiles.find((candidate) => candidate.id === next.pendingPurchaseTileId && isPurchasable(candidate))
      if (!tile || !isPurchasable(tile) || next.properties[tile.id]?.ownerId !== null) {
        return failure('invalid_property', '这块地产无法购买。')
      }
      next.pendingPurchaseTileId = null
      next.phase = 'turn_end'
      if (action.type === 'buy_property') {
        if (player.cash < tile.price) return failure('insufficient_cash', '现金不足以购买地产。')
        buyProperty(next, player, tile.id, tile.price)
        break
      }
      const bidders = inSeatOrder(next, player).filter((candidate) => !candidate.bankrupt && candidate.cash > 0)
      if (bidders.length >= 2) {
        next.auction = {
          tileId: tile.id, currentBidderId: bidders[0].id, activeBidderIds: bidders.map((candidate) => candidate.id),
          highestBid: 0, highestBidderId: null,
        }
        next.phase = 'awaiting_auction'
        logEvent(next, `${tile.name} 开始竞拍。`)
      }
      break
    }
    case 'auction_bid':
    case 'auction_pass': {
      const auction = next.auction
      if (next.phase !== 'awaiting_auction' || !auction || auction.currentBidderId !== playerId) {
        return failure('invalid_phase', '当前没有轮到该玩家竞拍。')
      }
      if (action.type === 'auction_bid') {
        if (!isInteger(action.amount, auction.highestBid + 1, player.cash)) {
          return failure('invalid_bid', '出价必须高于当前最高价，且不能超过手头现金。')
        }
        auction.highestBid = action.amount
        auction.highestBidderId = playerId
        logEvent(next, `${player.name} 出价 ${action.amount}。`, playerId)
      } else {
        auction.activeBidderIds = auction.activeBidderIds.filter((id) => id !== playerId)
        logEvent(next, `${player.name} 放弃竞拍。`, playerId)
      }
      advanceAuction(next, player)
      break
    }
    case 'upgrade_property':
    case 'mortgage_property':
    case 'redeem_property': {
      if (!ownTurn || !manageablePhase) return failure('invalid_phase', '当前无法操作地产。')
      const tile = board.tiles.find((candidate) => candidate.id === action.tileId)
      const property = tile && next.properties[tile.id]
      if (!tile || !isPurchasable(tile) || property?.ownerId !== playerId) {
        return failure('invalid_property', '只能操作自有地产。')
      }
      switch (action.type) {
        case 'upgrade_property':
          if (next.phase !== 'turn_end' || next.pendingUpgradeTileId !== tile.id || player.position !== tile.id
            || tile.type !== 'property' || property.level >= MAX_PROPERTY_LEVEL || property.mortgaged) {
            return failure('invalid_property', '再次到达未抵押且未满级的自有地产时，可以建房一次。')
          }
          if (player.cash < tile.buildCost) return failure('insufficient_cash', '现金不足以升级。')
          player.cash -= tile.buildCost
          property.level = (property.level + 1) as PropertyLevel
          next.pendingUpgradeTileId = null
          logEvent(next, `${player.name} 将 ${tile.name} 升至 ${property.level} 级。`, playerId)
          break
        case 'mortgage_property':
          if (property.mortgaged || property.level !== 0) return failure('invalid_property', '只有未抵押的无建筑地产可以抵押。')
          property.mortgaged = true
          player.cash += tile.mortgageValue
          logEvent(next, `${player.name} 抵押了 ${tile.name}。`, playerId)
          break
        case 'redeem_property': {
          if (!property.mortgaged) return failure('invalid_property', '该地产尚未抵押。')
          const price = Math.ceil(tile.mortgageValue * 1.1)
          if (player.cash < price) return failure('insufficient_cash', '现金不足以赎回。')
          player.cash -= price
          property.mortgaged = false
          logEvent(next, `${player.name} 赎回了 ${tile.name}。`, playerId)
          break
        }
      }
      break
    }
    case 'use_card': {
      if (!ownTurn || !manageablePhase) return failure('invalid_phase', '当前无法使用道具。')
      const error = useCard(next, player, action, board)
      if (error) return error
      break
    }
    case 'buy_card': {
      const atShop = board.tiles.some((tile) => tile.id === player.position && tile.type === 'card_shop')
      if (!atShop && !ownTurn) return failure('invalid_phase', '当前无法购买道具。')
      const card = board.itemCards.find((candidate) => candidate.type === action.cardType)
      if (!card) return failure('invalid_card', '该道具卡无法购买。')
      if (player.cards.length >= MAX_HAND_CARDS) return failure('hand_full', '手中的道具卡已满。')
      const reserved = next.auction?.highestBidderId === playerId ? next.auction.highestBid : 0
      if (player.cash - reserved < card.price) return failure('insufficient_cash', '现金不足以购买道具。')
      player.cash -= card.price
      player.cards.push(card.type)
      logEvent(next, `${player.name} 购买了「${card.name}」。`, playerId)
      break
    }
    case 'offer_trade': {
      const target = next.players.find((candidate) => candidate.id === action.toPlayerId && !candidate.bankrupt)
      if (!ownTurn || (next.phase !== 'waiting_roll' && next.phase !== 'awaiting_buy' && next.phase !== 'turn_end')) {
        return failure('invalid_phase', '当前无法提出交易。')
      }
      if (!target || target.id === playerId) return failure('invalid_target', '请选择另一位仍在游戏中的玩家。')
      if (!validTradeAssets(next, player, action.offered) || !validTradeAssets(next, target, action.requested)
        || action.offered.cash + action.requested.cash + action.offered.tileIds.length + action.requested.tileIds.length === 0) {
        return failure('invalid_trade', '交易中包含无效资产，或双方未提供任何资产。')
      }
      logEvent(next, `${player.name} 向 ${target.name} 提出交易。`, playerId)
      next.tradeOffer = {
        id: `trade-${next.log.at(-1)!.id}`,
        fromPlayerId: playerId, toPlayerId: target.id,
        offered: structuredClone(action.offered), requested: structuredClone(action.requested),
      }
      next.tradeResumePhase = next.phase
      next.phase = 'awaiting_trade'
      break
    }
    case 'respond_trade':
    case 'cancel_trade': {
      const offer = next.tradeOffer
      if (next.phase !== 'awaiting_trade' || !offer || offer.id !== action.offerId) return failure('invalid_trade', '找不到该交易。')
      if (action.type === 'cancel_trade') {
        if (offer.fromPlayerId !== playerId) return failure('invalid_target', '只有发起人可以取消交易。')
        logEvent(next, `${player.name} 取消了交易。`, playerId)
      } else {
        if (offer.toPlayerId !== playerId) return failure('invalid_target', '只有交易接收方可以回应。')
        if (typeof action.accept !== 'boolean') return failure('invalid_trade', '交易回应无效。')
        if (action.accept) {
          const sender = next.players.find((candidate) => candidate.id === offer.fromPlayerId && !candidate.bankrupt)
          if (!sender || !validTradeAssets(next, sender, offer.offered) || !validTradeAssets(next, player, offer.requested)) {
            logEvent(next, '交易资产发生变化，交易取消。', playerId)
          } else {
            const netCash = offer.offered.cash - offer.requested.cash
            sender.cash -= netCash
            player.cash += netCash
            for (const tileId of offer.offered.tileIds) next.properties[tileId]!.ownerId = playerId
            for (const tileId of offer.requested.tileIds) next.properties[tileId]!.ownerId = sender.id
            logEvent(next, `${player.name} 接受了交易。`, playerId)
          }
        } else logEvent(next, `${player.name} 拒绝了交易。`, playerId)
      }
      restoreTradePhase(next)
      break
    }
    case 'end_turn':
      if (!ownTurn || next.phase !== 'turn_end') return failure('invalid_phase', '当前无法结束回合。')
      if (next.extraRoll) {
        next.phase = 'waiting_roll'
        next.extraRoll = false
        next.lastRoll = null
        next.pendingUpgradeTileId = null
      } else advanceTurn(next, player)
      break
    case 'declare_bankruptcy':
      finishBankruptcy(next, player)
      break
    case 'set_auto_managed':
      if (typeof action.autoManaged !== 'boolean') return failure('invalid_action', '托管状态无效。')
      player.autoManaged = action.autoManaged
      break
    default:
      return failure('invalid_action', '无法识别该游戏动作。')
  }
  if (next.pendingUpgradeTileId !== null) {
    const property = next.properties[next.pendingUpgradeTileId]
    if (!property || property.ownerId !== next.currentPlayerId || property.mortgaged || property.level >= MAX_PROPERTY_LEVEL) {
      next.pendingUpgradeTileId = null
    }
  }
  return success(state, next)
}
