import type { TileDef } from '../types/game.js'
import { DEFAULT_TILES } from './tiles.js'

const regions = [
  ['环游中国', ''],
  ['江南水巷', '乌篷埠 采莲街 双桥 枫泾镇 鱼市 荷塘里 青瓷坊 春茶园 杏花渡 石库门 藕香榭 丝绸行 雨花台 评弹馆 白墙巷 织锦街 听潮楼 烟雨廊 桂花弄 画舫湾 湖心亭 望江楼'],
  ['雪原列车', '鹿角村 木屋营 松林场 炉火镇 松果巷 雪橇站 冰钓湾 山莓园 北风坡 温泉谷 银松岭 白桦街 冰灯会 瞭望台 猎户村 滑雪场 雾凇岛 冰河桥 星芒湖 冰晶宫 极光塔 雪峰城'],
  ['海岛假日', '椰子摊 贝壳湾 潜水铺 海盐田 沙滩吧 珊瑚礁 落日滩 帆船埠 花环巷 蓝洞岛 灯塔角 白帆街 鹦鹉林 月牙湾 火山口 巨浪滩 海龟岛 鲸歌湾 珍珠港 潮汐桥 水晶岛 云海阁'],
  ['丝路商队', '驼铃铺 风沙村 胡杨林 瓜果集 古井台 葡萄庄 红石谷 月泉镇 烽火台 飞天窟 玉石坊 彩陶巷 骏马场 香料街 繁星营 金沙丘 绿洲城 古关口 琉璃坊 天山池 云中堡 黄金宫'],
  ['云上仙山', '松风渡 青藤村 白鹤滩 竹海居 清泉台 流萤谷 丹霞岭 观星阁 千层瀑 金顶寺 灵芝园 紫竹林 云梯口 藏书楼 听雨轩 剑池峰 桃源谷 龙门峡 天池畔 望月台 飞云殿 凌霄宫'],
  ['霓虹都会', '早餐车 旧书巷 电玩街 录音棚 快闪店 创意园 美术馆 地下城 天台吧 直播间 设计坊 音乐厅 体育场 时装街 摩天轮 星光桥 电影城 未来馆 数据港 金融街 观景塔 天空城'],
  ['星际远航', '月尘营 探测站 氧气舱 陨石坑 轨道环 发射台 光帆港 冰晶矿 星空舱 太空农场 月球村 火星城 虹光带 彗星湾 引力井 苍穹站 星云街 时空桥 量子塔 银心港 银河城 星门殿'],
  ['田园丰收', '稻草村 磨坊桥 竹筏埠 番茄棚 蔬果集 奶酪坊 蜂蜜园 向日坡 茶田里 牧羊谷 草莓园 风车丘 稻花湾 苹果庄 花生屯 鱼塘街 麦浪原 葡萄谷 森林屋 四季庄 丰收镇 金穗城'],
  ['奇趣乐园', '泡泡摊 糖果铺 木偶街 彩虹桥 小火车 魔术屋 迷宫园 水花池 灯笼巷 木马场 飞椅台 海盗湾 玩具城 旋风谷 梦剧场 花车街 烟火台 童话镇 云霄轨 星空幕 欢乐塔 梦想堡'],
]

const modes = [
  ['漫游', '标准房价与租金'],
  ['安居', '普通地产售价与抵押额降低两成'],
  ['基建', '建房费用减半'],
  ['黄金周', '普通地产租金提高三成'],
  ['交通圈', '车站租金翻倍'],
  ['能源城', '公共事业租金翻倍'],
  ['免税港', '两处税区改为机会和命运'],
  ['集市', '两处税区改为道具屋'],
  ['避暑季', '普通地产租金降低三成，税额减半'],
  ['风云变幻', '税额翻倍，建房费用降低三成'],
]

function applyMode(tile: TileDef, mode: number): TileDef {
  if (tile.type === 'property') {
    if (mode === 1) return { ...tile, price: tile.price * 0.8, mortgageValue: tile.mortgageValue * 0.8 }
    if (mode === 2 || mode === 9) return { ...tile, buildCost: Math.round(tile.buildCost * (mode === 2 ? 0.5 : 0.7)) }
    if (mode === 3 || mode === 8) {
      const scale = (rent: number) => Math.round(rent * (mode === 3 ? 1.3 : 0.7))
      const [a, b, c, d, e, f] = tile.rents
      return { ...tile, rents: [scale(a), scale(b), scale(c), scale(d), scale(e), scale(f)] }
    }
  }
  if (tile.type === 'railroad' && mode === 4) return { ...tile, rents: [500, 1000, 2000, 4000] }
  if (tile.type === 'utility' && mode === 5) return { ...tile, rentMultipliers: [80, 200] }
  if (tile.type === 'tax') {
    if (mode === 6) return tile.id === 4
      ? { id: tile.id, type: 'chance', name: '机会' }
      : { id: tile.id, type: 'fate', name: '命运' }
    if (mode === 7) return { id: tile.id, type: 'card_shop', name: '道具屋' }
    if (mode === 8 || mode === 9) return { ...tile, amount: tile.amount * (mode === 8 ? 0.5 : 2) }
  }
  return tile
}

function buildTiles(mapId: number, mode: number, names: string[]): readonly TileDef[] {
  if (mapId === 0) return DEFAULT_TILES
  // Keep the four corners and the shop targeted by event cards in place.
  const slots = DEFAULT_TILES.filter(tile => tile.id % 10 !== 0 && tile.type !== 'card_shop')
  const order = slots.map(tile => tile.id)
  let seed = mapId
  for (let i = order.length - 1; i > 0; i--) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    const j = seed % (i + 1)
    const other = order[j]
    order[j] = order[i]
    order[i] = other
  }
  const ids = new Map(slots.map((tile, i) => [tile.id, order[i]]))
  let property = 0
  return DEFAULT_TILES.map(source => {
    const tile = applyMode(source, mode)
    const id = ids.get(tile.id) ?? tile.id
    if (tile.type === 'portal') return { ...tile, id, destinationTileId: ids.get(tile.destinationTileId)! }
    const name = tile.type === 'property' ? names[property++] || tile.name : tile.name
    return { ...tile, id, name }
  }).sort((a, b) => a.id - b.id)
}

export const MAPS = regions.flatMap(([region, places], index) =>
  modes.map(([mode, description], variant) => {
    const id = index * modes.length + variant
    return { id, region, mode, name: region + ' · ' + mode, description, tiles: buildTiles(id, variant, places.split(' ')) }
  }),
)
