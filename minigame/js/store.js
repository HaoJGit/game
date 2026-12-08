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
    sign: 0,    // 招牌等级 -> 客流 + 黄区宽度
    price: 0,   // 0:3元 1:4元 2:5元（子弹时间+0.5s/级）
    cart: 0     // 0:三轮车 1:餐车（队列/客流/烤糊宽限）
  },
  seasonings: ['辣椒'],
  specials: ['plain'],          // 已购奇葩肠（普通淀粉肠自带，其余商店购买）
  unlockedCustomers: ['worker', 'student'],
  unlockedStories: [],
  unlockedRecipes: [],
  research: [],                 // 已研发黑暗料理
  prep: { clean: false, fresh: 0 }, // 今晚准备（清洁/新鲜进货）
  nextNight: { flow: 1, payout: 0 }, // 下一晚增益与进账
  fridge: false,                // 老人送的冰柜（品质+5%）
  costCut: 0,                   // 进货成本减免
  challengeWins: 0,             // 爆辣挑战成功（赔钱赚名声）次数
  spiceUnlocked: false,         // 爆辣挑战资格（商店花100元解锁）
  tutorialDone: false,          // 是否完成新手引导
  guides: { menu: false, shop: false, collection: false }, // 各页首次指引
  debt: { paid: 0, tier: 0 },   // 前世债务：已还金额 / 当前第几期
  lastNight: null
})

const state = defaults()

function loadSave() {
  try {
    const raw = wx.getStorageSync(KEY)
    if (raw) {
      const data = typeof raw === 'string' ? JSON.parse(raw) : raw
      Object.assign(state, data)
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
  Object.assign(state, defaults())
  save()
}

// ---------- 派生数据 ----------
// 时机条黄区宽度（喷绘招牌升级 → 更容易打出卖出时机）
function zoneWidth() {
  return 0.42 + state.upgrades.sign * 0.05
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

const COST_PER_SAUSSAGE = 0.8

// ---------- 升级表 ----------
const UPGRADES = [
  {
    id: 'sign', name: '喷绘招牌',
    desc: ['时机黄区不加宽', '时机黄区更宽', '黄区更宽', '黄区最宽'],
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
  juicy: { name: '爆汁肠', mult: 1.3, price: 60, color: '#b45309', place: '爆汁肠！小心烫嘴' },
  twin: { name: '双胞胎肠', mult: 1.5, price: 60, color: '#9f1239', place: '双胞胎肠，一单顶两口' },
  spin: { name: '旋转肠', mult: 1.2, price: 80, color: '#6d28d9', place: '旋转肠，熟得飞快' },
  jump: { name: '诈尸肠', mult: 1.4, price: 100, color: '#b91c1c', place: '诈尸肠在铁板上蹦！' },
  cheese: { name: '爆芝肠', mult: 1.35, price: 140, color: '#c2410c', place: '爆芝肠！芝士拉丝了' },
  spark: { name: '电光肠', mult: 1.5, price: 170, color: '#0369a1', place: '电光肠在滋滋放电！' },
  stink: { name: '臭香肠', mult: 1.6, price: 200, color: '#4d7c0f', place: '臭香肠！闻着上头吃着香' },
  rainbow: { name: '彩虹肠', mult: 1.4, price: 240, color: '#be185d', place: '彩虹肠！七彩的能许愿' },
  ghost: { name: '幽灵肠', mult: 1.5, price: 280, color: '#475569', place: '幽灵肠！飘着就过来了' },
  spike: { name: '刺猬肠', mult: 1.45, price: 320, color: '#c2410c', place: '刺猬肠！小心扎嘴' },
  gold: { name: '金条肠', mult: 1.7, price: 500, color: '#a16207', place: '金条肠！这根值大钱了' },
  lava: { name: '岩浆肠', mult: 1.6, price: 400, color: '#ea580c', place: '岩浆肠！咕嘟咕嘟冒泡' }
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

// ---------- 猎奇配方 ----------
const RECIPES = [
  { id: 'classic', name: '经典三件套', need: ['辣椒', '孜然', '芝麻'], hint: '同时撒辣椒粉、孜然、芝麻', tip: 1.3 },
  { id: 'sweetspicy', name: '番茄甜辣', need: ['番茄酱', '辣椒'], hint: '番茄酱 + 辣椒粉', tip: 1.4 },
  { id: 'latiao', name: '辣条风暴', need: ['辣条粉', '辣椒'], hint: '辣条粉 + 辣椒粉', tip: 1.8 },
  { id: 'pure', name: '极简原味', need: [], hint: '不撒任何料直接装袋', tip: 1.5 },
  { id: 'allin', name: '全家桶', need: ['辣椒', '孜然', '芝麻', '番茄酱', '辣条粉'], hint: '五种料全撒一遍', tip: 2.5 }
]

// ---------- 剧情碎片 ----------
const STORIES = [
  { id: 1, day: 2, title: '碎片一 · 债', text: '前世你欠了网贷 20 万，催收电话打到爸妈手机上。这一世，你只想一根一根肠，把钱挣干净。' },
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

// 配方检测（新玩法：拥有调料即激活对应配方被动）
function checkRecipes() {
  const owned = state.seasonings
  const got = []
  RECIPES.forEach(r => {
    if (state.unlockedRecipes.includes(r.id)) return
    let ok
    if (r.id === 'pure') {
      // 极简原味：除了自带辣椒没买过其他调料
      ok = owned.length <= 1
    } else {
      ok = r.need.every(n => owned.includes(n))
    }
    if (ok) {
      state.unlockedRecipes.push(r.id)
      got.push(r)
    }
  })
  return got
}

// 配方被动最高倍率（出餐定价用）
function recipePassiveMult() {
  const owned = state.seasonings
  let mult = 1
  RECIPES.forEach(r => {
    let ok
    if (r.id === 'pure') ok = owned.length <= 1
    else ok = r.need.every(n => owned.includes(n))
    if (ok && r.tip > mult) mult = r.tip
  })
  return mult
}

// ---------- 黑暗料理研发室 ----------
const RESEARCH = [
  { id: 'luosifen', name: '螺蛳粉风味肠', short: '螺蛳粉', cost: 180, rate: 0.65, mult: 1.5, color: '#8a7a2a', desc: '气味吸引力高，顾客评价两极' },
  { id: 'liulian', name: '榴莲风味肠', short: '榴莲', cost: 150, rate: 0.65, mult: 1.4, color: '#b8860b', desc: '猎奇指数拉满，容易触发特殊订单' },
  { id: 'turkey', name: '火鸡面辣味肠', short: '火鸡面', cost: 200, rate: 0.6, mult: 1.5, color: '#c2410c', desc: '特辣订单变多，辣度挑战更值钱' },
  { id: 'ice', name: '冰爽限定肠', short: '冰爽', cost: 120, rate: 0.7, mult: 1.5, color: '#0369a1', desc: '雨天限定风味，雨天订单加钱' },
  { id: 'choco', name: '巧克力甜口肠', short: '巧克力', cost: 120, rate: 0.7, mult: 1.4, color: '#5c3317', desc: '解锁甜品主题订单' }
]

function doResearch(id) {
  const p = RESEARCH.find(x => x.id === id)
  if (!p || state.research.includes(id)) return 'owned'
  if (state.money < p.cost) return 'nomoney'
  state.money -= p.cost
  if (Math.random() < p.rate) {
    state.research.push(id)
    save()
    return 'ok'
  }
  save()
  return 'fail'
}

function hasResearch(id) {
  return state.research.includes(id)
}

// 随机给订单挂风味
function pickFlavor(weather) {
  const owned = RESEARCH.filter(r => state.research.includes(r.id) && (r.id !== 'ice' || weather === '小雨'))
  if (!owned.length || Math.random() > 0.3) return null
  const f = owned[Math.floor(Math.random() * owned.length)]
  return { id: f.id, name: f.short, mult: f.mult }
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

// 品质加成（清洁/新鲜/冰柜）
function qualityMult() {
  let m = 1
  if (state.prep.clean) m += 0.05
  m += Math.min(2, state.prep.fresh) * 0.1
  if (state.fridge) m += 0.05
  return m
}

// 有效进货成本
function effectiveCost() {
  return Math.max(0.3, COST_PER_SAUSSAGE - state.costCut)
}

// ---------- 还债主线（前世网贷 20 万，游戏内 1 元 = 10 元债，总债务 20000） ----------
const DEBT_TOTAL = 20000

const DEBT_TIERS = [
  {
    amount: 1000, reward: 150, title: '第 1 期 · 第一笔',
    text: '还清第一笔，催收电话安静了一整天。楼下健身房老板订了五十根加班肠，150 元定金已经打到你卡上。'
  },
  {
    amount: 2000, reward: 250, title: '第 2 期 · 电话少了',
    text: '你给爸妈转了这一世的第一笔钱，备注：儿子挺好的，别担心。代驾群的老陈把你拉进了夜市互助群。'
  },
  {
    amount: 3000, reward: 400, title: '第 3 期 · 新链条',
    text: '舅公的三轮车换了新链条，骑起来咯吱声轻了。舅公在电话里说：车是旧的，人是新的。'
  },
  {
    amount: 4000, reward: 600, title: '第 4 期 · 她的名字',
    text: '那个每晚买两根、从不加辣的女孩，你终于问到了她的名字。她说：你的肠，比别家的干净。'
  },
  {
    amount: 5000, reward: 900, title: '第 5 期 · 街坊',
    text: '老刘的炸串摊开张了，开张那天他送了你一把新竹签。夜市的江湖，好像也没那么凉薄。'
  },
  {
    amount: 5000, reward: 1500, title: '终章 · 无债一身轻',
    text: '20 万，一根肠一根肠地还完了。原来重生不是让你暴富——是让你把欠下的，一口一口还回去。这一世，你站住了。'
  }
]

// 还当前一期债：成功返回该期剧情对象，钱不够返回 null
function payDebtTier() {
  const t = DEBT_TIERS[state.debt.tier]
  if (!t || state.money < t.amount) return null
  state.money -= t.amount
  state.debt.paid += t.amount
  state.debt.tier++
  state.money += t.reward
  save()
  return t
}

// ---------- 每晚小目标（开局随机一个，达成发奖金） ----------
function nightGoal(day) {
  const r = Math.random()
  let g
  if (r < 0.4) {
    const n = Math.min(24, 6 + Math.floor(day * 1.2) + Math.floor(Math.random() * 4))
    g = { type: 'served', n, text: '今晚卖出 ' + n + ' 根' }
  } else if (r < 0.7) {
    const n = Math.min(9, 2 + Math.floor(day * 0.5) + Math.floor(Math.random() * 2))
    g = { type: 'perfect', n, text: '烤出 ' + n + ' 根脆皮完美' }
  } else {
    const n = Math.min(320, 50 + day * 12 + Math.floor(Math.random() * 30))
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
  { id: 'a9', name: '无债一身轻', desc: '还清全部前世债务', check: s => s.debt && s.debt.paid >= DEBT_TOTAL }
]

module.exports = {
  state, loadSave, save, resetSave,
  sausagePrice, pricePatienceFactor,
  zoneWidth, bulletBonus, burnGrace,
  COST_PER_SAUSSAGE, UPGRADES, upgradeCost, buyUpgrade,
  SEASONINGS, buySeasoning,
  SPECIALS, buySpecial,
  CUSTOMERS, customerUnlocked, checkUnlocks,
  RECIPES, checkRecipes, recipePassiveMult,
  STORIES, checkStories,
  RESEARCH, doResearch, hasResearch, pickFlavor,
  EVENTS, applyEventEffect, pickEvent,
  qualityMult, effectiveCost,
  DEBT_TOTAL, DEBT_TIERS, payDebtTier, nightGoal,
  ACHIEVEMENTS
}
