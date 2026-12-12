import { useLayoutEffect, useRef } from 'react'
import { useViewport } from '../hooks/useViewport'
import { BoardRenderer, type BoardScene } from './renderer'
import './boardCanvas.css'

export interface BoardCanvasProps extends BoardScene {
  autoFollowActivePlayer?: boolean
  onSelectTile?: (tileId: number | null) => void
  className?: string
}

export function BoardCanvas(props: BoardCanvasProps) {
  const { state, autoFollowActivePlayer, onSelectTile, className } = props
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const rendererRef = useRef<BoardRenderer | null>(null)
  const viewport = useViewport(canvasRef, onSelectTile)
  const atOpening = state.turnNumber === 1 && state.phase === 'waiting_roll' && state.players.every(player => player.position === 0)
  const activeTileId = state.players.find(player => player.id === state.currentPlayerId)?.position

  useLayoutEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return

    const renderer = new BoardRenderer(ctx)
    rendererRef.current = renderer
    viewport.resize(canvas.clientWidth, canvas.clientHeight)
    const observer = new ResizeObserver(entries => {
      const { width, height } = entries[0].contentRect
      viewport.resize(width, height)
    })
    observer.observe(canvas)

    let frame = requestAnimationFrame(draw)
    function draw(now: number): void {
      renderer.draw(viewport, now)
      frame = requestAnimationFrame(draw)
    }

    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      rendererRef.current = null
    }
  }, [viewport])

  useLayoutEffect(() => {
    rendererRef.current?.update(props)
  }, [props])

  useLayoutEffect(() => {
    if (!atOpening && autoFollowActivePlayer && activeTileId !== undefined) viewport.focusTile(activeTileId)
  }, [atOpening, activeTileId, autoFollowActivePlayer, state.currentPlayerId, state.roomId, viewport])

  return (
    <div className={className ? `monopoly-board-canvas ${className}` : 'monopoly-board-canvas'}>
      <canvas ref={canvasRef} className="monopoly-board-canvas__surface" aria-label="大富翁棋盘" />
      <div className="monopoly-board-canvas__controls" role="group" aria-label="棋盘视角">
        <button type="button" onClick={() => viewport.reset()}>重置视角</button>
        <button
          type="button"
          disabled={activeTileId === undefined}
          onClick={() => {
            if (activeTileId !== undefined) viewport.focusTile(activeTileId)
          }}
        >
          聚焦当前玩家
        </button>
      </div>
    </div>
  )
}
