import { describe, expect, it } from 'vitest'
import { CHARACTERS, DEFAULT_ROOM_SETTINGS, DEFAULT_TILES, MAX_PLAYERS } from '@monopoly/shared'
import { addPlayer, createGameState, removePlayer } from '../src/index.js'
import { GUEST, HOST, accepted, act, lobby, player, reject } from './fixtures.js'

describe('lobby', () => {
  it('creates a room and admits exactly eight seats without mutating the previous room', () => {
    const empty = lobby(1, 42)
    expect(empty).toMatchObject({
      roomId: 'room', roomName: 'Test Room', hostId: HOST, status: 'lobby', seed: 42, rngState: 42,
      settings: DEFAULT_ROOM_SETTINGS, turnNumber: 0, phase: null, currentPlayerId: null, properties: {},
    })
    expect(empty.players).toMatchObject([
      { id: HOST, seatIndex: 0, characterId: null, position: 0, ready: false, cash: DEFAULT_ROOM_SETTINGS.startingCash },
    ])
    const snapshot = structuredClone(empty)
    const joined = accepted(addPlayer(empty, GUEST, 'Guest'))
    expect(empty).toEqual(snapshot)
    expect(joined.players[0]).not.toBe(empty.players[0])
    expect(addPlayer(joined, GUEST, 'Duplicate')).toMatchObject({ ok: false, code: 'duplicate_player' })

    const full = lobby(MAX_PLAYERS)
    expect(full.players.map(({ seatIndex }) => seatIndex)).toEqual([0, 1, 2, 3, 4, 5, 6, 7])
    const fullSnapshot = structuredClone(full)
    expect(addPlayer(full, 'player-8', 'Ninth')).toMatchObject({ ok: false, code: 'room_full' })
    reject(full, HOST, { type: 'add_bot' }, 'room_full')
    expect(full).toEqual(fullSnapshot)
  })

  it('reserves characters across humans and bots and frees them when the host removes a bot', () => {
    const [first, second] = CHARACTERS
    const initial = lobby(2)
    let state = act(initial, { type: 'select_character', characterId: first.id })
    expect(player(state)).toMatchObject({ characterId: first.id, color: first.color })
    expect(player(initial).characterId).toBeNull()
    reject(state, GUEST, { type: 'select_character', characterId: first.id }, 'invalid_character')
    reject(state, GUEST, { type: 'select_character', characterId: 'unknown' }, 'invalid_character')
    reject(state, HOST, { type: 'add_bot', characterId: first.id }, 'invalid_character')
    reject(state, GUEST, { type: 'add_bot' }, 'host_only')
    state = act(state, { type: 'add_bot', characterId: second.id })
    expect(player(state, 'bot-1')).toMatchObject({
      isBot: true, autoManaged: true, ready: true, characterId: second.id, color: second.color, seatIndex: 2,
    })
    reject(state, GUEST, { type: 'select_character', characterId: second.id }, 'invalid_character')
    reject(state, GUEST, { type: 'remove_bot', playerId: 'bot-1' }, 'host_only')
    reject(state, HOST, { type: 'remove_bot', playerId: GUEST }, 'player_not_found')
    const reduced = act(state, { type: 'remove_bot', playerId: 'bot-1' })
    expect(state.players).toHaveLength(3)
    expect(reduced.players.map(({ id }) => id)).toEqual([HOST, GUEST])
    expect(player(act(reduced, { type: 'select_character', characterId: second.id }, GUEST), GUEST).characterId).toBe(second.id)
    expect(player(act(reduced, { type: 'add_bot' }), 'bot-1').seatIndex).toBe(2)
  })

  it('enforces minimum attendance, readiness and host permissions before starting', () => {
    reject(lobby(), HOST, { type: 'start_game' }, 'invalid_player_count')
    const state = lobby(MAX_PLAYERS)
    reject(state, GUEST, { type: 'start_game' }, 'host_only')
    reject(state, GUEST, { type: 'update_settings', settings: { startingCash: 3000 } }, 'host_only')
    reject(state, HOST, { type: 'update_settings', settings: { maxPlayers: 7 } }, 'invalid_settings')
    let ready = state
    for (const guest of state.players.slice(1, -1)) ready = act(ready, { type: 'set_ready', ready: true }, guest.id)
    reject(ready, HOST, { type: 'start_game' }, 'players_not_ready')
    expect(state.players.every((candidate) => !candidate.ready)).toBe(true)
  })

  it('starts eight players with distinct characters and every purchasable tile initialized', () => {
    let state = lobby(MAX_PLAYERS)
    const chosen = CHARACTERS[0]
    state = act(state, { type: 'select_character', characterId: chosen.id }, 'player-7')
    state = act(state, { type: 'update_settings', settings: { startingCash: 3000 } })
    for (const guest of state.players.slice(1)) state = act(state, { type: 'set_ready', ready: true }, guest.id)
    const before = structuredClone(state)

    const started = act(state, { type: 'start_game' })
    expect(started).toMatchObject({ status: 'playing', phase: 'waiting_roll', turnNumber: 1, currentPlayerId: HOST })
    expect(started.players.map(({ characterId }) => characterId).sort()).toEqual(CHARACTERS.map(({ id }) => id).sort())
    expect(player(started, 'player-7')).toMatchObject({ characterId: chosen.id, color: chosen.color })
    for (const seat of started.players) {
      expect(seat).toMatchObject({
        position: 0, cash: 3000, bankrupt: false, jailTurns: 0, hospitalTurns: 0, turtleTurns: 0,
        freeRentShield: false, cards: [], consecutiveDoubles: 0,
      })
      expect(seat.color).toBe(CHARACTERS.find(({ id }) => id === seat.characterId)?.color)
    }
    expect(started.properties).toEqual(Object.fromEntries(DEFAULT_TILES.filter((tile) => 'price' in tile).map(({ id }) => [
      id, { tileId: id, ownerId: null, level: 0, mortgaged: false, hasRoadblock: false },
    ])))
    expect(state).toEqual(before)
    expect(addPlayer(started, 'late', 'Late')).toMatchObject({ ok: false, code: 'invalid_phase' })
    reject(started, GUEST, { type: 'set_ready', ready: false }, 'invalid_phase')
  })

  it('hands the room to the next human and reuses seats vacated before start', () => {
    let state = act(lobby(), { type: 'add_bot' })
    state = accepted(addPlayer(state, GUEST, 'Guest'))
    state = accepted(removePlayer(state, HOST))
    expect(state.hostId).toBe(GUEST)
    state = accepted(addPlayer(state, 'new-player', 'New Player'))
    expect(player(state, 'new-player').seatIndex).toBe(0)
  })

  it('rejects invalid initial settings and noninteger seeds', () => {
    const options = { roomId: 'room', roomName: 'Test Room', hostId: HOST, hostName: 'Host' }
    expect(() => createGameState({ ...options, settings: { maxPlayers: 9 } })).toThrow(RangeError)
    expect(() => createGameState({ ...options, seed: 0.5 })).toThrow(RangeError)
  })
})
