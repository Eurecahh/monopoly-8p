import { useState } from 'react'
import type { GameState, TileDef } from '@monopoly/shared'
import { useGameStore } from '../store/gameStore'
import { Dialog, money, PlayerMark, tileName } from './gameUi'

export interface AuctionModalProps {
  game: GameState
  tiles: readonly TileDef[]
}

export function AuctionModal({ game, tiles }: AuctionModalProps) {
  const { state: { playerId, connectionStatus }, sendMessage } = useGameStore()
  const [amount, setAmount] = useState('')
  const auction = game.auction
  if (!auction) return null

  const player = game.players.find(candidate => candidate.id === playerId)
  const next = game.players.find(candidate => candidate.id === auction.currentBidderId)
  const leader = game.players.find(candidate => candidate.id === auction.highestBidderId)
  const canBid = connectionStatus === 'connected' && player && !player.bankrupt && player.id === auction.currentBidderId
  const minimum = auction.highestBid + 1
  const numericAmount = Number(amount)
  const tile = tiles.find(candidate => candidate.id === auction.tileId)

  return (
    <Dialog title={`竞拍 · ${tileName(tiles, auction.tileId)}`}>
      <div className="mo-auction-summary">
        <div><small>当前最高出价</small><strong>{money(auction.highestBid)}</strong></div>
        <div><small>最高出价者</small><strong>{leader?.name ?? '暂无出价'}</strong></div>
        <div><small>轮到</small><strong>{next?.id === playerId ? '你' : next?.name ?? '等待中'}</strong></div>
        {tile && 'price' in tile && <div><small>地块标价</small><strong>{money(tile.price)}</strong></div>}
      </div>
      <ul className="mo-bidder-list" aria-label="竞拍玩家">
        {[...game.players].sort((a, b) => a.seatIndex - b.seatIndex).map(candidate => {
          const participating = auction.activeBidderIds.includes(candidate.id)
          return (
            <li key={candidate.id} data-out={!participating && candidate.id !== leader?.id}>
              <PlayerMark player={candidate} /><span>{candidate.name}</span>
              {candidate.id === next?.id && <span className="mo-tag" data-tone="gold">出价中</span>}
              {candidate.id === leader?.id && <span className="mo-tag" data-tone="mint">领先</span>}
            </li>
          )
        })}
      </ul>
      {canBid ? (
        <form className="mo-form" onSubmit={event => {
          event.preventDefault()
          if (Number.isSafeInteger(numericAmount) && numericAmount >= minimum && numericAmount <= player.cash
            && sendMessage({ type: 'auction_bid', amount: numericAmount })) setAmount('')
        }}>
          <div className="mo-controls-row mo-bid-increments">
            {[100, 300, 500].map(increment => (
              <button type="button" key={increment} disabled={auction.highestBid + increment > player.cash}
                onClick={() => {
                  if (sendMessage({ type: 'auction_bid', amount: auction.highestBid + increment })) setAmount('')
                }}>+{increment}</button>
            ))}
          </div>
          <label>自定义出价（可用现金 {money(player.cash)}）
            <input type="number" step={1} min={minimum} max={player.cash} required value={amount}
              placeholder={String(minimum)} onChange={event => setAmount(event.currentTarget.value)} />
          </label>
          <div className="mo-dialog-actions">
            <button type="button" onClick={() => sendMessage({ type: 'auction_pass' })}>放弃竞拍</button>
            <button type="submit" className="mo-primary"
              disabled={!Number.isSafeInteger(numericAmount) || numericAmount < minimum || numericAmount > player.cash}>提交出价</button>
          </div>
        </form>
      ) : <p className="mo-muted">{connectionStatus === 'connected' ? '等待当前玩家出价。' : '连接已中断。'}</p>}
    </Dialog>
  )
}
