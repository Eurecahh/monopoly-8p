import { MAX_PLAYERS } from '@monopoly/shared'
import type { GameState } from '@monopoly/shared'
import { getDecisionPlayer } from '../store/gameStore'
import { money, PlayerMark, SectionHeading } from './gameUi'

export interface PlayerSidebarProps {
  game: GameState
  playerId: string | null
  selectionMode?: 'card' | 'trade'
  onSelectPlayer?: (playerId: string) => void
}

export function PlayerSidebar({ game, playerId, selectionMode, onSelectPlayer }: PlayerSidebarProps) {
  const propertyCounts = new Map<string, number>()
  for (const property of Object.values(game.properties)) {
    const ownerId = property?.ownerId
    if (ownerId) propertyCounts.set(ownerId, (propertyCounts.get(ownerId) ?? 0) + 1)
  }
  const rows = [...game.players].sort((a, b) => a.seatIndex - b.seatIndex)
  const activePlayerId = getDecisionPlayer(game)?.id

  return (
    <aside className="mo-panel mo-players">
      <SectionHeading aside={`${rows.filter(player => !player.bankrupt).length}/${rows.length || MAX_PLAYERS}`}>玩家席</SectionHeading>
      {selectionMode === 'card' && <p className="mo-target-label">点选一位道具目标</p>}
      <ul className="mo-player-list">
        {rows.map(player => {
          const active = activePlayerId === player.id
          const selectable = !!onSelectPlayer && !!selectionMode && player.id !== playerId && !player.bankrupt
          const content = (
            <>
              <div className="mo-player-top">
                <PlayerMark player={player} />
                <span className="mo-player-name" title={player.name}>{player.name}{player.id === playerId && <small> · 你</small>}</span>
                {active && <span className="mo-turn-dot" aria-label="当前行动者" title="当前行动者" />}
              </div>
              <div className="mo-player-stats">
                <strong>{money(player.cash)}</strong><span>{propertyCounts.get(player.id) ?? 0} 块地产</span>
              </div>
              <div className="mo-player-tags">
                {player.bankrupt && <span className="mo-tag" data-tone="red">破产</span>}
                {player.isBot && <span className="mo-tag">AI</span>}
                {player.autoManaged && !player.isBot && <span className="mo-tag" data-tone="gold">托管</span>}
                {!player.connected && <span className="mo-tag" data-tone="red">离线</span>}
                {player.jailTurns > 0 && <span className="mo-tag" data-tone="red">监狱 {player.jailTurns}</span>}
                {player.hospitalTurns > 0 && <span className="mo-tag" data-tone="red">医院 {player.hospitalTurns}</span>}
                {player.turtleTurns > 0 && <span className="mo-tag" data-tone="mint">乌龟 {player.turtleTurns}</span>}
                {player.freeRentShield && <span className="mo-tag" data-tone="mint">免租盾</span>}
              </div>
            </>
          )
          return (
            <li key={player.id} className={`mo-player-row ${active ? 'mo-player-row--active' : ''} ${player.bankrupt ? 'mo-player-row--bankrupt' : ''}`}>
              {selectable ? (
                <button type="button" className="mo-player-body mo-player-body--selectable"
                  aria-label={selectionMode === 'trade' ? `向 ${player.name} 发起交易` : `对 ${player.name} 使用道具`}
                  onClick={() => onSelectPlayer(player.id)}>{content}</button>
              ) : <div className="mo-player-body">{content}</div>}
            </li>
          )
        })}
      </ul>
    </aside>
  )
}
