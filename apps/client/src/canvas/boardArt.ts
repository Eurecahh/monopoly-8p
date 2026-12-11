import { BOARD_SIZE, type ColorGroup, type GameState, type TileDef } from '@monopoly/shared'
import { BOARD_WORLD_SIZE, CORNER_SIZE, getTileRect, type TileRect } from './layout'

export const BOARD_FONT = '"PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif'
export const TOKEN_FONT = '"Segoe UI Emoji", "Apple Color Emoji", ' + BOARD_FONT

const GROUP_COLORS: Record<ColorGroup, string> = {
  brown: '#995e44',
  lightblue: '#55a5be',
  pink: '#bd6190',
  orange: '#cb7a37',
  red: '#b84e56',
  yellow: '#edc96d',
  green: '#3d8667',
  darkblue: '#415f9d',
  railroad: '#4d6064',
  utility: '#7465a0',
}

type SpecialType = Exclude<TileDef['type'], 'property' | 'railroad' | 'utility'>

const SPECIAL_COLORS: Record<SpecialType, readonly [paper: string, ink: string]> = {
  start: ['#f8e3d5', '#a0413e'],
  tax: ['#e8e8ed', '#4d5b76'],
  chance: ['#f9e6c9', '#a56427'],
  fate: ['#ede3f2', '#735285'],
  card_shop: ['#f5e2ce', '#965035'],
  jail: ['#efe1d5', '#864f3e'],
  hospital: ['#f4e2e6', '#a74055'],
  free_parking: ['#e0ecd8', '#486b4f'],
  go_to_jail: ['#f0d8d6', '#854551'],
  portal: ['#dce9ee', '#346b87'],
}

const priceFormat = new Intl.NumberFormat('zh-CN')

export function roundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void {
  ctx.beginPath()
  ctx.roundRect(x, y, width, height, radius)
}

function line(ctx: CanvasRenderingContext2D, coordinates: readonly number[]): void {
  ctx.beginPath()
  ctx.moveTo(coordinates[0], coordinates[1])
  for (let index = 2; index < coordinates.length; index += 2) {
    ctx.lineTo(coordinates[index], coordinates[index + 1])
  }
  ctx.stroke()
}

function icon(ctx: CanvasRenderingContext2D, type: SpecialType, x: number, y: number, size: number, color: string): void {
  ctx.save()
  ctx.translate(x - size / 2, y - size / 2)
  ctx.scale(size / 24, size / 24)
  ctx.lineWidth = 1.7
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.strokeStyle = color
  ctx.fillStyle = color

  switch (type) {
    case 'start':
      line(ctx, [21, 12, 4, 12, 10, 6])
      line(ctx, [10, 18, 4, 12])
      line(ctx, [17, 6, 21, 6])
      line(ctx, [17, 18, 21, 18])
      break
    case 'jail':
      roundedRect(ctx, 4, 4, 16, 16, 2)
      ctx.stroke()
      line(ctx, [9, 4, 9, 20])
      line(ctx, [15, 4, 15, 20])
      break
    case 'go_to_jail':
      ctx.beginPath()
      ctx.arc(12, 11, 7, Math.PI, 2 * Math.PI)
      ctx.stroke()
      roundedRect(ctx, 3, 11, 18, 10, 2)
      ctx.stroke()
      line(ctx, [12, 15, 12, 17])
      break
    case 'hospital':
      ctx.beginPath()
      ctx.moveTo(9, 3)
      ctx.lineTo(15, 3)
      ctx.lineTo(15, 9)
      ctx.lineTo(21, 9)
      ctx.lineTo(21, 15)
      ctx.lineTo(15, 15)
      ctx.lineTo(15, 21)
      ctx.lineTo(9, 21)
      ctx.lineTo(9, 15)
      ctx.lineTo(3, 15)
      ctx.lineTo(3, 9)
      ctx.lineTo(9, 9)
      ctx.closePath()
      ctx.fill()
      break
    case 'card_shop':
      roundedRect(ctx, 5, 8, 14, 13, 2)
      ctx.stroke()
      ctx.beginPath()
      ctx.arc(12, 8, 4, Math.PI, 2 * Math.PI)
      ctx.stroke()
      break
    case 'portal':
      ctx.beginPath()
      ctx.ellipse(12, 12, 7, 10, Math.PI / 5, 0, 2 * Math.PI)
      ctx.stroke()
      ctx.beginPath()
      ctx.ellipse(12, 12, 3.5, 6, Math.PI / 5, 0, 2 * Math.PI)
      ctx.stroke()
      break
    case 'chance':
      roundedRect(ctx, 5, 3, 14, 18, 2)
      ctx.stroke()
      ctx.beginPath()
      ctx.moveTo(10, 8)
      ctx.bezierCurveTo(12, 5, 17, 9, 13, 11)
      ctx.quadraticCurveTo(12, 12, 12, 13)
      ctx.stroke()
      line(ctx, [12, 17, 12.1, 17])
      break
    case 'fate':
      line(ctx, [12, 2, 15, 9, 22, 12, 15, 15, 12, 22, 9, 15, 2, 12, 9, 9, 12, 2])
      break
    case 'tax':
      line(ctx, [5, 21, 5, 4, 19, 4, 19, 21, 15.5, 18.5, 12, 21, 8.5, 18.5, 5, 21])
      line(ctx, [9, 9, 15, 9])
      line(ctx, [9, 13, 15, 13])
      break
    case 'free_parking':
      roundedRect(ctx, 3, 3, 18, 18, 3)
      ctx.stroke()
      ctx.beginPath()
      ctx.moveTo(10, 17)
      ctx.lineTo(10, 7)
      ctx.lineTo(13, 7)
      ctx.arc(13, 9.5, 2.5, -Math.PI / 2, Math.PI / 2)
      ctx.lineTo(10, 12)
      ctx.stroke()
      break
  }
  ctx.restore()
}

function drawHouse(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  ctx.fillStyle = '#448666'
  ctx.fillRect(x + 1, y + 4, 7, 6)
  ctx.fillStyle = '#25573e'
  ctx.fillRect(x + 6, y + 5, 2, 5)
  ctx.fillStyle = '#205740'
  ctx.beginPath()
  ctx.moveTo(x, y + 5)
  ctx.lineTo(x + 4.5, y)
  ctx.lineTo(x + 9, y + 5)
  ctx.closePath()
  ctx.fill()
  ctx.fillStyle = '#e8dba8'
  ctx.fillRect(x + 3, y + 6, 2, 4)
}

function drawHotel(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  ctx.fillStyle = '#b37a2d'
  ctx.fillRect(x + 1, y + 5, 17, 7)
  ctx.fillStyle = '#dcaa40'
  ctx.fillRect(x + 5, y + 2, 9, 10)
  ctx.fillStyle = '#705027'
  ctx.fillRect(x + 8, y + 7, 3, 5)
  ctx.fillStyle = '#ffe7a2'
  ctx.fillRect(x + 3, y + 7, 2, 2)
  ctx.fillRect(x + 14, y + 7, 2, 2)
  ctx.beginPath()
  ctx.moveTo(x + 6, y + 3)
  ctx.lineTo(x + 9.5, y - 2)
  ctx.lineTo(x + 13, y + 3)
  ctx.fill()
}

function drawRoadblock(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  ctx.save()
  ctx.translate(x, y)
  ctx.strokeStyle = '#872d2e'
  ctx.lineWidth = 1.6
  line(ctx, [-6, 2, -7, 6])
  line(ctx, [6, 2, 7, 6])
  roundedRect(ctx, -10, -4, 20, 8, 2)
  ctx.fillStyle = '#cb4044'
  ctx.fill()
  ctx.clip()
  ctx.strokeStyle = '#fff5df'
  ctx.lineWidth = 2.6
  for (let offset = -10; offset < 14; offset += 6) {
    line(ctx, [offset - 3, -5, offset + 3, 5])
  }
  ctx.restore()
}

function drawMortgage(ctx: CanvasRenderingContext2D, rect: TileRect): void {
  const { x, y, width, height } = rect
  ctx.save()
  roundedRect(ctx, x + 2, y + 2, width - 4, height - 4, 5)
  ctx.clip()
  ctx.fillStyle = '#f7e9da44'
  ctx.fillRect(x, y, width, height)
  ctx.strokeStyle = '#6e4c472b'
  ctx.lineWidth = 2
  for (let offset = -height; offset < width; offset += 9) {
    line(ctx, [x + offset, y + height, x + offset + height, y])
  }
  ctx.restore()

  roundedRect(ctx, x + (width - 31) / 2, y + 5, 31, 13, 4)
  ctx.fillStyle = '#6f4042'
  ctx.fill()
  ctx.fillStyle = '#fff5e6'
  ctx.font = `700 9px ${BOARD_FONT}`
  ctx.textAlign = 'center'
  ctx.fillText('抵押', x + width / 2, y + 11.5)
}

function drawField(ctx: CanvasRenderingContext2D): void {
  const center = BOARD_WORLD_SIZE / 2
  const field = ctx.createRadialGradient(center, 440, 60, center, 480, 500)
  field.addColorStop(0, '#244f42')
  field.addColorStop(0.72, '#173d34')
  field.addColorStop(1, '#102f2a')
  ctx.fillStyle = field
  ctx.fillRect(0, 0, BOARD_WORLD_SIZE, BOARD_WORLD_SIZE)

  ctx.save()
  const fieldSize = BOARD_WORLD_SIZE - CORNER_SIZE * 2
  const fieldEnd = BOARD_WORLD_SIZE - CORNER_SIZE
  roundedRect(ctx, CORNER_SIZE, CORNER_SIZE, fieldSize, fieldSize, 8)
  ctx.clip()
  ctx.strokeStyle = '#d8b8780d'
  ctx.lineWidth = 1
  for (let offset = -fieldSize; offset <= fieldSize; offset += 13) {
    line(ctx, [CORNER_SIZE + offset, CORNER_SIZE, CORNER_SIZE + offset + fieldSize, fieldEnd])
    line(ctx, [CORNER_SIZE + offset, fieldEnd, CORNER_SIZE + offset + fieldSize, CORNER_SIZE])
  }
  ctx.restore()

  for (const inset of [144, 153]) {
    roundedRect(ctx, inset, inset, BOARD_WORLD_SIZE - inset * 2, BOARD_WORLD_SIZE - inset * 2, 12)
    ctx.strokeStyle = inset === 144 ? '#bfa46b88' : '#bfa46b3d'
    ctx.lineWidth = 1
    ctx.stroke()
  }

  ctx.strokeStyle = '#cbb47c24'
  for (const radius of [280, 294, 314]) {
    ctx.beginPath()
    ctx.arc(center, center, radius, 0, 2 * Math.PI)
    ctx.stroke()
  }

  ctx.strokeStyle = '#d3b5777d'
  for (const x of [176, 824]) {
    for (const y of [176, 824]) {
      line(ctx, [x, y - 7, x + 7, y, x, y + 7, x - 7, y, x, y - 7])
    }
  }
}

function drawTile(
  ctx: CanvasRenderingContext2D,
  rect: TileRect,
  tile: TileDef | undefined,
  state: GameState,
  ownerColors: ReadonlyMap<string, string>,
  groupCounts: ReadonlyMap<string, number>,
  groupSizes: ReadonlyMap<ColorGroup, number>,
): void {
  const { x, y, width, height } = rect
  const tall = height === CORNER_SIZE
  const property = tile && state.properties[tile.id]
  const ownerColor = property?.ownerId ? ownerColors.get(property.ownerId) : undefined
  const paper = tile && !('colorGroup' in tile) ? SPECIAL_COLORS[tile.type][0] : '#f6f0de'

  roundedRect(ctx, x + 1.5, y + 1.5, width - 3, height - 3, 5)
  ctx.fillStyle = '#b7a480'
  ctx.fill()
  roundedRect(ctx, x + 2, y + 2, width - 4, height - 6, 4)
  ctx.fillStyle = paper
  ctx.fill()
  ctx.strokeStyle = '#ffffff7d'
  ctx.lineWidth = 0.75
  ctx.stroke()

  if (!tile) return
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'

  if ('colorGroup' in tile) {
    roundedRect(ctx, x + 5, y + 5, width - 10, 9, 2.5)
    ctx.fillStyle = GROUP_COLORS[tile.colorGroup]
    ctx.fill()

    ctx.fillStyle = '#263e36'
    ctx.font = `700 ${tall ? 15 : 13}px ${BOARD_FONT}`
    ctx.fillText(tile.name, x + width / 2, y + (tall ? 31 : 24), width - 10)

    const groupCount = property?.ownerId ? groupCounts.get(`${property.ownerId}:${tile.colorGroup}`) ?? 1 : 1
    let label = `¥${priceFormat.format(tile.price)}`
    if (property?.ownerId) {
      if (tile.type === 'utility') label = `租 ×${tile.rentMultipliers[Math.min(1, groupCount - 1)]}`
      else {
        const rentIndex = tile.type === 'railroad' ? Math.min(3, groupCount - 1) : property.level
        const multiplier = tile.type === 'property' && rentIndex === 0 && groupCount === groupSizes.get(tile.colorGroup) ? 2 : 1
        label = `租 ¥${priceFormat.format(tile.rents[rentIndex] * multiplier)}`
      }
    }
    ctx.fillStyle = '#5a695c'
    ctx.font = `600 ${tall ? 11 : 10}px ${BOARD_FONT}`
    const level = property?.level ?? 0
    ctx.textAlign = !tall && level > 0 ? 'left' : 'center'
    const buildingX = tall ? x + width / 2 - (level === 5 ? 9 : (level * 10 - 1) / 2) : x + width - 9 - (level === 5 ? 19 : level * 10)
    if (!property?.mortgaged) {
      const leftAligned = ctx.textAlign === 'left'
      ctx.fillText(
        label,
        leftAligned ? x + 8 : x + width / 2,
        y + (tall ? 51 : 40),
        leftAligned ? buildingX - x - 12 : width - 13,
      )
    }

    const buildingY = y + (tall ? 62 : 34)
    if (level === 5) drawHotel(ctx, buildingX, buildingY)
    else for (let index = 0; index < level; index++) drawHouse(ctx, buildingX + index * 10, buildingY)
  } else {
    const ink = SPECIAL_COLORS[tile.type][1]
    const iconX = tall ? x + width / 2 : x + 22
    const iconY = y + (tall ? 33 : 27)
    const radius = tall ? 19 : 13
    ctx.beginPath()
    ctx.arc(iconX, iconY, radius, 0, 2 * Math.PI)
    ctx.strokeStyle = ink + '65'
    ctx.lineWidth = 0.85
    ctx.stroke()
    icon(ctx, tile.type, iconX, iconY, radius * 1.45, ink)

    ctx.fillStyle = ink
    ctx.font = `700 ${tall ? 15 : 13}px ${BOARD_FONT}`
    ctx.textAlign = tall ? 'center' : 'left'
    const labelX = tall ? iconX : x + 42
    const labelWidth = width - (tall ? 10 : 49)
    ctx.fillText(tile.name, labelX, y + (tall ? 64 : tile.type === 'tax' ? 22 : 27), labelWidth)
    if (tile.type === 'tax') {
      ctx.font = `600 10px ${BOARD_FONT}`
      ctx.fillText(`−¥${priceFormat.format(tile.amount)}`, labelX, y + (tall ? 80 : 37), labelWidth)
    }
  }

  if (ownerColor) {
    roundedRect(ctx, x + 3, y + 3, width - 6, height - 7, 4)
    ctx.strokeStyle = ownerColor
    ctx.lineWidth = 1.9
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(x + 4, y + 4)
    ctx.lineTo(x + 18, y + 4)
    ctx.lineTo(x + 4, y + 18)
    ctx.closePath()
    ctx.fillStyle = ownerColor
    ctx.fill()
  }
  if (property?.mortgaged) drawMortgage(ctx, rect)
  if (property?.hasRoadblock) drawRoadblock(ctx, x + width - 15, y + 11)
}

export function drawBoardArt(
  ctx: CanvasRenderingContext2D,
  tiles: readonly TileDef[],
  state: GameState,
): void {
  const tileMap = new Map(tiles.map(tile => [tile.id, tile]))
  const ownerColors = new Map(state.players.map(player => [player.id, player.color]))
  const groupCounts = new Map<string, number>()
  const groupSizes = new Map<ColorGroup, number>()
  for (const tile of tiles) {
    if (!('colorGroup' in tile)) continue
    groupSizes.set(tile.colorGroup, (groupSizes.get(tile.colorGroup) ?? 0) + 1)
    const ownerId = state.properties[tile.id]?.ownerId
    if (ownerId) {
      const key = `${ownerId}:${tile.colorGroup}`
      groupCounts.set(key, (groupCounts.get(key) ?? 0) + 1)
    }
  }

  ctx.save()
  roundedRect(ctx, 0, 0, BOARD_WORLD_SIZE, BOARD_WORLD_SIZE, 10)
  ctx.clip()
  drawField(ctx)
  for (let tileId = 0; tileId < BOARD_SIZE; tileId++) {
    drawTile(ctx, getTileRect(tileId), tileMap.get(tileId), state, ownerColors, groupCounts, groupSizes)
  }
  ctx.restore()
}
