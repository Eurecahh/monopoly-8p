import type { GameState, TileDef } from '@monopoly/shared'
import { Dialog, money, PlayerMark } from './gameUi'

export interface GameOverModalProps {
  game: GameState
  tiles: readonly TileDef[]
  onReturnToLobby: () => void
}

export function GameOverModal({ game, tiles, onReturnToLobby }: GameOverModalProps) {
  if (game.status !== 'finished') return null

  const ranks = game.players.map(player => {
    const assets = tiles.reduce((sum, tile) => {
      const property = game.properties[tile.id]
      if (!('price' in tile) || property?.ownerId !== player.id) return sum
      const buildings = tile.type === 'property' ? property.level * tile.buildCost : 0
      const mortgage = property.mortgaged ? Math.ceil(tile.mortgageValue * 1.1) : 0
      return sum + tile.price + buildings - mortgage
    }, player.cash)
    return { player, assets }
  }).sort((a, b) => Number(a.player.bankrupt) - Number(b.player.bankrupt)
    || b.assets - a.assets || a.player.seatIndex - b.player.seatIndex)
  const winner = game.players.find(player => player.id === game.winnerId)

  return (
    <Dialog title={winner ? `${winner.name} 获胜` : '对局结束'} className="mo-game-over">
      <table className="mo-leaderboard">
        <caption>终局排行榜</caption>
        <thead><tr><th scope="col">排名</th><th scope="col">玩家</th><th scope="col">总资产</th><th scope="col">状态</th></tr></thead>
        <tbody>
          {ranks.map(({ player, assets }, index) => (
            <tr key={player.id} data-winner={player.id === game.winnerId}>
              <td>{index + 1}</td><td><PlayerMark player={player} /><span>{player.name}</span></td>
              <td>{money(assets)}</td><td>{player.bankrupt ? '破产' : '存活'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mo-dialog-actions"><button className="mo-primary" type="button" onClick={onReturnToLobby}>返回大厅</button></div>
    </Dialog>
  )
}
