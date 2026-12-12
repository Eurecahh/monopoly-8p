import { useEffect, useState } from 'react'
import { CHARACTERS, MAPS } from '@monopoly/shared'
import { BoardCanvas } from './canvas'
import { GameLayout, LobbyView } from './components'
import { WsClient } from './net/wsClient'
import { canManageTurn, GameStoreProvider, getHighlightedTileIds, useGameStore } from './store/gameStore'

function GameApp({ client }: { client: WsClient }) {
  const { state, dispatch, handleServerMessage, selectTile, sendMessage } = useGameStore()
  const { gameState, playerId, pendingCard, connectionStatus } = state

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
    return <LobbyView onConnect={client.connect} onLeaveRoom={client.returnToLobby} />
  }

  const tiles = MAPS[gameState.settings.mapId].tiles
  return (
    <GameLayout tiles={tiles} onReturnToLobby={client.returnToLobby} boardSlot={
      <>
        {connectionStatus === 'disconnected' && gameState.status === 'playing' && (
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
  const [client] = useState(() => new WsClient())
  return (
    <GameStoreProvider sendMessage={client.send} initialState={{ serverUrl: client.serverUrl }}>
      <GameApp client={client} />
    </GameStoreProvider>
  )
}
