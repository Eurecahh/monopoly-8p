import type { GameState, PlayerState } from '@monopoly/shared'
import { BOARD_FONT, roundedRect } from './boardArt'

const CENTER = 500
const EVENT_FONT = `500 17px ${BOARD_FONT}`
const GOLD = '#d9bb81'
const IVORY = '#fcf1d7'

const PIPS = [
  [],
  [[0, 0]],
  [[-1, -1], [1, 1]],
  [[-1, -1], [0, 0], [1, 1]],
  [[-1, -1], [1, -1], [-1, 1], [1, 1]],
  [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]],
  [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]],
] as const

export function wrapEvent(ctx: CanvasRenderingContext2D, message: string): string[] {
  ctx.save()
  ctx.font = EVENT_FONT
  const remaining = Array.from(message)
  const lines: string[] = []
  let line = ''
  for (const character of remaining) {
    if (line && ctx.measureText(line + character).width > 510) {
      lines.push(line.trimEnd())
      if (lines.length === 2) {
        const partial = lines[1]
        lines[1] = ctx.measureText(partial + '…').width > 510
          ? Array.from(partial).slice(0, -1).join('') + '…'
          : partial + '…'
        line = ''
        break
      }
      line = character.trimStart()
    } else {
      line += character
    }
  }
  if (line) lines.push(line)
  ctx.restore()
  return lines
}

function diamond(ctx: CanvasRenderingContext2D, x: number, y: number, size: number): void {
  ctx.beginPath()
  ctx.moveTo(x, y - size)
  ctx.lineTo(x + size, y)
  ctx.lineTo(x, y + size)
  ctx.lineTo(x - size, y)
  ctx.closePath()
  ctx.fill()
}

function drawDie(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  face: number | undefined,
  progress: number,
  spin: number,
): void {
  const rolling = face !== undefined && progress < 1
  const bounce = rolling ? Math.sin(progress * Math.PI) : 0
  const displayedFace = rolling ? (face + Math.floor(progress * 17) + (spin === 1 ? 2 : 4)) % 6 + 1 : face

  ctx.save()
  ctx.translate(x, y - bounce * 18)
  ctx.rotate((rolling ? Math.sin(progress * 13) * bounce * 0.4 : 0.07) * spin)

  roundedRect(ctx, -38, -33, 76, 79, 14)
  ctx.fillStyle = '#09271f'
  ctx.fill()
  roundedRect(ctx, -38, -37, 76, 79, 14)
  ctx.fillStyle = '#ae9062'
  ctx.fill()
  roundedRect(ctx, -38, -41, 76, 78, 14)
  ctx.fillStyle = IVORY
  ctx.fill()
  ctx.lineWidth = 1.4
  ctx.strokeStyle = GOLD
  ctx.stroke()

  if (displayedFace !== undefined && PIPS[displayedFace]) {
    ctx.fillStyle = displayedFace === 1 ? '#9d3c39' : '#244b3f'
    ctx.beginPath()
    for (const [dx, dy] of PIPS[displayedFace]) {
      const radius = displayedFace === 1 ? 6.2 : 5.2
      ctx.moveTo(dx * 18 + radius, dy * 18 - 2)
      ctx.arc(dx * 18, dy * 18 - 2, radius, 0, 2 * Math.PI)
    }
    ctx.fill()
  } else {
    ctx.strokeStyle = '#987e55'
    ctx.lineWidth = 1.8
    ctx.beginPath()
    ctx.moveTo(-7, -1)
    ctx.lineTo(7, -1)
    ctx.stroke()
  }
  ctx.restore()
}

export function drawStage(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  active: PlayerState | undefined,
  eventLines: readonly string[],
  rollProgress: number,
): void {
  ctx.save()
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'

  ctx.fillStyle = GOLD
  ctx.fillRect(426, 257, 56, 1)
  ctx.fillRect(518, 257, 56, 1)
  diamond(ctx, CENTER, 257, 6)
  ctx.fillStyle = IVORY
  ctx.font = `800 76px ${BOARD_FONT}`
  ctx.fillText('大富翁', CENTER, 330)

  const turn = state.status === 'lobby' ? '等待开局' : state.status === 'finished' ? '游戏结束' : `第 ${state.turnNumber} 回合`
  ctx.fillStyle = GOLD
  ctx.font = `700 16px ${BOARD_FONT}`
  ctx.fillText(turn, CENTER, 405)

  if (active) {
    roundedRect(ctx, 362, 426, 276, 35, 17.5)
    ctx.fillStyle = '#13362eed'
    ctx.fill()
    ctx.strokeStyle = '#d6be875a'
    ctx.lineWidth = 1
    ctx.stroke()
    const label = state.status === 'finished' ? `${active.name} 获胜` : `${active.name} 的回合`
    ctx.font = `600 16px ${BOARD_FONT}`
    const textWidth = Math.min(ctx.measureText(label).width, 232)
    ctx.beginPath()
    ctx.arc(CENTER - textWidth / 2 - 9, 443.5, 4.6, 0, 2 * Math.PI)
    ctx.fillStyle = active.color
    ctx.fill()
    ctx.lineWidth = 0.85
    ctx.strokeStyle = IVORY
    ctx.stroke()
    ctx.fillStyle = IVORY
    ctx.fillText(label, CENTER + 4, 443.5, 232)
  }

  drawDie(ctx, 450, 544, state.lastRoll?.dice[0], rollProgress, -1)
  drawDie(ctx, 550, 544, state.lastRoll?.dice[1], rollProgress, 1)

  if (eventLines.length) {
    const height = eventLines.length === 1 ? 73 : 91
    const eventTop = 668
    roundedRect(ctx, 223, eventTop, 554, height, 12)
    ctx.fillStyle = '#11372ded'
    ctx.fill()
    ctx.strokeStyle = '#cfb68085'
    ctx.lineWidth = 1
    ctx.stroke()
    ctx.fillStyle = GOLD
    diamond(ctx, 461, eventTop + 19, 3)
    diamond(ctx, 539, eventTop + 19, 3)
    ctx.font = `600 12px ${BOARD_FONT}`
    ctx.fillText('最近事件', CENTER, eventTop + 19)
    ctx.font = EVENT_FONT
    ctx.fillStyle = IVORY
    eventLines.forEach((event, index) => ctx.fillText(event, CENTER, eventTop + 45 + index * 21, 510))
  }
  ctx.restore()
}
