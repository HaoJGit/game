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
    slots: 0,   // 0:4槽 1:6槽 2:8槽
    sign: 0,    // 招牌等级 -> 客流
    price: 0,   // 0:3元 1:4元 2:5元
    cart: 0     // 0:三轮车 1:餐车
  },
  seasonings: ['辣椒'],
  unlockedCustomers: ['worker', 'student'],
  unlockedStories: [],
  unlockedRecipes: [],
  research: [],                 // 已研发黑暗料理
  prep: { clean: false, fresh: 0 }, // 今晚准备（清洁/新鲜进货）
  nextNight: { flow: 1, payout: 0 }, // 下一晚增益与进账
  fridge: false,                // 老人送的冰柜（品质+5%）
  costCut: 0,                   // 进货成本减免
  challengeWins: 0,             // 爆辣挑战成功（赔钱赚名声）次数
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
function grillSlots() {
  return [4, 6, 8][state.upgrades.slots] || 4
}

function sausagePrice() {
  return [3, 4, 5][state.upgrades.price] || 3
}

function pricePatienceFactor() {
  return [1, 1.18, 1.4][state.upgrades.price] || 1
}

function customerFlowMult() {
  let m = 1 + state.upgrades.sign * 0.15
  if (state.upgrades.cart === 1) m += 0.25
  return m
}

const COST_PER_SAUSSAGE = 0.8

// ---------- 升级表 ----------
const UPGRADES = [
  {
    id: 'slots', name: '加大铁板',
    desc: ['4个烤位', '6个烤位', '8个烤位'],
    costs: [0, 120, 320]
  },
  {
    id: 'sign', name: '喷绘招牌',
    desc: ['客流 +0%', '客流 +15%', '客流 +30%', '客流 +45%'],
    costs: [0, 100, 260, 600]
  },
  {
    id: 'price', name: '提价策略',
    desc: ['3元一根（顾客耐心正常）', '4元一根（耐心 -18%）', '5元一根（耐心 -40%）'],
    costs: [0, 200, 520]
  },
  {
    id: 'cart', name: '换辆餐车',
    desc: ['破旧三轮车', '锃亮不锈钢餐车（客流+25%）'],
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

// ---------- 调料 ----------
const SEASONINGS = [
  { id: '辣椒', color: '#c62b1d', cost: 0 },
  { id: '孜然', color: '#8a6a2f', cost: 80 },
  { id: '芝麻', color: '#e8dcc0', cost: 160 },
  { id: '番茄酱', color: '#e0392b', cost: 240 },
  { id: '辣条粉', color: '#ff5a1f', cost: 400 }
]

function buySeasoning(id) {
  const s = SEASONINGS.find(x => x.id === id)
  if (!s || state.seasonings.includes(id) || state.money < s.cost) return false
  state.money -= s.cost
  state.seasonings.push(id)
  save()
  return true
}

// ---------- 顾客图鉴 ----------
const CUSTOMERS = [
  { id: 'worker', name: '打工人', hint: '初始解锁', qty: [1, 2], patience: 46, tip: 1, face: '#c68a5e', hair: '#1d1a17' },
  { id: 'student', name: '大学生', hint: '初始解锁', qty: [1, 3], patience: 50, tip: 1, face: '#e8b98a', hair: '#2b2118' },
  { id: 'driver', name: '代驾小哥', hint: '第2天解锁', qty: [1, 2], patience: 38, tip: 1.2, face: '#b57a52', hair: '#111111' },
  { id: 'auntie', name: '广场舞阿姨', hint: '第3天解锁', qty: [2, 3], patience: 55, tip: 1, face: '#e3a97b', hair: '#3a2a20' },
  { id: 'drunk', name: '深夜醉汉', hint: '第4天解锁', qty: [2, 4], patience: 42, tip: 1.5, face: '#d99873', hair: '#26201b' },
  { id: 'coder', name: '程序员', hint: '累计卖出30根解锁', qty: [1, 2], patience: 34, tip: 1.3, face: '#dfae83', hair: '#16130f', served: 30 },
  { id: 'blogger', name: '探店网红', hint: '第6天解锁', qty: [2, 3], patience: 30, tip: 2, face: '#f0c39a', hair: '#4a2f1d' },
  { id: 'kid', name: '嘴馋小孩', hint: '累计卖出60根解锁', qty: [1, 2], patience: 40, tip: 0.8, face: '#f2c9a4', hair: '#221a12', served: 60 },
  { id: 'exself', name: '前世的自己', hint: '第10天解锁', qty: [2, 3], patience: 60, tip: 3, face: '#c9976c', hair: '#111111' },
  { id: 'boss', name: '夜市霸主', hint: '第15天解锁', qty: [3, 5], patience: 48, tip: 2.5, face: '#a86b45', hair: '#1a1512' },
  { id: 'spiceking', name: '辣王', hint: '爆辣挑战成功后来捧场', qty: [2, 4], patience: 55, tip: 3, face: '#d97a4a', hair: '#7a1f0a' }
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
  { id: 'classic', name: '经典三件套', need: ['辣椒', '孜然', '芝麻'], hint: '同时撒辣椒、孜然、芝麻', tip: 1.3 },
  { id: 'sweetspicy', name: '番茄甜辣', need: ['番茄酱', '辣椒'], hint: '番茄酱 + 辣椒', tip: 1.4 },
  { id: 'latiao', name: '辣条风暴', need: ['辣条粉', '辣椒'], hint: '辣条粉 + 辣椒', tip: 1.8 },
  { id: 'pure', name: '极简原味', need: [], hint: '不撒任何料直接装袋', tip: 1.5 },
  { id: 'allin', name: '全家桶', need: ['辣椒', '孜然', '芝麻', '番茄酱', '辣条粉'], hint: '五种料全撒一遍', tip: 2.5 }
]

// ---------- 剧情碎片 ----------
const STORIES = [
  { id: 1, day: 2, title: '碎片一 · 债', text: '前世你欠了网贷 12 万，催收电话打到爸妈手机上。这一世，你只想一根一根肠，把钱挣干净。' },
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
  { id: 'luosifen', name: '螺蛳粉风味肠', short: '螺蛳粉', cost: 180, rate: 0.65, mult: 1.5, desc: '气味吸引力高，顾客评价两极' },
  { id: 'liulian', name: '榴莲风味肠', short: '榴莲', cost: 150, rate: 0.65, mult: 1.4, desc: '猎奇指数拉满，容易触发特殊订单' },
  { id: 'turkey', name: '火鸡面辣味肠', short: '火鸡面', cost: 200, rate: 0.6, mult: 1.5, desc: '特辣订单变多，辣度挑战更值钱' },
  { id: 'ice', name: '冰爽限定肠', short: '冰爽', cost: 120, rate: 0.7, mult: 1.5, desc: '雨天限定风味，雨天订单加钱' },
  { id: 'choco', name: '巧克力甜口肠', short: '巧克力', cost: 120, rate: 0.7, mult: 1.4, desc: '解锁甜品主题订单' }
]
const HIDDEN_RESEARCH = { id: 'jiuzhuan', name: '九转大肠肠', short: '九转大肠', mult: 2, desc: '稀有收藏品，专属动画' }

function doResearch(id) {
  const p = RESEARCH.find(x => x.id === id)
  if (!p || state.research.includes(id)) return 'owned'
  if (state.money < p.cost) return 'nomoney'
  state.money -= p.cost
  // 8% 小概率直接发现隐藏配方
  if (!state.research.includes('jiuzhuan') && Math.random() < 0.08) {
    state.research.push('jiuzhuan')
    save()
    return 'hidden'
  }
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

// ---------- 夜市进度（成就） ----------
const ACHIEVEMENTS = [
  { id: 'a1', name: '第一桶金', desc: '累计利润 500 元', check: s => s.totalProfit >= 500 },
  { id: 'a2', name: '肠王之路', desc: '累计卖出 200 根', check: s => s.totalServed >= 200 },
  { id: 'a3', name: '整条街最靓', desc: '招牌升满级', check: s => s.upgrades.sign >= 3 },
  { id: 'a4', name: '不锈钢餐车', desc: '换上新餐车', check: s => s.upgrades.cart >= 1 },
  { id: 'a5', name: '五料齐全', desc: '解锁全部调料', check: s => s.seasonings.length >= 5 },
  { id: 'a6', name: '图鉴大师', desc: '解锁全部顾客', check: s => s.unlockedCustomers.length >= CUSTOMERS.length },
  { id: 'a7', name: '记忆完整', desc: '解锁全部剧情碎片', check: s => s.unlockedStories.length >= STORIES.length },
  { id: 'a8', name: '爆辣赌徒', desc: '让顾客挑战爆辣成功（赔钱赚名声）', check: s => s.challengeWins >= 1 }
]

module.exports = {
  state, loadSave, save, resetSave,
  grillSlots, sausagePrice, pricePatienceFactor, customerFlowMult,
  COST_PER_SAUSSAGE, UPGRADES, upgradeCost, buyUpgrade,
  SEASONINGS, buySeasoning,
  CUSTOMERS, customerUnlocked, checkUnlocks,
  RECIPES, checkRecipes, recipePassiveMult,
  STORIES, checkStories,
  RESEARCH, HIDDEN_RESEARCH, doResearch, hasResearch, pickFlavor,
  EVENTS, applyEventEffect, pickEvent,
  qualityMult, effectiveCost,
  ACHIEVEMENTS
}
