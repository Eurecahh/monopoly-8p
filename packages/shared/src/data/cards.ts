import { travelEvents } from './travelEvents.js'
import type { EventCardDef, ItemCardDef } from '../types/game.js'

export const ITEM_CARDS: readonly ItemCardDef[] = [
  { type: 'remote_dice', name: '遥控骰子', description: '选定 1 到 12 步，立即按指定步数前进。', price: 700 },
  { type: 'roadblock', name: '路障卡', description: '在指定格放置路障，拦住第一个经过的玩家。', price: 400 },
  { type: 'turtle', name: '乌龟卡', description: '让另一位玩家接下来 3 回合掷骰只走 1 格。', price: 550 },
  { type: 'free_rent', name: '免租卡', description: '免付下一次应付的租金。', price: 800 },
  { type: 'equal_wealth', name: '均富卡', description: '汇总仍在游戏中的玩家现金，再平均分配给这些玩家。', price: 1200 },
  { type: 'build_upgrade', name: '升级卡', description: '免费将自己的一处未抵押地产升一级。', price: 1000 },
  { type: 'tax_audit', name: '查税卡', description: '指定另一位玩家缴纳其现有现金的 15%。', price: 900 },
  { type: 'teleport', name: '传送卡', description: '立即传送到指定格。', price: 1100 },
]

export const EVENT_CARDS: readonly EventCardDef[] = [
  ...travelEvents(ITEM_CARDS),
  {
    id: 'chance_night_market', deck: 'chance', name: '夜市爆单',
    description: '烤串摊排到了街对面，你分到 800 元。',
    effect: { type: 'cash', amount: 800 },
  },
  {
    id: 'chance_sign_reprint', deck: 'chance', name: '招牌少一撇',
    description: '印好的招牌把「大富翁」写成了「太富翁」，重印花费 600 元。',
    effect: { type: 'cash', amount: -600 },
  },
  {
    id: 'chance_group_photo', deck: 'chance', name: '合影排长队',
    description: '你租来的财神玩偶成了合影热门，向其他玩家各收 120 元。',
    effect: { type: 'cash_per_player', amount: 120 },
  },
  {
    id: 'chance_milk_tea', deck: 'chance', name: '奶茶我来请',
    description: '一句「我请」被全桌听见了，向其他玩家各支付 100 元。',
    effect: { type: 'cash_per_player', amount: -100 },
  },
  {
    id: 'chance_opening_ceremony', deck: 'chance', name: '开张剪彩',
    description: '主持人还等着你剪彩。前往起点并领取起点奖金。',
    effect: { type: 'move_to', tileId: 0, collectStartBonus: true },
  },
  {
    id: 'chance_shop_invitation', deck: 'chance', name: '老板留了新品',
    description: '道具屋老板把新货藏在柜台下面。直接前往道具屋。',
    effect: { type: 'move_to', tileId: 17, collectStartBonus: false },
  },
  {
    id: 'chance_alley_shortcut', deck: 'chance', name: '抄条近路',
    description: '送餐小哥顺手给你指了条近路，前进 4 格。',
    effect: { type: 'move_by', steps: 4 },
  },
  {
    id: 'chance_forgot_receipt', deck: 'chance', name: '发票落店里了',
    description: '刚走出门，老板举着发票追了出来。后退 1 格。',
    effect: { type: 'move_by', steps: -1 },
  },
  {
    id: 'chance_fake_permit', deck: 'chance', name: '盖章露馅',
    description: '你把奶茶店的集点章盖在了营业执照上。直接进监狱。',
    effect: { type: 'go_to_jail' },
  },
  {
    id: 'chance_burst_pipe', deck: 'chance', name: '楼上漏水',
    description: '楼下开始拿锅接水。每栋房屋支付 180 元，每座酒店支付 700 元。',
    effect: { type: 'property_repairs', perHouse: 180, perHotel: 700 },
  },
  {
    id: 'chance_dice_prize', deck: 'chance', name: '庙会套圈',
    description: '最后一个圈套中了老板的镇摊奖，获得一枚遥控骰子。',
    effect: { type: 'receive_item', cardType: 'remote_dice' },
  },
  {
    id: 'chance_big_coupon', deck: 'chance', name: '券王驾到',
    description: '收银员翻出一张皱巴巴的压箱底优惠券。获得一张免租卡。',
    effect: { type: 'receive_item', cardType: 'free_rent' },
  },
  {
    id: 'fate_live_stream', deck: 'fate', name: '直播意外走红',
    description: '你本想直播盘点库存，观众却爱看你拨算盘。获得 1100 元。',
    effect: { type: 'cash', amount: 1100 },
  },
  {
    id: 'fate_cracked_screen', deck: 'fate', name: '财神爷碎屏',
    description: '举着手机扫红包太用力，换屏花费 1100 元。',
    effect: { type: 'cash', amount: -1100 },
  },
  {
    id: 'fate_found_change', deck: 'fate', name: '旧袄藏钱',
    description: '换季整理衣柜，从棉袄里摸出 450 元。',
    effect: { type: 'cash', amount: 450 },
  },
  {
    id: 'fate_refund_orders', deck: 'fate', name: '甜粽咸粽装反了',
    description: '两拨客人同时找上门，你支付退款 550 元。',
    effect: { type: 'cash', amount: -550 },
  },
  {
    id: 'fate_birthday_money', deck: 'fate', name: '生日凑个整',
    description: '朋友们忘了买蛋糕，改发红包。向其他玩家各收 100 元。',
    effect: { type: 'cash_per_player', amount: 100 },
  },
  {
    id: 'fate_split_bill', deck: 'fate', name: '拼单少付了',
    description: '上次聚餐你少转了一笔，向其他玩家各补 150 元。',
    effect: { type: 'cash_per_player', amount: -150 },
  },
  {
    id: 'fate_free_space', deck: 'fate', name: '捡到停车位',
    description: '正愁无处停车，前面有辆车刚开走。前往免费停车场。',
    effect: { type: 'move_to', tileId: 20, collectStartBonus: false },
  },
  {
    id: 'fate_wrong_way', deck: 'fate', name: '导航带反了',
    description: '地图上看着挺近，走过去才发现要绕一大圈。后退 3 格。',
    effect: { type: 'move_by', steps: -3 },
  },
  {
    id: 'fate_spicy_hotpot', deck: 'fate', name: '微辣也辣',
    description: '老板确认了三遍「微辣」，你还是得去医院。',
    effect: { type: 'go_to_hospital' },
  },
  {
    id: 'fate_typhoon_repairs', deck: 'fate', name: '台风过境',
    description: '招牌吹歪了，屋顶也要补。每栋房屋支付 250 元，每座酒店支付 950 元。',
    effect: { type: 'property_repairs', perHouse: 250, perHotel: 950 },
  },
  {
    id: 'fate_leftover_cone', deck: 'fate', name: '工地送锥桶',
    description: '隔壁工地收工，多送你一个反光锥桶。获得一张路障卡。',
    effect: { type: 'receive_item', cardType: 'roadblock' },
  },
  {
    id: 'fate_turtle_delivery', deck: 'fate', name: '慢递终于到了',
    description: '等了三天的快递到了，箱子上画了只龟。获得一张乌龟卡。',
    effect: { type: 'receive_item', cardType: 'turtle' },
  },
  {
    id: 'chance_renovation', deck: 'chance', name: '老街焕新',
    description: '获得一张升级卡。',
    effect: { type: 'receive_item', cardType: 'build_upgrade' },
  },
  {
    id: 'chance_ferry', deck: 'chance', name: '末班渡船',
    description: '获得一张传送卡。',
    effect: { type: 'receive_item', cardType: 'teleport' },
  },
  {
    id: 'chance_parade', deck: 'chance', name: '巡游花车',
    description: '随车队前进 7 格。',
    effect: { type: 'move_by', steps: 7 },
  },
  {
    id: 'chance_sponsor', deck: 'chance', name: '冠名赞助',
    description: '收到赞助费 1350 元。',
    effect: { type: 'cash', amount: 1350 },
  },
  {
    id: 'chance_festival', deck: 'chance', name: '街坊灯会',
    description: '给其他每位玩家 80 元布置费。',
    effect: { type: 'cash_per_player', amount: -80 },
  },
  {
    id: 'chance_insulation', deck: 'chance', name: '加装隔热层',
    description: '每级房屋付 90 元，酒店每座付 400 元。',
    effect: { type: 'property_repairs', perHouse: 90, perHotel: 400 },
  },
  {
    id: 'chance_souvenir', deck: 'chance', name: '限定纪念章',
    description: '其他每位玩家向你支付 160 元。',
    effect: { type: 'cash_per_player', amount: 160 },
  },
  {
    id: 'chance_stall', deck: 'chance', name: '摊位续约',
    description: '缴纳摊位费 750 元。',
    effect: { type: 'cash', amount: -750 },
  },
  {
    id: 'fate_audit', deck: 'fate', name: '账本疑云',
    description: '获得一张查税卡。',
    effect: { type: 'receive_item', cardType: 'tax_audit' },
  },
  {
    id: 'fate_shared', deck: 'fate', name: '共享金库',
    description: '获得一张均富卡。',
    effect: { type: 'receive_item', cardType: 'equal_wealth' },
  },
  {
    id: 'fate_tide', deck: 'fate', name: '潮水封路',
    description: '退后 6 格。',
    effect: { type: 'move_by', steps: -6 },
  },
  {
    id: 'fate_express', deck: 'fate', name: '特快专列',
    description: '乘快车前进 9 格。',
    effect: { type: 'move_by', steps: 9 },
  },
  {
    id: 'fate_exhibit', deck: 'fate', name: '珍藏展出',
    description: '收到展览分成 950 元。',
    effect: { type: 'cash', amount: 950 },
  },
  {
    id: 'fate_luggage', deck: 'fate', name: '行李超重',
    description: '补交托运费 350 元。',
    effect: { type: 'cash', amount: -350 },
  },
  {
    id: 'fate_prize', deck: 'fate', name: '猜谜擂主',
    description: '其他每位玩家给你 60 元。',
    effect: { type: 'cash_per_player', amount: 60 },
  },
  {
    id: 'fate_banquet', deck: 'fate', name: '年末答谢宴',
    description: '请其他每位玩家吃饭，每人花费 130 元。',
    effect: { type: 'cash_per_player', amount: -130 },
  },
]
