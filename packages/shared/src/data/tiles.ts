import type { TileDef } from '../types/game.js'

export const DEFAULT_TILES: readonly TileDef[] = [
  { id: 0, name: '起点', type: 'start' },
  {
    id: 1, name: '淄博八大局', type: 'property', colorGroup: 'brown',
    price: 600, mortgageValue: 300, buildCost: 500, rents: [50, 200, 450, 850, 1300, 1900],
  },
  { id: 2, name: '机会', type: 'chance' },
  {
    id: 3, name: '柳州窑埠古镇', type: 'property', colorGroup: 'brown',
    price: 600, mortgageValue: 300, buildCost: 500, rents: [60, 250, 550, 1000, 1500, 2200],
  },
  { id: 4, name: '经营所得税', type: 'tax', amount: 1500 },
  {
    id: 5, name: '高铁枢纽站', type: 'railroad', colorGroup: 'railroad',
    price: 2000, mortgageValue: 1000, rents: [250, 500, 1000, 2000],
  },
  {
    id: 6, name: '泉州西街', type: 'property', colorGroup: 'lightblue',
    price: 1000, mortgageValue: 500, buildCost: 500, rents: [80, 350, 750, 1400, 2100, 2900],
  },
  { id: 7, name: '青石传送门', type: 'portal', destinationTileId: 36 },
  {
    id: 8, name: '苏州平江路', type: 'property', colorGroup: 'lightblue',
    price: 1000, mortgageValue: 500, buildCost: 500, rents: [90, 400, 800, 1500, 2300, 3200],
  },
  {
    id: 9, name: '扬州东关街', type: 'property', colorGroup: 'lightblue',
    price: 1200, mortgageValue: 600, buildCost: 500, rents: [100, 450, 900, 1650, 2500, 3500],
  },
  { id: 10, name: '监狱', type: 'jail' },
  {
    id: 11, name: '长沙橘子洲', type: 'property', colorGroup: 'pink',
    price: 1400, mortgageValue: 700, buildCost: 1000, rents: [120, 500, 1050, 1900, 2900, 4000],
  },
  {
    id: 12, name: '城市电网', type: 'utility', colorGroup: 'utility',
    price: 1500, mortgageValue: 750, rentMultipliers: [40, 100],
  },
  {
    id: 13, name: '武汉黄鹤楼', type: 'property', colorGroup: 'pink',
    price: 1400, mortgageValue: 700, buildCost: 1000, rents: [130, 550, 1150, 2050, 3100, 4300],
  },
  {
    id: 14, name: '南昌滕王阁', type: 'property', colorGroup: 'pink',
    price: 1600, mortgageValue: 800, buildCost: 1000, rents: [150, 600, 1250, 2250, 3400, 4600],
  },
  {
    id: 15, name: '国际机场', type: 'railroad', colorGroup: 'railroad',
    price: 2000, mortgageValue: 1000, rents: [250, 500, 1000, 2000],
  },
  {
    id: 16, name: '成都宽窄巷子', type: 'property', colorGroup: 'orange',
    price: 1800, mortgageValue: 900, buildCost: 1000, rents: [170, 650, 1400, 2500, 3700, 5000],
  },
  { id: 17, name: '道具屋', type: 'card_shop' },
  {
    id: 18, name: '重庆洪崖洞', type: 'property', colorGroup: 'orange',
    price: 1800, mortgageValue: 900, buildCost: 1000, rents: [180, 700, 1500, 2650, 3900, 5300],
  },
  {
    id: 19, name: '西安大雁塔', type: 'property', colorGroup: 'orange',
    price: 2000, mortgageValue: 1000, buildCost: 1000, rents: [200, 750, 1600, 2800, 4150, 5600],
  },
  { id: 20, name: '免费停车场', type: 'free_parking' },
  {
    id: 21, name: '杭州西湖', type: 'property', colorGroup: 'red',
    price: 2200, mortgageValue: 1100, buildCost: 1500, rents: [220, 850, 1750, 3150, 4600, 6100],
  },
  { id: 22, name: '命运', type: 'fate' },
  {
    id: 23, name: '南京夫子庙', type: 'property', colorGroup: 'red',
    price: 2200, mortgageValue: 1100, buildCost: 1500, rents: [230, 900, 1850, 3300, 4850, 6400],
  },
  {
    id: 24, name: '厦门鼓浪屿', type: 'property', colorGroup: 'red',
    price: 2400, mortgageValue: 1200, buildCost: 1500, rents: [250, 950, 1950, 3500, 5100, 6800],
  },
  {
    id: 25, name: '海港码头', type: 'railroad', colorGroup: 'railroad',
    price: 2000, mortgageValue: 1000, rents: [250, 500, 1000, 2000],
  },
  {
    id: 26, name: '青岛栈桥', type: 'property', colorGroup: 'yellow',
    price: 2600, mortgageValue: 1300, buildCost: 1500, rents: [280, 1000, 2100, 3750, 5400, 7200],
  },
  {
    id: 27, name: '大连星海广场', type: 'property', colorGroup: 'yellow',
    price: 2600, mortgageValue: 1300, buildCost: 1500, rents: [290, 1050, 2200, 3900, 5650, 7500],
  },
  {
    id: 28, name: '智慧水务', type: 'utility', colorGroup: 'utility',
    price: 1500, mortgageValue: 750, rentMultipliers: [40, 100],
  },
  {
    id: 29, name: '三亚天涯海角', type: 'property', colorGroup: 'yellow',
    price: 2800, mortgageValue: 1400, buildCost: 1500, rents: [310, 1100, 2350, 4150, 5950, 7900],
  },
  { id: 30, name: '进监狱', type: 'go_to_jail' },
  {
    id: 31, name: '广州塔', type: 'property', colorGroup: 'green',
    price: 3000, mortgageValue: 1500, buildCost: 2000, rents: [340, 1200, 2550, 4500, 6400, 8500],
  },
  {
    id: 32, name: '深圳莲花山', type: 'property', colorGroup: 'green',
    price: 3000, mortgageValue: 1500, buildCost: 2000, rents: [350, 1250, 2650, 4700, 6700, 8900],
  },
  { id: 33, name: '医院', type: 'hospital' },
  {
    id: 34, name: '香港太平山顶', type: 'property', colorGroup: 'green',
    price: 3200, mortgageValue: 1600, buildCost: 2000, rents: [380, 1350, 2850, 5000, 7100, 9400],
  },
  {
    id: 35, name: '磁悬浮站', type: 'railroad', colorGroup: 'railroad',
    price: 2000, mortgageValue: 1000, rents: [250, 500, 1000, 2000],
  },
  { id: 36, name: '霓虹传送门', type: 'portal', destinationTileId: 7 },
  {
    id: 37, name: '上海外滩', type: 'property', colorGroup: 'darkblue',
    price: 3500, mortgageValue: 1750, buildCost: 2000, rents: [430, 1500, 3150, 5500, 7700, 10200],
  },
  { id: 38, name: '繁华地段税', type: 'tax', amount: 1000 },
  {
    id: 39, name: '北京故宫', type: 'property', colorGroup: 'darkblue',
    price: 4000, mortgageValue: 2000, buildCost: 2000, rents: [500, 1700, 3500, 6100, 8500, 11200],
  },
]
