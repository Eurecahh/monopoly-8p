import { MAX_HAND_CARDS } from '@monopoly/shared'
import type { GameState, ItemCardType, TileDef } from '@monopoly/shared'
import { canUseCard, getHighlightedTileIds, isPlayerTargetCard, isTileTargetCard, useGameStore } from '../store/gameStore'
import { cardDefinitions, cardSymbols, Dialog, PlayerMark, SectionHeading, tileName } from './gameUi'

export interface HandCardsPanelProps {
  game: GameState
  tiles: readonly TileDef[]
  onSelectPlayerTarget: (playerId: string) => void
}

export function HandCardsPanel({ game, tiles, onSelectPlayerTarget }: HandCardsPanelProps) {
  const { state: { playerId, pendingCard, connectionStatus }, dispatch, sendMessage, selectTile } = useGameStore()
  const player = game.players.find(candidate => candidate.id === playerId)
  const cards = player?.cards ?? []
  const connected = connectionStatus === 'connected'
  const validTileIds = getHighlightedTileIds(game, playerId, pendingCard, tiles)
  const possiblePlayers = game.players.filter(candidate => candidate.id !== playerId && !candidate.bankrupt)
  const tileTarget = isTileTargetCard(pendingCard)
  const playerTarget = isPlayerTargetCard(pendingCard)

  function clearSelection() {
    dispatch({ type: 'set_pending_card', cardType: null })
  }

  function chooseCard(cardType: ItemCardType) {
    if (cardType === 'free_rent' || cardType === 'equal_wealth') {
      if (sendMessage({ type: 'use_card', cardType })) clearSelection()
      return
    }
    dispatch({ type: 'set_pending_card', cardType: pendingCard === cardType ? null : cardType })
  }

  return (
    <section className="mo-panel mo-hand">
      <SectionHeading aside={`${cards.length}/${MAX_HAND_CARDS}`}>手牌</SectionHeading>
      {cards.length ? (
        <div className="mo-hand-grid">
          {cards.map((cardType, index) => (
            <button type="button" className="mo-hand-card" key={`${cardType}-${index}`}
              disabled={!connected || !canUseCard(game, playerId, cardType)}
              aria-pressed={pendingCard === cardType}
              title={cardDefinitions[cardType].description} onClick={() => chooseCard(cardType)}>
              <span aria-hidden="true">{cardSymbols[cardType]}</span><strong>{cardDefinitions[cardType].name}</strong>
            </button>
          ))}
        </div>
      ) : <p className="mo-muted">暂时没有手牌。</p>}
      {pendingCard && (tileTarget || playerTarget) && (
        <div className="mo-card-target">
          <div className="mo-selection-heading">
            <strong>{cardDefinitions[pendingCard].name}</strong>
            <button type="button" className="mo-icon-button" aria-label="取消选中道具" onClick={clearSelection}>×</button>
          </div>
          {tileTarget && (
            validTileIds.length ? <label>点击棋盘上高亮的目标格
              <select value="" aria-label="选择道具目标格" onChange={event => selectTile(Number(event.currentTarget.value), tiles)}>
                <option value="" disabled>也可从这里选择目标</option>
                {validTileIds.map(tileId => <option key={tileId} value={tileId}>{tileName(tiles, tileId)}</option>)}
              </select>
            </label> : <p className="mo-muted">当前没有可用目标格。</p>
          )}
          {playerTarget && (
            <>
              <p className="mo-muted">选择一位目标玩家。</p>
              <div className="mo-target-players">
                {possiblePlayers.map(candidate => (
                  <button type="button" key={candidate.id} onClick={() => onSelectPlayerTarget(candidate.id)}>
                    <PlayerMark player={candidate} /><span title={candidate.name}>{candidate.name}</span>
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      )}
      {pendingCard === 'remote_dice' && connected && (
        <Dialog title="遥控骰子" onClose={clearSelection}>
          <p>选择要前进的步数。</p>
          <div className="mo-dice-grid">
            {Array.from({ length: 12 }, (_, index) => index + 1).map(diceValue => (
              <button type="button" key={diceValue} onClick={() => {
                if (sendMessage({ type: 'use_card', cardType: pendingCard, diceValue })) clearSelection()
              }}>{diceValue}</button>
            ))}
          </div>
        </Dialog>
      )}
    </section>
  )
}
