import { BOARD_SIZE } from '@monopoly/shared'

export interface Point {
  x: number
  y: number
}

export interface TileRect extends Point {
  width: number
  height: number
}

export const BOARD_WORLD_SIZE = 1000
export const CORNER_SIZE = 128
export const TOKEN_RADIUS = 7.5

const cornerStride = BOARD_SIZE / 4
const innerEnd = BOARD_WORLD_SIZE - CORNER_SIZE
const tileWidth = (innerEnd - CORNER_SIZE) / (cornerStride - 1)

const tileRects: readonly TileRect[] = Array.from({ length: BOARD_SIZE }, (_, id) => {
  const side = Math.floor(id / cornerStride)
  const step = id % cornerStride
  const width = step === 0 ? CORNER_SIZE : tileWidth
  const forward = step === 0 ? 0 : CORNER_SIZE + (step - 1) * tileWidth
  const reverse = BOARD_WORLD_SIZE - forward - width

  switch (side) {
    case 0:
      return { x: reverse, y: innerEnd, width, height: CORNER_SIZE }
    case 1:
      return { x: 0, y: reverse, width: CORNER_SIZE, height: width }
    case 2:
      return { x: forward, y: 0, width, height: CORNER_SIZE }
    default:
      return { x: innerEnd, y: forward, width: CORNER_SIZE, height: width }
  }
})

export function getTileRect(tileId: number): TileRect {
  return tileRects[tileId]
}

export function hitTestTile(worldX: number, worldY: number): number | null {
  if (!(worldX >= 0 && worldY >= 0 && worldX < BOARD_WORLD_SIZE && worldY < BOARD_WORLD_SIZE)) {
    return null
  }

  const column = gridPosition(worldX)
  const row = gridPosition(worldY)
  if (row === cornerStride) return cornerStride - column
  if (column === 0) return 2 * cornerStride - row
  if (row === 0) return 2 * cornerStride + column
  if (column === cornerStride) return 3 * cornerStride + row
  return null
}

function gridPosition(coordinate: number): number {
  if (coordinate < CORNER_SIZE) return 0
  if (coordinate >= innerEnd) return cornerStride
  return Math.min(cornerStride - 1, 1 + Math.floor((coordinate - CORNER_SIZE) / tileWidth))
}

export function getPlayerTokenPosition(
  tileId: number,
  indexInTile: number,
  totalInTile: number,
): Point {
  const rect = getTileRect(tileId)
  const columns = Math.min(totalInTile, 4)
  const row = Math.floor(indexInTile / columns)
  const rowSize = Math.min(columns, totalInTile - row * columns)
  const spacing = 19

  return {
    x: rect.x + rect.width / 2 + (indexInTile % columns - (rowSize - 1) / 2) * spacing,
    y: rect.y + rect.height - (totalInTile > 4 ? 28 - row * spacing : 18.5),
  }
}
