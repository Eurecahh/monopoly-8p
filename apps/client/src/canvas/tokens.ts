import { BOARD_SIZE, type CharacterDef, type PlayerState } from '@monopoly/shared'
import { TOKEN_FONT } from './boardArt'
import { getPlayerTokenPosition, TOKEN_RADIUS, type Point } from './layout'

const HOP_DURATION = 105

interface TokenTrack {
  player: PlayerState
  tileId: number
  symbol: string
  color: string
  point: Point
  hops: Point[]
  elapsed: number
}

interface TokenPose extends Point {
  lift: number
  track: TokenTrack
}

export class BoardTokens {
  private tracks = new Map<string, TokenTrack>()

  get moving(): boolean {
    return [...this.tracks.values()].some(track => track.hops.length > 0)
  }

  update(
    players: readonly PlayerState[],
    characters: readonly CharacterDef[],
    rollingPlayerId: string | null,
    rolledSteps: number,
    animate: boolean,
  ): void {
    const occupants = new Map<number, PlayerState[]>()
    for (const player of [...players].sort((a, b) => a.seatIndex - b.seatIndex)) {
      const group = occupants.get(player.position)
      if (group) group.push(player)
      else occupants.set(player.position, [player])
    }

    const byCharacterId = new Map(characters.map(character => [character.id, character]))
    const nextTracks = new Map<string, TokenTrack>()

    for (const [tileId, group] of occupants) {
      group.forEach((player, index) => {
        const slot = getPlayerTokenPosition(tileId, index, group.length)
        const character = player.characterId ? byCharacterId.get(player.characterId) : undefined
        const symbol = character?.symbol || Array.from(player.name)[0] || '●'
        const color = character?.color || player.color
        const previous = animate ? this.tracks.get(player.id) : undefined
        const track = previous ?? { player, tileId, symbol, color, point: slot, hops: [], elapsed: 0 }

        if (previous && track.tileId !== tileId) {
          const from = track.tileId
          const clockwise = (tileId - from + BOARD_SIZE) % BOARD_SIZE
          const rolledForward = player.id === rollingPlayerId && clockwise <= rolledSteps
          const steps = rolledForward || clockwise <= BOARD_SIZE / 2 ? clockwise : clockwise - BOARD_SIZE
          const direction = Math.sign(steps)
          for (let step = 1; step <= Math.abs(steps); step++) {
            const hopId = (from + direction * step + BOARD_SIZE) % BOARD_SIZE
            track.hops.push(getPlayerTokenPosition(hopId, index, group.length))
          }
        } else if (track.hops.length) {
          track.hops[track.hops.length - 1] = slot
        } else {
          track.point = slot
        }

        track.player = player
        track.tileId = tileId
        track.symbol = symbol
        track.color = color
        nextTracks.set(player.id, track)
      })
    }

    this.tracks = nextTracks
  }

  draw(ctx: CanvasRenderingContext2D, activeId: string | null, now: number, elapsed: number): void {
    const poses: TokenPose[] = []

    for (const track of this.tracks.values()) {
      if (track.hops.length) track.elapsed += elapsed
      while (track.hops.length && track.elapsed >= HOP_DURATION) {
        const [target] = track.hops.splice(0, 1)
        track.point = target
        track.elapsed -= HOP_DURATION
      }

      const target = track.hops[0]
      if (!target) {
        track.elapsed = 0
        poses.push({ ...track.point, track, lift: 0 })
        continue
      }

      const progress = track.elapsed / HOP_DURATION
      poses.push({
        x: track.point.x + (target.x - track.point.x) * progress,
        y: track.point.y + (target.y - track.point.y) * progress,
        lift: 4 * 25 * progress * (1 - progress),
        track,
      })
    }

    const active = poses.find(({ track }) => track.player.id === activeId && !track.player.bankrupt)
    if (active) {
      const pulse = (1 + Math.sin(now / 240)) / 2
      ctx.beginPath()
      ctx.arc(active.x, active.y - active.lift, TOKEN_RADIUS + 3 + pulse * 2, 0, 2 * Math.PI)
      ctx.fillStyle = `rgba(244, 194, 89, ${0.22 + pulse * 0.22})`
      ctx.fill()
      ctx.lineWidth = 1.1
      ctx.strokeStyle = '#f1bc54'
      ctx.stroke()
    }

    for (const pose of poses) drawTokenShadow(ctx, pose)
    poses.sort((left, right) => left.lift - right.lift || left.y - right.y)
    for (const pose of poses) drawToken(ctx, pose)
  }
}

function drawTokenShadow(ctx: CanvasRenderingContext2D, { x, y, lift }: TokenPose): void {
  ctx.beginPath()
  ctx.ellipse(x, y + 4, TOKEN_RADIUS + 1, 4 - lift / 15, 0, 0, 2 * Math.PI)
  ctx.fillStyle = lift ? '#20251a3b' : '#20251a52'
  ctx.fill()
}

function drawToken(ctx: CanvasRenderingContext2D, { x, y, lift, track }: TokenPose): void {
  const { player, color, symbol } = track
  const top = y - lift

  ctx.save()
  if (player.bankrupt) ctx.globalAlpha = 0.64
  ctx.beginPath()
  ctx.arc(x, top, TOKEN_RADIUS, 0, 2 * Math.PI)
  ctx.fillStyle = player.bankrupt ? '#737b78' : color
  ctx.fill()
  ctx.lineWidth = 1.45
  ctx.strokeStyle = '#fffaf0'
  ctx.stroke()

  ctx.fillStyle = '#fff'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = `700 9.5px ${TOKEN_FONT}`
  if (player.bankrupt) ctx.filter = 'grayscale(100%)'
  ctx.fillText(symbol, x, top + 0.4, TOKEN_RADIUS * 1.55)
  ctx.restore()
  if (player.bankrupt) return

  const statuses: Status[] = []
  if (player.freeRentShield) statuses.push('shield')
  if (player.turtleTurns > 0) statuses.push('turtle')
  if (player.hospitalTurns > 0) statuses.push('hospital')
  if (player.jailTurns > 0) statuses.push('jail')
  if (statuses.length === 1) {
    drawStatus(ctx, statuses[0], x + 5.8, top - 5.7, 3.3)
  } else {
    statuses.forEach((status, index) => {
      drawStatus(ctx, status, x + (index - (statuses.length - 1) / 2) * 4.6, top - 7.3, 2.25)
    })
  }
}

type Status = 'shield' | 'turtle' | 'hospital' | 'jail'
const STATUS_COLORS: Record<Status, string> = {
  shield: '#3468a3',
  turtle: '#2c684f',
  hospital: '#af4354',
  jail: '#725144',
}

function drawStatus(ctx: CanvasRenderingContext2D, status: Status, x: number, y: number, radius: number): void {
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(radius / 3, radius / 3)
  ctx.beginPath()
  ctx.arc(0, 0, 3, 0, 2 * Math.PI)
  ctx.fillStyle = STATUS_COLORS[status]
  ctx.fill()
  ctx.strokeStyle = '#fffef5'
  ctx.lineWidth = 0.55
  ctx.stroke()

  ctx.lineWidth = 0.75
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.beginPath()
  switch (status) {
    case 'shield':
      ctx.moveTo(-1.3, -1.2)
      ctx.lineTo(1.3, -1.2)
      ctx.lineTo(1, 0.6)
      ctx.lineTo(0, 1.5)
      ctx.lineTo(-1, 0.6)
      ctx.closePath()
      break
    case 'turtle':
      ctx.ellipse(-0.2, 0, 1.4, 1, 0, 0, 2 * Math.PI)
      ctx.moveTo(1.2, 0)
      ctx.lineTo(1.9, 0)
      break
    case 'hospital':
      ctx.moveTo(-1.3, 0)
      ctx.lineTo(1.3, 0)
      ctx.moveTo(0, -1.3)
      ctx.lineTo(0, 1.3)
      break
    case 'jail':
      ctx.rect(-1.35, -1.25, 2.7, 2.5)
      ctx.moveTo(0, -1.25)
      ctx.lineTo(0, 1.25)
      break
  }
  ctx.stroke()
  ctx.restore()
}
