import { useState } from 'react'
import type { ReactNode } from 'react'
import { MAPS } from '@monopoly/shared'
import type { TileDef } from '@monopoly/shared'
import { canManageTurn, isPlayerTargetCard, useGameStore } from '../store/gameStore'
import { ActionBar } from './ActionBar'
import { AuctionModal } from './AuctionModal'
import { GameOverModal } from './GameOverModal'
import { HandCardsPanel } from './HandCardsPanel'
import { LogAndChatPanel } from './LogAndChatPanel'
import { PlayerSidebar } from './PlayerSidebar'
import { TileInspector } from './TileInspector'
import { TradeModal } from './TradeModal'
import { ErrorToast } from './gameUi'

export interface GameLayoutProps {
  boardSlot: ReactNode
  tiles: readonly TileDef[]
  onReturnToLobby: () => void
}

export function GameLayout({ boardSlot, tiles, onReturnToLobby }: GameLayoutProps) {
  const { state, dispatch, sendMessage } = useGameStore()
  const [draft, setDraft] = useState<{ turn: number; targetId?: string } | null>(null)
  const game = state.gameState
  if (!game) return null

  const { playerId, pendingCard } = state
  const connected = state.connectionStatus === 'connected'
  const canTrade = connected && canManageTurn(game, playerId)
    && game.players.some(player => player.id !== playerId && !player.bankrupt)
  const pickCardPlayer = connected && isPlayerTargetCard(pendingCard)
  const currentDraft = draft?.turn === game.turnNumber && canTrade ? draft : null

  function selectCardPlayer(targetPlayerId: string) {
    if (pickCardPlayer && sendMessage({ type: 'use_card', cardType: pendingCard, targetPlayerId })) {
      dispatch({ type: 'set_pending_card', cardType: null })
    }
  }

  function openTrade(targetId?: string) {
    if (!canTrade || !game) return
    dispatch({ type: 'set_pending_card', cardType: null })
    setDraft({ targetId, turn: game.turnNumber })
  }

  return (
    <main className="mo-ui mo-game">
      <header className="mo-game-header">
        <div className="mo-game-brand"><span aria-hidden="true">◆</span><h1>大富翁</h1></div>
        <div className="mo-game-room"><strong>{MAPS[game.settings.mapId].name}</strong>{!state.offline && <span>{game.roomName}{!state.invite && ' · ' + game.roomId}</span>}</div>
        <span className={`mo-connection mo-connection--${state.connectionStatus}`} role="status">
          <i />{state.offline ? '离线对战' : connected ? '已连接' : state.connectionStatus === 'connecting' ? '连接中' : '离线'}
        </span>
      </header>
      {state.invite && !connected && <div className="mo-toast" role="status">
        正在恢复互联网连接… <button type="button" onClick={onReturnToLobby}>{game.hostId === playerId ? '解散房间' : '退出房间'}</button>
      </div>}
      <div className="mo-game-grid">
        <PlayerSidebar game={game} playerId={playerId} selectionMode={pickCardPlayer ? 'card' : canTrade ? 'trade' : undefined}
          onSelectPlayer={pickCardPlayer ? selectCardPlayer : openTrade} />
        <section className="mo-board-frame" aria-label="棋盘">{boardSlot}</section>
        <div className="mo-game-tools">
          <ActionBar game={game} tiles={tiles} canTrade={canTrade} onTrade={() => openTrade()} onLeaveRoom={onReturnToLobby} />
          <TileInspector game={game} tiles={tiles} />
          <HandCardsPanel game={game} tiles={tiles} onSelectPlayerTarget={selectCardPlayer} />
          <LogAndChatPanel game={game} />
        </div>
      </div>
      {game.auction && <AuctionModal game={game} tiles={tiles} key={game.auction.tileId} />}
      {(currentDraft || game.tradeOffer) && (
        <TradeModal game={game} tiles={tiles} draftOpen={!!currentDraft} initialTargetId={currentDraft?.targetId}
          onClose={() => setDraft(null)} key={game.tradeOffer?.id ?? currentDraft?.targetId ?? 'draft'} />
      )}
      <GameOverModal game={game} tiles={tiles} onReturnToLobby={onReturnToLobby} />
      <ErrorToast />
    </main>
  )
}
