import { describe, expect, it } from 'vitest'
import { DEFAULT_TILES, JAIL_BAIL, PASS_START_BONUS } from '@monopoly/shared'
import { calculateRent } from '../src/economy.js'
import { applyAction } from '../src/index.js'
import { GUEST, HOST, act, game, landOn, player, reject, walkWithCard } from './fixtures.js'

describe('movement and turn rules', () => {
  it('replays the same roll and emitted events from the same seed without mutating input', () => {
    const state = game(2, 0)
    const before = structuredClone(state)
    reject(state, GUEST, { type: 'roll_dice' }, 'invalid_phase')
    const roll = applyAction(state, HOST, { type: 'roll_dice' })
    expect(roll).toEqual(applyAction(game(2, 0), HOST, { type: 'roll_dice' }))
    expect(roll).toMatchObject({
      ok: true,
      state: { lastRoll: { dice: [2, 1], steps: 3 }, phase: 'awaiting_buy', pendingPurchaseTileId: 3 },
    })
    if (!roll.ok) throw new Error(roll.message)
    expect(roll.events).toHaveLength(2)
    expect(roll.events).toEqual(roll.state.log.slice(before.log.length))
    expect(state).toEqual(before)
  })

  it('adds the start bonus on forward wraparound and buys the landed property', () => {
    const state = game()
    player(state).position = 39
    const cash = player(state).cash
    const landing = walkWithCard(state, 2)
    expect(player(landing)).toMatchObject({ position: 1, cash: cash + PASS_START_BONUS })
    expect(landing).toMatchObject({ phase: 'awaiting_buy', pendingPurchaseTileId: 1 })
    reject(landing, GUEST, { type: 'buy_property' }, 'invalid_phase')
    const bought = act(landing, { type: 'buy_property' })
    expect(bought).toMatchObject({ phase: 'turn_end', pendingPurchaseTileId: null })
    expect(bought.properties[1]).toMatchObject({ ownerId: HOST, level: 0, mortgaged: false })
    expect(player(bought).cash).toBe(cash + PASS_START_BONUS - 600)
    expect(landing.properties[1]?.ownerId).toBeNull()
  })

  it('refuses a purchase when the price exceeds available cash', () => {
    const state = walkWithCard(game(), 1)
    player(state).cash = 599
    reject(state, HOST, { type: 'buy_property' }, 'insufficient_cash')
  })

  it.each([[4, 1500], [38, 1000]])('charges tile %i tax of %i to the bank', (tile, tax) => {
    const state = game(8)
    const result = landOn(state, tile)
    expect(player(result).cash).toBe(player(state).cash - tax)
    expect(result.players.slice(1)).toEqual(state.players.slice(1))
    expect(result.phase).toBe('turn_end')
  })

  it('sends a player to jail on the third consecutive doubles before moving', () => {
    let state = game(2, 544)
    state.properties[6]!.ownerId = HOST
    state.properties[16]!.ownerId = HOST
    for (const [die, position, streak] of [[3, 6, 1], [5, 16, 2]]) {
      state = act(state, { type: 'roll_dice' })
      expect(state).toMatchObject({ lastRoll: { dice: [die, die] }, extraRoll: true })
      expect(player(state)).toMatchObject({ position, consecutiveDoubles: streak })
      state = act(state, { type: 'end_turn' })
      expect(state).toMatchObject({ currentPlayerId: HOST, turnNumber: 1, phase: 'waiting_roll', lastRoll: null })
    }
    state = act(state, { type: 'roll_dice' })
    expect(state).toMatchObject({ lastRoll: { dice: [4, 4], steps: 0 }, extraRoll: false, phase: 'turn_end' })
    expect(player(state)).toMatchObject({ position: 10, jailTurns: 1, consecutiveDoubles: 0 })
    expect(act(state, { type: 'end_turn' }).currentPlayerId).toBe(GUEST)
  })

  it('stays in jail for two failed rolls and pays bail on the third', () => {
    let state = landOn(game(2, 0), 30)
    const cash = player(state).cash
    expect(player(state)).toMatchObject({ position: 10, jailTurns: 1 })
    for (const [waits, opponentDestination] of [[2, 10], [3, 20]]) {
      state = act(state, { type: 'end_turn' })
      state = landOn(state, opponentDestination, GUEST)
      state = act(state, { type: 'end_turn' }, GUEST)
      state = act(state, { type: 'roll_dice' })
      expect(state.lastRoll).toEqual({ dice: [2, 1], steps: 0 })
      expect(player(state)).toMatchObject({ position: 10, jailTurns: waits, cash })
    }
    state = act(state, { type: 'end_turn' })
    state = landOn(state, 10, GUEST)
    state = act(state, { type: 'end_turn' }, GUEST)
    state = act(state, { type: 'roll_dice' })
    expect(state.lastRoll).toEqual({ dice: [3, 4], steps: 7 })
    expect(player(state)).toMatchObject({ position: 17, jailTurns: 0, cash: cash - JAIL_BAIL })
  })

  it('leaves jail by rolling doubles without bail or an extra roll', () => {
    const state = game(2, 7)
    Object.assign(player(state), { position: 10, jailTurns: 1 })
    const next = act(state, { type: 'roll_dice' })
    expect(next).toMatchObject({ lastRoll: { dice: [1, 1], steps: 2 }, extraRoll: false, phase: 'awaiting_buy' })
    expect(player(next)).toMatchObject({ position: 12, jailTurns: 0, cash: player(state).cash })
  })

  it('skips one hospital roll without drawing dice and resumes on the following turn', () => {
    let state = landOn(game(), 33)
    expect(player(state)).toMatchObject({ position: 33, hospitalTurns: 1 })
    state = act(state, { type: 'end_turn' })
    state = landOn(state, 20, GUEST)
    state = act(state, { type: 'end_turn' }, GUEST)
    const rested = act(state, { type: 'roll_dice' })
    expect(rested).toMatchObject({ phase: 'turn_end', lastRoll: null, rngState: state.rngState, extraRoll: false })
    expect(player(rested)).toMatchObject({ position: 33, hospitalTurns: 0 })
    state = act(rested, { type: 'end_turn' })
    state = landOn(state, 20, GUEST)
    state = act(state, { type: 'end_turn' }, GUEST)
    const resumed = act(state, { type: 'roll_dice' })
    expect(resumed.lastRoll).toEqual({ dice: [2, 1], steps: 3 })
    expect(player(resumed).position).toBe(7)
  })

  it.each([[7, 36], [36, 7]])('uses portal %i once and stops at portal %i', (entry, exit) => {
    const state = game()
    player(state).position = entry - 1
    const next = walkWithCard(state, 1)
    expect(player(next)).toMatchObject({ position: exit, cash: player(state).cash })
    expect(next.phase).toBe('turn_end')
  })

  it.each([[1, 4], [20, 23]])('stops at a roadblock on tile %i and clears it before the next walk', (targetTileId, laterTileId) => {
    const state = game()
    player(state).position = targetTileId - 1
    player(state).cards.push('roadblock')
    const blocked = act(state, { type: 'use_card', cardType: 'roadblock', targetTileId })
    const stopped = walkWithCard(blocked, 4)
    expect(player(stopped).position).toBe(targetTileId)
    if (targetTileId === 1) expect(stopped.properties[1]).toMatchObject({ ownerId: null, hasRoadblock: false })
    else expect(stopped.properties[targetTileId]).toBeUndefined()
    const rerouted = stopped.phase === 'awaiting_buy' ? act(stopped, { type: 'buy_property' }) : stopped
    const next = walkWithCard(rerouted, 3)
    expect(player(next).position).toBe(laterTileId)
    expect(blocked.properties[targetTileId]?.hasRoadblock).toBe(true)
  })
})

describe('protocol actions', () => {
  it('rejects room-level messages sent to the game engine', () => {
    const state = game()
    reject(state, HOST, { type: 'leave_room' }, 'invalid_action')
    reject(state, GUEST, { type: 'leave_room' }, 'invalid_action')
  })
})

describe('property and rent', () => {
  it('builds one level on returning to an owned property without owning the color set', () => {
    const state = game()
    state.properties[1]!.ownerId = HOST
    const arrived = walkWithCard(state, 1)
    expect(player(arrived).position).toBe(1)
    expect(arrived).toMatchObject({ phase: 'turn_end', pendingUpgradeTileId: 1 })
    const cash = player(arrived).cash
    const upgraded = act(arrived, { type: 'upgrade_property', tileId: 1 })
    expect(upgraded.properties[1]?.level).toBe(1)
    expect(player(upgraded).cash).toBe(cash - 500)
    expect(upgraded.pendingUpgradeTileId).toBeNull()
    // The upgrade clears the pending tile, so a second build waits for the next arrival.
    reject(upgraded, HOST, { type: 'upgrade_property', tileId: 1 }, 'invalid_property')
    reject(upgraded, HOST, { type: 'mortgage_property', tileId: 1 }, 'invalid_property')
  })

  it('does not allow building on a property bought during the current turn', () => {
    const state = game()
    const landed = walkWithCard(state, 1)
    expect(landed).toMatchObject({ phase: 'awaiting_buy', pendingPurchaseTileId: 1 })
    const bought = act(landed, { type: 'buy_property' })
    expect(bought).toMatchObject({ phase: 'turn_end', pendingPurchaseTileId: null, pendingUpgradeTileId: null })
    expect(bought.properties[1]?.ownerId).toBe(HOST)
    reject(bought, HOST, { type: 'upgrade_property', tileId: 1 }, 'invalid_property')
  })

  it('requires the player to stand on the pending property to upgrade it', () => {
    const state = landOn(game(), 20)
    state.properties[1]!.ownerId = HOST
    state.pendingUpgradeTileId = 1
    reject(state, HOST, { type: 'upgrade_property', tileId: 1 }, 'invalid_property')
  })

  it('skips the pending upgrade when arriving at a mortgaged or maxed-out property', () => {
    const mortgaged = game()
    Object.assign(mortgaged.properties[1]!, { ownerId: HOST, mortgaged: true })
    const landedMortgaged = walkWithCard(mortgaged, 1)
    expect(landedMortgaged.pendingUpgradeTileId).toBeNull()
    reject(landedMortgaged, HOST, { type: 'upgrade_property', tileId: 1 }, 'invalid_property')

    const maxed = game()
    Object.assign(maxed.properties[1]!, { ownerId: HOST, level: 5 })
    const landedMaxed = walkWithCard(maxed, 1)
    expect(landedMaxed.pendingUpgradeTileId).toBeNull()
    reject(landedMaxed, HOST, { type: 'upgrade_property', tileId: 1 }, 'invalid_property')
  })

  it('applies the full set multiplier to every building level', () => {
    const state = game()
    state.properties[1]!.ownerId = HOST
    state.properties[3]!.ownerId = HOST
    const tile = DEFAULT_TILES.find((candidate) => candidate.id === 1)
    if (!tile || tile.type !== 'property') throw new Error('tile 1 should be a property')
    for (const level of [0, 1, 3, 5] as const) {
      expect(calculateRent(state, tile, DEFAULT_TILES, 0, level)).toBe(Math.round(tile.rents[level] * 1.5))
    }
  })

  it.each([
    [false, 0, 50], [true, 0, 75], [true, 1, 300], [true, 2, 675],
    [true, 3, 1275], [true, 4, 1950], [true, 5, 2850],
  ] as const)('charges the right rent with full set %s at level %i (%i)', (fullGroup, level, rent) => {
    const state = game()
    Object.assign(state.properties[1]!, { ownerId: GUEST, level })
    if (fullGroup) state.properties[3]!.ownerId = GUEST
    const next = walkWithCard(state, 1)
    expect(player(next).cash).toBe(player(state).cash - rent)
    expect(player(next, GUEST).cash).toBe(player(state, GUEST).cash + rent)
    expect(next.phase).toBe('turn_end')
  })

  it('mortgages a vacant property, waives rent on it and charges the redemption premium', () => {
    let state = act(landOn(game(), 1), { type: 'buy_property' })
    const cash = player(state).cash
    state = act(state, { type: 'mortgage_property', tileId: 1 })
    expect(state.properties[1]?.mortgaged).toBe(true)
    expect(player(state).cash).toBe(cash + 300)
    reject(state, HOST, { type: 'mortgage_property', tileId: 1 }, 'invalid_property')
    state = act(state, { type: 'end_turn' })
    const guestCash = player(state, GUEST).cash
    state = walkWithCard(state, 1, GUEST)
    expect(player(state, GUEST).cash).toBe(guestCash)
    expect(player(state).cash).toBe(cash + 300)
    state = act(state, { type: 'end_turn' }, GUEST)
    state = act(state, { type: 'redeem_property', tileId: 1 })
    expect(state.properties[1]?.mortgaged).toBe(false)
    expect(player(state).cash).toBe(cash + 300 - 330)
    reject(state, HOST, { type: 'redeem_property', tileId: 1 }, 'invalid_property')
  })

  it.each([[1, 250], [2, 500], [3, 1000], [4, 2000]])('charges rent for %i railroads (%i)', (count, rent) => {
    const state = game()
    for (const id of [5, 15, 25, 35].slice(0, count)) state.properties[id]!.ownerId = GUEST
    const landed = walkWithCard(state, 5)
    expect(player(landed).cash).toBe(player(state).cash - rent)
    expect(player(landed, GUEST).cash).toBe(player(state, GUEST).cash + rent)
  })

  it.each([[false, 40], [true, 100]])('applies the utility multiplier with both utilities owned (%s)', (both, multiplier) => {
    const state = game(2, 0)
    player(state).position = 9
    state.properties[12]!.ownerId = GUEST
    if (both) state.properties[28]!.ownerId = GUEST
    const landed = act(state, { type: 'roll_dice' })
    expect(landed.lastRoll).toEqual({ dice: [2, 1], steps: 3 })
    expect(player(landed).position).toBe(12)
    expect(player(landed).cash).toBe(player(state).cash - 3 * multiplier)
    expect(player(landed, GUEST).cash).toBe(player(state, GUEST).cash + 3 * multiplier)
  })
})
