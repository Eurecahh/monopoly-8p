import { describe, expect, it } from 'vitest'
import { EVENT_CARDS, ITEM_CARDS, MAX_HAND_CARDS, PASS_START_BONUS } from '@monopoly/shared'
import type { ItemCardType } from '@monopoly/shared'
import { GUEST, HOST, act, game, giveCard, landOn, player, reject, walkWithCard } from './fixtures.js'

describe('item cards', () => {
  it.each([1, 12])('remote dice accepts the boundary of %i steps', (diceValue) => {
    const next = walkWithCard(game(), diceValue)
    expect(next.lastRoll).toEqual({ dice: [diceValue], steps: diceValue })
    expect(player(next)).toMatchObject({ position: diceValue, cards: [] })
    expect(next.pendingPurchaseTileId).toBe(diceValue)
  })

  it.each([undefined, 0, -1, 13, 1.5, NaN])('remote dice rejects %s steps without spending the card', (diceValue) => {
    reject(giveCard(game(), 'remote_dice'), HOST, { type: 'use_card', cardType: 'remote_dice', diceValue }, 'invalid_dice')
  })

  it('places one roadblock and rejects an invalid or already blocked tile', () => {
    const state = giveCard(giveCard(game(), 'roadblock'), 'roadblock')
    reject(state, HOST, { type: 'use_card', cardType: 'roadblock', targetTileId: 40 }, 'invalid_target')
    const action = { type: 'use_card', cardType: 'roadblock', targetTileId: 4 } as const
    const patched = act(state, action)
    expect(patched.properties[4]).toMatchObject({ tileId: 4, hasRoadblock: true })
    expect(player(patched).cards).toEqual(['roadblock'])
    reject(patched, HOST, action, 'invalid_target')
  })

  it('slows only the chosen player for the next three turns', () => {
    const initial = giveCard(game(3), 'turtle')
    for (const targetPlayerId of [HOST, 'missing']) {
      reject(initial, HOST, { type: 'use_card', cardType: 'turtle', targetPlayerId }, 'invalid_target')
    }
    let state = act(initial, { type: 'use_card', cardType: 'turtle', targetPlayerId: GUEST })
    expect(player(state).cards).toEqual([])
    expect(state.players.map(({ turtleTurns }) => turtleTurns)).toEqual([0, 3, 0])
    state.properties[1]!.ownerId = GUEST
    state.properties[3]!.ownerId = GUEST
    state = act(landOn(state, 20), { type: 'end_turn' })
    for (const position of [1, 2, 3]) {
      state = act(state, { type: 'roll_dice' }, GUEST, { eventCards: [] })
      expect(state.lastRoll?.steps).toBe(1)
      expect(player(state, GUEST)).toMatchObject({ position, turtleTurns: 4 - position })
      state = act(state, { type: 'end_turn' }, GUEST)
      expect(player(state, GUEST).turtleTurns).toBe(3 - position)
      state = act(landOn(state, 20, 'player-2'), { type: 'end_turn' }, 'player-2')
      state = act(landOn(state, 20), { type: 'end_turn' })
    }
    state = act(state, { type: 'roll_dice' }, GUEST, { eventCards: [] })
    expect(state.lastRoll?.steps).toBeGreaterThan(1)
  })

  it('uses the free-rent shield once and rejects stacking', () => {
    const state = giveCard(giveCard(game(), 'free_rent'), 'free_rent')
    state.properties[1]!.ownerId = GUEST
    state.properties[3]!.ownerId = GUEST
    const action = { type: 'use_card', cardType: 'free_rent' } as const
    const shielded = act(state, action)
    expect(player(shielded)).toMatchObject({ freeRentShield: true, cards: ['free_rent'] })
    reject(shielded, HOST, action, 'invalid_target')
    const saved = walkWithCard(shielded, 1)
    expect(player(saved)).toMatchObject({ freeRentShield: false, cash: player(state).cash })
    expect(player(saved, GUEST).cash).toBe(player(state, GUEST).cash)
    const paid = walkWithCard(saved, 2)
    expect(player(paid).cash).toBe(player(state).cash - 90)
    expect(player(paid, GUEST).cash).toBe(player(state, GUEST).cash + 90)
  })

  it('shares cash only among active players and assigns the remainder in seat order', () => {
    const action = { type: 'use_card', cardType: 'equal_wealth' } as const
    reject(game(), HOST, action, 'card_not_owned')
    const state = giveCard(game(8), 'equal_wealth')
    const balances = [0, 2, 0, 10, 0, 0, 0, 0]
    state.players.forEach((seat, index) => { seat.cash = balances[index] })
    player(state, GUEST).bankrupt = true
    reject(giveCard(state, 'equal_wealth', 'player-2'), 'player-2', action, 'invalid_phase')
    const result = act(state, action)
    expect(result.players.map(({ cash }) => cash)).toEqual([2, 2, 2, 2, 1, 1, 1, 1])
    expect(player(result).cards).toEqual([])
    expect(state.players.map(({ cash }) => cash)).toEqual(balances)
  })

  it('builds one free level and rejects unavailable, mortgaged and maxed properties', () => {
    const state = giveCard(game(), 'build_upgrade')
    state.properties[1]!.ownerId = HOST
    Object.assign(state.properties[3]!, { ownerId: HOST, mortgaged: true })
    Object.assign(state.properties[6]!, { ownerId: HOST, level: 5 })
    state.properties[8]!.ownerId = GUEST
    state.properties[5]!.ownerId = HOST
    for (const targetTileId of [3, 5, 6, 8, 9, 40]) {
      reject(state, HOST, { type: 'use_card', cardType: 'build_upgrade', targetTileId }, 'invalid_property')
    }
    const result = act(state, { type: 'use_card', cardType: 'build_upgrade', targetTileId: 1 })
    expect(result.properties[1]?.level).toBe(1)
    expect(player(result)).toMatchObject({ cash: player(state).cash, cards: [] })
  })

  it('charges 15 percent rounded down to the bank and requires a live opponent', () => {
    const state = giveCard(game(3), 'tax_audit')
    player(state, GUEST).cash = 101
    player(state, 'player-2').bankrupt = true
    for (const targetPlayerId of [HOST, 'player-2', 'missing']) {
      reject(state, HOST, { type: 'use_card', cardType: 'tax_audit', targetPlayerId }, 'invalid_target')
    }
    const result = act(state, { type: 'use_card', cardType: 'tax_audit', targetPlayerId: GUEST })
    expect(player(result, GUEST).cash).toBe(86)
    expect(player(result)).toMatchObject({ cash: player(state).cash, cards: [] })
  })

  it('teleports straight to the target and resolves its landing without a start bonus', () => {
    const state = giveCard(game(), 'teleport')
    player(state).position = 39
    for (const targetTileId of [-1, 1.5, 40]) {
      reject(state, HOST, { type: 'use_card', cardType: 'teleport', targetTileId }, 'invalid_target')
    }
    const result = act(state, { type: 'use_card', cardType: 'teleport', targetTileId: 1 })
    expect(player(result)).toMatchObject({ position: 1, cash: player(state).cash, cards: [] })
    expect(result).toMatchObject({ phase: 'awaiting_buy', pendingPurchaseTileId: 1 })
  })

  it.each([10, 33])('rejects both movement cards while confined at tile %i', (position) => {
    const state = giveCard(giveCard(game(), 'remote_dice'), 'teleport')
    Object.assign(player(state), { position, jailTurns: Number(position === 10), hospitalTurns: Number(position === 33) })
    reject(state, HOST, { type: 'use_card', cardType: 'remote_dice', diceValue: 1 }, 'invalid_phase')
    reject(state, HOST, { type: 'use_card', cardType: 'teleport', targetTileId: 0 }, 'invalid_phase')
  })

  it('sells cards in the shop even outside the buyer’s turn and enforces the hand limit', () => {
    const state = game()
    expect(ITEM_CARDS).toHaveLength(8)
    const cards = ITEM_CARDS.slice(0, MAX_HAND_CARDS)
    const buy = { type: 'buy_card', cardType: cards[0].type } as const
    reject(state, GUEST, buy, 'invalid_phase')
    player(state, GUEST).position = 17
    reject(state, GUEST, { type: 'buy_card', cardType: 'unknown' as ItemCardType }, 'invalid_card')
    let stocked = state
    for (const card of cards) stocked = act(stocked, { type: 'buy_card', cardType: card.type }, GUEST)
    expect(player(stocked, GUEST).cards).toEqual(cards.map(({ type }) => type))
    expect(player(stocked, GUEST).cash).toBe(player(state, GUEST).cash - cards.reduce((total, card) => total + card.price, 0))
    expect(player(stocked)).toEqual(player(state))
    reject(stocked, GUEST, buy, 'hand_full')
    player(state, GUEST).cash = cards[0].price - 1
    reject(state, GUEST, buy, 'insufficient_cash')
  })
})

const eventCases: Record<string, {
  cashDelta?: number
  opponentDelta?: number
  position?: number
  pendingPurchase?: number
  jailTurns?: number
  hospitalTurns?: number
  card?: ItemCardType
}> = {
  chance_renovation: { card: 'build_upgrade' },
  chance_ferry: { card: 'teleport' },
  chance_parade: { position: 9, pendingPurchase: 9 },
  chance_sponsor: { cashDelta: 1350 },
  chance_festival: { cashDelta: -560, opponentDelta: 80 },
  chance_insulation: { cashDelta: -580 },
  chance_souvenir: { cashDelta: 1120, opponentDelta: -160 },
  chance_stall: { cashDelta: -750 },
  fate_audit: { card: 'tax_audit' },
  fate_shared: { card: 'equal_wealth' },
  fate_tide: { position: 16, pendingPurchase: 16 },
  fate_express: { position: 31, pendingPurchase: 31 },
  fate_exhibit: { cashDelta: 950 },
  fate_luggage: { cashDelta: -350 },
  fate_prize: { cashDelta: 420, opponentDelta: -60 },
  fate_banquet: { cashDelta: -910, opponentDelta: 130 },
  chance_night_market: { cashDelta: 800 },
  chance_sign_reprint: { cashDelta: -600 },
  chance_group_photo: { cashDelta: 840, opponentDelta: -120 },
  chance_milk_tea: { cashDelta: -700, opponentDelta: 100 },
  chance_opening_ceremony: { cashDelta: PASS_START_BONUS, position: 0 },
  chance_shop_invitation: { position: 17 },
  chance_alley_shortcut: { position: 6, pendingPurchase: 6 },
  chance_forgot_receipt: { position: 1, pendingPurchase: 1 },
  chance_fake_permit: { position: 10, jailTurns: 1 },
  chance_burst_pipe: { cashDelta: -(2 * 180 + 700) },
  chance_dice_prize: { card: 'remote_dice' },
  chance_big_coupon: { card: 'free_rent' },
  fate_live_stream: { cashDelta: 1100 },
  fate_cracked_screen: { cashDelta: -1100 },
  fate_found_change: { cashDelta: 450 },
  fate_refund_orders: { cashDelta: -550 },
  fate_birthday_money: { cashDelta: 700, opponentDelta: -100 },
  fate_split_bill: { cashDelta: -1050, opponentDelta: 150 },
  fate_free_space: { position: 20 },
  fate_wrong_way: { position: 19, pendingPurchase: 19 },
  fate_spicy_hotpot: { position: 33, hospitalTurns: 1 },
  fate_typhoon_repairs: { cashDelta: -(2 * 250 + 950) },
  fate_leftover_cone: { card: 'roadblock' },
  fate_turtle_delivery: { card: 'turtle' },
}

describe('event cards', () => {
  it('keeps both decks playable with distinct ids and titles', () => {
    for (const deck of ['chance', 'fate']) {
      expect(EVENT_CARDS.filter(card => card.deck === deck)).toHaveLength(110)
    }
    expect(new Set(EVENT_CARDS.map(card => card.id)).size).toBe(EVENT_CARDS.length)
    expect(new Set(EVENT_CARDS.map(card => card.name)).size).toBe(EVENT_CARDS.length)
    expect(EVENT_CARDS.map(card => card.id)).toEqual(expect.arrayContaining(Object.keys(eventCases)))
  })

  it.each(EVENT_CARDS)('applies $id on its matching deck tile', (card) => {
    const state = game(8, 2)
    const effect = card.effect
    const drawTile = card.deck === 'chance' ? 2 : 22
    if (effect.type === 'property_repairs' || effect.type === 'cash_per_asset') {
      Object.assign(state.properties[11]!, { ownerId: HOST, level: 2 })
      Object.assign(state.properties[13]!, { ownerId: HOST, level: 5 })
      Object.assign(state.properties[14]!, { ownerId: GUEST, level: 4 })
      Object.assign(state.properties[5]!, { ownerId: HOST, mortgaged: true })
    }
    if (effect.type === 'cash_per_card') player(state).cards = ['turtle', 'free_rent', 'roadblock']
    if (effect.type === 'cash_percent') player(state).cash = 10009
    const otherDeck = EVENT_CARDS.find(({ deck }) => deck !== card.deck)!
    const result = landOn(state, drawTile, HOST, { eventCards: [otherDeck, card] })
    const expected = eventCases[card.id] ?? {}
    if (!eventCases[card.id]) {
      switch (effect.type) {
        case 'cash': expected.cashDelta = effect.amount; break
        case 'cash_per_player':
          expected.cashDelta = 7 * effect.amount
          expected.opponentDelta = -effect.amount
          break
        case 'cash_per_asset': expected.cashDelta = 2 * effect.amount; break
        case 'cash_per_card': expected.cashDelta = 3 * effect.amount; break
        case 'cash_percent': expected.cashDelta = 100 * effect.amount; break
        case 'cash_per_pip':
          expect(result.log.some(entry => entry.message.includes('掷出 2 点'))).toBe(true)
          expected.cashDelta = 2 * effect.amount
          break
        case 'receive_item':
          expected.cashDelta = effect.bonus
          expected.card = effect.cardType
          break
        case 'move_by':
          expected.position = (drawTile + effect.steps + 40) % 40
          if (state.properties[expected.position]) expected.pendingPurchase = expected.position
          break
        default: throw Error(card.id)
      }
    }

    expect(player(result)).toMatchObject({
      cash: player(state).cash + (expected.cashDelta ?? 0),
      position: expected.position ?? drawTile,
      jailTurns: expected.jailTurns ?? 0,
      hospitalTurns: expected.hospitalTurns ?? 0,
      cards: expected.card ? [expected.card] : player(state).cards,
    })
    expect(result.phase).toBe(expected.pendingPurchase === undefined ? 'turn_end' : 'awaiting_buy')
    expect(result.pendingPurchaseTileId).toBe(expected.pendingPurchase ?? null)
    for (const opponent of result.players.slice(1)) {
      expect(opponent.cash).toBe(player(state, opponent.id).cash + (expected.opponentDelta ?? 0))
    }
    expect(result.log.some(({ message }) => message.includes(card.name))).toBe(true)
  })

  it('keeps the cash prize when the hand is full', () => {
    const state = game()
    player(state).cards = Array(MAX_HAND_CARDS).fill('turtle')
    player(state).position = 39
    const card = EVENT_CARDS.find(card => card.id === 'chance_math')!
    const result = act(state, { type: 'roll_dice' }, HOST, { eventCards: [card] })
    expect(player(result).cards).toEqual(player(state).cards)
    expect(player(result).cash).toBe(player(state).cash + PASS_START_BONUS + 260)
  })

  it('settles an unaffordable event through bankruptcy', () => {
    const state = game()
    player(state).cash = 1
    const card = EVENT_CARDS.find(card => card.id === 'fate_bees')!
    const result = landOn(state, 22, HOST, { eventCards: [card] })
    expect(player(result).bankrupt).toBe(true)
    expect(result.winnerId).toBe(GUEST)
  })

  it('skips bankrupt seats in a per-player transfer', () => {
    const state = act(game(8), { type: 'declare_bankruptcy' }, 'player-7')
    const card = EVENT_CARDS.find(({ id }) => id === 'chance_group_photo')!
    const result = landOn(state, 2, HOST, { eventCards: [card] })
    expect(player(result).cash).toBe(player(state).cash + 6 * 120)
    expect(player(result, 'player-7')).toEqual(player(state, 'player-7'))
  })

  it('draws an item event at the hand limit without adding an extra item', () => {
    const state = game()
    player(state).cards = Array.from({ length: MAX_HAND_CARDS }, () => 'roadblock')
    player(state).position = 39
    const card = EVENT_CARDS.find(({ id }) => id === 'chance_dice_prize')!
    const result = act(state, { type: 'roll_dice' }, HOST, { eventCards: [card] })
    expect(player(result).position).toBe(2)
    expect(player(result).cards).toEqual(player(state).cards)
    expect(result.log.some(({ message }) => message.includes(card.name))).toBe(true)
  })
})
