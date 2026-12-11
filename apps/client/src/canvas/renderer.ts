import type { CharacterDef, GameState, PlayerState, TileDef } from '@monopoly/shared'
import type { BoardViewport } from '../hooks/useViewport'
import { drawBoardArt, roundedRect } from './boardArt'
import { BOARD_WORLD_SIZE, getTileRect } from './layout'
import { drawStage, wrapEvent } from './stage'
import { BoardTokens } from './tokens'

const ROLL_DURATION = 520

export interface BoardScene {
  state: GameState
  tiles: readonly TileDef[]
  characters: readonly CharacterDef[]
  selectedTileId?: number | null
  highlightedTileIds?: readonly number[]
  speedMultiplier?: 0 | 1 | 2 | 4
}

function artKey(state: GameState): string {
  return JSON.stringify([
    state.players.map(({ id, color }) => [id, color]),
    Object.entries(state.properties).map(([id, property]) => property && [
      id, property.ownerId, property.level, property.mortgaged, property.hasRoadblock,
    ]),
  ])
}

function outline(
  ctx: CanvasRenderingContext2D,
  id: number,
  stroke: string,
  width: number,
  fill?: string,
): void {
  const rect = getTileRect(id)
  if (!rect) return
  roundedRect(ctx, rect.x + 3, rect.y + 3, rect.width - 6, rect.height - 6, 5)
  if (fill) {
    ctx.fillStyle = fill
    ctx.fill()
  }
  ctx.strokeStyle = stroke
  ctx.lineWidth = width
  ctx.stroke()
}

export class BoardRenderer {
  private scene: BoardScene | null = null
  private readonly background: HTMLCanvasElement
  private readonly tokens = new BoardTokens()
  private backgroundKey = ''
  private backgroundScale = 0
  private backgroundDirty = true
  private dirty = true
  private viewportRevision = -1
  private lastFrameTime: number | null = null
  private rollElapsed = ROLL_DURATION
  private active: PlayerState | undefined
  private highlighted = new Set<number>()
  private latestMessage = ''
  private eventLines: readonly string[] = []

  constructor(private readonly ctx: CanvasRenderingContext2D) {
    this.background = ctx.canvas.ownerDocument.createElement('canvas')
  }

  update(scene: BoardScene): void {
    const previous = this.scene?.state
    const { state, tiles, characters, speedMultiplier = 1 } = scene
    const sameGame = previous?.roomId === state.roomId && !(previous.status === 'finished' && state.status === 'lobby')
    const key = artKey(state)
    if (key !== this.backgroundKey || tiles !== this.scene?.tiles) {
      this.backgroundKey = key
      this.backgroundDirty = true
    }

    const lastRoll = state.lastRoll
    const newRoll = lastRoll && (
      !previous?.lastRoll ||
      state.turnNumber !== previous.turnNumber ||
      (previous.phase === 'waiting_roll' && state.phase !== 'waiting_roll') ||
      lastRoll.steps !== previous.lastRoll.steps ||
      lastRoll.dice.toString() !== previous.lastRoll.dice.toString()
    )
    if (!speedMultiplier || !lastRoll || !sameGame) this.rollElapsed = ROLL_DURATION
    else if (newRoll) this.rollElapsed = 0

    this.tokens.update(
      state.players,
      characters,
      newRoll ? state.currentPlayerId : null,
      newRoll ? lastRoll.steps : 0,
      Boolean(speedMultiplier && sameGame),
    )
    this.active = state.players.find(player => player.id === (state.winnerId ?? state.currentPlayerId))
    this.highlighted = new Set(scene.highlightedTileIds)
    const message = state.log.at(-1)?.message ?? ''
    if (message !== this.latestMessage) {
      this.latestMessage = message
      this.eventLines = wrapEvent(this.ctx, message)
    }

    this.scene = scene
    this.dirty = true
  }

  draw(viewport: BoardViewport, now: number): void {
    const delta = this.lastFrameTime === null ? 0 : now - this.lastFrameTime
    this.lastFrameTime = now
    viewport.advance(now)
    const scene = this.scene
    if (!scene || !viewport.scale) return

    const { ctx } = this
    const { canvas } = ctx
    const { width, height, scale, offsetX, offsetY } = viewport
    const dpr = canvas.ownerDocument.defaultView?.devicePixelRatio || 1
    const pixelWidth = Math.max(1, Math.round(width * dpr))
    const pixelHeight = Math.max(1, Math.round(height * dpr))
    const resized = canvas.width !== pixelWidth || canvas.height !== pixelHeight
    const pulsing = (this.active && scene.state.status === 'playing') || this.highlighted.size > 0
    if (!resized && !this.dirty && viewport.revision === this.viewportRevision &&
        !pulsing && !this.tokens.moving && this.rollElapsed >= ROLL_DURATION) return

    if (resized) {
      canvas.width = pixelWidth
      canvas.height = pixelHeight
    }

    const elapsed = delta * (scene.speedMultiplier ?? 1)
    this.rollElapsed = Math.min(ROLL_DURATION, this.rollElapsed + elapsed)
    const backgroundScale = Math.min(3, Math.max(1, Math.ceil(scale * dpr)))
    if (this.backgroundDirty || backgroundScale > this.backgroundScale) {
      if (backgroundScale > this.backgroundScale) {
        this.backgroundScale = backgroundScale
        this.background.width = this.background.height = BOARD_WORLD_SIZE * backgroundScale
      }
      const boardContext = this.background.getContext('2d')
      if (boardContext) {
        boardContext.setTransform(this.backgroundScale, 0, 0, this.backgroundScale, 0, 0)
        boardContext.clearRect(0, 0, BOARD_WORLD_SIZE, BOARD_WORLD_SIZE)
        drawBoardArt(boardContext, scene.tiles, scene.state)
      }
      this.backgroundDirty = false
    }

    ctx.resetTransform()
    ctx.clearRect(0, 0, pixelWidth, pixelHeight)
    const pixelRatioX = pixelWidth / width
    const pixelRatioY = pixelHeight / height
    ctx.setTransform(pixelRatioX * scale, 0, 0, pixelRatioY * scale, pixelRatioX * offsetX, pixelRatioY * offsetY)
    ctx.drawImage(this.background, 0, 0, BOARD_WORLD_SIZE, BOARD_WORLD_SIZE)

    if (this.highlighted.size) {
      const alpha = (1 + Math.sin(now / 190)) / 2
      for (const id of this.highlighted) {
        outline(ctx, id, '#146b74', 2.5 + alpha * 1.6, `rgba(79, 215, 219, ${0.17 + alpha * 0.22})`)
      }
    }
    if (viewport.hoveredTileId !== null) outline(ctx, viewport.hoveredTileId, '#496c59', 2.1, '#ffffff28')
    if (scene.selectedTileId != null) outline(ctx, scene.selectedTileId, '#064b87', 4, '#4bb5e91a')

    drawStage(ctx, scene.state, this.active, this.eventLines, this.rollElapsed / ROLL_DURATION)
    this.tokens.draw(ctx, scene.state.status === 'playing' ? scene.state.currentPlayerId : null, now, elapsed)
    this.dirty = false
    this.viewportRevision = viewport.revision
  }
}
