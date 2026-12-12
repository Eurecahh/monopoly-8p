import { expect, it } from 'vitest'
import { MAPS } from '@monopoly/shared'
import { addBot, createGameState, startGame } from '../src/index.js'

it('builds 100 distinct layouts with paired portals and matching property ownership slots', () => {
  const options = { roomId: 'test', roomName: 'test', hostId: 'host', hostName: 'test' }
  const layouts = new Set<string>()
  for (const { id, tiles } of MAPS) {
    expect(tiles.map(tile => tile.id)).toEqual(Array.from({ length: 40 }, (_, i) => i))
    layouts.add(tiles.map(tile => tile.type).join())
    expect(tiles[17].type).toBe('card_shop')
    for (const tile of tiles) {
      if (tile.type === 'portal') expect(tiles[tile.destinationTileId]).toMatchObject({ type: 'portal', destinationTileId: tile.id })
    }
    const room = addBot(createGameState({ ...options, settings: { mapId: id } }), 'host')
    if (!room.ok) throw Error(room.message)
    const game = startGame(room.state, 'host')
    if (!game.ok) throw Error(game.message)
    expect(Object.keys(game.state.properties).map(Number)).toEqual(tiles.filter(tile => 'price' in tile).map(tile => tile.id))
  }
  expect(layouts.size).toBe(100)
  expect(() => createGameState({ ...options, settings: { mapId: 100 } })).toThrow(RangeError)
})
