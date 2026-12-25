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
    goods: 0,       // 暗盘仓位扩容 -> 炒货持仓上限（商店购买）
    neon: 0,        // 霓虹灯串 -> 奇葩肠出现概率
    marinade: 0     // 秘制腌料 -> 撒料附加费加成
  },
  seasonings: ['辣椒'],
  specials: ['plain'],          // 已购奇葩肠（普通淀粉肠自带，其余商店购买）
  unlockedCustomers: ['worker', 'student'],
  unlockedStories: [],
  storyFlags: {},               // 剧情行为标记：碎片改行为触发（liuInvited/exServed/tier5Paid/heatHigh/copAllin 等）
  unlockedAch: [],              // 已达成成就 id（含暗盘成就）
  sausageStock: 8,              // 香肠库存（玩家花钱补货，1元/根，开局送8根）
  nextNight: { flow: 1, payout: 0 }, // 下一晚增益与进账
  fridge: false,                // 老人送的冰柜（品质+5%）
  costCut: 0,                   // 进货成本减免
  challengeWins: 0,             // 爆辣挑战成功（赔钱赚名声）次数
  spiceUnlocked: false,         // 爆辣挑战资格（商店花100元解锁）
  tutorialDone: false,          // 是否完成新手引导
  prologueSeen: false,          // 是否看过序章三屏（首次启动播放）
  guides: { menu: false, shop: false, collection: false, exchange: false, spice: false, gameReplenish: false }, // 各页首次指引（看过永久记住；gameReplenish=补货按钮）
  debt: { paid: 0, tier: 0, accrued: 0, dueMult: 1, overdue: 0, graceUntil: 0 }, // 前世债务：已还 / 期数 / 累计利息 / 逾期罚金倍数 / 逾期次数 / 宽限截止日
  // 来源账本：钱不分家（仍是单个 state.money），但每笔进账记来路 —— 还款选择 / 心魔 / 结局都读它
  ledger: { sweat: 0, hot: 0, heat: 0, hotRatio: 0 }, // 血汗钱累计 / 快钱累计 / 心魔值(0..6) / 快钱占比
  market: {                     // 夜市暗盘（行情交易所）
    prices: {}, prev: {}, avg: {}, holdings: {}, streak: {},
    news: [], tip: null, trapped: 0, effects: null,
    lastDay: 0, investedTotal: 0, earnedTotal: 0, bigWins: 0,
    newsPopupDay: 0,                  // 每日新闻弹窗：最后弹出过的天数，同一天只弹一次
    invited: false, declined: false,  // 老刘勾引：已邀请 / 被拒绝（拒绝后隐藏交易所入口，下次收摊再勾引）
    accepted: false,                  // 玩家接受老刘邀请 → 交易所才真正解锁（默认关闭，暗盘由老刘开启）
    liuTreated: false                 // 老刘请客：第一次买大豆的第一份已免单
  },
  lastNight: null,
  // ---------- 合成玩法独立收集（不污染旧经营系统的 money/ledger） ----------
  mergeCoins: 0,                      // 合成金币：合成肠摊产出，用于购买 L2/L3 投放物 / 称号
  mergeCodex: [],                     // 合成图鉴：已点亮等级 1..7（首次合成出该等级即永久点亮）
  mergeRuns: 0,                       // 累计出摊局数（完成一局 +1，重开不算）
  mergeDays: {},                      // 出摊日历：'YYYY-MM-DD' -> { out, runs, best }（无断签惩罚）
  ownedMergeTitles: ['rookie'],       // 已拥有称号 id 列表
  mergeTitle: 'rookie',               // 当前装备称号 id（纯装饰，不给数值加成）
  dailyTasks: null                    // 每日摆摊任务：{ date, items:[{id,label,target,progress,reward,done}], bonusClaimed }
})

// 称号表：逐级递进购买（不可跳级），只改展示与开局入口，不提供任何数值加成（避免冲垮单局平衡）
const MERGE_TITLES = [
  { id: 'rookie', name: '见习摊主', price: 0, desc: '刚支起摊子，先烤好第一根' },
  { id: 'regular', name: '街坊熟客', price: 30, desc: '有人开始认得你的味道' },
  { id: 'veteran', name: '夜市老手', price: 80, desc: '铁板一响，就知道是你出摊' },
  { id: 'legend', name: '烤肠传说', price: 200, desc: '整条街都在讲你的故事', effect: '装备后点「开始摆摊」直进第二关' }
]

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
      if (state.guides && state.guides.gameReplenish == null) state.guides.gameReplenish = false
      if (state.upgrades && state.upgrades.goods == null) state.upgrades.goods = 0 // 旧存档补暗盘仓位等级
      if (state.prologueSeen == null) state.prologueSeen = false
      // 旧存档迁移：accepted 字段新增——曾进过交易所或已受邀请且未拒绝的，视为已解锁
      if (state.market && state.market.accepted == null) {
        state.market.accepted = !!((state.guides && state.guides.exchange) || (state.market.invited && !state.market.declined))
      }
      if (state.market && state.market.liuTreated == null) state.market.liuTreated = false
      if (state.market && state.market.newsPopupDay == null) state.market.newsPopupDay = 0
      // 来源账本迁移（旧存档从零记账，不丢钱）
      if (!state.storyFlags) state.storyFlags = {}
      if (!state.ledger) state.ledger = { sweat: 0, hot: 0, heat: 0, hotRatio: 0 }
      if (state.ledger.heat == null) state.ledger.heat = 0
      if (state.ledger.sweat == null) state.ledger.sweat = 0
      if (state.ledger.hot == null) state.ledger.hot = 0
      if (state.ledger.hotRatio == null) state.ledger.hotRatio = 0
      // 合成玩法迁移（老存档补默认，不影响旧经营字段）
      if (state.mergeCoins == null) state.mergeCoins = 0
      if (!Array.isArray(state.mergeCodex)) state.mergeCodex = []
      if (state.mergeRuns == null) state.mergeRuns = 0
      if (!state.mergeDays || typeof state.mergeDays !== 'object') state.mergeDays = {}
      // 旧存档：mergeDays 的值曾是数字（当日局数），升级为 { out, runs, best }
      Object.keys(state.mergeDays).forEach(function (k) {
        const v = state.mergeDays[k]
        if (typeof v === 'number') state.mergeDays[k] = { out: v > 0, runs: v, best: 0 }
      })
      if (!Array.isArray(state.ownedMergeTitles) || !state.ownedMergeTitles.length) state.ownedMergeTitles = ['rookie']
      if (!state.mergeTitle || state.ownedMergeTitles.indexOf(state.mergeTitle) < 0) state.mergeTitle = 'rookie'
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
  const guides = state.guides     // 各页首次指引看过一次永久记住，重生后不再重播
  const tutDone = state.tutorialDone // 烤肠新手教学也只做一次，重生直接开玩
  // 合成收集的金币/图鉴/日历/局数/称号是永久收集，参照 tutorialDone/guides 惯例保留，不随重置丢失
  const mergeCoins = state.mergeCoins
  const mergeCodex = state.mergeCodex
  const mergeRuns = state.mergeRuns
  const mergeDays = state.mergeDays
  const ownedMergeTitles = state.ownedMergeTitles
  const mergeTitle = state.mergeTitle
  Object.assign(state, defaults())
  if (seen) state.prologueSeen = true
  if (guides) state.guides = guides
  if (tutDone) state.tutorialDone = true
  if (mergeCoins != null) state.mergeCoins = mergeCoins
  if (mergeCodex) state.mergeCodex = mergeCodex.slice()
  if (mergeRuns != null) state.mergeRuns = mergeRuns
  if (mergeDays) state.mergeDays = Object.assign({}, mergeDays)
  if (ownedMergeTitles) state.ownedMergeTitles = ownedMergeTitles.slice()
  if (mergeTitle) state.mergeTitle = mergeTitle
  save()
}

// ---------- 合成玩法：金币收支 ----------
// 金币独立于 state.money，不进来源账本，不参与旧经营/还债结算。
function addMergeCoins(n) {
  if (!(n > 0)) return
  state.mergeCoins = Math.round((state.mergeCoins + n) * 100) / 100
  save()
}

// 购买投放物（L2/L3）：金币足够 → 扣款 + 存档，返回 true；否则 false。
// 只做扣款，次数由合成场景自己加；不写死等级表，由调用方限定 L2/L3。
function spendMergeCoins(n) {
  if (!(n > 0)) return false
  if (!(state.mergeCoins >= n)) return false
  state.mergeCoins = Math.round((state.mergeCoins - n) * 100) / 100
  save()
  return true
}

// ---------- 合成玩法：图鉴 / 日历 / 称号（永久收集，纯记录） ----------
// 点亮图鉴等级 1..7；返回 true 表示首次点亮（供场景弹「新图鉴」提示）
function unlockCodex(lv) {
  if (!(lv >= 1 && lv <= 7)) return false
  if (!Array.isArray(state.mergeCodex)) state.mergeCodex = []
  if (state.mergeCodex.indexOf(lv) >= 0) return false
  state.mergeCodex.push(lv)
  state.mergeCodex.sort(function (a, b) { return a - b })
  save()
  return true
}

// 出摊日历：当天只要真实合成过一次就算出摊；best 记录当天合成出的最高等级
function todayKey() {
  const d = new Date()
  return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2)
}

function dayRecord(key) {
  if (!state.mergeDays || typeof state.mergeDays !== 'object') state.mergeDays = {}
  let rec = state.mergeDays[key]
  if (typeof rec === 'number') rec = { out: rec > 0, runs: rec, best: 0 } // 老存档迁移
  if (!rec || typeof rec !== 'object') rec = { out: false, runs: 0, best: 0 }
  state.mergeDays[key] = rec
  return rec
}

function pruneDays() {
  const keys = Object.keys(state.mergeDays).sort() // 日历只留最近 60 天，避免存档膨胀
  while (keys.length > 60) delete state.mergeDays[keys.shift()]
}

// 每次真实合成调用：标记今天出摊，并刷新当天最高等级（教学关不调用）
function markMergeDay(level) {
  const rec = dayRecord(todayKey())
  rec.out = true
  if (level >= 1 && level <= 7) rec.best = Math.max(rec.best || 0, level)
  pruneDays()
  save()
  return rec
}

// 记录完成一局（结算时调用一次）：累计局数 +1，当天出摊标记 + 完成局数 +1
function recordMergeRun() {
  state.mergeRuns = (state.mergeRuns || 0) + 1
  const rec = dayRecord(todayKey())
  rec.out = true
  rec.runs = (rec.runs || 0) + 1
  pruneDays()
  save()
  return rec
}

// ============ 每日摆摊任务（每天从任务池随机抽 3 个，达成后手动点「领取」发金币，3 条全领额外 +30） ============
const DAILY_TASK_POOL = [
  { id: 'merge20', label: '完成 20 次合成', target: 20, reward: 20 },
  { id: 'combo5', label: '完成一次 5 连击', target: 1, reward: 10 },
  { id: 'grill5', label: '合成 5 根烤肠', target: 5, reward: 25 },
  { id: 'save3', label: '成功护肠 3 次', target: 3, reward: 20 },
  { id: 'chain', label: '完成一次连锁合成', target: 1, reward: 20 },
  { id: 'play5min', label: '累计营业 5 分钟', target: 300, reward: 20 },
  { id: 'swap1', label: '使用一次交换', target: 1, reward: 15 },
  { id: 'combo8', label: '完成一次 8 连击', target: 1, reward: 15 }
]
const DAILY_BONUS = 30

function ensureDailyTasks() {
  const key = todayKey()
  const d = state.dailyTasks
  if (d && d.date === key && Array.isArray(d.items) && d.items.length === 3) {
    // 兼容旧存档：旧版达成即自动发过金币，直接标为已领，避免重复领取
    let changed = false
    for (let i = 0; i < d.items.length; i++) {
      if (typeof d.items[i].claimed !== 'boolean') {
        d.items[i].claimed = !!d.items[i].done
        changed = true
      }
    }
    if (changed) save()
    return d
  }
  // 洗牌抽 3 个不重复任务
  const pool = DAILY_TASK_POOL.slice()
  for (let i = pool.length - 1; i > 0; i--) {
    const j = (Math.random() * (i + 1)) | 0
    const t = pool[i]; pool[i] = pool[j]; pool[j] = t
  }
  state.dailyTasks = {
    date: key,
    items: pool.slice(0, 3).map(function (t) {
      return { id: t.id, label: t.label, target: t.target, progress: 0, reward: t.reward, done: false, claimed: false }
    }),
    bonusClaimed: false
  }
  save()
  return state.dailyTasks
}

// 推进任务进度；达成只置 done，不自动发金币，需玩家在任务面板点「领取」。
// 返回本次新达成的任务提示数组（供场景弹 toast 引导去领取）
function progressDaily(id, n) {
  const d = ensureDailyTasks()
  const amount = typeof n === 'number' ? n : 1
  const out = []
  for (let i = 0; i < d.items.length; i++) {
    const it = d.items[i]
    if (it.id !== id || it.done) continue
    it.progress = Math.min(it.target, (it.progress || 0) + amount)
    if (it.progress >= it.target) {
      it.done = true
      out.push({ label: it.label, reward: it.reward })
    }
  }
  if (out.length) save()
  return out
}

// 手动领取单条任务奖励：仅 done && !claimed 可领，返回实发金币数（0=不可领）
function claimDailyTask(id) {
  const d = ensureDailyTasks()
  for (let i = 0; i < d.items.length; i++) {
    const it = d.items[i]
    if (it.id === id && it.done && !it.claimed) {
      it.claimed = true
      addMergeCoins(it.reward)
      save()
      return it.reward
    }
  }
  return 0
}

// 手动领取全完成额外奖励：3 条都领取后才可领
function claimDailyBonus() {
  const d = ensureDailyTasks()
  if (!d.bonusClaimed && d.items.every(function (it) { return it.claimed })) {
    d.bonusClaimed = true
    addMergeCoins(DAILY_BONUS)
    save()
    return DAILY_BONUS
  }
  return 0
}

function dailySummary() {
  const d = ensureDailyTasks()
  return {
    done: d.items.filter(function (it) { return it.done }).length,
    claimed: d.items.filter(function (it) { return it.claimed }).length,
    total: d.items.length,
    items: d.items,
    bonusClaimed: !!d.bonusClaimed,
    bonusReady: !d.bonusClaimed && d.items.every(function (it) { return it.claimed }),
    bonus: DAILY_BONUS
  }
}

// 称号递进解锁：必须已拥有上一档称号才能买下一档，不可跳级
function canBuyMergeTitle(id) {
  const owned = Array.isArray(state.ownedMergeTitles) ? state.ownedMergeTitles : ['rookie']
  for (let i = 0; i < MERGE_TITLES.length; i++) {
    if (MERGE_TITLES[i].id !== id) continue
    if (i === 0) return true
    return owned.indexOf(MERGE_TITLES[i - 1].id) >= 0
  }
  return false
}

// 是否已装备「烤肠传说」：装备后首页「开始摆摊」直进第二关
function isLegendEquipped() {
  return state.mergeTitle === 'legend' &&
    Array.isArray(state.ownedMergeTitles) && state.ownedMergeTitles.indexOf('legend') >= 0
}

// 购买称号：id 合法、未拥有、已解锁上一档、金币足够 → 扣款 + 入库 + 自动装备；返回 true
function buyMergeTitle(id) {
  let def = null
  for (let i = 0; i < MERGE_TITLES.length; i++) if (MERGE_TITLES[i].id === id) { def = MERGE_TITLES[i]; break }
  if (!def) return false
  if (!Array.isArray(state.ownedMergeTitles)) state.ownedMergeTitles = ['rookie']
  if (state.ownedMergeTitles.indexOf(id) >= 0) return false
  if (!canBuyMergeTitle(id)) return false
  if (!(state.mergeCoins >= def.price)) return false
  state.mergeCoins = Math.round((state.mergeCoins - def.price) * 100) / 100
  state.ownedMergeTitles.push(id)
  state.mergeTitle = id
  save()
  return true
}

// 装备已拥有称号：仅改展示，不改任何数值；返回 true
function equipMergeTitle(id) {
  if (!Array.isArray(state.ownedMergeTitles) || state.ownedMergeTitles.indexOf(id) < 0) return false
  state.mergeTitle = id
  save()
  return true
}

// 当前称号展示名（找不到兜底「见习摊主」）
function currentTitleName() {
  for (let i = 0; i < MERGE_TITLES.length; i++) {
    if (MERGE_TITLES[i].id === state.mergeTitle) return MERGE_TITLES[i].name
  }
  return MERGE_TITLES[0].name
}

// ---------- 来源账本：给每笔进账打来路标签 ----------
// 钱包仍是单个 state.money；账本只在后台记来路，UI / 剧情通过它显现「站住 vs 走捷径」
function recalcHotRatio() {
  const L = state.ledger
  const sum = L.sweat + L.hot
  L.hotRatio = sum > 0 ? Math.round((L.hot / sum) * 1000) / 1000 : 0
}
function creditSweat(n) { // 血汗钱进账：卖肠 / 砍价 / 目标奖金 / 爆辣奖金
  if (!(n > 0)) return
  state.ledger.sweat = Math.round((state.ledger.sweat + n) * 100) / 100
  recalcHotRatio()
}
function creditHot(n) { // 快钱进账：暗盘卖出 / 强平变现
  if (!(n > 0)) return
  state.ledger.hot = Math.round((state.ledger.hot + n) * 100) / 100
  recalcHotRatio()
}
function addHeat(n) { // 心魔值：用快钱还债的次数，0..6
  const L = state.ledger
  L.heat = Math.max(0, Math.min(6, Math.round((L.heat + n) * 10) / 10))
  if (L.heat >= 4) markStoryFlag('heatHigh') // 心魔过重：碎片八提前解锁（他已不肯见你）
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
  },
  {
    id: 'goods', name: '暗盘仓位',
    desc: ['炒货仓位 30 份', '炒货仓位 60 份', '炒货仓位 120 份', '炒货仓位 240 份'],
    costs: [0, 200, 500, 1100]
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
  { id: 'exself', name: '前世的自己', hint: '第6天解锁', qty: [2, 3], patience: 60, tip: 3, face: '#c9976c', hair: '#111111', look: { hair: 'messy', eyes: 'tired', mouth: 'frown', ex: ['stubble'] } },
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
  // 成就检测：含暗盘成就，达成的记入 unlockedAch（图鉴「成就」页展示）
  ACHIEVEMENTS.forEach(a => {
    if (state.unlockedAch.indexOf(a.id) < 0) {
      let ok = false
      try { ok = !!a.check(state) } catch (e) { ok = false }
      if (ok) state.unlockedAch.push(a.id)
    }
  })
}

// ---------- 剧情碎片 ----------
// need: 行为标记名（满足即解锁，不受 day 限制）；alt: 或条件标记（满足也可解锁）
// 碎片一/四绑第 1 晚老刘邀请，碎片五绑「他」现身服务，碎片八绑第 5 期还清或心魔过重——故事由玩家行为推进
const STORIES = [
  { id: 1, day: 2, need: 'liuInvited', title: '碎片一 · 债', text: '前世你欠了网贷 1 万，催收电话打到爸妈手机上。这一世，你只想一根一根肠，把钱挣干净。' },
  { id: 2, day: 4, title: '碎片二 · 摊', text: '这个三轮车是舅公传给你的。他说：夜市不骗肯站住的人。车把上还刻着 2008。' },
  { id: 3, day: 6, title: '碎片三 · 人', text: '你记得前世有个人每晚都来买两根，从不加辣。后来他再也没来过。这一世你想问问他名字。' },
  { id: 4, day: 8, need: 'liuInvited', title: '碎片四 · 竞争', text: '街尾老刘的烤肠摊下个月要改成炸串。夜市的江湖，比你想象的凉薄。' },
  { id: 5, day: 10, need: 'exServed', title: '碎片五 · 自己', text: '昨晚收摊，那个从不加辣的人又来了，穿着旧夹克，在摊前站了很久。你认出他了——长得和前世的你一模一样。' },
  { id: 6, day: 13, title: '碎片六 · 城管', text: '城管老周其实记得你。他说：别跑，把秤摆正，占道少半米，我不为难你。' },
  { id: 7, day: 16, title: '碎片七 · 信号', text: '你把摊车擦得锃亮，灯泡换成新的。有人举着手机拍你——前世这条街，从没人拍过你。' },
  { id: 8, day: 28, need: 'tier5Paid', alt: 'heatHigh', title: '碎片八 · 重生的答案', text: '你又站到了那个路口。那个穿旧夹克的人来过——有时他会问「这钱挣得踏实吗」，有时他只是看一眼就走。你忽然懂了：重生不是让你暴富，是让你再站一次这个路口，把每一根肠，烤得刚刚好。' }
]

// 终章三分支：按快钱占比（hotRatio）+ 心魔（heat）决定「他」在路口说什么
// [PLACEHOLDER] 阈值 0.15 / 0.40 需 playtest 校准；图鉴会明确标注解锁条件
function endingBranch() {
  const r = state.ledger.hotRatio || 0
  if (r > 0.40) {
    return {
      id: 'gambler', name: '赌徒线', tone: '#ff9a7a',
      title: '终章 · 差一点就成了他',
      text: '债还清了。路口那个穿旧夹克的人没说话，把夹克脱下来披在你身上，转身走了。你忽然明白——他不是别人，是走了捷径的你自己。成就解锁：差一点就成了他。'
    }
  }
  if (r < 0.15) {
    return {
      id: 'stall', name: '摊主线', tone: '#8fe0a8',
      title: '终章 · 无债一身轻',
      text: '1 万，一根肠一根肠地还完了。他又站在路口，最后问了那句老问题：这钱，挣得踏实吗？你点了点头。他笑了，走进夜色。这一世，你站住了。'
    }
  }
  return {
    id: 'balance', name: '平衡线', tone: '#ffd97a',
    title: '终章 · 正经生意',
    text: '你把快钱赚来的每一分都投回了摊子，换了新餐车。他坐下来，第一次买了一根——不加辣。他说：这回闻着，像正经生意了。隐藏结局达成。'
  }
}

function markStoryFlag(k) {
  if (!k || state.storyFlags[k]) return
  state.storyFlags[k] = true
  checkStories()
  save()
}

function checkStories() {
  STORIES.forEach(s => {
    if (state.unlockedStories.includes(s.id)) return
    const flagHit = s.need && state.storyFlags[s.need]
    const altHit = s.alt && state.storyFlags[s.alt]
    const dayHit = !s.need && state.day >= s.day
    if (flagHit || altHit || dayHit) state.unlockedStories.push(s.id)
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

// 期款曲线：前低后高，合计仍为 DEBT_TOTAL=10000（守住「1 万网贷」正史）。
// 修复诊断 P0-4：旧曲线首期 800/第 8 天，45 秒夜晚下数学不可达；改为首期 500/第 10 天，压迫留到后期。
// [PLACEHOLDER] 需以 5 种子 × 31 天模拟校准：认真玩通关率 ≥60%，纯摆摊能活到第 20 天。
const DEBT_TIERS = [
  {
    amount: 500, reward: 100, title: '第 1 期 · 第一笔',
    text: '还清第一笔，催收电话安静了一整天。楼下健身房老板订了五十根加班肠，100 元定金已经打到你卡上。'
  },
  {
    amount: 1000, reward: 200, title: '第 2 期 · 电话少了',
    text: '你给爸妈转了这一世的第一笔钱，备注：儿子挺好的，别担心。代驾群的老陈把你拉进了夜市互助群。'
  },
  {
    amount: 1500, reward: 300, title: '第 3 期 · 新链条',
    text: '舅公的三轮车换了新链条，骑起来咯吱声轻了。舅公在电话里说：车是旧的，人是新的。'
  },
  {
    amount: 2000, reward: 400, title: '第 4 期 · 他的名字',
    text: '那个每晚买两根、从不加辣的他，你终于问到了名字。他笑了笑：你的肠，比别家的干净——就是不肯说，他到底是谁。'
  },
  {
    amount: 2500, reward: 500, title: '第 5 期 · 街坊',
    text: '老刘的炸串摊开张了，开张那天他送了你一把新竹签。夜市的江湖，好像也没那么凉薄。'
  },
  {
    amount: 2500, reward: 800, title: '终章 · 无债一身轻',
    text: '1 万，一根肠一根肠地还完了。那个穿旧夹克的人最后问了你一句「这钱，挣得踏实吗」，你点了点头。他笑了，转身走进夜色。这一世，你站住了。'
  }
]

// 还款来源：'sweat' 血汗钱（干净但付全额利息）/ 'hot' 快钱（跳过利息但 heat+1）/ 'mix' 混还（利息减半 heat+0.5）
// 快钱必须真有优势，选择才是真两难；血汗钱靠累计卖肠收入达标，快钱靠累计暗盘收入达标。
function repayOption(source) {
  const t = DEBT_TIERS[state.debt.tier]
  if (!t) return null
  const src = source || 'sweat'
  const base = Math.round(t.amount * state.debt.dueMult * 10) / 10
  const interest = state.debt.accrued || 0
  let pay, heatGain, skipInterest, pool, label, poolName
  if (src === 'hot') {
    pay = base; heatGain = 1; skipInterest = interest
    pool = state.ledger.hot; label = '快钱还'; poolName = '暗盘累计'
  } else if (src === 'mix') {
    pay = Math.round((base + interest * 0.5) * 10) / 10; heatGain = 0.5
    skipInterest = Math.round(interest * 0.5 * 10) / 10
    pool = state.ledger.sweat + state.ledger.hot; label = '混着还'; poolName = '来路合计'
  } else {
    pay = Math.round((base + interest) * 10) / 10; heatGain = 0; skipInterest = 0
    pool = state.ledger.sweat; label = '血汗钱还'; poolName = '摆摊累计'
  }
  const moneyOk = state.money >= pay
  const poolOk = pool >= pay
  return {
    ok: moneyOk && poolOk, moneyOk, poolOk, pay, heatGain, skipInterest, pool, poolName, label, source: src,
    reason: !moneyOk ? '手头钱不够' : !poolOk ? poolName + '还不够（' + Math.floor(pool) + '/' + pay + '）' : ''
  }
}

// 还当前一期债（首页手动提前还款 / 催款电话）：按来源结算，成功返回该期剧情对象
function payDebtTier(source) {
  const opt = repayOption(source)
  if (!opt || !opt.ok) return null
  const t = DEBT_TIERS[state.debt.tier]
  state.money = Math.round((state.money - opt.pay) * 100) / 100
  state.debt.paid += t.amount
  state.debt.accrued = 0
  state.debt.dueMult = 1
  state.debt.graceUntil = 0
  state.debt.tier++
  state.money += t.reward
  addHeat(opt.heatGain)
  if (state.debt.tier >= 5) markStoryFlag('tier5Paid') // 第 5 期还清 → 碎片八（终章前置）
  save()
  // 最后一期还清 → 按 hotRatio 走三分支结局（两处还款入口共用同一返回对象）
  const done = state.debt.tier >= DEBT_TIERS.length
  const end = done ? endingBranch() : null
  return Object.assign({}, t, end ? {
    title: end.title, text: end.text, branch: end.id, branchName: end.name
  } : {}, {
    paid: opt.pay, source: opt.source, heatGain: opt.heatGain, skippedInterest: opt.skipInterest
  })
}

// ---------- 夜市暗盘（清晨行情交易所） ----------
const FEE = 0.015                   // 买入手续费（老刘的茶水费），卖出免税（模拟校准：3% 会让任何策略都是负期望）
const CASH_CAP = 0.8                // 单笔买入 ≤ 当前现金 80%
// 第 D 天晨还款（前松后紧；首期由第 8 天挪到第 10 天，给 45 秒短夜晚留够两层缓冲）
// 31 = 死线（台词原写「30 天到了」，统一为 31 天）
const DUE_DAYS = [10, 16, 21, 25, 28, 31]
const DEADLINE_DAY = 31             // 31 天晨还款尝试后仍有欠款 → 重置
const INTEREST_RATE = 0.002         // 每晨 剩余债务 × 0.2%（利滚利，模拟校准值）
const OVERDUE_GRACE = 3             // 逾期宽限：顺延 3 天内不重复催收

// 商品池：40 种 · 三档（cat A 夜市生意链 / B 民生妖货 / C 收藏硬货）
// 价格/持仓/情报均按 id 动态存取，新增品种无需改价格算法；unlockDay 让高价收藏品随剧情逐步登场
const GOODS = [
  // A 档 · 夜市生意链（和你的摊子同一条街）
  { id: 'starch', name: '淀粉', cat: 'A', base: 8, vol: 0.15 },
  { id: 'chili', name: '辣椒', cat: 'A', base: 20, vol: 0.35 },
  { id: 'cumin', name: '孜然', cat: 'A', base: 35, vol: 0.25 },
  { id: 'oil', name: '食用油', cat: 'A', base: 45, vol: 0.2 },
  { id: 'skewer', name: '竹签', cat: 'A', base: 3, vol: 0.08 },
  { id: 'tricycle', name: '舅公的三轮车', cat: 'A', base: 180, vol: 0.6 },
  { id: 'flour', name: '面粉', cat: 'A', base: 12, vol: 0.18 },
  { id: 'egg', name: '鸡蛋', cat: 'A', base: 8, vol: 0.24 },
  { id: 'pork', name: '猪肉', cat: 'A', base: 16, vol: 0.28 },
  { id: 'gas', name: '煤气罐', cat: 'A', base: 60, vol: 0.2 },
  { id: 'box', name: '打包盒', cat: 'A', base: 2, vol: 0.12 },
  // B 档 · 民生妖货（2010 年「蒜你狠」那批被炒上天的东西）
  { id: 'garlic', name: '大蒜', cat: 'B', base: 6, vol: 0.7 },
  { id: 'ginger', name: '生姜', cat: 'B', base: 5, vol: 0.65 },
  { id: 'mungbean', name: '绿豆', cat: 'B', base: 4, vol: 0.6 },
  { id: 'sugar', name: '白糖', cat: 'B', base: 6, vol: 0.4 },
  { id: 'iphone', name: 'iPhone4', cat: 'B', base: 400, vol: 0.45 },
  { id: 'apple', name: '苹果', cat: 'B', base: 8, vol: 0.5 },
  { id: 'salt', name: '食盐', cat: 'B', base: 3, vol: 0.65 },
  { id: 'banlan', name: '板蓝根', cat: 'B', base: 12, vol: 0.7 },
  { id: 'coal', name: '煤炭', cat: 'B', base: 35, vol: 0.4 },
  { id: 'rare', name: '稀土', cat: 'B', base: 90, vol: 0.6 },
  { id: 'maca', name: '玛咖', cat: 'B', base: 40, vol: 0.75 },
  { id: 'dog', name: '藏獒', cat: 'B', base: 500, vol: 0.5 },
  { id: 'puer', name: '普洱茶', cat: 'B', base: 80, vol: 0.55, unlockDay: 12 },
  // C 档 · 收藏硬货（大宗与旧物，波动小、单价高）
  { id: 'soybean', name: '大豆', cat: 'C', base: 4, vol: 0.22 },
  { id: 'cotton', name: '棉花', cat: 'C', base: 15, vol: 0.38 },
  { id: 'corn', name: '玉米', cat: 'C', base: 3, vol: 0.14 },
  { id: 'steel', name: '小人书', cat: 'C', base: 25, vol: 0.26 },
  { id: 'rubber', name: '老邮票', cat: 'C', base: 30, vol: 0.33 },
  { id: 'copper', name: '铜火锅', cat: 'C', base: 70, vol: 0.28 },
  { id: 'crude', name: '洋酒', cat: 'C', base: 90, vol: 0.35 },
  { id: 'gold', name: '金饰', cat: 'C', base: 280, vol: 0.24 },
  { id: 'silver', name: '纪念币', cat: 'C', base: 55, vol: 0.55, unlockDay: 25 },
  { id: 'walnut', name: '文玩核桃', cat: 'C', base: 60, vol: 0.45, unlockDay: 14 },
  { id: 'zisha', name: '紫砂壶', cat: 'C', base: 200, vol: 0.35, unlockDay: 14 },
  { id: 'psp', name: 'PSP', cat: 'C', base: 250, vol: 0.4, unlockDay: 16 },
  { id: 'huali', name: '黄花梨', cat: 'C', base: 800, vol: 0.4, unlockDay: 18 },
  { id: 'brickphone', name: '大哥大', cat: 'C', base: 300, vol: 0.3, unlockDay: 18 },
  { id: 'pps', name: '小灵通', cat: 'C', base: 80, vol: 0.35, unlockDay: 20 },
  { id: 'rmb4', name: '第四套人民币', cat: 'C', base: 120, vol: 0.3, unlockDay: 22 }
]

// 新闻事件池（30 条 · 五类；rumor=真假待判，alwaysTrue=历史彩蛋必真）
const NEWS_TYPES = { w: '天气', s: '供需', p: '政策', r: '谣言', n: '轶事' }
const NEWS_POOL = [
  { id: 'w1', t: '暴雨连绵半个月，棉花减产', fx: { cotton: 0.5 } },
  { id: 'w2', t: '东北霜冻提前，大豆减产', fx: { soybean: 0.3 } },
  { id: 'w3', t: '台风过境，快递停了三天', fx: { crude: 0.25, rubber: 0.15 } },
  { id: 'w4', t: '南方大旱，绿豆减产', fx: { mungbean: 0.5 } },
  { id: 'w5', t: '风调雨顺大丰收，粮价回落', fx: { soybean: -0.3, corn: -0.25 } },
  { id: 'w10', t: '国际油价连涨，食用油跟涨', fx: { oil: 0.25 } },
  { id: 's19', t: '夜市改造传闻，三轮车成了抢手货', fx: { tricycle: 0.4 } },
  { id: 'w6', t: '棉铃虫灾害，减产恐慌', fx: { cotton: 0.35 } },
  { id: 'w7', t: '连晴，生姜晾晒顺利', fx: { ginger: -0.2 } },
  { id: 's1', t: '淀粉厂订单激增——夜宵大军崛起', fx: { starch: 0.4 } },
  { id: 's2', t: '烧烤季开始', fx: { cumin: 0.4, chili: 0.25 } },
  { id: 's3', t: '高校开学季，学生党夜宵潮', fx: { skewer: 0.15 } },
  { id: 's4', t: '旧书摊大甩卖，小人书跌了', fx: { steel: -0.28 } },
  { id: 's5', t: '邮市行情启动，老邮票被扫货', fx: { rubber: 0.3 } },
  { id: 's6', t: '火锅季来了，铜火锅抢手', fx: { copper: 0.26 } },
  { id: 's7', t: '洋酒到货慢，货源紧张', fx: { crude: 0.22 } },
  { id: 's8', t: '金价新闻上头条，大妈们扫金饰', fx: { gold: 0.2 } },
  { id: 's9', t: '新糖厂投产', fx: { sugar: -0.25 } },
  { id: 'p1', t: '国家上调收购价，政策托底', fx: { soybean: 0.2, corn: 0.2 } },
  { id: 'p2', t: '出口关税调整，大蒜砸在国内', fx: { garlic: -0.3 } },
  { id: 'p3', t: '央行收紧银根，市场缺钱', fx: {}, crash: true },
  { id: 'p4', t: '春晚带火怀旧收藏风', fx: { steel: 0.25, copper: 0.18 } },
  { id: 'p5', t: '怀旧收藏热持续升温', fx: { copper: 0.2, steel: 0.15 } },
  { id: 'p6', t: '收储消息，国家队进场', fx: { cotton: 0.3 } },
  { id: 'r1', t: '「棉花明年要涨到天上去！」', fx: { cotton: 0.4 }, rumor: true },
  { id: 'r2', t: '「仓库哥囤了一批铜火锅，跟不跟？」', fx: { copper: 0.3 }, rumor: true },
  { id: 'r3', t: '「三婶说菜贩子都在抢蒜」', fx: { garlic: 0.5 }, rumor: true },
  { id: 'r4', t: '「绿豆治百病，养生专家说的」', fx: { mungbean: 0.7 }, rumor: true, alwaysTrue: true },
  { id: 'r5', t: '「高速堵了三天，货进不来」', fx: { cumin: 0.2, chili: 0.2 }, rumor: true },
  { id: 'n1', t: '城管大检查预告', fx: { starch: -0.1, chili: -0.1, cumin: -0.1 } },
  { id: 'n2', t: '夜市上了本地晚报，全城围观', fx: { starch: 0.15, chili: 0.15, cumin: 0.15 } },
  { id: 'n3', t: 'iPhone4 加价风潮，黄牛狂欢', fx: { iphone: 0.45 } },
  // —— A 档生意链：和你的摊位成本/客流直接相关 ——
  { id: 'w8', t: '小麦产区连绵阴雨，面粉涨价', fx: { flour: 0.3 } },
  { id: 'w9', t: '蛋鸡闹病，鸡蛋供应吃紧', fx: { egg: 0.35 } },
  { id: 's10', t: '猪肉进入旺季，批发价连涨', fx: { pork: 0.35 } },
  { id: 's11', t: '煤气罐统一调价，摊主们骂街', fx: { gas: 0.25 } },
  { id: 's12', t: '一次性餐具新规，打包盒紧俏', fx: { box: 0.3 } },
  { id: 'r6', t: '「听说面粉要断货，赶紧囤！」', fx: { flour: 0.4 }, rumor: true },
  // —— B 档妖货：2010 那批「你狠/你玩」 ——
  { id: 's13', t: '苹果减产，超市水果区排长队', fx: { apple: 0.35 } },
  { id: 'p7', t: '抢盐风潮：听说碘盐能防辐射', fx: { salt: 0.6 } },
  { id: 'r7', t: '「板蓝根要断货，一包难求！」', fx: { banlan: 0.6 }, rumor: true },
  { id: 's14', t: '冬储煤告急，煤价蹭蹭涨', fx: { coal: 0.35 } },
  { id: 'p8', t: '稀土出口收紧，价格翻倍', fx: { rare: 0.5 } },
  { id: 'r8', t: '「玛咖是神药，微商都在抢！」', fx: { maca: 0.8 }, rumor: true },
  { id: 'n4', t: '藏獒炒作泡沫破灭，价格腰斩', fx: { dog: -0.5 } },
  { id: 's15', t: '普洱茶又被炒起来了，一饼上万', fx: { puer: 0.45 } },
  // —— C 档收藏：旧物与硬通货 ——
  { id: 's16', t: '文玩核桃盘出天价，一对换摩托', fx: { walnut: 0.4 } },
  { id: 'n5', t: '紫砂壶大师封窑，存世的都涨了', fx: { zisha: 0.3 } },
  { id: 'n6', t: 'PSP 停产成绝版，学生党疯抢', fx: { psp: 0.35 } },
  { id: 's17', t: '海南黄花梨濒危，木料有价无市', fx: { huali: 0.45 } },
  { id: 'n7', t: '大哥大拍卖出天价，怀旧风起', fx: { brickphone: 0.35 } },
  { id: 's18', t: '小灵通退网，收藏党开始扫货', fx: { pps: 0.3 } },
  { id: 'p9', t: '第四套人民币停止流通，藏家进场', fx: { rmb4: 0.35 } },
  { id: 's20', t: '限量纪念币发行，钱币市场沸腾', fx: { silver: 0.4 } },
  { id: 'r9', t: '「铜火锅要暴涨，内部消息！」', fx: { copper: 0.55 }, rumor: true }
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
  // 炒货仓位由商店「暗盘仓位」升级驱动（不再跟随仓库）
  return [30, 60, 120, 240][state.upgrades.goods] || 30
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

// 卖 n 份：免税；盈利 ≥50% 返回 bigWin=true（大赚演出用）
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
  creditHot(proceeds) // 快钱：暗盘卖出所得记入来源账本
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
    creditHot(sum) // 强平变现也是快钱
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

// 买老刘情报：基准 50 元/条，预测明日某商品涨跌。心魔高时老刘把你当一路货 —— 涨价且更容易给假情报
// 定价：heat 0-1 → 50；2 → 40（「觉得你还有救」）；≥3 → 70（「跟我一路货，宰你没商量」）[PLACEHOLDER]
function tipPrice() {
  const heat = state.ledger.heat || 0
  return heat >= 3 ? 70 : heat >= 2 ? 40 : 50
}
function buyTip() {
  const price = tipPrice()
  if (state.money < price) return { ok: false, msg: '情报费 ' + price + ' 元，先攒攒' }
  const pool = visibleGoods().filter(g => g.vol >= 0.2) // 妖货和活跃品种才有情报价值
  const g = pool[Math.floor(Math.random() * pool.length)]
  state.money -= price
  const heat = state.ledger.heat || 0
  const truthChance = heat >= 3 ? 0.5 : heat >= 2 ? 0.65 : 0.7 // 心魔高 → 假情报概率升 [PLACEHOLDER]
  state.market.tip = {
    goodId: g.id,
    dir: Math.random() < 0.5 ? 1 : -1,
    truth: Math.random() < truthChance,
    used: false
  }
  save()
  return { ok: true, tip: state.market.tip, price }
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

// 暗盘是否已解锁：只有接受了老刘的邀请才开（默认关闭，暗盘由老刘开启）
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
function payDebtCall(source) {
  const opt = repayOption(source)
  if (!opt) return null
  if (state.money < opt.pay) liquidateAll() // 钱不够先平仓自救（变现记入快钱池）
  const t = payDebtTier(source)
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
  { id: 'a10', name: '一夜暴富', desc: '暗盘单笔盈利超过 50% 卖出', check: s => s.market && s.market.bigWins >= 1 },
  { id: 'a11', name: '暗盘赢家', desc: '炒货净赚 500 元以上', check: s => s.market && s.market.earnedTotal - s.market.investedTotal >= 500 },
  // ---------- 暗盘成就 ----------
  { id: 'a12', name: '暗盘初体验', desc: '接受老刘的邀请，第一次买入炒货', check: s => s.market && s.market.investedTotal > 0 },
  { id: 'a13', name: '全家当押上', desc: '炒货仓位买满', check: s => s.market && totalShares() >= goodsCap() && goodsCap() > 0 },
  { id: 'a14', name: '大手笔', desc: '暗盘累计投入 1000 元以上', check: s => s.market && s.market.investedTotal >= 1000 },
  { id: 'a15', name: '暗盘常客', desc: '炒货累计卖出 2000 元以上', check: s => s.market && s.market.earnedTotal >= 2000 },
  { id: 'a16', name: '行情先知', desc: '单笔大赚演出触发 3 次', check: s => s.market && s.market.bigWins >= 3 },
  { id: 'a17', name: '老刘的座上宾', desc: '连续两天被假消息坑过，依然来了后屋', check: s => s.market && s.market.trapped >= 2 },
  { id: 'a18', name: '交学费不心疼', desc: '暗盘累计亏 300 元还没收手', check: s => s.market && s.market.earnedTotal - s.market.investedTotal <= -300 }
]

function launchScene() {
  if (state.hasLaunched || state.nightOpen || state.mergeRuns > 0 || state.mergeCodex.length) return 'menu'
  state.hasLaunched = true
  save()
  return 'merge'
}

module.exports = {
  launchScene,
  state, loadSave, save, resetSave,
  addMergeCoins, spendMergeCoins,
  MERGE_TITLES, unlockCodex, markMergeDay, recordMergeRun, buyMergeTitle, canBuyMergeTitle,
  isLegendEquipped, equipMergeTitle, currentTitleName,
  DAILY_TASK_POOL, DAILY_BONUS, ensureDailyTasks, progressDaily, claimDailyTask, claimDailyBonus, dailySummary,
  sausagePrice, pricePatienceFactor, patienceMult,
  zoneWidth, bulletBonus, burnGrace,
  stockCap, specialSpawnRate, marinadeMult,
  COST_PER_SAUSSAGE, UPGRADES, upgradeCost, buyUpgrade,
  SEASONINGS, buySeasoning,
  SPECIALS, buySpecial,
  CUSTOMERS, customerUnlocked, checkUnlocks,
  STORIES, checkStories, markStoryFlag,
  EVENTS, applyEventEffect, pickEvent,
  qualityMult, effectiveCost, buySausages,
  DEBT_TOTAL, DEBT_TIERS, payDebtTier, repayOption, nightGoal, endingBranch,
  creditSweat, creditHot, addHeat,
  shouldDebtCall, payDebtCall, stallDebtCall,
  GOODS, NEWS_POOL, NEWS_TYPES, goodById, visibleGoods,
  marketPrices, totalShares, holdingsValue, floatingPL,
  buyGood, sellGood, liquidateAll, isBankrupt, buyTip, tipPrice,
  morningTick, skipStallDay, marketUnlocked, debtStatus, goodsCap,
  ACHIEVEMENTS
}
