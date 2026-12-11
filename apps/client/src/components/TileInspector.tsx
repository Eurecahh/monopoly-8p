import type { CSSProperties } from 'react'
import { ITEM_CARDS, MAX_HAND_CARDS, MAX_PROPERTY_LEVEL } from '@monopoly/shared'
import type { GameState, PropertyState, TileDef } from '@monopoly/shared'
import { canManageTurn, useGameStore } from '../store/gameStore'
import { cardSymbols, money, SectionHeading, tileGroups, tileName, tileTypeNames } from './gameUi'

type PurchasableTile = Extract<TileDef, { price: number }>

function RentTable({ tile, property, ownedGroup, completeColorGroup }: {
  tile: PurchasableTile
  property?: PropertyState
  ownedGroup: number
  completeColorGroup: boolean
}) {
  const labels = tile.type === 'property' ? ['空地', '1 栋', '2 栋', '3 栋', '4 栋', '酒店']
    : tile.type === 'railroad' ? ['1 条', '2 条', '3 条', '4 条'] : ['1 家', '2 家']
  const values = tile.type === 'utility' ? tile.rentMultipliers.map(value => `骰点 × ${value}`)
    : tile.rents.map(rent => money(completeColorGroup ? Math.round(rent * 1.5) : rent))
  const active = property?.ownerId && !property.mortgaged ? tile.type === 'property' ? property.level : ownedGroup - 1 : -1

  return (
    <table className="mo-rents">
      <caption>租金</caption>
      <thead><tr>{labels.map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
      <tbody><tr>{values.map((value, index) => <td key={labels[index]} data-current={index === active}>{value}</td>)}</tr></tbody>
    </table>
  )
}

export interface TileInspectorProps {
  game: GameState
  tiles: readonly TileDef[]
}

export function TileInspector({ game, tiles }: TileInspectorProps) {
  const { state, sendMessage } = useGameStore()
  const player = game.players.find(candidate => candidate.id === state.playerId)
  const tile = tiles.find(candidate => candidate.id === state.selectedTileId)
  const property = tile && game.properties[tile.id]
  const owner = game.players.find(candidate => candidate.id === property?.ownerId)
  const atShop = tiles.some(candidate => candidate.id === player?.position && candidate.type === 'card_shop')
  const connected = state.connectionStatus === 'connected'
  const active = game.status === 'playing' && connected && player && !player.bankrupt
  const sameGroup = tile && 'colorGroup' in tile
    ? tiles.filter(candidate => 'colorGroup' in candidate && candidate.colorGroup === tile.colorGroup) : []
  const ownedGroup = sameGroup.filter(candidate => owner && game.properties[candidate.id]?.ownerId === owner.id).length
  const manage = active && owner?.id === player.id && canManageTurn(game, player.id)
  const completeColorGroup = tile?.type === 'property' && !!owner && ownedGroup === sameGroup.length
  const canBuildOnTile = tile?.type === 'property' && property && player && owner?.id === player.id
    && !property.mortgaged && property.level < MAX_PROPERTY_LEVEL
  const reservedCash = game.auction && game.auction.highestBidderId === player?.id ? game.auction.highestBid : 0

  return (
    <section className="mo-panel mo-inspector">
      <SectionHeading>地块详情</SectionHeading>
      {tile ? (
        <>
          <div className="mo-tile-heading">
            {'colorGroup' in tile && <i style={{ '--tile-color': tileGroups[tile.colorGroup].color } as CSSProperties} />}
            <h3>{tile.name}</h3>
            <span className="mo-tag">{'colorGroup' in tile ? tileGroups[tile.colorGroup].name : tileTypeNames[tile.type]}</span>
            {property?.hasRoadblock && <span className="mo-tag" data-tone="red">路障</span>}
          </div>
          {'price' in tile && (
            <>
              <dl className="mo-facts mo-facts--tile">
                <div><dt>标价</dt><dd>{money(tile.price)}</dd></div>
                <div><dt>拥有者</dt><dd>{owner?.name ?? '未售出'}</dd></div>
                {tile.type === 'property' && <div><dt>建筑</dt><dd>{property?.level === 5 ? '酒店' : `${property?.level ?? 0} 级`}</dd></div>}
                {property?.mortgaged && <div><dt>状态</dt><dd>已抵押</dd></div>}
              </dl>
              <RentTable tile={tile} property={property} ownedGroup={ownedGroup} completeColorGroup={completeColorGroup} />
              {completeColorGroup && <p className="mo-muted">集齐同色组，全等级租金 ×1.5。</p>}
              {game.status === 'playing' && canBuildOnTile && player.position !== tile.id && (
                <p className="mo-muted">再次到达该地产可建造房屋。</p>
              )}
              {manage && property && (
                <div className="mo-controls-row mo-property-actions">
                  {canBuildOnTile && game.phase === 'turn_end' && game.pendingUpgradeTileId === tile.id
                    && player.position === tile.id && player.cash >= tile.buildCost && (
                    <button type="button" onClick={() => sendMessage({ type: 'upgrade_property', tileId: tile.id })}>
                      {property.level + 1 === MAX_PROPERTY_LEVEL ? '升级酒店' : '建造房屋'} · {money(tile.buildCost)}
                    </button>
                  )}
                  {!property.mortgaged && property.level === 0 && (
                    <button type="button" onClick={() => sendMessage({ type: 'mortgage_property', tileId: tile.id })}>
                      抵押 · {money(tile.mortgageValue)}
                    </button>
                  )}
                  {property.mortgaged && player.cash >= Math.ceil(tile.mortgageValue * 1.1) && (
                    <button type="button" onClick={() => sendMessage({ type: 'redeem_property', tileId: tile.id })}>
                      赎回 · {money(Math.ceil(tile.mortgageValue * 1.1))}
                    </button>
                  )}
                </div>
              )}
            </>
          )}
          {tile.type === 'tax' && <p className="mo-muted">到达时缴纳 {money(tile.amount)}。</p>}
          {tile.type === 'portal' && <p className="mo-muted">传送至{tileName(tiles, tile.destinationTileId)}。</p>}
        </>
      ) : <p className="mo-muted">点击棋盘上的地块查看详情。</p>}
      {(atShop || tile?.type === 'card_shop') && (
        <div className="mo-shop">
          <h3>道具购买</h3>
          {player && player.cards.length >= MAX_HAND_CARDS && <p className="mo-muted">手牌已满。</p>}
          {!atShop && game.currentPlayerId !== state.playerId && <p className="mo-muted">轮到你行动或停在道具屋时可购买。</p>}
          <div className="mo-shop-grid">
            {ITEM_CARDS.map(card => (
              <button type="button" key={card.type} title={card.description}
                disabled={!active || (!atShop && game.currentPlayerId !== player.id) || player.cards.length >= MAX_HAND_CARDS
                  || player.cash - reservedCash < card.price}
                onClick={() => sendMessage({ type: 'buy_card', cardType: card.type })}>
                <span aria-hidden="true">{cardSymbols[card.type]}</span> {card.name}<small>{money(card.price)}</small>
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  )
}
