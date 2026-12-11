import { describe, expect, it } from 'vitest'
import { applyAction, decideBotAction } from '../src/index.js'
import type { EngineState } from '../src/index.js'
import { GUEST, HOST, act, game, giveCard, landOn, lobby, player, walkWithCard } from './fixtures.js'

function decision(state: EngineState, actor = HOST) {
  const action = decideBotAction(state, actor)
  if (!action) throw new Error(`No AI action for ${actor} in ${state.phase}`)
  expect(applyAction(state, actor, action)).toMatchObject({ ok: true })
  return action
}

describe('AI decisions', () => {
  it('only acts for a live, eligible seat and defaults to rolling', () => {
    expect(decideBotAction(lobby(), HOST)).toBeNull()
    const state = act(game(3), { type: 'declare_bankruptcy' }, 'player-2')
    expect(decideBotAction(state, GUEST)).toBeNull()
    expect(decideBotAction(state, 'player-2')).toBeNull()
    expect(decideBotAction(state, 'unknown')).toBeNull()
    expect(decision(state)).toEqual({ type: 'roll_dice' })
  })

  it('buys when the reserve is intact and skips when cash is too low', () => {
    const state = walkWithCard(game(), 1)
    expect(decision(state)).toEqual({ type: 'buy_property' })
    player(state).cash = 600
    expect(decision(state)).toEqual({ type: 'skip_property' })
  })

  it('bids only when eligible and passes when cash is below the reserve', () => {
    const state = act(walkWithCard(game(8), 1), { type: 'skip_property' })
    expect(decideBotAction(state, HOST)).toBeNull()
    expect(decision(state, GUEST)).toEqual({ type: 'auction_bid', amount: 48 })
    player(state, GUEST).cash = 100
    expect(decision(state, GUEST)).toEqual({ type: 'auction_pass' })
  })

  it.each([[200, 100, true], [100, 200, false]])('rates a trade offering %i cash for %i as %s', (offered, requested, accept) => {
    const state = act(game(), {
      type: 'offer_trade', toPlayerId: GUEST,
      offered: { cash: offered, tileIds: [] }, requested: { cash: requested, tileIds: [] },
    })
    expect(decideBotAction(state, HOST)).toBeNull()
    expect(decision(state, GUEST)).toEqual({ type: 'respond_trade', offerId: state.tradeOffer!.id, accept })
  })

  it('upgrades the property it just landed on and stops after one build per arrival', () => {
    let state = game()
    state.properties[1]!.ownerId = HOST
    state = walkWithCard(state, 1)
    expect(state).toMatchObject({ phase: 'turn_end', pendingUpgradeTileId: 1 })
    expect(decision(state)).toEqual({ type: 'upgrade_property', tileId: 1 })
    state = act(state, { type: 'upgrade_property', tileId: 1 })
    expect(state.properties[1]?.level).toBe(1)
    expect(decision(state)).toEqual({ type: 'end_turn' })
  })

  it('does not upgrade a remote property and respects the cash reserve', () => {
    const remote = landOn(game(), 20)
    remote.properties[3]!.ownerId = HOST
    expect(remote.pendingUpgradeTileId).toBeNull()
    expect(decision(remote)).toEqual({ type: 'end_turn' })

    const state = structuredClone(remote)
    state.properties[1]!.ownerId = HOST
    state.pendingUpgradeTileId = 1
    player(state).position = 1
    player(state).cash = 500 + Math.max(100, state.settings.startingCash * 0.15) - 1
    expect(decision(state)).toEqual({ type: 'end_turn' })
  })

  it('targets the richest opponent with tax audit or turtle', () => {
    const state = game(3)
    player(state, 'player-2').cash += 500
    for (const cardType of ['tax_audit', 'turtle'] as const) {
      expect(decision(giveCard(state, cardType))).toEqual({ type: 'use_card', cardType, targetPlayerId: 'player-2' })
    }
  })

  it('uses equal wealth when cash is low and a building card when a free upgrade is available', () => {
    const state = game()
    player(state).cash = 0
    state.properties[1]!.ownerId = HOST
    expect(decision(giveCard(state, 'equal_wealth'))).toEqual({ type: 'use_card', cardType: 'equal_wealth' })
    expect(decision(giveCard(state, 'build_upgrade'))).toEqual({ type: 'use_card', cardType: 'build_upgrade', targetTileId: 1 })
  })

  it('uses a roadblock to trap the next seat on a tax tile and shields against costly rent', () => {
    const state = game()
    player(state, GUEST).position = 3
    Object.assign(state.properties[1]!, { ownerId: GUEST, level: 5 })
    expect(decision(giveCard(state, 'roadblock'))).toEqual({ type: 'use_card', cardType: 'roadblock', targetTileId: 4 })
    expect(decision(giveCard(state, 'free_rent'))).toEqual({ type: 'use_card', cardType: 'free_rent' })
  })

  it('chooses remote dice to complete a color set and switches to teleport when the path is blocked', () => {
    let state = giveCard(giveCard(game(), 'remote_dice'), 'teleport')
    state.properties[1]!.ownerId = HOST
    expect(decision(state)).toEqual({ type: 'use_card', cardType: 'remote_dice', diceValue: 3 })
    state = act(giveCard(state, 'roadblock'), { type: 'use_card', cardType: 'roadblock', targetTileId: 2 })
    expect(decision(state)).toEqual({ type: 'use_card', cardType: 'teleport', targetTileId: 3 })
  })
})
