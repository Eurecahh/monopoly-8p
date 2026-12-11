import { expect, it } from 'vitest'
import { BOARD_SIZE, CHARACTERS, DEFAULT_TILES, MAX_HAND_CARDS, MAX_PLAYERS } from '@monopoly/shared'
import { applyAction, decideBotAction } from '../src/index.js'
import { act, lobby } from './fixtures.js'

const MAX_STEPS = 1500
const tileIds = new Set(DEFAULT_TILES.map(({ id }) => id))

it.each([0, 42, 2026])('runs an eight-seat AI game on the default board with seed %i', (seed) => {
  let state = lobby(1, seed)
  for (let seat = 1; seat < MAX_PLAYERS; seat += 1) state = act(state, { type: 'add_bot' })
  state = act(state, { type: 'set_auto_managed', autoManaged: true })
  state = act(state, { type: 'start_game' })
  expect(tileIds.size).toBe(BOARD_SIZE)
  expect(BOARD_SIZE).toBe(40)
  expect(state.players).toHaveLength(8)
  expect(state.players.every(({ autoManaged }) => autoManaged)).toBe(true)
  expect(state.players.map(({ characterId }) => characterId).sort()).toEqual(CHARACTERS.map(({ id }) => id).sort())

  const seen = new Set<string>()
  const turnActors = new Set<string>()
  let steps = 0
  for (; steps < MAX_STEPS && state.status === 'playing'; steps += 1) {
    const actor = state.phase === 'awaiting_auction' ? state.auction?.currentBidderId
      : state.phase === 'awaiting_trade' ? state.tradeOffer?.toPlayerId
        : state.currentPlayerId
    const context = `seed ${seed}, step ${steps}, turn ${state.turnNumber}, phase ${state.phase}, player ${actor}`
    if (!actor) throw new Error(`${context}: no player can act`)
    if (state.phase === 'waiting_roll') turnActors.add(actor)
    // Repeated gameplay state is a loop even if the log keeps growing.
    const { log: _log, ...gameplay } = state
    const signature = JSON.stringify(gameplay)
    if (seen.has(signature)) throw new Error(`${context}: repeated gameplay state`)
    seen.add(signature)

    const action = decideBotAction(state, actor)
    if (!action) throw new Error(`${context}: AI returned no action`)
    const result = applyAction(state, actor, action)
    if (!result.ok) throw new Error(`${context}: rejected ${JSON.stringify(action)} (${result.code})`)
    // Preserve event numbering without making every action copy the full match log.
    state = { ...result.state, log: result.state.log.slice(-1) }

    for (const seat of state.players) {
      if (!Number.isFinite(seat.cash) || seat.cash < 0) throw new Error(`${context}: ${seat.id} has cash ${seat.cash}`)
      if (!tileIds.has(seat.position)) throw new Error(`${context}: ${seat.id} is outside the board at ${seat.position}`)
      if (seat.cards.length > MAX_HAND_CARDS) throw new Error(`${context}: ${seat.id} exceeded the hand limit`)
    }
  }

  expect(turnActors.size).toBe(8)
  expect(state.turnNumber).toBeGreaterThan(8)
  if (state.status === 'finished') {
    const survivors = state.players.filter(({ bankrupt }) => !bankrupt)
    expect(survivors).toHaveLength(1)
    expect(state).toMatchObject({ phase: 'game_over', winnerId: survivors[0].id, currentPlayerId: null })
  } else {
    expect(steps).toBe(MAX_STEPS)
    expect(state.players.filter(({ bankrupt }) => !bankrupt).length).toBeGreaterThan(1)
  }
}, 20000)
