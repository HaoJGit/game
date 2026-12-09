'use strict'
// 全局存档与数据层（小游戏版：wx API + CommonJS，无响应式，逐帧重绘）

const KEY = 'starch_sausage_save_v1'

const defaults = () => ({
  day: 1,
  money: 100,
  totalServed: 0,
  totalRevenue: 0,
  totalProfit: 0,
  badReviews: 0,
  nights: 0,
  upgrades: {
    sign: 0,        // 招牌等级 -> 顾客耐心（更大招牌，顾客愿意等）
    price: 0,   // 0:3元 1:4元 2:5元（子弹时间+0.5s/级）
    cart: 0,        // 0:三轮车 1:餐车（队列/客流/烤糊宽限）
    warehouse: 0,   // 仓库扩容 -> 香肠库存上限
    neon: 0,        // 霓虹灯串 -> 奇葩肠出现概率
    marinade: 0     // 秘制腌料 -> 撒料附加费加成
  },
  seasonings: ['辣椒'],
  specials: ['plain'],          // 已购奇葩肠（普通淀粉肠自带，其余商店购买）
  unlockedCustomers: ['worker', 'student'],
  unlockedStories: [],
  sausageStock: 8,              // 香肠库存（玩家花钱补货，1元/根，开局送8根）
  nextNight: { flow: 1, payout: 0 }, // 下一晚增益与进账
  fridge: false,                // 老人送的冰柜（品质+5%）
  costCut: 0,                   // 进货成本减免
  challengeWins: 0,             // 爆辣挑战成功（赔钱赚名声）次数
  spiceUnlocked: false,         // 爆辣挑战资格（商店花100元解锁）
  tutorialDone: false,          // 是否完成新手引导
  prologueSeen: false,          // 是否看过序章三屏（首次启动播放）
  guides: { menu: false, shop: false, collection: false, exchange: false, spice: false }, // 各页首次指引（spice=首次开启爆辣挑战）
  debt: { paid: 0, tier: 0, accrued: 0, dueMult: 1, overdue: 0, graceUntil: 0 }, // 前世债务：已还 / 期数 / 累计利息 / 逾期罚金倍数 / 逾期次数 / 宽限截止日
  market: {                     // 夜市暗盘（期货交易所）
    prices: {}, prev: {}, avg: {}, holdings: {}, streak: {},
    news: [], tip: null, trapped: 0, effects: null,
    lastDay: 0, investedTotal: 0, earnedTotal: 0, bigWins: 0,
    invited: false, declined: false,  // 老刘勾引：已邀请 / 被拒绝（拒绝后隐藏交易所入口，下次收摊再勾引）
    accepted: false                   // 玩家接受老刘邀请 → 交易所才真正解锁（默认关闭，期货必须由老刘开启）
  },
  lastNight: null
})

const state = defaults()

function loadSave() {
  try {
    const raw = wx.getStorageSync(KEY)
    if (raw) {
      const data = typeof raw === 'string' ? JSON.parse(raw) : raw
      Object.assign(state, data)
      // 旧存档迁移：补齐新增字段
      if (state.debt && state.debt.accrued == null) { state.debt.accrued = 0; state.debt.dueMult = 1; state.debt.overdue = 0; state.debt.graceUntil = 0 }
      if (state.market && state.market.prices == null) state.market = defaults().market
      if (state.guides && state.guides.exchange == null) state.guides.exchange = false
      if (state.prologueSeen == null) state.prologueSeen = false
      // 旧存档迁移：accepted 字段新增——曾进过交易所或已受邀请且未拒绝的，视为已解锁
      if (state.market && state.market.accepted == null) {
        state.market.accepted = !!((state.guides && state.guides.exchange) || (state.market.invited && !state.market.declined))
      }
    }
  } catch (e) {
    console.warn('读取存档失败', e)
  }
}

function save() {
  try {
    wx.setStorageSync(KEY, JSON.stringify(state))
  } catch (e) {
    console.warn('写入存档失败', e)
  }
}

function resetSave() {
  const seen = state.prologueSeen // 重开一世不重播序章
  Object.assign(state, defaults())
  if (seen) state.prologueSeen = true
  save()
}

// ---------- 派生数据 ----------
// 时机条黄区宽度（固定值：招牌不再影响宽度，改为提升顾客耐心）
function zoneWidth() {
  return 0.42
}

// 子弹时间加成秒数（提价策略升级 → 切割时间更长）
function bulletBonus() {
  return state.upgrades.price * 0.5
}

// 烤糊宽限秒数（换餐车升级 → 设备更好更耐烤）
function burnGrace() {
  return 6 + (state.upgrades.cart === 1 ? 2 : 0)
}

function sausagePrice() {
  return [3, 4, 5][state.upgrades.price] || 3
}

function pricePatienceFactor() {
  return [1, 1.18, 1.4][state.upgrades.price] || 1
}

// 顾客耐心流失速度：提价流失更快 × 招牌等级越高顾客越愿意等
function patienceMult() {
  return pricePatienceFactor() * (1 - (state.upgrades.sign || 0) * 0.1)
}

// 仓库容量（仓库扩容升级）
function stockCap() {
  return [30, 60, 120, 220][state.upgrades.warehouse] || 30
}

// 奇葩肠出现概率（霓虹灯串升级）
function specialSpawnRate() {
  return 0.3 + (state.upgrades.neon || 0) * 0.1
}

// 撒料附加费倍率（秘制腌料升级）
function marinadeMult() {
  return 1 + (state.upgrades.marinade || 0) * 0.5
}

const COST_PER_SAUSSAGE = 1 // 香肠进货成本：1 元/根

// ---------- 升级表 ----------
const UPGRADES = [
  {
    id: 'sign', name: '喷绘招牌',
    desc: ['破布招牌，顾客没啥耐心', '顾客耐心 +10%', '顾客耐心 +20%', '顾客耐心 +30%：整条街最醒目'],
    costs: [0, 100, 260, 600]
  },
  {
    id: 'price', name: '提价策略',
    desc: ['3元一根，子弹时间正常', '4元一根（耐心-18%），子弹时间+0.5s', '5元一根（耐心-40%），子弹时间+1s'],
    costs: [0, 200, 520]
  },
  {
    id: 'cart', name: '换辆餐车',
    desc: ['破旧三轮车', '锃亮餐车：队列+1、烤糊宽限+2s'],
    costs: [0, 800]
  },
  {
    id: 'warehouse', name: '仓库扩容',
    desc: ['仓库容量 30 根', '仓库容量 60 根', '仓库容量 120 根', '仓库容量 220 根'],
    costs: [0, 150, 400, 900]
  },
  {
    id: 'neon', name: '霓虹灯串',
    desc: ['奇葩肠出现率 30%', '奇葩肠出现率 40%', '奇葩肠出现率 50%', '奇葩肠出现率 60%：远看像个灯球'],
    costs: [0, 120, 300, 700]
  },
  {
    id: 'marinade', name: '秘制腌料',
    desc: ['撒料附加费正常', '撒料附加费 +50%', '撒料附加费 +100%'],
    costs: [0, 220, 550]
  }
]

function upgradeCost(uid) {
  const u = UPGRADES.find(x => x.id === uid)
  const lv = state.upgrades[uid]
  if (lv >= u.costs.length - 1) return null
  return u.costs[lv + 1]
}

function buyUpgrade(uid) {
  const c = upgradeCost(uid)
  if (c === null || state.money < c) return false
  state.money -= c
  state.upgrades[uid]++
  save()
  return true
}

// ---------- 调料（撒料时只随机已购买的；name 为显示名，kind: powder=粉 / sauce=酱） ----------
const SEASONINGS = [
  { id: '辣椒', name: '辣椒粉', color: '#e0392b', kind: 'powder', cost: 0 },
  { id: '孜然', color: '#c9a15a', kind: 'powder', cost: 80 },
  { id: '芝麻', color: '#f0e6c8', kind: 'powder', cost: 160 },
  { id: '番茄酱', color: '#ff5a45', kind: 'sauce', cost: 240 },
  { id: '辣条粉', color: '#ff7a1f', kind: 'powder', cost: 400 },
  { id: '味精', color: '#f5f2e8', kind: 'powder', cost: 100 },
  { id: '胡椒粉', color: '#8a7a66', kind: 'powder', cost: 120 },
  { id: '白糖', color: '#ffffff', kind: 'powder', cost: 60 },
  { id: '沙拉酱', color: '#fff6d8', kind: 'sauce', cost: 180 },
  { id: '花椒粉', color: '#9a6a3a', kind: 'powder', cost: 200 },
  { id: '蒜蓉酱', color: '#e8d090', kind: 'sauce', cost: 220 },
  { id: '芥末', color: '#b8d93c', kind: 'sauce', cost: 260 },
  { id: '炼乳', color: '#fff2e0', kind: 'sauce', cost: 300 },
  { id: '海苔粉', color: '#3d8a5a', kind: 'powder', cost: 320 },
  { id: '蜂蜜', color: '#e8a53c', kind: 'sauce', cost: 340 }
]

function buySeasoning(id) {
  const s = SEASONINGS.find(x => x.id === id)
  if (!s || state.seasonings.includes(id) || state.money < s.cost) return false
  state.money -= s.cost
  state.seasonings.push(id)
  save()
  return true
}

// ---------- 奇葩肠（商店购买，拥有后才可能随机刷出） ----------
// mult=出餐收入倍率；price=购买价；color=顶部横幅底色；place=刷出提示语
// 效果只在撒料子弹时间出现，烤具上不显示
const SPECIALS = {
  plain: { name: '普通淀粉肠', mult: 1, price: 0, color: '#8a6a2f', place: '普通淀粉肠，稳稳的幸福' },
  juicy: { name: '爆汁肠', mult: 1.4, price: 60, color: '#b45309', place: '爆汁肠！小心烫嘴' },
  twin: { name: '双胞胎肠', mult: 1.5, price: 60, color: '#9f1239', place: '双胞胎肠，一单顶两口' },
  spin: { name: '旋转肠', mult: 1.4, price: 80, color: '#6d28d9', place: '旋转肠，熟得飞快' },
  jump: { name: '诈尸肠', mult: 1.6, price: 100, color: '#b91c1c', place: '诈尸肠在铁板上蹦！' },
  cheese: { name: '爆芝肠', mult: 1.7, price: 140, color: '#c2410c', place: '爆芝肠！芝士拉丝了' },
  spark: { name: '电光肠', mult: 1.8, price: 170, color: '#0369a1', place: '电光肠在滋滋放电！' },
  stink: { name: '臭香肠', mult: 1.9, price: 200, color: '#4d7c0f', place: '臭香肠！闻着上头吃着香' },
  rainbow: { name: '彩虹肠', mult: 2.0, price: 240, color: '#be185d', place: '彩虹肠！七彩的能许愿' },
  ghost: { name: '幽灵肠', mult: 2.2, price: 280, color: '#475569', place: '幽灵肠！飘着就过来了' },
  spike: { name: '刺猬肠', mult: 2.4, price: 320, color: '#c2410c', place: '刺猬肠！小心扎嘴' },
  lava: { name: '岩浆肠', mult: 2.6, price: 400, color: '#ea580c', place: '岩浆肠！咕嘟咕嘟冒泡' },
  gold: { name: '金条肠', mult: 3.0, price: 500, color: '#a16207', place: '金条肠！这根值大钱了' }
}

function buySpecial(id) {
  const s = SPECIALS[id]
  if (!s || state.specials.includes(id) || state.money < s.price) return false
  state.money -= s.price
  state.specials.push(id)
  save()
  return true
}

// ---------- 顾客图鉴 ----------
// look：差异化形象（hair发型 / eyes眼睛 / mouth嘴 / ex配饰）
const CUSTOMERS = [
  { id: 'worker', name: '打工人', hint: '初始解锁', qty: [1, 2], patience: 46, tip: 1, face: '#c68a5e', hair: '#1d1a17', look: { hair: 'short', eyes: 'tired', mouth: 'flat', ex: ['collar'] } },
  { id: 'student', name: '大学生', hint: '初始解锁', qty: [1, 3], patience: 50, tip: 1, face: '#e8b98a', hair: '#2b2118', look: { hair: 'hood', eyes: 'dot', mouth: 'smile', ex: ['headphone'] } },
  { id: 'driver', name: '代驾小哥', hint: '第2天解锁', qty: [1, 2], patience: 38, tip: 1.2, face: '#b57a52', hair: '#111111', look: { hair: 'cap', eyes: 'tired', mouth: 'flat', ex: ['vest'] } },
  { id: 'auntie', name: '广场舞阿姨', hint: '第3天解锁', qty: [2, 3], patience: 55, tip: 1, face: '#e3a97b', hair: '#3a2a20', look: { hair: 'curly', eyes: 'dot', mouth: 'lip', ex: ['earring'] } },
  { id: 'drunk', name: '深夜醉汉', hint: '第4天解锁', qty: [2, 4], patience: 42, tip: 1.5, face: '#d99873', hair: '#26201b', look: { hair: 'messy', eyes: 'line', mouth: 'grin', ex: ['stache', 'flush'] } },
  { id: 'coder', name: '程序员', hint: '累计卖出30根解锁', qty: [1, 2], patience: 34, tip: 1.3, face: '#dfae83', hair: '#16130f', served: 30, look: { hair: 'flat', eyes: 'glasses', mouth: 'flat', ex: ['stubble'] } },
  { id: 'blogger', name: '探店网红', hint: '第6天解锁', qty: [2, 3], patience: 30, tip: 2, face: '#f0c39a', hair: '#4a2f1d', look: { hair: 'slick', eyes: 'shades', mouth: 'smile', ex: [] } },
  { id: 'kid', name: '嘴馋小孩', hint: '累计卖出60根解锁', qty: [1, 2], patience: 40, tip: 0.8, face: '#f2c9a4', hair: '#221a12', served: 60, look: { hair: 'bangs', eyes: 'big', mouth: 'open', ex: ['drool'] } },
  { id: 'exself', name: '前世的自己', hint: '第10天解锁', qty: [2, 3], patience: 60, tip: 3, face: '#c9976c', hair: '#111111', look: { hair: 'messy', eyes: 'tired', mouth: 'frown', ex: ['stubble'] } },
  { id: 'boss', name: '夜市霸主', hint: '第15天解锁', qty: [3, 5], patience: 48, tip: 2.5, face: '#a86b45', hair: '#1a1512', look: { hair: 'slick', eyes: 'brow', mouth: 'grin', ex: ['chain'] } },
  { id: 'spiceking', name: '辣王', hint: '爆辣挑战成功后来捧场', qty: [2, 4], patience: 55, tip: 3, face: '#d97a4a', hair: '#7a1f0a', look: { hair: 'band', eyes: 'brow', mouth: 'grin', ex: ['stache', 'sweat'] } }
]

function customerUnlocked(c) {
  if (!c) return false
  if (state.unlockedCustomers.includes(c.id)) return true
  if (c.served && state.totalServed >= c.served) {
    state.unlockedCustomers.push(c.id)
    save()
    return true
  }
  if (!c.served && c.hint.indexOf('第') >= 0 && state.day >= parseInt(c.hint.replace(/[^0-9]/g, ''))) {
    state.unlockedCustomers.push(c.id)
    save()
    return true
  }
  return false
}

function checkUnlocks() {
  CUSTOMERS.forEach(customerUnlocked)
}

// ---------- 剧情碎片 ----------
const STORIES = [
  { id: 1, day: 2, title: '碎片一 · 债', text: '前世你欠了网贷 1 万，催收电话打到爸妈手机上。这一世，你只想一根一根肠，把钱挣干净。' },
  { id: 2, day: 4, title: '碎片二 · 摊', text: '这个三轮车是舅公传给你的。他说：夜市不骗肯站住的人。车把上还刻着 2008。' },
  { id: 3, day: 6, title: '碎片三 · 人', text: '你记得前世有个女孩每晚都来买两根，从不加辣。后来她再也没来过。这一世你想问问她名字。' },
  { id: 4, day: 8, title: '碎片四 · 竞争', text: '街尾老刘的烤肠摊下个月要改成炸串。夜市的江湖，比你想象的凉薄。' },
  { id: 5, day: 10, title: '碎片五 · 自己', text: '昨晚收摊，你看见一个穿旧夹克的年轻人在摊前站了很久。长得和前世的你一模一样。' },
  { id: 6, day: 13, title: '碎片六 · 城管', text: '城管老周其实记得你。他说：别跑，把秤摆正，占道少半米，我不为难你。' },
  { id: 7, day: 16, title: '碎片七 · 信号', text: '你把摊车擦得锃亮，灯泡换成新的。有人举着手机拍你——前世这条街，从没人拍过你。' },
  { id: 8, day: 20, title: '碎片八 · 重生的答案', text: '原来重生不是让你暴富，是让你再站一次这个路口，把每一根肠，烤得刚刚好。' }
]

function checkStories() {
  STORIES.forEach(s => {
    if (state.day >= s.day && !state.unlockedStories.includes(s.id)) {
      state.unlockedStories.push(s.id)
    }
  })
}

// ---------- 重生人生事件 ----------
const EVENTS = [
  {
    id: 'classmate', title: '老同学深夜找来',
    body: '当年睡你上铺的老同学，站在摊前搓手：「借点钱周转，下月还你。」',
    choices: [
      { label: '借他 80 元', result: '他千恩万谢地走了，说下月发工资就还。', effect: { money: -80, payout: 120 } },
      { label: '借一半 40 元', result: '半真半假地推拉了一番，他还是连声道谢。', effect: { money: -40, payout: 60 } },
      { label: '婉拒', result: '他嘟囔着「变了」，消失在夜色里。', effect: {} }
    ]
  },
  {
    id: 'fridge', title: '神秘老人的旧冰柜',
    body: '收废品的老人指着板车上的冰柜：「白送你，我骑不动了。」',
    choices: [
      { label: '收下冰柜', result: '插上电居然制冷！食材新鲜度拉满，品质永久 +5%。', effect: { fridge: true } },
      { label: '婉拒', result: '老人点点头，推车走了。你总觉得错过了什么。', effect: { money: 20 } }
    ]
  },
  {
    id: 'viral', title: '网红突然把镜头怼过来',
    body: '吃播主播把手机凑到铁板前：「家人们，就这家！给老板点点关注！」',
    choices: [
      { label: '大方接待', result: '他说明天带团队来拍，明晚客流汹涌。', effect: { nextFlow: 1.8 } },
      { label: '塞 30 元求关直播', result: '他收了钱，顺手关了直播，还会再来。', effect: { money: -30, nextFlow: 1.2 } },
      { label: '拒绝拍摄', result: '他悻悻走了，临走丢下 20 块补偿。', effect: { money: 20 } }
    ]
  },
  {
    id: 'coop', title: '同行的合作提议',
    body: '街尾卖烤冷面的凑过来：「联手搞个套餐，利润五五分。」',
    choices: [
      { label: '答应联手', result: '套餐口碑不错，进货渠道也便宜了。', effect: { costCut: 0.2, nextFlow: 1.3 } },
      { label: '各干各的', result: '你客气地拒绝了，他耸耸肩走了。', effect: { nextFlow: 1.1 } }
    ]
  },
  {
    id: 'radio', title: '捡到一台旧收音机',
    body: '收摊时在长椅上发现一台还能响的收音机，磁带卡着《两只蝴蝶》。',
    choices: [
      { label: '放摊上播', result: '怀旧金曲一响，摊前围满了人。', effect: { nextFlow: 1.4 } },
      { label: '送去失物招领', result: '第二天失主找上门，送来 50 元谢礼。', effect: { payout: 50 } }
    ]
  },
  {
    id: 'interview', title: '大学生来拍期末作业',
    body: '传媒专业的学生举着相机：「能采访您吗？老师让我们拍市井生活。」',
    choices: [
      { label: '认真讲重生……不，讲人生', result: '他说这是他听过最离谱也最真实的选题。', effect: { nextFlow: 1.5 } },
      { label: '匆匆应付两句', result: '他塞给你 60 元拍摄费，跑了。', effect: { money: 60 } }
    ]
  }
]

function applyEventEffect(e) {
  if (!e) return
  if (e.money) state.money = Math.max(0, state.money + e.money)
  if (e.payout) state.nextNight.payout += e.payout
  if (e.nextFlow) state.nextNight.flow *= e.nextFlow
  if (e.fridge) state.fridge = true
  if (e.costCut) state.costCut = Math.min(0.4, state.costCut + e.costCut)
  save()
}

function pickEvent() {
  return EVENTS[Math.floor(Math.random() * EVENTS.length)]
}

// 品质加成（旧冰柜人生事件：永久 +5%）
function qualityMult() {
  return state.fridge ? 1.05 : 1
}

// 有效进货成本
function effectiveCost() {
  const fx = state.market && state.market.effects
  const mult = fx && fx.costMult ? fx.costMult : 1
  return Math.max(0.3, Math.round((COST_PER_SAUSSAGE - state.costCut) * mult * 10) / 10)
}

// 购买香肠库存（n 根，每根按有效成本价；受余额与仓库容量双重限制，一根都买不起返回 0）
function buySausages(n) {
  n = Math.max(1, Math.floor(n || 1))
  const cost = effectiveCost()
  const afford = Math.floor((state.money + 1e-9) / cost)
  const room = stockCap() - (state.sausageStock || 0)
  if (afford <= 0 || room <= 0) return 0
  const got = Math.min(n, afford, room)
  state.money -= cost * got
  state.sausageStock = (state.sausageStock || 0) + got
  save()
  return got
}

// ---------- 还债主线（前世网贷 1 万，游戏元直接计，不搞换算） ----------
const DEBT_TOTAL = 10000

const DEBT_TIERS = [
  {
    amount: 800, reward: 100, title: '第 1 期 · 第一笔',
    text: '还清第一笔，催收电话安静了一整天。楼下健身房老板订了五十根加班肠，100 元定金已经打到你卡上。'
  },
  {
    amount: 1500, reward: 200, title: '第 2 期 · 电话少了',
    text: '你给爸妈转了这一世的第一笔钱，备注：儿子挺好的，别担心。代驾群的老陈把你拉进了夜市互助群。'
  },
  {
    amount: 2000, reward: 300, title: '第 3 期 · 新链条',
    text: '舅公的三轮车换了新链条，骑起来咯吱声轻了。舅公在电话里说：车是旧的，人是新的。'
  },
  {
    amount: 2500, reward: 400, title: '第 4 期 · 她的名字',
    text: '那个每晚买两根、从不加辣的女孩，你终于问到了她的名字。她说：你的肠，比别家的干净。'
  },
  {
    amount: 1600, reward: 500, title: '第 5 期 · 街坊',
    text: '老刘的炸串摊开张了，开张那天他送了你一把新竹签。夜市的江湖，好像也没那么凉薄。'
  },
  {
    amount: 1600, reward: 800, title: '终章 · 无债一身轻',
    text: '1 万，一根肠一根肠地还完了。原来重生不是让你暴富——是让你把欠下的，一口一口还回去。这一世，你站住了。'
  }
]

// 还当前一期债（首页手动提前还款）：需付 = 期款×逾期倍数 + 累计利息（先息后本）
// 成功返回该期剧情对象，钱不够返回 null
function payDebtTier() {
  const t = DEBT_TIERS[state.debt.tier]
  if (!t) return null
  const due = Math.round((t.amount * state.debt.dueMult + state.debt.accrued) * 10) / 10
  if (state.money < due) return null
  state.money -= due
  state.debt.paid += t.amount
  state.debt.accrued = 0
  state.debt.dueMult = 1
  state.debt.graceUntil = 0
  state.debt.tier++
  state.money += t.reward
  save()
  return t
}

// ---------- 夜市暗盘（清晨期货交易所） ----------
const FEE = 0.015                   // 买入手续费（老刘的茶水费），卖出免税（模拟校准：3% 会让任何策略都是负期望）
const CASH_CAP = 0.8                // 单笔买入 ≤ 当前现金 80%
const DUE_DAYS = [8, 16, 21, 26, 29, 31] // 第 D 天晨还款（前松后紧；31=30天死线，最后一次机会）
const DEADLINE_DAY = 31             // 31 天晨还款尝试后仍有欠款 → 重置
const INTEREST_RATE = 0.002         // 每晨 剩余债务 × 0.2%（利滚利，模拟校准值）
const OVERDUE_GRACE = 3             // 逾期宽限：顺延 3 天内不重复催收

// 商品池：20 种 · 三档（cat A 夜市联动 / B 民生妖货 / C 大宗暗盘）
const GOODS = [
  { id: 'starch', name: '淀粉', cat: 'A', base: 8, vol: 0.15 },
  { id: 'chili', name: '辣椒', cat: 'A', base: 20, vol: 0.35 },
  { id: 'cumin', name: '孜然', cat: 'A', base: 35, vol: 0.25 },
  { id: 'oil', name: '食用油', cat: 'A', base: 45, vol: 0.2 },
  { id: 'skewer', name: '竹签', cat: 'A', base: 3, vol: 0.08 },
  { id: 'tricycle', name: '舅公的三轮车', cat: 'A', base: 180, vol: 0.6 },
  { id: 'garlic', name: '大蒜', cat: 'B', base: 6, vol: 0.7 },
  { id: 'ginger', name: '生姜', cat: 'B', base: 5, vol: 0.65 },
  { id: 'mungbean', name: '绿豆', cat: 'B', base: 4, vol: 0.6 },
  { id: 'sugar', name: '白糖', cat: 'B', base: 6, vol: 0.4 },
  { id: 'iphone', name: 'iPhone4', cat: 'B', base: 400, vol: 0.45 },
  { id: 'soybean', name: '大豆', cat: 'C', base: 4, vol: 0.22 },
  { id: 'cotton', name: '棉花', cat: 'C', base: 15, vol: 0.38 },
  { id: 'corn', name: '玉米', cat: 'C', base: 3, vol: 0.14 },
  { id: 'steel', name: '螺纹钢', cat: 'C', base: 25, vol: 0.26 },
  { id: 'rubber', name: '橡胶', cat: 'C', base: 30, vol: 0.33 },
  { id: 'copper', name: '电解铜', cat: 'C', base: 70, vol: 0.28 },
  { id: 'crude', name: '原油', cat: 'C', base: 90, vol: 0.35 },
  { id: 'gold', name: '黄金', cat: 'C', base: 280, vol: 0.24 },
  { id: 'silver', name: '白银', cat: 'C', base: 55, vol: 0.55, unlockDay: 25 }
]

// 新闻事件池（30 条 · 五类；rumor=真假待判，alwaysTrue=历史彩蛋必真）
const NEWS_TYPES = { w: '天气', s: '供需', p: '政策', r: '谣言', n: '轶事' }
const NEWS_POOL = [
  { id: 'w1', t: '暴雨连绵半个月，棉花减产', fx: { cotton: 0.5 } },
  { id: 'w2', t: '东北霜冻提前，大豆减产', fx: { soybean: 0.3 } },
  { id: 'w3', t: '台风过境港口，油运中断', fx: { crude: 0.25, rubber: 0.15 } },
  { id: 'w4', t: '南方大旱，绿豆减产', fx: { mungbean: 0.5 } },
  { id: 'w5', t: '风调雨顺大丰收，粮价回落', fx: { soybean: -0.3, corn: -0.25 } },
  { id: 'w6', t: '棉铃虫灾害，减产恐慌', fx: { cotton: 0.35 } },
  { id: 'w7', t: '连晴，生姜晾晒顺利', fx: { ginger: -0.2 } },
  { id: 's1', t: '淀粉厂订单激增——夜宵大军崛起', fx: { starch: 0.4 } },
  { id: 's2', t: '烧烤季开始', fx: { cumin: 0.4, chili: 0.25 } },
  { id: 's3', t: '高校开学季，学生党夜宵潮', fx: { skewer: 0.15 } },
  { id: 's4', t: '代工厂产能爆炸，钢价崩了', fx: { steel: -0.28 } },
  { id: 's5', t: '汽车销量疯长，轮胎厂抢料', fx: { rubber: 0.3 } },
  { id: 's6', t: '电网大建设，铜需求旺', fx: { copper: 0.26 } },
  { id: 's7', t: '炼厂集中检修', fx: { crude: 0.22 } },
  { id: 's8', t: '金店抢购潮，大妈们入场', fx: { gold: 0.2 } },
  { id: 's9', t: '新糖厂投产', fx: { sugar: -0.25 } },
  { id: 'p1', t: '国家上调收购价，政策托底', fx: { soybean: 0.2, corn: 0.2 } },
  { id: 'p2', t: '出口关税调整，大蒜砸在国内', fx: { garlic: -0.3 } },
  { id: 'p3', t: '央行收紧银根，市场缺钱', fx: {}, crash: true },
  { id: 'p4', t: '基建新闻刷屏', fx: { steel: 0.25, copper: 0.18 } },
  { id: 'p5', t: '限电限产令', fx: { copper: 0.2, steel: 0.15 } },
  { id: 'p6', t: '收储消息，国家队进场', fx: { cotton: 0.3 } },
  { id: 'r1', t: '「棉花明年要涨到天上去！」', fx: { cotton: 0.4 }, rumor: true },
  { id: 'r2', t: '「仓库哥要囤铜，跟不跟？」', fx: { copper: 0.3 }, rumor: true },
  { id: 'r3', t: '「三婶说菜贩子都在抢蒜」', fx: { garlic: 0.5 }, rumor: true },
  { id: 'r4', t: '「绿豆治百病，养生专家说的」', fx: { mungbean: 0.7 }, rumor: true, alwaysTrue: true },
  { id: 'r5', t: '「高速堵了三天，货进不来」', fx: { cumin: 0.2, chili: 0.2 }, rumor: true },
  { id: 'n1', t: '城管大检查预告', fx: { starch: -0.1, chili: -0.1, cumin: -0.1 } },
  { id: 'n2', t: '夜市上了本地晚报，全城围观', fx: { starch: 0.15, chili: 0.15, cumin: 0.15 } },
  { id: 'n3', t: 'iPhone4 加价风潮，黄牛狂欢', fx: { iphone: 0.45 } }
]

function goodById(id) { return GOODS.find(g => g.id === id) }

// 当日可见商品（白银第 25 天解锁）
function visibleGoods() {
  return GOODS.filter(g => !g.unlockDay || state.day >= g.unlockDay)
}

function marketPrices() { return state.market.prices }

function totalShares() {
  let n = 0
  for (const k in state.market.holdings) n += state.market.holdings[k]
  return n
}

// 炒货份数上限 = 仓库上限 × 3（与香肠仓共用升级，钱一个池容量一个池）
function goodsCap() {
  return stockCap() * 3
}

function holdingsValue() {
  let v = 0
  for (const k in state.market.holdings) {
    const p = state.market.prices[k]
    if (p) v += p * state.market.holdings[k]
  }
  return Math.round(v * 10) / 10
}

// 浮动盈亏（相对持仓均价）
function floatingPL() {
  let v = 0
  for (const k in state.market.holdings) {
    const p = state.market.prices[k]
    const avg = state.market.avg[k]
    if (p && avg) v += (p - avg) * state.market.holdings[k]
  }
  return Math.round(v * 10) / 10
}

// 买 n 份：买入 3% 手续费；单笔 ≤ 现金 80%；总份数 ≤ 仓库上限
function buyGood(id, n) {
  const g = goodById(id)
  const price = state.market.prices[id]
  n = Math.floor(n || 0)
  if (!g || !price || n <= 0) return { ok: false, msg: '数量不对' }
  if (totalShares() + n > goodsCap()) return { ok: false, msg: '仓库堆不下了（上限 ' + goodsCap() + ' 份）' }
  const cost = Math.round(price * n * 100) / 100
  const fee = Math.round(cost * FEE * 100) / 100
  const total = Math.round((cost + fee) * 100) / 100
  if (total > state.money) return { ok: false, msg: '钱不够（含 3% 茶水费）' }
  if (total > state.money * CASH_CAP) return { ok: false, msg: '老刘不让梭哈：单笔最多花现金的 80%' }
  state.money = Math.round((state.money - total) * 100) / 100
  const m = state.market
  const oldQty = m.holdings[id] || 0
  const oldAvg = m.avg[id] || 0
  m.avg[id] = Math.round(((oldAvg * oldQty + cost) / (oldQty + n)) * 100) / 100
  m.holdings[id] = oldQty + n
  m.investedTotal = Math.round((m.investedTotal + total) * 10) / 10
  save()
  return { ok: true, cost, fee, total, qty: m.holdings[id] }
}

// 卖 n 份：免税；盈利 ≥50% 返回 bigWin=true（涨停演出用）
function sellGood(id, n) {
  const g = goodById(id)
  const price = state.market.prices[id]
  const have = state.market.holdings[id] || 0
  n = Math.floor(n || 0)
  if (!g || !price || n <= 0) return { ok: false, msg: '数量不对' }
  if (n > have) return { ok: false, msg: '没有那么多持仓' }
  const avg = state.market.avg[id] || price
  const proceeds = Math.round(price * n * 100) / 100
  const pnl = Math.round((price - avg) * n * 100) / 100
  const pct = avg > 0 ? (price - avg) / avg : 0
  state.money = Math.round((state.money + proceeds) * 100) / 100
  const m = state.market
  m.holdings[id] = have - n
  if (m.holdings[id] === 0) { delete m.holdings[id]; delete m.avg[id] }
  m.earnedTotal = Math.round((m.earnedTotal + proceeds) * 10) / 10
  let bigWin = false
  if (pnl > 0 && pct >= 0.5) { m.bigWins++; bigWin = true }
  save()
  return { ok: true, proceeds, pnl, pct, bigWin }
}

// 强制平仓（还款/破产自救）：全按现价卖出、免手续费，返回变现金额
function liquidateAll() {
  let sum = 0
  for (const k in state.market.holdings) {
    const p = state.market.prices[k]
    if (p) sum += p * state.market.holdings[k]
  }
  sum = Math.round(sum * 100) / 100
  if (sum > 0) {
    state.money = Math.round((state.money + sum) * 100) / 100
    state.market.holdings = {}
    state.market.avg = {}
    save()
  }
  return sum
}

// 破产判定：现金买不起一根肠 且 平仓后仍不够
function isBankrupt() {
  if (state.money >= effectiveCost()) return false
  let sum = 0
  for (const k in state.market.holdings) {
    const p = state.market.prices[k]
    if (p) sum += p * state.market.holdings[k]
  }
  return state.money + sum < effectiveCost()
}

// 买老刘情报：50 元/条，预测明日某商品涨跌，70% 真
function buyTip() {
  if (state.money < 50) return { ok: false, msg: '情报费 50 元，先攒攒' }
  const pool = visibleGoods().filter(g => g.vol >= 0.2) // 妖货和活跃品种才有情报价值
  const g = pool[Math.floor(Math.random() * pool.length)]
  state.money -= 50
  state.market.tip = {
    goodId: g.id,
    dir: Math.random() < 0.5 ? 1 : -1,
    truth: Math.random() < 0.7,   // 这条情报是不是真的
    used: false
  }
  save()
  return { ok: true, tip: state.market.tip }
}

// ---------- 晨间结算（日切点：利息 → 行情 → 新闻 → 还款） ----------
// 每个游戏日只处理一次（结算页进入时调用）；返回 { fresh, interest, repaid, overdue, reset, reason, news }
function morningTick() {
  const m = state.market
  if (m.lastDay >= state.day) return { fresh: false }
  m.lastDay = state.day
  const result = { fresh: true, interest: 0, repaid: null, overdue: false, reset: false, reason: '' }

  // 1) 利息：剩余债务 × 0.3%/天
  const remaining = DEBT_TOTAL - state.debt.paid
  if (remaining > 0) {
    result.interest = Math.round(remaining * INTEREST_RATE * 10) / 10
    state.debt.accrued = Math.round((state.debt.accrued + result.interest) * 10) / 10
  }

  // 3) 行情：昨日谣言清算（被坑计数）→ 今日涨跌 → 新闻
  // 3a) 昨日假谣言 + 玩家持有关联品种 → trapped++
  let trappedNow = false
  for (const oldN of m.news) {
    if (oldN.fake) {
      for (const gid in oldN.fx) {
        if ((m.holdings[gid] || 0) > 0) trappedNow = true
      }
    }
  }
  if (trappedNow) m.trapped++

  // 3b) 生成今日新闻（45% 无 / 40% 一条 / 15% 两条）
  const newsList = []
  const roll = Math.random()
  const newsCount = roll < 0.45 ? 0 : roll < 0.85 ? 1 : 2
  for (let i = 0; i < newsCount; i++) {
    const src = NEWS_POOL[Math.floor(Math.random() * NEWS_POOL.length)]
    if (newsList.some(n => n.id === src.id)) continue
    const item = { id: src.id, t: src.t, type: NEWS_TYPES[src.id[0]], fx: {}, rumor: !!src.rumor, fake: false }
    for (const gid in src.fx) item.fx[gid] = src.fx[gid]
    if (src.rumor && !src.alwaysTrue) {
      item.fake = Math.random() < 0.5
      if (item.fake) for (const gid in item.fx) item.fx[gid] = -item.fx[gid] // 烟幕弹：方向反水
      if (item.fake && m.trapped >= 2) item.t += '（老刘搓了搓手）' // 微表情提示
    }
    if (src.crash) item.crash = true
    newsList.push(item)
  }

  // 3c) 今日涨跌：新闻效应 + 无新闻日小幅随机晃动 + 均值回归
  let crashCount = 0
  for (const g of visibleGoods()) {
    const cur = m.prices[g.id] || g.base
    m.prev[g.id] = cur
    let pct = 0
    const newsFx = newsList.find(n => n.fx[g.id] != null)
    if (newsFx) pct += newsFx.fx[g.id]
    else pct += (Math.random() * 2 - 1) * g.vol * 0.45 // 无新闻日：小幅晃动（2010 妖货年代，波动就是卖点）
    // 央行收紧：全场 -12%（黄金例外，避险必涨）
    if (newsList.some(n => n.crash)) {
      pct -= g.id === 'gold' ? 0 : 0.12
      if (g.id === 'gold') pct += 0.12
    }
    // 均值回归：同向 3 天后反抽 + 非对称引力（基准价下方强拉——暴跌快弹，2010 妖货行情；
    // 上方弱拉——上天慢慢回落）。下方强引力须跑赢 3% 手续费，让低买高卖成为核心盈利来源
    const st = m.streak[g.id] || 0
    if (Math.abs(st) >= 3) pct += -0.12 * st
    pct += cur < g.base ? 0.7 * (g.base / cur - 1) : 0.25 * (1 - cur / g.base)
    // 老刘情报：真情报方向 +12%，假情报无效果（方向随机本身就是误导）
    const tip = m.tip
    if (tip && !tip.used && tip.goodId === g.id && tip.truth) pct += 0.12 * tip.dir
    if (tip && tip.goodId === g.id) tip.used = true
    // 应用涨跌（硬区间：基准价 0.35 ~ 3.2 倍，防极端）
    let np = cur * (1 + pct)
    np = Math.max(g.base * 0.35, Math.min(g.base * 3.2, np))
    np = Math.max(0.5, Math.round(np * 10) / 10)
    const realPct = (np - cur) / cur
    m.prices[g.id] = np
    // 连涨/连跌计数
    if (realPct > 0.02) m.streak[g.id] = Math.max(1, (m.streak[g.id] || 0) + 1)
    else if (realPct < -0.02) m.streak[g.id] = Math.min(-1, (m.streak[g.id] || 0) - 1)
    else m.streak[g.id] = 0
    if (realPct <= -0.25) crashCount++
  }
  m.news = newsList

  // 3d) 行情 → 摆摊联动效应（当晚 game.enter 读取）
  const fx = { costMult: 1, chiliBonus: 0, spicePrizeMult: 1, flowMult: 1, tipHalf: false, copMult: 1, notes: [] }
  const pctOf = id => {
    const cur = m.prices[id], prev = m.prev[id]
    return prev ? (cur - prev) / prev : 0
  }
  if (pctOf('starch') >= 0.2) { fx.costMult = 1.5; fx.notes.push('淀粉暴涨：今晚进货贵了（×1.5）——炒它的人在对冲') }
  else if (pctOf('starch') <= -0.2) { fx.costMult = 0.6; fx.notes.push('淀粉大跌：今晚进货便宜（×0.6）') }
  if (pctOf('chili') >= 0.2) { fx.chiliBonus = 0.05; fx.spicePrizeMult = 1.2; fx.notes.push('辣椒大涨：撒辣椒每刀 +0.05，爆辣奖金 ×1.2') }
  if (pctOf('oil') >= 0.2) { fx.flowMult *= 1.3; fx.notes.push('老刘炸不起东西歇业了：他的客人全跑你这来（客流+30%）') }
  if (pctOf('tricycle') >= 0.3) { fx.flowMult *= 1.2; fx.copMult = 2; fx.notes.push('全夜市炒车暴富：人流涌入，但城管也听说了（×2）') }
  if (crashCount >= 3) { fx.flowMult *= 0.75; fx.tipHalf = true; fx.notes.push('行情崩了，街坊钱包瘪了：客流 -25%，小费减半') }
  fx.flowMult = Math.max(0.6, Math.min(1.6, fx.flowMult))
  m.effects = fx

  // 4) 还款（日切点判定，跳过摆摊也躲不掉；死线日强制尝试最后一次）
  const tier = state.debt.tier
  if (tier < DEBT_TIERS.length && state.day >= DUE_DAYS[tier]) {
    const isFinalDay = state.day >= DEADLINE_DAY
    const inGrace = state.day < (state.debt.graceUntil || 0)
    if (!inGrace || isFinalDay) {
      const t = DEBT_TIERS[tier]
      const due = Math.round((t.amount * state.debt.dueMult + state.debt.accrued) * 10) / 10
      if (state.money < due) liquidateAll() // 强制平仓自救
      if (state.money >= due) {
        state.money = Math.round((state.money - due) * 100) / 100
        state.debt.accrued = 0
        state.debt.dueMult = 1
        state.debt.graceUntil = 0
        state.debt.paid += t.amount
        state.debt.tier++
        state.money += t.reward
        result.repaid = { tier, title: t.title, text: t.text, reward: t.reward, amount: due }
      } else {
        // 逾期：期款 ×1.5 顺延，宽限 3 天后再次催收；累计 2 次 → 重置
        state.debt.overdue++
        state.debt.dueMult *= 1.5
        state.debt.graceUntil = state.day + OVERDUE_GRACE
        result.overdue = true
        if (state.debt.overdue >= 2) {
          result.reset = true
          result.reason = 'overdue'
        }
      }
    }
  }

  // 5) 死线：31 天晨还款尝试后仍有期数未还 → 重置
  if (!result.reset && state.day >= DEADLINE_DAY && state.debt.tier < DEBT_TIERS.length) {
    result.reset = true
    result.reason = 'deadline'
  }
  // 重置标记持久化：无论从交易所还是首页触发日切，进交易所时都能弹出「这一世又输给了钱」
  if (result.reset) state.market.resetPending = result.reason
  save()
  return result
}

// 不出摊直接下一天（全职炒家路线）：跳过夜间，直接日切
function skipStallDay() {
  state.day++
  state.lastNight = null
  save()
  return morningTick()
}

// 暗盘是否已解锁：只有接受了老刘的邀请才开（默认关闭，期货由老刘开启）
function marketUnlocked() {
  return !!state.market.accepted
}

// 是否到了「催款电话」的时候（还款日当天或已逾期未还）
function shouldDebtCall() {
  if (state.debt.tier >= DEBT_TIERS.length) return false
  const st = debtStatus()
  return st.total > 0 && st.nextDue != null && state.day >= st.nextDue
}

// 催款电话里砸锅卖铁还款：先强制平仓自救，再还当期
// 成功返回该期剧情对象；实在还不上返回 null（调用方走破产重生）
function payDebtCall() {
  if (state.money < debtStatus().dueAmt) liquidateAll()
  const t = payDebtTier()
  if (!t) return null
  state.debt.callDay = state.day // 还清当天不再来电话
  save()
  return t
}

// 哭穷拖延：记一次逾期（期款 ×1.5 顺延 3 天），第 2 次 → 破产重生
function stallDebtCall() {
  state.debt.overdue++
  state.debt.dueMult *= 1.5
  state.debt.graceUntil = state.day + OVERDUE_GRACE
  state.debt.callDay = state.day
  const dead = state.debt.overdue >= 2
  save()
  return dead
}

// 当前债务总额（本金剩余 + 利息）与还款倒计时（含逾期宽限）
function debtStatus() {
  const tier = state.debt.tier
  const total = Math.round((DEBT_TOTAL - state.debt.paid + state.debt.accrued) * 10) / 10
  const baseDue = tier < DUE_DAYS.length ? DUE_DAYS[tier] : null
  const nextDue = baseDue ? Math.max(baseDue, state.debt.graceUntil || 0) : null
  const dueAmt = tier < DEBT_TIERS.length
    ? Math.round((DEBT_TIERS[tier].amount * state.debt.dueMult + state.debt.accrued) * 10) / 10
    : 0
  return { total, nextDue, dueAmt, daysLeft: nextDue ? Math.max(0, nextDue - state.day) : null, overdue: state.debt.overdue }
}

// ---------- 每晚小目标（开局随机一个，达成发奖金） ----------
function nightGoal(day) {
  const r = Math.random()
  let g
  if (r < 0.4) {
    const n = Math.min(18, 5 + Math.floor(day * 0.9) + Math.floor(Math.random() * 3))
    g = { type: 'served', n, text: '今晚卖出 ' + n + ' 根' }
  } else if (r < 0.7) {
    const n = Math.min(7, 2 + Math.floor(day * 0.4) + Math.floor(Math.random() * 2))
    g = { type: 'perfect', n, text: '烤出 ' + n + ' 根脆皮完美' }
  } else {
    const n = Math.min(240, 40 + day * 10 + Math.floor(Math.random() * 24))
    g = { type: 'profit', n, text: '今晚净利达到 ' + n + ' 元' }
  }
  g.bonus = g.type === 'served' ? Math.round(g.n * 2) : g.type === 'perfect' ? Math.round(g.n * 5) : Math.round(g.n * 0.3)
  return g
}

// ---------- 夜市进度（成就） ----------
const ACHIEVEMENTS = [
  { id: 'a1', name: '第一桶金', desc: '累计利润 500 元', check: s => s.totalProfit >= 500 },
  { id: 'a2', name: '肠王之路', desc: '累计卖出 200 根', check: s => s.totalServed >= 200 },
  { id: 'a3', name: '整条街最靓', desc: '招牌升满级', check: s => s.upgrades.sign >= 3 },
  { id: 'a4', name: '不锈钢餐车', desc: '换上新餐车', check: s => s.upgrades.cart >= 1 },
  { id: 'a5', name: '五料齐全', desc: '解锁全部调料', check: s => s.seasonings.length >= 5 },
  { id: 'a6', name: '图鉴大师', desc: '解锁全部顾客', check: s => s.unlockedCustomers.length >= CUSTOMERS.length },
  { id: 'a7', name: '记忆完整', desc: '解锁全部剧情碎片', check: s => s.unlockedStories.length >= STORIES.length },
  { id: 'a8', name: '爆辣赌徒', desc: '让顾客挑战爆辣成功（赔钱赚名声）', check: s => s.challengeWins >= 1 },
  { id: 'a9', name: '无债一身轻', desc: '还清全部前世债务', check: s => s.debt && s.debt.paid >= DEBT_TOTAL },
  { id: 'a10', name: '第一次涨停', desc: '暗盘单笔盈利超过 50% 卖出', check: s => s.market && s.market.bigWins >= 1 },
  { id: 'a11', name: '暗盘赢家', desc: '炒货净赚 500 元以上', check: s => s.market && s.market.earnedTotal - s.market.investedTotal >= 500 }
]

module.exports = {
  state, loadSave, save, resetSave,
  sausagePrice, pricePatienceFactor, patienceMult,
  zoneWidth, bulletBonus, burnGrace,
  stockCap, specialSpawnRate, marinadeMult,
  COST_PER_SAUSSAGE, UPGRADES, upgradeCost, buyUpgrade,
  SEASONINGS, buySeasoning,
  SPECIALS, buySpecial,
  CUSTOMERS, customerUnlocked, checkUnlocks,
  STORIES, checkStories,
  EVENTS, applyEventEffect, pickEvent,
  qualityMult, effectiveCost, buySausages,
  DEBT_TOTAL, DEBT_TIERS, payDebtTier, nightGoal,
  shouldDebtCall, payDebtCall, stallDebtCall,
  GOODS, NEWS_POOL, NEWS_TYPES, goodById, visibleGoods,
  marketPrices, totalShares, holdingsValue, floatingPL,
  buyGood, sellGood, liquidateAll, isBankrupt, buyTip,
  morningTick, skipStallDay, marketUnlocked, debtStatus, goodsCap,
  ACHIEVEMENTS
}
