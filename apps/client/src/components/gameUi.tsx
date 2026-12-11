import { useEffect, useId, useRef } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { CHARACTERS, ITEM_CARDS } from '@monopoly/shared'
import type { ColorGroup, ItemCardType, PlayerState, TileDef, TileType } from '@monopoly/shared'
import { useGameStore } from '../store/gameStore'

const moneyFormat = new Intl.NumberFormat('zh-CN', { style: 'currency', currency: 'CNY', maximumFractionDigits: 0 })

export const money = (value: number) => moneyFormat.format(value)
export const cardDefinitions = Object.fromEntries(ITEM_CARDS.map(card => [card.type, card])) as Record<ItemCardType, (typeof ITEM_CARDS)[number]>

export const cardSymbols: Record<ItemCardType, string> = {
  remote_dice: '⚄', roadblock: '⛔', turtle: '🐢', free_rent: '🛡', equal_wealth: '⚖',
  build_upgrade: '⌂', tax_audit: '％', teleport: '✦',
}

export const tileTypeNames: Record<TileType, string> = {
  start: '起点', property: '地产', railroad: '铁路', utility: '公共事业', tax: '税务',
  chance: '机会', fate: '命运', card_shop: '道具屋', jail: '监狱', hospital: '医院',
  free_parking: '免费停车', go_to_jail: '入狱', portal: '传送点',
}

export const tileGroups: Record<ColorGroup, { name: string; color: string }> = {
  brown: { name: '棕色组', color: '#a57565' },
  lightblue: { name: '浅蓝组', color: '#78c9e7' },
  pink: { name: '粉色组', color: '#e575bd' },
  orange: { name: '橙色组', color: '#ec9c60' },
  red: { name: '红色组', color: '#e6747b' },
  yellow: { name: '黄色组', color: '#e4ce77' },
  green: { name: '绿色组', color: '#78c7a3' },
  darkblue: { name: '深蓝组', color: '#87a1f2' },
  railroad: { name: '铁路', color: '#bcb5a9' },
  utility: { name: '公共事业', color: '#b8a1df' },
}

export const tileName = (tiles: readonly TileDef[], id: number) => tiles.find(tile => tile.id === id)?.name ?? `第 ${id} 格`

export function PlayerMark({ player }: { player: PlayerState }) {
  const character = CHARACTERS.find(candidate => candidate.id === player.characterId)
  return (
    <span className="mo-avatar" style={{ '--player-color': character?.color ?? player.color } as CSSProperties} aria-hidden="true">
      {character?.symbol ?? player.name.slice(0, 1)}
    </span>
  )
}

export function SectionHeading({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return <div className="mo-section-heading"><h2>{children}</h2>{aside && <span className="mo-section-aside">{aside}</span>}</div>
}

export function Dialog({ title, children, onClose, className = '' }: {
  title: string
  children: ReactNode
  onClose?: () => void
  className?: string
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const { state: { errorMessage } } = useGameStore()
  useEffect(() => {
    const element = dialog.current
    if (element && !element.open) element.showModal()
    return () => element?.close()
  }, [])

  return (
    <dialog
      ref={dialog}
      className={`mo-ui mo-dialog ${className}`}
      aria-labelledby={titleId}
      onCancel={event => { event.preventDefault(); onClose?.() }}
    >
      <div className="mo-dialog-heading">
        <h2 id={titleId}>{title}</h2>
        {onClose && <button type="button" className="mo-icon-button" aria-label="关闭" onClick={onClose}>×</button>}
      </div>
      {errorMessage && <p className="mo-dialog-error" role="alert">{errorMessage}</p>}
      {children}
    </dialog>
  )
}

export function ErrorToast() {
  const { state: { errorMessage }, dispatch } = useGameStore()
  useEffect(() => {
    if (!errorMessage) return
    const timer = window.setTimeout(() => dispatch({ type: 'set_error', message: null }), 6500)
    return () => window.clearTimeout(timer)
  }, [dispatch, errorMessage])

  if (!errorMessage) return null
  return (
    <div className="mo-toast mo-ui">
      <span role="alert">{errorMessage}</span>
      <button type="button" className="mo-icon-button" aria-label="关闭提示" onClick={() => dispatch({ type: 'set_error', message: null })}>×</button>
    </div>
  )
}
