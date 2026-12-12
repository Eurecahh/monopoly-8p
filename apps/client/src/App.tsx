import { useEffect, useLayoutEffect, useState } from 'react'
import { CHARACTERS, MAPS } from '@monopoly/shared'
import { BoardCanvas } from './canvas'
import { GameLayout, LobbyView } from './components'
import { InternetGame } from './net/internetGame'
import type { InternetOptions } from './net/internetGame'
import { OfflineGame } from './net/offlineGame'
import { WsClient } from './net/wsClient'
import { canManageTurn, GameStoreProvider, getHighlightedTileIds, useGameStore } from './store/gameStore'

interface GameAppProps {
  client: WsClient | OfflineGame | InternetGame
  onInternet: (options: InternetOptions) => void
  onOffline: (name: string, mapId: number) => void
  onLeave: () => void
}

function GameApp({ client, onOffline, onInternet, onLeave }: GameAppProps) {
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

  if (client instanceof InternetGame && !gameState) {
    return <main className="mo-ui mo-lobby">
      <section className="mo-panel mo-form mo-waiting">
        <h2 role="status">{client.host ? '正在创建互联网房间…' : '正在连接房主…'}</h2>
        <p className="mo-muted">连接不通时会自动切换线路，请保持游戏在前台。</p>
        <button type="button" onClick={onLeave}>取消</button>
      </section>
    </main>
  }

  if (!state.roomId || !gameState || gameState.status === 'lobby') {
    return <LobbyView onInternet={onInternet} onConnect={connect} onOffline={onOffline} onLeaveRoom={onLeave} />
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
  const [local, setLocal] = useState<OfflineGame | InternetGame | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const client = local ?? online
  function exit(message?: string) {
    setNotice(message ?? null)
    setLocal(null)
  }
  return (
    <GameStoreProvider key={local ? 'local' : 'online'} sendMessage={client.send} initialState={{
      serverUrl: online.serverUrl, offline: local instanceof OfflineGame,
      invite: local instanceof InternetGame ? local.code : null, errorMessage: local ? null : notice,
    }}>
      <GameApp client={client} onOffline={(name, mapId) => setLocal(new OfflineGame(name, mapId))}
        onInternet={options => setLocal(new InternetGame(options, exit))}
        onLeave={local ? () => exit() : online.returnToLobby} />
    </GameStoreProvider>
  )
}
