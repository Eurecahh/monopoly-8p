import { useState } from 'react'
import type { GameState, PlayerState, TileDef, TradeAssets, TradeOffer } from '@monopoly/shared'
import { canManageTurn, useGameStore } from '../store/gameStore'
import { Dialog, money, tileName } from './gameUi'

function TradeAssetFields({ title, player, game, tiles, assets, onChange }: {
  title: string
  player: PlayerState
  game: GameState
  tiles: readonly TileDef[]
  assets: TradeAssets
  onChange: (assets: TradeAssets) => void
}) {
  const owned = tiles.filter(tile => game.properties[tile.id]?.ownerId === player.id)

  return (
    <fieldset className="mo-trade-assets">
      <legend>{title}</legend>
      <label>现金（持有 {money(player.cash)}）
        <input type="number" min={0} max={player.cash} step={1} value={assets.cash || ''}
          placeholder="0" onChange={event => onChange({ ...assets, cash: Number(event.currentTarget.value) })} />
      </label>
      <ul className="mo-trade-deeds">
        {owned.map(tile => (
          <li key={tile.id}>
            <label>
              <input type="checkbox" checked={assets.tileIds.includes(tile.id)} onChange={event => onChange({
                ...assets, tileIds: event.currentTarget.checked ? [...assets.tileIds, tile.id] : assets.tileIds.filter(id => id !== tile.id),
              })} />
              <span>{tile.name}</span>
              {game.properties[tile.id]?.mortgaged && <small>已抵押</small>}
            </label>
          </li>
        ))}
        {!owned.length && <li className="mo-muted">暂无地产</li>}
      </ul>
    </fieldset>
  )
}

function TradeConfirmation({ offer, game, tiles }: { offer: TradeOffer; game: GameState; tiles: readonly TileDef[] }) {
  const { state: { playerId, connectionStatus }, sendMessage } = useGameStore()
  const sender = game.players.find(candidate => candidate.id === offer.fromPlayerId)
  const recipient = game.players.find(candidate => candidate.id === offer.toPlayerId)
  const incoming = playerId === offer.toPlayerId
  const disabled = connectionStatus !== 'connected'
  if (!incoming && playerId !== offer.fromPlayerId) return null

  const sides = [
    { id: offer.fromPlayerId, name: sender?.name ?? '发起人', assets: offer.offered },
    { id: offer.toPlayerId, name: recipient?.name ?? '接收方', assets: offer.requested },
  ]

  return (
    <Dialog title={incoming ? `${sender?.name ?? '玩家'} 发来交易` : `等待 ${recipient?.name ?? '玩家'} 回应`} className="mo-trade-dialog">
      <div className="mo-trade-columns">
        {sides.map(side => (
          <section className="mo-trade-summary" key={side.id}>
            <h3>{side.id === playerId ? '你交出' : `${side.name} 交出`}</h3>
            <strong>{money(side.assets.cash)}</strong>
            <ul>{side.assets.tileIds.map(id => <li key={id}>{tileName(tiles, id)}{game.properties[id]?.mortgaged ? '（已抵押）' : ''}</li>)}</ul>
          </section>
        ))}
      </div>
      <div className="mo-dialog-actions">
        {incoming ? <>
          <button type="button" disabled={disabled}
            onClick={() => sendMessage({ type: 'respond_trade', offerId: offer.id, accept: false })}>拒绝</button>
          <button type="button" className="mo-primary" disabled={disabled}
            onClick={() => sendMessage({ type: 'respond_trade', offerId: offer.id, accept: true })}>接受交易</button>
        </> : <button type="button" disabled={disabled} onClick={() => sendMessage({ type: 'cancel_trade', offerId: offer.id })}>取消交易</button>}
      </div>
    </Dialog>
  )
}

const emptyAssets: TradeAssets = { tileIds: [], cash: 0 }

export interface TradeModalProps {
  game: GameState
  tiles: readonly TileDef[]
  draftOpen: boolean
  initialTargetId?: string
  onClose: () => void
}

export function TradeModal({ game, tiles, draftOpen, initialTargetId, onClose }: TradeModalProps) {
  const { state: { playerId, connectionStatus }, sendMessage } = useGameStore()
  const [targetId, setTargetId] = useState(initialTargetId ?? '')
  const [offered, setOffered] = useState<TradeAssets>(emptyAssets)
  const [requested, setRequested] = useState<TradeAssets>(emptyAssets)

  if (game.tradeOffer) return <TradeConfirmation offer={game.tradeOffer} game={game} tiles={tiles} />
  if (!draftOpen || !canManageTurn(game, playerId)) return null

  const player = game.players.find(candidate => candidate.id === playerId)!
  const targets = game.players.filter(candidate => candidate.id !== playerId && !candidate.bankrupt)
    .sort((a, b) => a.seatIndex - b.seatIndex)
  const target = targets.find(candidate => candidate.id === targetId)
  const validAssets = (assets: TradeAssets, owner: PlayerState) => (
    Number.isSafeInteger(assets.cash) && assets.cash >= 0 && assets.cash <= owner.cash
    && assets.tileIds.every(id => game.properties[id]?.ownerId === owner.id)
  )
  const available = !!target && connectionStatus === 'connected' && validAssets(offered, player) && validAssets(requested, target)
    && offered.cash + requested.cash + offered.tileIds.length + requested.tileIds.length > 0

  return (
    <Dialog title="发起交易" onClose={onClose} className="mo-trade-dialog">
      <form className="mo-form" onSubmit={event => {
        event.preventDefault()
        if (available && sendMessage({ type: 'offer_trade', toPlayerId: targetId, offered, requested })) onClose()
      }}>
        <label>交易对象
          <select required value={target?.id ?? ''} onChange={event => {
            setTargetId(event.currentTarget.value)
            setRequested(emptyAssets)
          }}>
            <option value="" disabled>选择一位玩家</option>
            {targets.map(candidate => <option key={candidate.id} value={candidate.id}>{candidate.name}</option>)}
          </select>
        </label>
        <div className="mo-trade-columns">
          <TradeAssetFields title="你提供" player={player} game={game} tiles={tiles} assets={offered} onChange={setOffered} />
          {target && <TradeAssetFields title={`向 ${target.name} 索取`} player={target} game={game} tiles={tiles} assets={requested} onChange={setRequested} />}
        </div>
        <div className="mo-dialog-actions">
          <button type="button" onClick={onClose}>关闭</button>
          <button type="submit" className="mo-primary" disabled={!available}>发送交易</button>
        </div>
      </form>
    </Dialog>
  )
}
