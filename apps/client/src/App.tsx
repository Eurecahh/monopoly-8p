import { useEffect, useLayoutEffect, useState } from 'react'
import { CHARACTERS, MAPS } from '@monopoly/shared'
import { BoardCanvas } from './canvas'
import { GameLayout, LobbyView } from './components'
import { OfflineGame } from './net/offlineGame'
import { WsClient } from './net/wsClient'
import { canManageTurn, GameStoreProvider, getHighlightedTileIds, useGameStore } from './store/gameStore'

interface GameAppProps {
  client: WsClient | OfflineGame
  onOffline: (name: string, mapId: number) => void
  onLeave: () => void
}

function GameApp({ client, onOffline, onLeave }: GameAppProps) {
  const { state, dispatch, handleServerMessage, selectTile, sendMessage } = useGameStore()
  const { gameState, playerId, pendingCard, connectionStatus } = state

  useLayoutEffect(() => {
    window.scrollTo(0, 0)
  }, [gameState?.status])

  const connect = client instanceof WsClient ? client.connect : undefined
  useEffect(() => client.start({
    onStatus: status => dispatch({ type: 'set_connection_status', status }),
    onMessage: handleServerMessage,
    onLeaveRoom: () => dispatch({ type: 'leave_room' }),
    onError: message => dispatch({ type: 'set_error', message }),
  }), [client, dispatch, handleServerMessage])

  useEffect(() => {
    if (!gameState || connectionStatus !== 'connected' || !canManageTurn(gameState, playerId)) return
    if (gameState.players.find(player => player.id === playerId)?.autoManaged) return
    const action = gameState.phase === 'waiting_roll' ? 'roll_dice'
      : gameState.phase === 'turn_end' ? 'end_turn' : null
    if (!action) return

    function handleKey(event: KeyboardEvent) {
      if (!action || event.code !== 'Space' || event.repeat || event.isComposing || event.defaultPrevented
        || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || document.querySelector('dialog[open]')) return
      const target = event.target
      if (target instanceof HTMLElement && (target.isContentEditable
        || target.closest('input, textarea, select, button, a, [role="button"]'))) return
      event.preventDefault()
      sendMessage({ type: action })
    }

    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [connectionStatus, gameState, playerId, sendMessage])

  if (!state.roomId || !gameState || gameState.status === 'lobby') {
    return <LobbyView onConnect={connect} onOffline={onOffline} onLeaveRoom={onLeave} />
  }

  const tiles = MAPS[gameState.settings.mapId].tiles
  return (
    <GameLayout tiles={tiles} onReturnToLobby={onLeave} boardSlot={
      <>
        {client instanceof WsClient && connectionStatus === 'disconnected' && gameState.status === 'playing' && (
          <div className="mo-controls-row">
            <button type="button" onClick={() => client.connect(client.serverUrl)}>重新连接</button>
          </div>
        )}
        <BoardCanvas state={gameState} tiles={tiles} characters={CHARACTERS}
          selectedTileId={state.selectedTileId}
          highlightedTileIds={getHighlightedTileIds(gameState, playerId, pendingCard, tiles)}
          speedMultiplier={state.speedMultiplier} autoFollowActivePlayer={state.autoFollow} onSelectTile={id => selectTile(id, tiles)} />
      </>
    } />
  )
}

export default function App() {
  const [online] = useState(() => new WsClient())
  const [offline, setOffline] = useState<OfflineGame | null>(null)
  const client = offline ?? online
  return (
    <GameStoreProvider key={offline ? 'local' : 'online'} sendMessage={client.send} initialState={{ serverUrl: online.serverUrl, offline: !!offline }}>
      <GameApp client={client} onOffline={(name, mapId) => setOffline(new OfflineGame(name, mapId))}
        onLeave={offline ? () => setOffline(null) : online.returnToLobby} />
    </GameStoreProvider>
  )
}
