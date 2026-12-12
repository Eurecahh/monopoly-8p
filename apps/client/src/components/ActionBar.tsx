import { useEffect, useState } from 'react'
import { MAX_PROPERTY_LEVEL } from '@monopoly/shared'
import type { GameState, TileDef, TurnPhase } from '@monopoly/shared'
import { getDecisionPlayer, useGameStore } from '../store/gameStore'
import type { SpeedMultiplier } from '../store/gameStore'
import { Dialog, money, SectionHeading } from './gameUi'

const phaseLabels: Record<TurnPhase, string> = {
  waiting_roll: '掷骰', awaiting_buy: '购买地产', awaiting_auction: '竞拍',
  awaiting_trade: '处理交易', turn_end: '结束回合', game_over: '对局结束',
}

const speedOptions = [
  [1, '1×'], [2, '2×'], [4, '4×'], [0, '跳过'],
] as const satisfies ReadonlyArray<readonly [SpeedMultiplier, string]>

function TurnTimer({ startedAt, seconds, connected }: { startedAt: number; seconds: number; connected: boolean }) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    if (!connected) return
    const timer = window.setInterval(() => setNow(Date.now()), 250)
    return () => window.clearInterval(timer)
  }, [connected])

  if (!connected || !startedAt) return null
  const remaining = Math.min(seconds, Math.max(0, seconds - (now - startedAt) / 1000))
  return (
    <div className={`mo-timer ${remaining <= 8 ? 'mo-timer--urgent' : ''}`} title="按当前行动阶段估算">
      <progress value={remaining / seconds} max={1} aria-label="当前行动剩余时间" />
      <span>{Math.ceil(remaining)} 秒</span>
    </div>
  )
}

export interface ActionBarProps {
  game: GameState
  tiles: readonly TileDef[]
  canTrade: boolean
  onTrade: () => void
  onLeaveRoom: () => void
}

export function ActionBar({ game, tiles, canTrade, onTrade, onLeaveRoom }: ActionBarProps) {
  const { state, dispatch, sendMessage } = useGameStore()
  const [showSurrender, setShowSurrender] = useState(false)
  const [showLeaveRoom, setShowLeaveRoom] = useState(false)
  const player = game.players.find(candidate => candidate.id === state.playerId)
  const activePlayer = getDecisionPlayer(game)
  const connected = state.connectionStatus === 'connected'
  const hosting = state.invite && game.hostId === state.playerId
  const inGame = game.status === 'playing' && connected && !!player && !player.bankrupt
  const myTurn = inGame && game.currentPlayerId === player?.id
  const purchase = tiles.find(tile => tile.id === game.pendingPurchaseTileId)
  const upgradeTile = myTurn && game.phase === 'turn_end'
    ? tiles.find((tile): tile is Extract<TileDef, { type: 'property' }> => (
      tile.type === 'property' && tile.id === game.pendingUpgradeTileId
    )) : undefined
  const upgradeProperty = upgradeTile && game.properties[upgradeTile.id]
  const canAffordUpgrade = upgradeProperty && player && upgradeTile && player.cash >= upgradeTile.buildCost
  const limit = game.phase === 'awaiting_auction' ? game.settings.auctionTimeLimitSeconds
    : game.phase === 'awaiting_trade' ? game.settings.tradeTimeLimitSeconds : game.settings.turnTimeLimitSeconds

  return (
    <section className="mo-panel mo-action">
      <SectionHeading aside={`第 ${game.turnNumber} 回合`}>回合控制</SectionHeading>
      <div className="mo-current-turn">
        <strong>{activePlayer?.id === state.playerId ? '轮到你' : activePlayer?.name ?? '对局结束'}</strong>
        {game.phase && <span className="mo-tag" data-tone="gold">{phaseLabels[game.phase]}</span>}
      </div>
      {activePlayer && (activePlayer.isBot || activePlayer.autoManaged
        ? <p className="mo-muted mo-automatic-note">自动行动中</p>
        : <TurnTimer startedAt={state.decisionStartedAt} seconds={limit} connected={connected} />)}
      {!connected && <p className="mo-muted" role="status">连接已中断。</p>}
      {myTurn && game.phase === 'waiting_roll' && (
        <button type="button" className="mo-primary mo-wide mo-turn-button" onClick={() => sendMessage({ type: 'roll_dice' })}>⚄ 掷骰子</button>
      )}
      {myTurn && game.phase === 'awaiting_buy' && purchase && 'price' in purchase && (
        <div className="mo-phase-controls">
          <p>{purchase.name} <strong className="mo-numeric">{money(purchase.price)}</strong></p>
          <div className="mo-controls-row">
            <button type="button" className="mo-primary" disabled={!player || purchase.price > player.cash}
              onClick={() => sendMessage({ type: 'buy_property' })}>买下地产</button>
            <button type="button" onClick={() => sendMessage({ type: 'skip_property' })}>跳过并竞拍</button>
          </div>
        </div>
      )}
      {upgradeTile && upgradeProperty && (
        <div className="mo-phase-controls">
          <button type="button" className="mo-primary mo-wide" disabled={!canAffordUpgrade}
            onClick={() => sendMessage({ type: 'upgrade_property', tileId: upgradeTile.id })}>
            {upgradeProperty.level + 1 === MAX_PROPERTY_LEVEL ? '升级酒店' : '建造房屋'} · {upgradeTile.name} · {money(upgradeTile.buildCost)}
          </button>
          {!canAffordUpgrade && <p className="mo-muted">现金不足。</p>}
        </div>
      )}
      {myTurn && game.phase === 'turn_end' && (
        <button type="button" className={`mo-wide mo-turn-button${canAffordUpgrade ? '' : ' mo-primary'}`}
          onClick={() => sendMessage({ type: 'end_turn' })}>
          {game.extraRoll ? '进入额外掷骰' : '结束回合'}
        </button>
      )}
      <div className="mo-controls-row mo-secondary-controls">
        <button type="button" disabled={!canTrade} onClick={onTrade}>发起交易</button>
        <button type="button" aria-pressed={player?.autoManaged ?? false} disabled={!inGame}
          onClick={() => player && sendMessage({ type: 'set_auto_managed', autoManaged: !player.autoManaged })}>
          {player?.autoManaged ? '取消托管' : '开启托管'}
        </button>
        <button type="button" className="mo-danger-text" disabled={!inGame} onClick={() => setShowSurrender(true)}>认输</button>
        {game.status === 'playing' && (
          <button type="button" className="mo-danger-text" onClick={() => setShowLeaveRoom(true)}>退出房间</button>
        )}
      </div>
      <div className="mo-game-preferences">
        <div className="mo-preference-row">
          <span>动画</span>
          <div className="mo-segmented" role="group" aria-label="动画速度">
            {speedOptions.map(([speedMultiplier, label]) => (
              <button type="button" key={speedMultiplier} aria-pressed={state.speedMultiplier === speedMultiplier}
                onClick={() => dispatch({ type: 'set_speed_multiplier', speedMultiplier })}>{label}</button>
            ))}
          </div>
        </div>
        <div className="mo-controls-row">
          <label className="mo-switch"><input type="checkbox" checked={state.autoFollow}
            onChange={event => dispatch({ type: 'set_auto_follow', enabled: event.currentTarget.checked })} />自动跟随</label>
          <label className="mo-switch"><input type="checkbox" checked={!state.soundEnabled}
            onChange={event => dispatch({ type: 'set_sound_enabled', enabled: !event.currentTarget.checked })} />静音</label>
        </div>
      </div>
      {showSurrender && inGame && (
        <Dialog title="确认认输" onClose={() => setShowSurrender(false)}>
          <p>认输会立即宣告破产，并失去所有资产。</p>
          <div className="mo-dialog-actions">
            <button type="button" autoFocus onClick={() => setShowSurrender(false)}>继续游戏</button>
            <button type="button" className="mo-danger" onClick={() => {
              if (sendMessage({ type: 'declare_bankruptcy' })) setShowSurrender(false)
            }}>确认破产</button>
          </div>
        </Dialog>
      )}
      {showLeaveRoom && game.status === 'playing' && (
        <Dialog title="退出房间" onClose={() => setShowLeaveRoom(false)}>
          <p>{state.offline ? '退出后将结束本次离线对局。' : hosting ? '你是房主，退出将解散房间并结束所有人的对局。' : '退出后将清除重连会话，你的座位将由 AI 接管。'}</p>
          <div className="mo-dialog-actions">
            <button type="button" autoFocus onClick={() => setShowLeaveRoom(false)}>继续游戏</button>
            <button type="button" className="mo-danger" onClick={() => {
              setShowLeaveRoom(false)
              onLeaveRoom()
            }}>确认退出</button>
          </div>
        </Dialog>
      )}
    </section>
  )
}
