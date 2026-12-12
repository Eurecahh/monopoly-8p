import { useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { BOARD_WORLD_SIZE, getTileRect, hitTestTile, type Point } from '../canvas/layout'

const MIN_ZOOM = 0.6
const MAX_ZOOM = 2.5
const DRAG_THRESHOLD = 5
const FOCUS_DURATION = 300
const BOARD_CENTER = BOARD_WORLD_SIZE / 2

interface Camera {
  x: number
  y: number
  zoom: number
}

interface CameraTransition {
  from: Camera
  to: Camera
  start: number
}

export class BoardViewport {
  width = 0
  height = 0
  revision = 0
  hoveredTileId: number | null = null
  private camera: Camera = { x: BOARD_CENTER, y: BOARD_CENTER, zoom: 1 }
  private transition: CameraTransition | null = null

  get scale(): number {
    return Math.min(this.width, this.height) * 0.96 / BOARD_WORLD_SIZE * this.camera.zoom
  }

  get offsetX(): number {
    return this.width / 2 - this.camera.x * this.scale
  }

  get offsetY(): number {
    return this.height / 2 - this.camera.y * this.scale
  }

  resize(width: number, height: number): void {
    if (this.width === width && this.height === height) return
    this.width = width
    this.height = height
    this.revision++
  }

  reset(): void {
    this.animateTo({ x: BOARD_CENTER, y: BOARD_CENTER, zoom: 1 })
  }

  focusTile(tileId: number): void {
    const rect = getTileRect(tileId)
    if (!rect) return
    const zoom = Math.max(1.35, this.camera.zoom)
    const scale = this.scale * zoom / this.camera.zoom
    const focus = (center: number, size: number) => {
      const half = Math.min(BOARD_CENTER, size / (2 * scale))
      return Math.max(half, Math.min(BOARD_WORLD_SIZE - half, center))
    }
    this.animateTo({
      x: focus(rect.x + rect.width / 2, this.width),
      y: focus(rect.y + rect.height / 2, this.height),
      zoom,
    })
  }

  advance(now: number): void {
    if (!this.transition) return
    const { from, to, start } = this.transition
    const progress = Math.max(0, Math.min(1, (now - start) / FOCUS_DURATION))
    const eased = 1 - (1 - progress) ** 3
    this.camera = {
      x: from.x + (to.x - from.x) * eased,
      y: from.y + (to.y - from.y) * eased,
      zoom: from.zoom + (to.zoom - from.zoom) * eased,
    }
    if (progress === 1) this.transition = null
    this.revision++
  }

  pan(dx: number, dy: number): void {
    this.transition = null
    const scale = this.scale
    if (!scale || (!dx && !dy)) return
    this.camera = { ...this.camera, x: this.camera.x - dx / scale, y: this.camera.y - dy / scale }
    this.revision++
  }

  zoomAt(point: Point, factor: number): void {
    this.transition = null
    const anchor = this.toWorld(point)
    if (!anchor) return
    const zoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, this.camera.zoom * factor))
    if (zoom === this.camera.zoom) return
    const scale = this.scale * zoom / this.camera.zoom
    this.camera = {
      zoom,
      x: anchor.x - (point.x - this.width / 2) / scale,
      y: anchor.y - (point.y - this.height / 2) / scale,
    }
    this.revision++
  }

  tileAt(point: Point): number | null {
    const world = this.toWorld(point)
    return world ? hitTestTile(world.x, world.y) : null
  }

  hover(tileId: number | null): void {
    if (tileId === this.hoveredTileId) return
    this.hoveredTileId = tileId
    this.revision++
  }

  private animateTo(to: Camera): void {
    this.transition = { from: this.camera, to, start: performance.now() }
  }

  private toWorld(point: Point): Point | null {
    const scale = this.scale
    return scale
      ? { x: (point.x - this.width / 2) / scale + this.camera.x, y: (point.y - this.height / 2) / scale + this.camera.y }
      : null
  }
}

function midpoint(first: Point, second: Point): Point {
  return { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 }
}

function distance(first: Point, second: Point): number {
  return Math.hypot(first.x - second.x, first.y - second.y)
}

export function useViewport(
  canvasRef: RefObject<HTMLCanvasElement | null>,
  onSelectTile?: (tileId: number | null) => void,
): BoardViewport {
  const [viewport] = useState(() => new BoardViewport())
  const selection = useRef(onSelectTile)

  useLayoutEffect(() => {
    selection.current = onSelectTile
  }, [onSelectTile])

  useLayoutEffect(() => {
    const element = canvasRef.current
    if (!element) return
    const canvas = element

    const pointers = new Map<number, Point>()
    let origin: Point | null = null
    let dragged = false

    function eventPoint(event: MouseEvent): Point {
      const rect = canvas.getBoundingClientRect()
      return { x: event.clientX - rect.left, y: event.clientY - rect.top }
    }

    function onPointerDown(event: PointerEvent): void {
      if (event.button !== 0) return
      const point = eventPoint(event)
      if (!pointers.size) {
        origin = point
        dragged = false
      } else {
        dragged = true
      }
      pointers.set(event.pointerId, point)
      canvas.setPointerCapture(event.pointerId)
      canvas.style.cursor = 'grabbing'
      viewport.hover(null)
    }

    function onPointerMove(event: PointerEvent): void {
      const point = eventPoint(event)
      const previous = pointers.get(event.pointerId)
      if (!previous) {
        if (!pointers.size && event.pointerType === 'mouse') viewport.hover(viewport.tileAt(point))
        return
      }

      if (pointers.size > 1) {
        const before = [...pointers.values()]
        pointers.set(event.pointerId, point)
        const after = [...pointers.values()]
        const previousCenter = midpoint(before[0], before[1])
        const center = midpoint(after[0], after[1])
        viewport.pan(center.x - previousCenter.x, center.y - previousCenter.y)
        const previousDistance = distance(before[0], before[1])
        if (previousDistance > 0) viewport.zoomAt(center, distance(after[0], after[1]) / previousDistance)
        return
      }

      pointers.set(event.pointerId, point)
      if (!dragged && origin && distance(origin, point) > DRAG_THRESHOLD) {
        dragged = true
        viewport.pan(point.x - origin.x, point.y - origin.y)
      } else if (dragged) {
        viewport.pan(point.x - previous.x, point.y - previous.y)
      }
    }

    function onPointerEnd(event: PointerEvent): void {
      if (!pointers.delete(event.pointerId) || pointers.size) return
      canvas.style.cursor = 'grab'
      if (event.type !== 'pointerup') return
      const point = eventPoint(event)
      const tileId = viewport.tileAt(point)
      if (event.pointerType === 'mouse') viewport.hover(tileId)
      if (!dragged && origin && distance(origin, point) <= DRAG_THRESHOLD) selection.current?.(tileId)
    }

    function onPointerLeave(): void {
      viewport.hover(null)
    }

    function onWheel(event: WheelEvent): void {
      event.preventDefault()
      const point = eventPoint(event)
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? viewport.height : 1
      viewport.zoomAt(point, Math.exp(-event.deltaY * unit * 0.0015))
      viewport.hover(viewport.tileAt(point))
    }

    canvas.addEventListener('pointerdown', onPointerDown)
    canvas.addEventListener('pointermove', onPointerMove)
    canvas.addEventListener('pointerup', onPointerEnd)
    canvas.addEventListener('pointercancel', onPointerEnd)
    canvas.addEventListener('lostpointercapture', onPointerEnd)
    canvas.addEventListener('pointerleave', onPointerLeave)
    canvas.addEventListener('wheel', onWheel, { passive: false })

    return () => {
      canvas.removeEventListener('pointerdown', onPointerDown)
      canvas.removeEventListener('pointermove', onPointerMove)
      canvas.removeEventListener('pointerup', onPointerEnd)
      canvas.removeEventListener('pointercancel', onPointerEnd)
      canvas.removeEventListener('lostpointercapture', onPointerEnd)
      canvas.removeEventListener('pointerleave', onPointerLeave)
      canvas.removeEventListener('wheel', onWheel)
    }
  }, [canvasRef, selection, viewport])

  return viewport
}
