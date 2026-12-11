import { describe, expect, it } from 'vitest'
import type { ClientMessage } from '@monopoly/shared'
import { GUEST, HOST, act, game, landOn, player, reject, walkWithCard } from './fixtures.js'

function openAuction() {
  return act(walkWithCard(game(8), 1), { type: 'skip_property' })
}

describe('auctions', () => {
  it('rotates among all eight bidders, rejects invalid raises and sells to the highest bidder', () => {
    let state = openAuction()
    const bidderIds = ['player-1', 'player-2', 'player-3', 'player-4', 'player-5', 'player-6', 'player-7', HOST]
    expect(state).toMatchObject({
      phase: 'awaiting_auction', pendingPurchaseTileId: null, currentPlayerId: HOST,
      auction: { tileId: 1, highestBid: 0, highestBidderId: null, currentBidderId: GUEST, activeBidderIds: bidderIds },
    })
    const cash = player(state, 'player-2').cash
    reject(state, HOST, { type: 'auction_bid', amount: 100 }, 'invalid_phase')
    state = act(state, { type: 'auction_bid', amount: 100 }, GUEST)
    for (const amount of [100, 100.5, cash + 1]) {
      reject(state, 'player-2', { type: 'auction_bid', amount }, 'invalid_bid')
    }
    state = act(state, { type: 'auction_bid', amount: 150 }, 'player-2')
    expect(state.auction).toMatchObject({ highestBid: 150, highestBidderId: 'player-2', currentBidderId: 'player-3' })
    expect(player(state, 'player-2').cash).toBe(cash)
    for (const id of [...bidderIds.slice(2), GUEST]) {
      expect(state.auction?.currentBidderId).toBe(id)
      state = act(state, { type: 'auction_pass' }, id)
      expect(state.auction?.activeBidderIds ?? []).not.toContain(id)
    }
    expect(state).toMatchObject({ phase: 'turn_end', auction: null, currentPlayerId: HOST })
    expect(state.properties[1]?.ownerId).toBe('player-2')
    expect(player(state, 'player-2').cash).toBe(cash - 150)
    expect(player(state, GUEST).cash).toBe(cash)
  })

  it('leaves the property unowned and all balances unchanged when everyone passes', () => {
    const opened = openAuction()
    let state = opened
    for (const bidderId of opened.auction!.activeBidderIds) {
      expect(state.auction?.currentBidderId).toBe(bidderId)
      state = act(state, { type: 'auction_pass' }, bidderId)
    }
    expect(state).toMatchObject({ auction: null, phase: 'turn_end', currentPlayerId: HOST })
    expect(state.properties[1]?.ownerId).toBeNull()
    expect(state.players).toEqual(opened.players)
  })

  it('skips broke and bankrupt seats and does not open an auction with only one bidder', () => {
    let state = act(game(3), { type: 'declare_bankruptcy' }, 'player-2')
    player(state, GUEST).cash = 0
    state = act(walkWithCard(state, 1), { type: 'skip_property' })
    expect(state).toMatchObject({ phase: 'turn_end', auction: null, pendingPurchaseTileId: null })
    expect(state.properties[1]?.ownerId).toBeNull()
  })
})

const offer = {
  type: 'offer_trade', toPlayerId: GUEST,
  offered: { cash: 100, tileIds: [3] }, requested: { cash: 40, tileIds: [5] },
} satisfies Extract<ClientMessage, { type: 'offer_trade' }>

describe('trades', () => {
  it('exchanges both properties and net cash and resumes a pending purchase', () => {
    const state = walkWithCard(game(8), 1)
    Object.assign(state.properties[3]!, { ownerId: HOST, level: 2 })
    Object.assign(state.properties[5]!, { ownerId: GUEST, mortgaged: true })
    const offered = act(state, offer)
    const { id: offerId } = offered.tradeOffer!
    expect(offered).toMatchObject({
      phase: 'awaiting_trade', tradeResumePhase: 'awaiting_buy', pendingPurchaseTileId: 1,
      tradeOffer: { fromPlayerId: HOST, toPlayerId: GUEST, offered: offer.offered, requested: offer.requested },
    })
    expect(offered.players).toEqual(state.players)
    expect(offered.properties).toEqual(state.properties)
    reject(offered, HOST, { type: 'respond_trade', offerId, accept: true }, 'invalid_target')
    reject(offered, GUEST, { type: 'cancel_trade', offerId }, 'invalid_target')
    reject(offered, GUEST, { type: 'respond_trade', offerId: 'stale', accept: true }, 'invalid_trade')

    const traded = act(offered, { type: 'respond_trade', offerId, accept: true }, GUEST)
    expect(traded).toMatchObject({ phase: 'awaiting_buy', pendingPurchaseTileId: 1, currentPlayerId: HOST, tradeOffer: null })
    expect(traded).not.toHaveProperty('tradeResumePhase')
    expect(traded.properties[3]).toMatchObject({ ownerId: GUEST, level: 2 })
    expect(traded.properties[5]).toMatchObject({ ownerId: HOST, mortgaged: true })
    expect(player(traded).cash).toBe(player(state).cash - 60)
    expect(player(traded, GUEST).cash).toBe(player(state, GUEST).cash + 60)
    expect(act(traded, { type: 'buy_property' }).properties[1]?.ownerId).toBe(HOST)
  })

  it('rejects a trade and resumes waiting for the initiating player’s roll', () => {
    const state = game()
    state.properties[3]!.ownerId = HOST
    state.properties[5]!.ownerId = GUEST
    const offered = act(state, offer)
    const rejected = act(offered, { type: 'respond_trade', offerId: offered.tradeOffer!.id, accept: false }, GUEST)
    expect(rejected).toMatchObject({ phase: 'waiting_roll', tradeOffer: null, currentPlayerId: HOST })
    expect(rejected.players).toEqual(state.players)
    expect(rejected.properties).toEqual(state.properties)
    expect(act(rejected, { type: 'roll_dice' }).lastRoll).toEqual({ dice: [2, 1], steps: 3 })
  })

  it('lets the sender cancel and resumes turn end with no transfer', () => {
    const state = landOn(game(), 20)
    state.properties[3]!.ownerId = HOST
    state.properties[5]!.ownerId = GUEST
    const offered = act(state, offer)
    const canceled = act(offered, { type: 'cancel_trade', offerId: offered.tradeOffer!.id })
    expect(canceled).toMatchObject({ phase: 'turn_end', tradeOffer: null, currentPlayerId: HOST })
    expect(canceled.players).toEqual(state.players)
    expect(canceled.properties).toEqual(state.properties)
    expect(act(canceled, { type: 'end_turn' }).currentPlayerId).toBe(GUEST)
  })

  it('rejects unavailable, duplicated, unaffordable and empty offers', () => {
    const state = game(3)
    state.properties[3]!.ownerId = HOST
    state.properties[5]!.ownerId = GUEST
    for (const offered of [
      { cash: -1, tileIds: [] }, { cash: player(state).cash + 1, tileIds: [] },
      { cash: 0, tileIds: [3, 3] }, { cash: 0, tileIds: [5] },
    ]) reject(state, HOST, { ...offer, offered }, 'invalid_trade')
    const empty = { cash: 0, tileIds: [] }
    reject(state, HOST, { ...offer, offered: empty, requested: empty }, 'invalid_trade')
    reject(state, HOST, { ...offer, toPlayerId: HOST }, 'invalid_target')
  })

  it('cancels an accepted trade if the offered cash has since been spent', () => {
    const state = game(3)
    state.properties[3]!.ownerId = HOST
    state.properties[5]!.ownerId = GUEST
    player(state, GUEST).position = 17
    player(state, GUEST).cash = 701
    const offered = act(state, { ...offer, requested: { cash: 100, tileIds: [5] } })
    const spent = act(offered, { type: 'buy_card', cardType: 'remote_dice' }, GUEST)
    const result = act(spent, { type: 'respond_trade', offerId: offered.tradeOffer!.id, accept: true }, GUEST)
    expect(result).toMatchObject({ phase: 'waiting_roll', tradeOffer: null })
    expect(result.players).toEqual(spent.players)
    expect(result.properties).toEqual(spent.properties)
  })
})

describe('liquidation and game over', () => {
  it('automatically mortgages only enough vacant property to cover a tax bill', () => {
    const state = game(8)
    player(state).cash = 1250
    state.properties[1]!.ownerId = HOST
    state.properties[3]!.ownerId = HOST
    const result = landOn(state, 4)
    expect(player(result)).toMatchObject({ cash: 50, bankrupt: false })
    expect(result.properties[1]).toMatchObject({ ownerId: HOST, mortgaged: true })
    expect(result.properties[3]).toMatchObject({ ownerId: HOST, mortgaged: false })
    expect(result.players.slice(1)).toEqual(state.players.slice(1))
  })

  it('uses building sale proceeds before mortgaging the developed property', () => {
    const state = game()
    player(state).cash = 1400
    Object.assign(state.properties[1]!, { ownerId: HOST, level: 1 })
    const result = landOn(state, 4)
    expect(player(result)).toMatchObject({ cash: 150, bankrupt: false })
    expect(result.properties[1]).toMatchObject({ ownerId: HOST, level: 0, mortgaged: false })
  })

  it('transfers the insolvent renter’s deeds and available cash to the creditor', () => {
    const state = game(8)
    player(state).cash = 10
    player(state).cards.push('tax_audit')
    Object.assign(state.properties[1]!, { ownerId: GUEST, level: 5 })
    state.properties[3]!.ownerId = HOST
    Object.assign(state.properties[5]!, { ownerId: HOST, mortgaged: true })
    const next = walkWithCard(state, 1)
    expect(player(next)).toMatchObject({ cash: 0, bankrupt: true, cards: [] })
    expect(player(next, GUEST).cash).toBe(player(state, GUEST).cash + 310)
    expect(next.properties[3]).toMatchObject({ ownerId: GUEST, mortgaged: true, level: 0 })
    expect(next.properties[5]).toMatchObject({ ownerId: GUEST, mortgaged: true })
    expect(next).toMatchObject({ status: 'playing', currentPlayerId: GUEST, phase: 'waiting_roll', winnerId: null })
  })

  it('returns deeds to the bank after an unpaid tax and resets mortgage and building state', () => {
    const state = game(3)
    player(state).cash = 0
    Object.assign(state.properties[1]!, { ownerId: HOST, level: 2 })
    Object.assign(state.properties[3]!, { ownerId: HOST, mortgaged: true })
    const next = landOn(state, 4)
    expect(player(next)).toMatchObject({ cash: 0, bankrupt: true })
    for (const id of [1, 3]) expect(next.properties[id]).toMatchObject({ ownerId: null, mortgaged: false, level: 0 })
    expect(next.players.slice(1)).toEqual(state.players.slice(1))
    expect(next.currentPlayerId).toBe(GUEST)
  })

  it('finishes when seven of eight players are eliminated and clears the pending turn', () => {
    let state = walkWithCard(game(8), 1)
    for (const seat of state.players.slice(2)) {
      state = act(state, { type: 'declare_bankruptcy' }, seat.id)
      expect(state.status).toBe('playing')
      expect(state.winnerId).toBeNull()
    }
    state = act(state, { type: 'declare_bankruptcy' })
    expect(state).toMatchObject({
      status: 'finished', phase: 'game_over', winnerId: GUEST, currentPlayerId: null,
      auction: null, tradeOffer: null, pendingPurchaseTileId: null, extraRoll: false,
    })
    expect(state.players.filter(({ bankrupt }) => !bankrupt).map(({ id }) => id)).toEqual([GUEST])
    reject(state, GUEST, { type: 'roll_dice' }, 'invalid_phase')
  })
})
