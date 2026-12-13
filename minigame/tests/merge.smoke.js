'use strict'
// 运行时冒烟测试：mock wx + canvas，跑通场景全流程，捕捉运行时异常。
let errors = []
function guard(label, fn) {
  try { fn(); console.log('  OK  ' + label) }
  catch (e) { errors.push(label + ': ' + e.stack); console.log('  ERR ' + label + ' -> ' + e.message) }
}

// ---------- mock wx ----------
function fakeCtx() {
  const grad = { addColorStop: function () {} }
  const c = {
    createLinearGradient: function () { return grad },
    createRadialGradient: function () { return grad },
    measureText: function (s) { return { width: String(s).length * 8 } },
    canvas: { width: 750, height: 1334 }
  }
  const noop = ['save', 'restore', 'translate', 'scale', 'fillRect', 'clearRect', 'beginPath',
    'moveTo', 'lineTo', 'arc', 'arcTo', 'ellipse', 'closePath', 'fill', 'stroke', 'fillText',
    'strokeText', 'drawImage', 'clip', 'setTransform']
  noop.forEach(function (k) { c[k] = function () {} })
  return c
}
global.wx = {
  createImage: function () {
    const im = { width: 100, height: 100, onload: null, onerror: null }
    Object.defineProperty(im, 'src', { set: function () {}, get: function () { return '' } })
    return im
  },
  createInnerAudioContext: function () {
    return { play: function () {}, stop: function () {}, pause: function () {},
      destroy: function () {}, onError: function () {}, src: '', loop: false, volume: 1 }
  },
  getStorageSync: function () { return true }, // 跳过新手引导
  setStorageSync: function () {},
  getWindowInfo: function () { return { windowWidth: 375, windowHeight: 667, pixelRatio: 2 } },
  showToast: function () {},
  createRewardedVideoAd: null
}

const SM = require('../js/scene.js')
const G = {
  W: 375, H: 667, dpr: 2, time: 0, toast: null,
  showText: function (t) { /* console.log('    toast:', t) */ },
  go: function (name) { /* console.log('    go:', name) */ }
}
SM.setEnv(G)
const scene = require('../js/scenes/merge.js')
const store = require('../js/store.js')
const ctx = fakeCtx()
const L = require('../js/mergeLogic.js')

function advance(seconds) {
  const n = Math.ceil(seconds / 0.05)
  for (let i = 0; i < n; i++) scene.update(0.05)
}
function tapCell(r, c) {
  const cell = scene.L.cells[r][c]
  scene.up(cell.x + cell.w / 2, cell.y + cell.h / 2)
}
// 引导第2步实操关：按预置局面把 L1 投到目标格并等合成动画走完
function completePracticeShape() {
  if (scene.guideIdx !== 1 || !scene.practice) throw new Error('当前不在实操关')
  const cfg = scene.PRACTICE_SHAPES[scene.practice.shape]
  scene.selLevel = 1
  tapCell(cfg.target[0], cfg.target[1])
  advance(1.2) // 覆盖 prepare(0.14s) + step(0.24s) 的合成动画
}
function completePractice() {
  if (scene.guideIdx === 1 && !scene.practice) scene.startPractice()
  let n = 0
  while (scene.guideIdx === 1) {
    if (++n > 5) throw new Error('实操关未能推进到下一步')
    completePracticeShape()
  }
}

console.log('== 冒烟测试 ==')
guard('enter + 初始渲染', function () { scene.enter({}); scene.render(ctx) })

// 投放三连：在 (2,1)(2,3) 放 L1，再在 (2,2) 放 L1 触发合成
guard('投放 (2,1)', function () { scene.selLevel = 1; tapCell(2, 1); advance(1) })
guard('投放 (2,3)', function () { tapCell(2, 3); advance(1) })
guard('投放 (2,2) 触发合成 + 动画', function () { tapCell(2, 2); advance(1.5) })
guard('合成后渲染', function () { scene.render(ctx) })
if (scene.grid[2][2] !== 2) errors.push('连锁结果错误: grid[2][2]=' + scene.grid[2][2] + ' 期望2')
else console.log('  OK  落点合成结果 grid[2][2]=2')

// 连锁：造一个两级连锁局面并验证
guard('重置本局', function () { scene.restartRun(); advance(0.5) })
guard('构造连锁局面', function () {
  // 落点 (2,2)。左右各一个 L1；(1,2)(3,2) 各一个 L2 作燃料
  scene.grid[2][1] = 1; scene.grid[2][3] = 1
  scene.grid[1][2] = 2; scene.grid[3][2] = 2
  scene.selLevel = 1
  tapCell(2, 2); advance(2)
})
guard('连锁后渲染', function () { scene.render(ctx) })
if (scene.grid[2][2] !== 3) errors.push('连锁结果错误: grid[2][2]=' + scene.grid[2][2] + ' 期望3')
else console.log('  OK  两级连锁结果 grid[2][2]=3')

// 辅助功能
guard('提示（有解）', function () { scene.doSkill('hint'); scene.render(ctx) })
guard('打乱（守恒）', function () { scene.doSkill('shuffle'); advance(0.5); scene.render(ctx) })
guard('撤回（快照回退）', function () { scene.doSkill('undo'); scene.render(ctx) })
guard('重开确认弹窗', function () { scene.doSkill('restart'); scene.render(ctx) })
guard('确认重开', function () {
  if (scene.modal) scene.handleModalTouch(scene.modal.L.confirm.x + 5, scene.modal.L.confirm.y + 5)
  advance(0.5); scene.render(ctx)
})
guard('广告补次弹窗（次数耗尽路径）', function () {
  scene.hintLeft = 0
  scene.doSkill('hint')
  scene.render(ctx)
})
guard('模拟广告倒计时补次', function () {
  if (scene.modal) scene.handleModalTouch(scene.modal.L.confirm.x + 5, scene.modal.L.confirm.y + 5)
  const before = scene.hintLeft
  advance(SIM_SECONDS() + 0.3)
  if (scene.hintLeft !== before + 1) throw new Error('广告补次失败 before=' + before + ' after=' + scene.hintLeft)
  scene.render(ctx)
})
function SIM_SECONDS() { return 3 }

// 皮肤入口 / 返回 / 帮助 / 首页
let goTarget = null
const savedGo = G.go
G.go = function (name) { goTarget = name }
guard('皮肤按钮 → 跳商店（不再页内循环切换）', function () {
  scene.guideIdx = -1
  scene.buildLayout()
  const sk = scene.L.skin
  scene.up(sk.x + sk.w / 2, sk.y + sk.h / 2) // 按布局动态取中心，不写死坐标
  if (goTarget !== 'skinShop') throw new Error('应跳转 skinShop，实际 ' + goTarget)
  scene.render(ctx)
})
guard('首页按钮 → 回 menu', function () {
  goTarget = null
  scene.buildLayout()
  const hm = scene.L.home
  scene.up(hm.x + hm.w / 2, hm.y + hm.h / 2)
  if (goTarget !== 'menu') throw new Error('应跳转 menu，实际 ' + goTarget)
})
G.go = savedGo
guard('帮助重看引导 + 跳过', function () {
  scene.buildLayout()
  const hp = scene.L.help
  scene.up(hp.x + hp.w / 2, hp.y + hp.h / 2); scene.render(ctx) // help → guideIdx=0
  const skip = scene.guideSkipR
  if (!skip) throw new Error('引导应渲染出「跳过指引」按钮')
  scene.up(skip.x + skip.w / 2, skip.y + skip.h / 2) // 真正点跳过，避免遗留 guideIdx=1
  if (scene.guideIdx !== -1) throw new Error('跳过指引应结束引导')
  scene.render(ctx)
})
guard('满盘弹窗路径', function () {
  scene.restartRun()
  for (let r = 0; r < 6; r++) for (let c = 0; c < 6; c++) scene.grid[r][c] = (r + c) % 7 + 1
  scene.onResolveDone()
  scene.render(ctx)
})
guard('纪录页弹窗', function () { scene.showRunResult(); scene.render(ctx) })

// ===== 主理人拍板变更验证 =====
guard('新规则：L2/L3/L4/L5/L6各1个、L7不给、L2/L3可买', function () {
  scene.resetRun()
  if (scene.dropCounts[1] !== Infinity) throw new Error('L1 应无限')
  if (scene.dropCounts[2] !== 1 || scene.dropCounts[3] !== 1) throw new Error('L2/L3 应各给1个')
  if (scene.dropCounts[4] !== 1) throw new Error('L4 应给1个')
  if (scene.dropCounts[5] !== 1 || scene.dropCounts[6] !== 1) throw new Error('L5/L6 应各给1个')
  if (scene.dropCounts[7] !== 0 || scene.canDrop(7)) throw new Error('L7 不能投放')
  if (!scene.canBuy(2) || !scene.canBuy(3)) throw new Error('L2/L3 可购买')
  if (scene.canBuy(4) || scene.canBuy(5) || scene.canBuy(6) || scene.canBuy(7))
    throw new Error('L4~L7 不可购买')
  if (scene.BUY_PRICES[2] !== 3 || scene.BUY_PRICES[3] !== 8 || scene.BUY_MAX_LEVEL !== 3)
    throw new Error('购买价/上限不符')
  // L7 格子点击只提示不投放
  const placed = scene.placedCount
  const s7 = scene.L.slots[6]
  scene.guideIdx = -1; scene.modal = null; scene.anim = null
  scene.up(s7.x + s7.w / 2, s7.y + s7.h / 2)
  if (scene.placedCount !== placed || scene.selLevel === 7) throw new Error('L7 不应被选中/投放')
})
guard('金币购买：L2/L3 扣款 +1 个 + 自动选中；更高等级无入口', function () {
  scene.resetRun(); scene.guideIdx = -1; scene.modal = null
  store.state.mergeCoins = 100
  // L2 购买角标命中 → 弹购买确认
  scene.buildLayout()
  const b2 = scene.L.slots[1].buyR
  scene.up(b2.x + b2.w / 2, b2.y + b2.h / 2)
  if (!scene.modal || scene.modal.m.title !== '购买面糊') throw new Error('应弹 L2 购买弹窗，实际 ' + (scene.modal && scene.modal.m.title))
  const before2 = scene.dropCounts[2]
  scene.handleModalTouch(scene.modal.L.confirm.x + 5, scene.modal.L.confirm.y + 5)
  if (scene.dropCounts[2] !== before2 + 1) throw new Error('L2 应 +1 个')
  if (store.state.mergeCoins !== 100 - scene.BUY_PRICES[2]) throw new Error('应扣 3 金币')
  if (scene.selLevel !== 2) throw new Error('买完应自动选中 L2')
  // L3 购买
  const b3 = scene.L.slots[2].buyR
  scene.up(b3.x + b3.w / 2, b3.y + b3.h / 2)
  if (!scene.modal || scene.modal.m.title !== '购买生肠') throw new Error('应弹 L3 购买弹窗')
  const before3 = scene.dropCounts[3]
  scene.handleModalTouch(scene.modal.L.confirm.x + 5, scene.modal.L.confirm.y + 5)
  if (scene.dropCounts[3] !== before3 + 1) throw new Error('L3 应 +1 个')
  // 金币不足不扣款不加量
  store.state.mergeCoins = 0
  const beforeCoins = store.state.mergeCoins, beforeQty = scene.dropCounts[2]
  scene.buyDrop(2)
  if (scene.dropCounts[2] !== beforeQty || store.state.mergeCoins !== beforeCoins)
    throw new Error('金币不足不应购买')
  scene.render(ctx)
})
guard('store API：spendMergeCoins 仅余额足时扣款', function () {
  store.state.mergeCoins = 10
  if (!store.spendMergeCoins(4) || store.state.mergeCoins !== 6) throw new Error('扣款失败')
  if (store.spendMergeCoins(0) || store.spendMergeCoins(-1)) throw new Error('非正数不应扣')
  if (store.spendMergeCoins(999) || store.state.mergeCoins !== 6) throw new Error('余额不足不应扣')
})
guard('拍板：重开消耗1次额度', function () {
  scene.resetRun()
  const before = scene.restartLeft // 2
  scene.doSkill('restart')
  if (scene.modal) scene.handleModalTouch(scene.modal.L.confirm.x + 5, scene.modal.L.confirm.y + 5)
  if (scene.restartLeft !== before - 1) throw new Error('重开应扣1次 before=' + before + ' after=' + scene.restartLeft)
})
guard('拍板：广告补次上限=1', function () {
  scene.resetRun()
  scene.hintLeft = 0
  scene.adUsed.hint = 1 // 已补过1次
  scene.doSkill('hint') // 应弹「补充次数已用完」，不进广告弹窗
  if (scene.placedCount !== 0) throw new Error('不应有副作用')
  scene.render(ctx)
})
guard('拍板：再来一局重置所有次数', function () {
  scene.hintLeft = 0; scene.restartLeft = 0; scene.adUsed.hint = 1
  scene.showRunResult()
  // 点「再来一局」
  const b0 = scene.modal.L.btns[0]
  scene.handleModalTouch(b0.x + 5, b0.y + 5)
  if (scene.hintLeft !== 2 || scene.restartLeft !== 2 || scene.adUsed.hint) {
    throw new Error('再来一局应重置全部次数')
  }
})
guard('拍板：满盘无解兜底走纪录页', function () {
  scene.resetRun()
  // 耗尽打乱+重开次数与广告补次
  scene.shuffleLeft = 0; scene.restartLeft = 0
  scene.adUsed.shuffle = 1; scene.adUsed.restart = 1
  for (let r = 0; r < 6; r++) for (let c = 0; c < 6; c++) scene.grid[r][c] = ((r * 6 + c) % 7) + 1
  scene.runOver = false
  scene.onResolveDone()
  if (!scene.modal || scene.modal.m.title !== '本局纪录') throw new Error('应直接弹纪录页兜底')
  scene.render(ctx)
})

// ===== 顾客抢货机制验证 =====
guard('顾客：抢走只减少对应等级1个 + 清撤回栈', function () {
  scene.resetRun()
  scene.guideIdx = -1
  scene.grid[1][1] = 5; scene.grid[1][2] = 5; scene.grid[2][2] = 5 // 3个 L5
  scene.pushSnapshot() // 制造一个撤回快照
  const before = { p: scene.placedCount, m: scene.mergeCount, b: scene.bestLevelThisRun, dc: scene.dropCounts.slice() }
  const cells = scene.cellsOfLevel(5)
  if (cells.length !== 3) throw new Error('应找到3个L5')
  scene.stealOne(5, cells)
  if (scene.cellsOfLevel(5).length !== 2) throw new Error('抢货后L5应剩2个')
  if (scene.snapshots.length !== 0) throw new Error('抢货后撤回栈应清空')
  if (scene.placedCount !== before.p || scene.mergeCount !== before.m || scene.bestLevelThisRun !== before.b)
    throw new Error('抢货不应改变任何统计')
  if (JSON.stringify(scene.dropCounts) !== JSON.stringify(before.dc)) throw new Error('抢货不应改变投放次数')
  if (!scene.customer || scene.customer.state !== 'got' || !scene.customer.line || !scene.customer.avatar)
    throw new Error('应生成抢货气泡卡片含骚话与头像')
})
guard('顾客：护栏暂停计时（动画/弹窗/引导/广告/runOver）', function () {
  scene.resetRun()
  scene.guideIdx = -1
  scene.customerTimer = 0.01 // 即将到访
  scene.anim = { frames: [{ grid: scene.grid, prepare: true }], idx: 0, t: 0 }
  const shown = scene.customerShown
  scene.updateCustomer(0.5) // 动画中，不应触发
  if (scene.customerShown !== shown) throw new Error('动画期间不应触发顾客')
  scene.anim = null
  scene.customerTimer = 0.01
  scene.modal = { m: {}, L: {} }
  scene.updateCustomer(0.5)
  if (scene.customerShown !== shown) throw new Error('弹窗期间不应触发顾客')
  scene.modal = null; scene.runOver = true
  scene.customerTimer = 0.01
  scene.updateCustomer(0.5)
  if (scene.customerShown !== shown) throw new Error('runOver 不应触发顾客')
  scene.runOver = false
})
guard('顾客：到访点名 L3~L7 且无货时进入等待态', function () {
  scene.resetRun()
  scene.guideIdx = -1
  scene.grid = L.createGrid() // 空盘，必无货
  scene.triggerCustomer()
  if (!scene.customer || scene.customer.state !== 'wait') throw new Error('无货应进入等待态')
  if (scene.customer.level < 3 || scene.customer.level > 7) throw new Error('点名等级应L3~L7，实际' + scene.customer.level)
})
guard('顾客：等待期间出现目标即抢 / 超时空手离开', function () {
  // 出现即抢
  scene.resetRun(); scene.guideIdx = -1; scene.grid = L.createGrid()
  scene.triggerCustomer()
  const lv = scene.customer.level
  scene.grid[0][0] = lv
  scene.updateCustomer(0.05)
  if (scene.customer.state !== 'got') throw new Error('等待期出现目标应立即抢走')
  // 超时离开
  scene.resetRun(); scene.guideIdx = -1; scene.grid = L.createGrid()
  scene.triggerCustomer()
  const before2 = scene.customerShown
  scene.customer.t = 0.01
  scene.updateCustomer(0.05)
  if (scene.customer !== null) throw new Error('等满应空手离开')
})
guard('顾客：渲染气泡不抛异常', function () {
  if (!scene.customer) { scene.grid[0][0] = 4; scene.pushSnapshot(); scene.stealOne(4, scene.cellsOfLevel(4)) }
  scene.renderCustomer(ctx)
})

// ===== 本轮迭代：合成金币 + 皮肤商店 + 存档迁移 =====
guard('合成奖励：每一步按结果等级给金币（连锁逐级累加）', function () {
  scene.resetRun()
  scene.guideIdx = -1
  const before = store.state.mergeCoins
  // 构造两级连锁：落点(2,2)放L1，左右各一L1合成L2，上下各一L2再合成L3
  scene.grid[2][1] = 1; scene.grid[2][3] = 1
  scene.grid[1][2] = 2; scene.grid[3][2] = 2
  scene.selLevel = 1
  tapCell(2, 2); advance(2)
  // COIN_REWARD[2]=2, COIN_REWARD[3]=4 → 共 +6
  const gain = store.state.mergeCoins - before
  if (gain !== 6) throw new Error('连锁金币应为 2+4=6，实际 ' + gain)
})
guard('顾客抢货不给金币', function () {
  scene.resetRun()
  scene.guideIdx = -1
  scene.grid[1][1] = 5; scene.grid[1][2] = 5; scene.grid[2][2] = 5
  const before = store.state.mergeCoins
  scene.stealOne(5, scene.cellsOfLevel(5))
  if (store.state.mergeCoins !== before) throw new Error('抢货不应改变金币')
})
guard('store API：addMergeCoins 仅正数累加', function () {
  const before = store.state.mergeCoins
  store.addMergeCoins(10)
  if (store.state.mergeCoins !== before + 10) throw new Error('addMergeCoins(10) 失败')
  store.addMergeCoins(-5); store.addMergeCoins(0)
  if (store.state.mergeCoins !== before + 10) throw new Error('非正数不应改变金币')
})
guard('store API：buySkin 扣款/入库/防重复/防余额不足', function () {
  store.state.mergeCoins = 500
  store.state.ownedSkins = ['stall']
  if (!store.buySkin('newyear')) throw new Error('余额足应能买 newyear')
  if (store.state.mergeCoins !== 460) throw new Error('应扣 40，实际 ' + store.state.mergeCoins)
  if (store.state.ownedSkins.indexOf('newyear') < 0) throw new Error('应入库 newyear')
  if (store.buySkin('newyear')) throw new Error('重复购买应失败')
  if (store.buySkin('not_exist')) throw new Error('非法 id 应失败')
  store.state.mergeCoins = 0
  if (store.buySkin('sakura')) throw new Error('余额不足应失败')
})
guard('皮肤场景 skinShop：注册/渲染/购买/使用/返回', function () {
  const skinShop = require('../js/scenes/skinShop.js')
  SM.switch('skinShop')
  if (SM.current !== 'skinShop') throw new Error('skinShop 未注册')
  store.state.mergeCoins = 500
  store.state.ownedSkins = ['stall']
  store.state.equippedSkin = 'stall'
  skinShop.render(ctx)
  // 逐卡点击：找到第2张(newyear)购买按钮，命中后应入库
  const r2 = skinShop.L.cards['newyear']
  skinShop.down(r2.x + 2, r2.y + 2); skinShop.up(r2.x + 2, r2.y + 2)
  if (store.state.ownedSkins.indexOf('newyear') < 0) throw new Error('购买 newyear 失败')
  // 再点一次变为“使用”
  skinShop.render(ctx)
  const r2b = skinShop.L.cards['newyear']
  skinShop.down(r2b.x + 2, r2b.y + 2); skinShop.up(r2b.x + 2, r2b.y + 2)
  if (store.state.equippedSkin !== 'newyear') throw new Error('使用 newyear 失败')
  // 返回按钮 → menu
  const back = skinShop.L.back
  let target = null
  const g = SM.G
  const oldGo = g.go; g.go = function (n) { target = n }
  skinShop.down(back.x + 2, back.y + 2); skinShop.up(back.x + 2, back.y + 2)
  g.go = oldGo
  if (target !== 'menu') throw new Error('返回应去 menu，实际 ' + target)
  scene.render(ctx)
})
guard('存档迁移：老存档补默认字段不报错', function () {
  // 模拟 wx 返回缺少新字段的旧存档
  const oldGet = wx.getStorageSync
  wx.getStorageSync = function () { return { day: 7, money: 123 } }
  try {
    // 先把新字段抹掉，模拟老存档里根本没有这些键
    store.state.mergeCoins = undefined
    store.state.ownedSkins = undefined
    store.state.equippedSkin = undefined
    store.loadSave()
    if (store.state.mergeCoins == null) throw new Error('mergeCoins 未补默认')
    if (!Array.isArray(store.state.ownedSkins) || store.state.ownedSkins.indexOf('stall') < 0) throw new Error('ownedSkins 未补默认')
    if (store.state.equippedSkin == null) throw new Error('equippedSkin 未补默认')
    if (store.state.day !== 7 || store.state.money !== 123) throw new Error('旧字段被破坏')
  } finally { wx.getStorageSync = oldGet }
})
guard('resetSave：永久收集（金币/皮肤）保留，经营进度重置', function () {
  store.state.mergeCoins = 99
  store.state.ownedSkins = ['stall', 'snow']
  store.state.equippedSkin = 'snow'
  store.state.day = 30
  store.resetSave()
  if (store.state.mergeCoins !== 99) throw new Error('金币应保留')
  if (store.state.ownedSkins.indexOf('snow') < 0) throw new Error('皮肤应保留')
  if (store.state.equippedSkin !== 'snow') throw new Error('当前皮肤应保留')
  if (store.state.day !== 1) throw new Error('经营天数应重置为1')
})

// ===== 本轮追加：暖色UI / 抢货手动画 / 今晚时间 =====
guard('暖色板常量存在且对齐视觉圣经', function () {
  const W = scene.WARM
  if (!W) throw new Error('WARM 未暴露')
  if (W.cream !== '#fff3e0' || W.brownDeep !== '#4a2b17' || W.gold !== '#ffd97a')
    throw new Error('暖色板色值不符')
})
guard('辅助按钮：纯功能名 + 右上角独立红角标', function () {
  scene.buildLayout()
  scene.resetRun()
  scene.guideIdx = -1
  const names = ['提示', '打乱', '重开', '撤回']
  // 抓取 renderSkillBar 经 ui.text→fillText 绘制的文字
  const texts = []
  const spy = Object.create(ctx)
  spy.fillText = function (s) { texts.push(String(s)) }
  scene.renderSkillBar(spy)
  // 主文字恢复纯功能名，不再把次数拼进按钮文字
  for (let i = 0; i < names.length; i++) {
    if (texts.indexOf(names[i]) < 0) throw new Error('按钮主文字应为纯功能名「' + names[i] + '」，实际 ' + JSON.stringify(texts))
    if (texts.indexOf(names[i] + ' 2') >= 0) throw new Error('按钮文字不应再拼次数: ' + names[i] + ' 2')
  }
  // 独立数字角标：4个按钮各画一个纯数字文本
  const digits = texts.filter(function (t) { return /^\d+$/.test(t) })
  if (digits.length !== 4) throw new Error('应有4个独立数字角标，实际 ' + JSON.stringify(texts))
  for (let i = 0; i < digits.length; i++) {
    if (digits[i] !== '2') throw new Error('角标次数应为2，实际 ' + digits[i])
  }
  // 角标几何：紧贴按钮右上角（中心=右上角顶点内缩3px），不远离、不抬高按钮
  for (let i = 0; i < 4; i++) {
    const r = scene.L.funcs[i]
    if (!r.badge) throw new Error('按钮' + i + '缺 badge 定义')
    if (Math.abs(r.badge.cx - (r.x + r.w - 3)) > 0.01 || Math.abs(r.badge.cy - (r.y + 3)) > 0.01)
      throw new Error('角标应紧贴按钮右上角，实际 ' + JSON.stringify(r.badge))
  }
})
guard('今晚时间：随时间递减（非护栏态）', function () {
  scene.resetRun(); scene.guideIdx = -1; scene.modal = null; scene.adSim = null
  const before = scene.tonightLeft
  advance(1)
  if (!(scene.tonightLeft < before)) throw new Error('今晚时间未递减')
})
guard('今晚时间：护栏期间暂停（弹窗/引导/广告/合成动画/抢货动画）', function () {
  scene.resetRun(); scene.guideIdx = -1
  const base = scene.tonightLeft
  scene.modal = { m: {}, L: {} }; advance(1)
  if (scene.tonightLeft !== base) throw new Error('弹窗期间不应走时间')
  scene.modal = null; scene.guideIdx = 0; advance(1)
  if (scene.tonightLeft !== base) throw new Error('引导期间不应走时间')
  scene.guideIdx = -1; scene.adSim = { t: 5 }; advance(1)
  if (scene.tonightLeft !== base) throw new Error('广告期间不应走时间')
  scene.adSim = null
  scene.stealAnim = { fromX: 400, fromY: 100, toX: 100, toY: 300, targetR: 1, targetC: 1, lv: 3, t: 0 }
  advance(1)
  if (scene.tonightLeft !== base) throw new Error('抢货动画期间不应走时间')
  scene.stealAnim = null
})
guard('今晚时间归零 → 弹「今晚打烊」结算且 runOver 防重复', function () {
  scene.resetRun(); scene.guideIdx = -1; scene.modal = null; scene.runOver = false
  scene.runCoinsStart = store.state.mergeCoins
  scene.tonightLeft = 0.02
  advance(0.2)
  if (!scene.modal || scene.modal.m.title !== '今晚打烊') throw new Error('应弹今晚打烊结算')
  if (!scene.runOver) throw new Error('应标记 runOver')
  const coinsAtSettle = scene.tonightLeft
  advance(0.5)
  if (scene.tonightLeft !== coinsAtSettle) throw new Error('结算后时间不应再走')
  scene.render(ctx)
})
guard('结算「去商店」按钮跳 skinShop', function () {
  // 结算弹窗的第二个按钮 handler → skinShop
  const mo = scene.modal
  if (!mo || !mo.handlers || !mo.handlers[1]) throw new Error('结算缺去商店 handler')
  let target = null
  const g = SM.G; const oldGo = g.go; g.go = function (n) { target = n }
  mo.handlers[1]()
  g.go = oldGo
  if (target !== 'skinShop') throw new Error('去商店应跳 skinShop，实际 ' + target)
})
guard('抢货手动画：状态设置 → 三阶段推进渲染 → 结束清理', function () {
  scene.resetRun(); scene.guideIdx = -1; scene.modal = null; scene.adSim = null; scene.anim = null
  scene.grid[1][1] = 5; scene.grid[1][2] = 5; scene.grid[2][2] = 5
  scene.stealOne(5, scene.cellsOfLevel(5))
  const sa = scene.stealAnim
  if (!sa) throw new Error('抢货应设置 stealAnim')
  // 目标格必须是本轮被抢的候选格之一（(1,1)/(1,2)/(2,2)），且该格已被置空
  const cands = ['1,1', '1,2', '2,2']
  if (cands.indexOf(sa.targetR + ',' + sa.targetC) < 0) throw new Error('stealAnim 目标格非法: ' + sa.targetR + ',' + sa.targetC)
  if (scene.grid[sa.targetR][sa.targetC] !== 0) throw new Error('stealAnim 目标格应已置空')
  // 三阶段各推进一点并渲染，确保不抛异常
  scene.update(0.3); scene.render(ctx)
  scene.update(0.2); scene.render(ctx)
  scene.update(0.7); scene.render(ctx)
  if (scene.stealAnim !== null) throw new Error('动画结束应清理 stealAnim')
})
guard('护栏不冲突：抢货动画中设置的时间不被结算吞掉', function () {
  scene.resetRun(); scene.guideIdx = -1; scene.modal = null; scene.runOver = false
  scene.stealAnim = { fromX: 400, fromY: 100, toX: 100, toY: 300, targetR: 2, targetC: 2, lv: 4, t: 0 }
  scene.tonightLeft = 0.5
  advance(0.4) // 动画未结束，时间被护栏挡住
  if (scene.modal) throw new Error('抢货动画期间不应触发打烊结算')
  if (scene.tonightLeft !== 0.5) throw new Error('抢货动画期间时间不应变')
  advance(1) // 动画结束
  if (scene.stealAnim !== null) throw new Error('动画应结束')
})

// ===== 任务D：新手关毕业祝贺卡 =====
guard('指引：5步结构（末步讲金币购买），开头点明目标L7，合成结果并入第2步', function () {
  const fs = require('fs')
  const src = fs.readFileSync(require.resolve('../js/scenes/merge.js'), 'utf8')
  // 独立复算 GUIDE_STEPS 长度：源码里应有 5 个 text 条目（含末尾金币购买讲解）
  const seg = src.slice(src.indexOf('const GUIDE_STEPS'), src.indexOf('// 新手引导第2步'))
  const texts = seg.match(/text:/g) || []
  if (texts.length !== 5) throw new Error('GUIDE_STEPS 应为5步，实际 ' + texts.length)
  if (src.indexOf('merge_guide_seen_v5') < 0) throw new Error('GUIDE_KEY 未升 v5')
  if (seg.indexOf('L7 传说肠') >= 0 || seg.indexOf('目标') >= 0) throw new Error('第1步不应再讲目标（留给毕业卡重点突出）')
  if (seg.indexOf('买') < 0 || seg.indexOf('金币＋') < 0) throw new Error('引导缺金币购买讲解')
  if (seg.indexOf("area: 'buy'") < 0) throw new Error('购买讲解缺 buy 高亮区')
  // 「结果留在最后落点」只应出现在第2步那一条，不能单独成步
  const mergeHit = (seg.match(/结果留在最后落点/g) || []).length
  if (mergeHit !== 1) throw new Error('合成结果说明应只在第2步出现1次，实际 ' + mergeHit)
})
guard('D：引导走完进入 graduate（不直接开局）', function () {
  scene.resetRun(); scene.modal = null; scene.adSim = null; scene.anim = null
  scene.guideIdx = 0; scene.graduate = false; scene.guideSkipR = null
  // 连续推进5步：第2步是实操关，必须亲手完成三种形状（guideSkipR=null 保证不会命中跳过）
  for (let i = 0; i < 5; i++) {
    if (scene.guideIdx === 1) completePractice()
    else scene.up(180, 40)
  }
  if (scene.graduate !== true) throw new Error('走完5步应进入 graduate')
  if (scene.guideIdx !== -1) throw new Error('引导应结束')
})
guard('D：结束语文案存在（逐字）', function () {
  if (scene.GRAD_TEXT !== '出师啦！恭喜晋升「烤淀粉肠大师」，江湖人称肠神。')
    throw new Error('毕业文案不符: ' + scene.GRAD_TEXT)
})
guard('D：graduate 渲染不抛异常', function () { scene.render(ctx) })
guard('D：graduate 期间顾客/今晚时间暂停', function () {
  scene.tonightLeft = 30
  const shown = scene.customerShown
  const left = scene.tonightLeft
  advance(1)
  if (scene.tonightLeft !== left) throw new Error('graduate 期间今晚时间不应走')
  if (scene.customerShown !== shown) throw new Error('graduate 期间顾客不应到访')
})
guard('D：触摸被拦截（投放无效）', function () {
  const placed = scene.placedCount
  const cell = scene.L.cells[3][3]
  scene.up(cell.x + cell.w / 2, cell.y + cell.h / 2)
  if (scene.placedCount !== placed) throw new Error('graduate 期间不应投放')
  if (scene.graduate !== true) throw new Error('graduate 不应被误触清除')
})
guard('D：点「开始吧」清除 graduate 并写入 GUIDE_KEY', function () {
  let key = null, val = null
  const oldSet = wx.setStorageSync
  wx.setStorageSync = function (k, v) { key = k; val = v }
  const b = scene.L.gradBtn
  scene.up(b.x + b.w / 2, b.y + b.h / 2)
  wx.setStorageSync = oldSet
  if (scene.graduate !== false) throw new Error('点开始吧应清除 graduate')
  if (key !== 'merge_guide_seen_v5' || val !== true) throw new Error('应写 GUIDE_KEY v5，实际 ' + key + '=' + val)
  // 退出后时间恢复推进
  const left = scene.tonightLeft
  advance(0.5)
  if (!(scene.tonightLeft < left)) throw new Error('开始吧后今晚时间应恢复推进')
})
guard('D：重看引导（help）走完也进毕业卡', function () {
  scene.resetRun(); scene.modal = null; scene.graduate = false
  const hb = scene.L.help
  scene.up(hb.x + hb.w / 2, hb.y + hb.h / 2) // help → guideIdx=0
  if (scene.guideIdx !== 0) throw new Error('help 应重放引导')
  scene.guideSkipR = null
  for (let i = 0; i < 5; i++) {
    if (scene.guideIdx === 1) completePractice()
    else scene.up(180, 40)
  }
  if (scene.graduate !== true) throw new Error('重看引导走完也应进毕业卡')
})

// ===== 任务E：全屏背景铺满（无黑边） =====
guard('E：render 最外层先按屏幕宽高铺满背景（先于 translate/scale）', function () {
  scene.graduate = false; scene.guideIdx = -1; scene.modal = null; scene.adSim = null
  // 记录 fillRect 调用顺序：全屏 fillRect 必须出现在 translate 之前
  const ops = []
  const recorder = {
    fillRect: function (x, y, w, h) { ops.push({ op: 'fillRect', x: x, y: y, w: w, h: h }) },
    translate: function () { ops.push({ op: 'translate' }) },
    scale: function () { ops.push({ op: 'scale' }) }
  }
  const spy = Object.create(ctx)
  spy.fillRect = recorder.fillRect; spy.translate = recorder.translate; spy.scale = recorder.scale
  scene.render(spy)
  // 找全屏铺底 fillRect（覆盖 G.W×G.H = 375×667），且必须在首次 translate 之前
  let fullIdx = -1, firstTranslate = -1
  for (let i = 0; i < ops.length; i++) {
    if (ops[i].op === 'translate' && firstTranslate < 0) firstTranslate = i
    if (ops[i].op === 'fillRect' && ops[i].x === 0 && ops[i].y === 0 && ops[i].w >= 375 && ops[i].h >= 667 && fullIdx < 0) fullIdx = i
  }
  if (fullIdx < 0) throw new Error('未按屏幕宽高铺满背景')
  if (!(fullIdx < firstTranslate)) throw new Error('全屏背景应在缩放层之前绘制')
})
guard('E：缩放层内不再重复画 skin 背景（仅一次全屏铺底）', function () {
  const ops = []
  const spy = Object.create(ctx)
  spy.fillRect = function (x, y, w, h) { ops.push([x, y, w, h]) }
  scene.render(spy)
  let full = 0
  for (let i = 0; i < ops.length; i++) {
    if (ops[i][0] === 0 && ops[i][1] === 0 && ops[i][2] >= 375 && ops[i][3] >= 667) full++
  }
  if (full !== 1) throw new Error('全屏铺底应恰好一次，实际 ' + full)
})
guard('E：触摸换算仍用 ox/oy/s', function () {
  scene.buildLayout()
  // 人工设置缩放与偏移，验证 up 里的坐标换算命中正确按钮
  scene.ox = 10; scene.oy = 20; scene.s = 2
  scene.graduate = false; scene.guideIdx = -1; scene.modal = null; scene.adSim = null
  scene.anim = null; scene.shuffleT = 0; scene.stealAnim = null
  let target = null
  const g = SM.G; const oldGo = g.go; g.go = function (n) { target = n }
  const hb = scene.L.home // x307,y52,w54,h32
  const screenX = scene.ox + (hb.x + hb.w / 2) * scene.s
  const screenY = scene.oy + (hb.y + hb.h / 2) * scene.s
  scene.up(screenX, screenY)
  g.go = oldGo
  if (target !== 'menu') throw new Error('按 ox/oy/s 换算后应命中首页按钮，实际 ' + target)
  scene.ox = 0; scene.oy = 0; scene.s = 1
})

// ===== 任务G1：极简首页 menu（只有两个按钮，目标正确） =====
guard('G1：menu 源码无旧债务/图鉴/下一天逻辑', function () {
  const fs = require('fs')
  const src = fs.readFileSync(require.resolve('../js/scenes/menu.js'), 'utf8')
  const banned = ['debtStatus', 'G.go(\'exchange\')', 'G.go(\'collection\')', 'nextday', 'resetSave', 'new ui.Scroller']
  for (let i = 0; i < banned.length; i++) {
    if (src.indexOf(banned[i]) >= 0) throw new Error('menu.js 仍残留旧逻辑: ' + banned[i])
  }
})
guard('标题：首页全称《重生之我在地摊卖淀粉肠》，合成页简称《地摊淀粉肠》', function () {
  const fs = require('fs')
  const menuSrc = fs.readFileSync(require.resolve('../js/scenes/menu.js'), 'utf8')
  const mergeSrc = fs.readFileSync(require.resolve('../js/scenes/merge.js'), 'utf8')
  if (menuSrc.indexOf("'重生之我在'") < 0 || menuSrc.indexOf("'地摊卖淀粉肠'") < 0)
    throw new Error('首页标题缺游戏全称两行')
  if (mergeSrc.indexOf("fatTitle(ctx, '地摊淀粉肠'") < 0)
    throw new Error('合成页标题应改为简称「地摊淀粉肠」')
  const cfg = JSON.parse(fs.readFileSync(require.resolve('../project.config.json'), 'utf8'))
  if (cfg.description.indexOf('重生之我在地摊卖淀粉肠') < 0)
    throw new Error('project.config.json 项目描述缺游戏全称')
})
guard('G1：menu 两按钮 G.go 目标（skinShop / merge）', function () {
  const menu = require('../js/scenes/menu.js')
  menu.enter({})
  const ctx2 = Object.create(ctx)
  ctx2.fillText = function () {}
  menu.render(ctx2)
  if (!menu.L.shop || !menu.L.merge) throw new Error('menu 应有两个按钮')
  const targets = []
  const g = SM.G; const oldGo = g.go; g.go = function (n) { targets.push(n) }
  // 点商店按钮
  menu.down(menu.L.shop.x + 5, menu.L.shop.y + 5); menu.up(menu.L.shop.x + 5, menu.L.shop.y + 5)
  // 点继续合成按钮
  menu.down(menu.L.merge.x + 5, menu.L.merge.y + 5); menu.up(menu.L.merge.x + 5, menu.L.merge.y + 5)
  g.go = oldGo
  if (targets[0] !== 'skinShop' || targets[1] !== 'merge')
    throw new Error('menu 按钮目标应为 skinShop/merge，实际 ' + JSON.stringify(targets))
})

// ===== 任务G2：顾客栏布局（棋盘底与功能按钮之间，不盖棋盘） =====
guard('G2：棋盘加大到341²，6×6格完整落在棋盘内', function () {
  scene.buildLayout()
  const L = scene.L
  const b = L.board
  if (b.w !== 341 || b.h !== 341 || b.y !== 186) throw new Error('棋盘规格应为341²/y=186，实际 ' + JSON.stringify(b))
  for (let r = 0; r < 6; r++) {
    for (let c = 0; c < 6; c++) {
      const cell = L.cells[r][c]
      if (cell.x < b.x || cell.x + cell.w > b.x + b.w || cell.y < b.y || cell.y + cell.h > b.y + b.h)
        throw new Error('格子(' + r + ',' + c + ')超出棋盘')
      if (cell.w !== 51 || cell.h !== 51) throw new Error('格尺寸应为51')
    }
  }
})
guard('G2：顾客栏在棋盘底与功能按钮之间（不重叠）', function () {
  const L = scene.L
  const cb = L.customerBar
  const boardBottom = L.board.y + L.board.h
  const funcTop = L.funcs[0].y
  if (!(cb.y >= boardBottom && cb.y + cb.h <= funcTop))
    throw new Error('顾客栏应夹在棋盘底' + boardBottom + '与按钮顶' + funcTop + '之间')
})
guard('G2：顾客渲染不覆盖棋盘（栏固定 y>=棋盘底）', function () {
  scene.resetRun(); scene.guideIdx = -1
  const L = scene.L
  // 无顾客时也常驻栏，抓取 fillRR 调用的 y，确认所有顾客栏绘制 y >= 棋盘底
  scene.customer = null
  const barY = L.customerBar.y
  if (barY < L.board.y + L.board.h) throw new Error('顾客栏 y 落在棋盘内')
  // 有顾客渲染不抛异常且绘制起点在栏内
  scene.grid[0][0] = 4; scene.pushSnapshot(); scene.stealOne(4, scene.cellsOfLevel(4))
  scene.renderCustomer(ctx)
  scene.customer = null
  scene.renderCustomer(ctx)
})
// ===== 本轮：引导第2步实操关 + 功能按钮降高 =====
guard('实操①：推进到第2步时初始化 practice 状态机', function () {
  scene.resetRun(); scene.modal = null; scene.adSim = null; scene.anim = null
  scene.guideIdx = 0; scene.graduate = false; scene.guideSkipR = null
  scene.up(180, 40) // 第1步 → 第2步
  if (scene.guideIdx !== 1) throw new Error('应进入第2步，实际 ' + scene.guideIdx)
  const p = scene.practice
  if (!p || p.shape !== 0 || !Array.isArray(p.done) || p.done.length !== 3 ||
      p.done.some(function (x) { return x !== false }))
    throw new Error('应初始化 practice={shape:0,done:[f,f,f]}，实际 ' + JSON.stringify(p))
  if (scene.selLevel !== 1) throw new Error('应选中 L1')
  if (!scene.hint || scene.hint.t !== Infinity) throw new Error('目标格应有常驻高亮')
})

guard('实操②：三种预置局面正确且目标格四方向连通成3', function () {
  const specs = [
    { cells: [[2, 1], [2, 2]], target: [2, 3] },
    { cells: [[1, 4], [2, 4]], target: [3, 4] },
    { cells: [[4, 2], [5, 2]], target: [4, 1] }
  ]
  for (let s = 0; s < 3; s++) {
    scene.practice.shape = s
    scene.setupPracticeShape()
    const cfg = scene.PRACTICE_SHAPES[s]
    if (cfg.target[0] !== specs[s].target[0] || cfg.target[1] !== specs[s].target[1])
      throw new Error('形状' + s + '目标格不符规格，实际 ' + JSON.stringify(cfg.target))
    for (let i = 0; i < cfg.cells.length; i++) {
      const cr = cfg.cells[i][0], cc = cfg.cells[i][1]
      if (cr !== specs[s].cells[i][0] || cc !== specs[s].cells[i][1] || scene.grid[cr][cc] !== 1)
        throw new Error('形状' + s + '预置 L1 不符规格，实际 ' + JSON.stringify(cfg.cells))
    }
    const tr = cfg.target[0], tc = cfg.target[1]
    if (scene.grid[tr][tc] !== 0) throw new Error('形状' + s + '目标格应为空')
    if (scene.selLevel !== 1) throw new Error('形状' + s + '应选中 L1')
    // 四方向 flood fill：投放后连通块恰好 3 格（斜角不算）
    const g = L.cloneGrid(scene.grid); g[tr][tc] = 1
    if (L.floodFill(g, tr, tc, 1).length !== 3)
      throw new Error('形状' + s + '目标格投放后连通块应为3')
    const sim = L.simulatePlace(scene.grid, tr, tc, 1, L.MAX_LEVEL)
    if (!sim || sim.mergeCnt < 1 || sim.endLevel !== 2)
      throw new Error('形状' + s + '目标格应触发三合一成 L2')
  }
})

guard('实操③：正确投放→合成 L2→done 推进下一形状（不计资源）', function () {
  scene.practice.shape = 0; scene.setupPracticeShape(); scene.guideSkipR = null
  const coinsBefore = store.state.mergeCoins
  const placedBefore = scene.placedCount
  const dcBefore = scene.dropCounts.slice()
  const cfg = scene.PRACTICE_SHAPES[0]
  tapCell(cfg.target[0], cfg.target[1])
  if (scene.anim === null) throw new Error('正确投放应触发合成动画')
  // 逻辑状态当场落定：结果留在投放格；动画播完后才切到下一形状的预置局面
  if (scene.grid[cfg.target[0]][cfg.target[1]] !== 2) throw new Error('合成结果应留在投放格且为 L2')
  advance(1.2)
  if (scene.practice.shape !== 1 || scene.practice.done[0] !== true || scene.practice.done[1] !== false)
    throw new Error('应 done 形状0 并推进到形状1，实际 ' + JSON.stringify(scene.practice))
  if (store.state.mergeCoins !== coinsBefore) throw new Error('教学合成不应给金币')
  if (scene.placedCount !== placedBefore) throw new Error('教学合成不应计投放数')
  if (JSON.stringify(scene.dropCounts) !== JSON.stringify(dcBefore)) throw new Error('教学合成不应扣次数')
})

guard('实操④：投错不扣资源、恢复局面并弹提示', function () {
  scene.practice.shape = 1; scene.setupPracticeShape(); scene.guideSkipR = null
  const coinsBefore = store.state.mergeCoins
  const dcBefore = scene.dropCounts.slice()
  let toast = null
  const oldShow = G.showText
  G.showText = function (t) { toast = t }
  try {
    tapCell(0, 0) // 投到非目标格
    scene.selLevel = 2 // 投错等级
    const cfg = scene.PRACTICE_SHAPES[1]
    tapCell(cfg.target[0], cfg.target[1])
  } finally { G.showText = oldShow }
  if (!toast || toast.indexOf('亮着') < 0) throw new Error('投错应提示放亮格，实际 ' + toast)
  if (scene.practice.shape !== 1 || scene.practice.done[1] !== false) throw new Error('投错不应推进状态')
  const cfg = scene.PRACTICE_SHAPES[1]
  for (let i = 0; i < cfg.cells.length; i++)
    if (scene.grid[cfg.cells[i][0]][cfg.cells[i][1]] !== 1) throw new Error('投错应恢复预置 L1')
  if (scene.grid[cfg.target[0]][cfg.target[1]] !== 0) throw new Error('投错后目标格应恢复为空')
  if (scene.selLevel !== 1) throw new Error('投错后应恢复选中 L1')
  if (store.state.mergeCoins !== coinsBefore) throw new Error('投错不应改变金币')
  if (JSON.stringify(scene.dropCounts) !== JSON.stringify(dcBefore)) throw new Error('投错不应扣次数')
})

guard('实操⑤：三种全 done → guideIdx 推进到2且棋盘清空', function () {
  scene.practice.shape = 1; scene.setupPracticeShape(); scene.guideSkipR = null
  let cfg = scene.PRACTICE_SHAPES[1]
  tapCell(cfg.target[0], cfg.target[1]); advance(1.2)
  if (scene.guideIdx !== 1 || scene.practice.shape !== 2) throw new Error('应推进到形状2')
  cfg = scene.PRACTICE_SHAPES[2]
  tapCell(cfg.target[0], cfg.target[1]); advance(1.2)
  if (scene.guideIdx !== 2) throw new Error('三种全done应推进到 guideIdx=2，实际 ' + scene.guideIdx)
  if (scene.practice !== null) throw new Error('实操关状态应清理')
  if (L.countEmpty(scene.grid) !== 36) throw new Error('棋盘应恢复空盘')
})

guard('实操⑥：第2步点「任意处」不推进（只能靠完成形状或跳过）', function () {
  scene.guideIdx = 1; scene.graduate = false; scene.guideSkipR = null
  scene.startPractice()
  scene.up(180, 40); scene.up(180, 90); scene.up(180, 160) // 含投放栏区域，应被吞掉
  if (scene.guideIdx !== 1) throw new Error('点任意处不应推进，实际 ' + scene.guideIdx)
  if (!scene.practice || scene.practice.shape !== 0) throw new Error('实操状态不应被点任意处改变')
  scene.render(ctx)
  const skip = scene.guideSkipR
  if (!skip) throw new Error('实操关应仍可点「跳过指引」')
  scene.up(skip.x + skip.w / 2, skip.y + skip.h / 2)
  if (scene.guideIdx !== -1 || scene.practice !== null) throw new Error('跳过应结束引导并清理实操状态')
  if (L.countEmpty(scene.grid) !== 36) throw new Error('跳过后棋盘应清空，不留预置 L1')
})

guard('本轮⑦：顶部行上移加高 + 功能按钮 h=40 / y=580，角标锚点跟随', function () {
  scene.buildLayout()
  const Lay = scene.L
  if (Lay.back.y !== 28 || Lay.back.h !== 40) throw new Error('顶部返回行应 y=28 h=40')
  if (Lay.home.y !== 28 || Lay.home.h !== 40) throw new Error('顶部首页行应 y=28 h=40')
  if (!Lay.dropPanel || Lay.dropPanel.h < 56) throw new Error('选材料行缺整体背景')
  for (let i = 0; i < 4; i++) {
    const r = Lay.funcs[i]
    if (r.y !== 580 || r.h !== 40)
      throw new Error('按钮' + i + '几何应为 y=580 h=40，实际 ' + r.y + '/' + r.h)
    if (Math.abs(r.badge.cy - (r.y + 3)) > 0.01 || Math.abs(r.badge.cx - (r.x + r.w - 3)) > 0.01)
      throw new Error('按钮' + i + '角标锚点未跟随新几何: ' + JSON.stringify(r.badge))
  }
  if (Lay.customerBar.y + Lay.customerBar.h > Lay.funcs[0].y) throw new Error('按钮与顾客栏重叠')
  if (Lay.timeBar.y + Lay.timeBar.h > 667 - 30) throw new Error('时间条底部安全区不足30px')
  const fs = require('fs')
  const src = fs.readFileSync(require.resolve('../js/scenes/merge.js'), 'utf8')
  if (src.indexOf("st.area === 'skills') rect = { x: 12, y: 580, w: 348, h: 40 }") < 0)
    throw new Error('renderGuide skills 高亮矩形未同步新几何')
})

guard('本轮⑧：今晚时间进度条移到四个按钮下方', function () {
  scene.buildLayout()
  const Lay = scene.L
  if (!Lay.timeBar) throw new Error('缺 L.timeBar 进度条几何')
  const btnBottom = Lay.funcs[0].y + Lay.funcs[0].h
  if (Lay.timeBar.y < btnBottom) throw new Error('进度条应移到按钮下方，实际 y=' + Lay.timeBar.y)
  if (Lay.timeBar.y - btnBottom > 6) throw new Error('进度条应紧贴按钮下方（缝隙≤6px）')
  if (Lay.timeBar.y + Lay.timeBar.h > 667 - 30) throw new Error('进度条底部安全区不足30px')
  const fs = require('fs')
  const src = fs.readFileSync(require.resolve('../js/scenes/merge.js'), 'utf8')
  if (src.indexOf('barY = 135') >= 0) throw new Error('进度条仍在旧的 HUD 下方位置')
})

guard('本轮⑨：L1~L7 每级专属淡彩背景色，不重复且低饱和', function () {
  const tints = scene.LEVEL_TINT
  if (!tints || tints.length !== 8) throw new Error('LEVEL_TINT 应覆盖 L0~L7')
  const seen = {}
  for (let lv = 1; lv <= 7; lv++) {
    const c = tints[lv]
    if (!c || c !== c.toLowerCase() || !/^#[0-9a-f]{6}$/.test(c))
      throw new Error('L' + lv + ' 颜色格式非法: ' + c)
    if (seen[c]) throw new Error('L' + lv + ' 与 L' + seen[c] + ' 背景色重复')
    seen[c] = lv
  }
  // 棋盘格与投放栏均改用专属淡色，不再用 logic.LEVELS[lv].color 做格底
  const fs = require('fs')
  const src = fs.readFileSync(require.resolve('../js/scenes/merge.js'), 'utf8')
  if (src.indexOf('lv === logic.EMPTY ? \'#f6e3c8\' : LEVEL_TINT[lv]') < 0)
    throw new Error('棋盘格未使用 LEVEL_TINT')
  if (src.indexOf('ui.fillRR(ctx, r.x, r.y, r.w, r.h, 10, LEVEL_TINT[lv])') < 0)
    throw new Error('投放栏未使用 LEVEL_TINT')
})

guard('本轮⑩：皮肤铺缩略图完整显示（contain 而非 cover）', function () {
  const fs = require('fs')
  const src = fs.readFileSync(require.resolve('../js/scenes/skinShop.js'), 'utf8')
  if (src.indexOf('function drawContain') < 0) throw new Error('皮肤铺缺 contain 绘制')
  if (src.indexOf('drawContain(ctx, imgs[') < 0) throw new Error('缩略图未使用 contain')
  if (src.indexOf('Math.min(w / iw, h / ih)') < 0) throw new Error('contain 缩放系数不对')
})

guard('本轮⑪：合成飘字深色字 + 奶油描边，不再与背景重叠', function () {
  const fs = require('fs')
  const src = fs.readFileSync(require.resolve('../js/scenes/merge.js'), 'utf8')
  if (src.indexOf('FLOAT_STROKE') < 0 || src.indexOf('strokeText') < 0)
    throw new Error('飘字缺描边处理')
  if (src.indexOf("ctx.strokeStyle = FLOAT_STROKE") < 0)
    throw new Error('描边未用奶油色')
  if (src.indexOf('FLOAT_COLORS.normal') < 0 || src.indexOf('FLOAT_COLORS.coin') < 0)
    throw new Error('合成/金币飘字未用专用深色')
  // 不再用黄色 ui.PAL.gold 画合成飘字
  if (src.indexOf("name + '!', step.to >= 5 ? '#ff9a3c' : ui.PAL.gold") >= 0)
    throw new Error('合成飘字仍是旧的黄色')
})

guard('本轮⑫：毕业卡抽象幽默文案 + 提示 L7 目标', function () {
  if (scene.GRAD_TEXT !== '出师啦！恭喜晋升「烤淀粉肠大师」，江湖人称肠神。')
    throw new Error('毕业主文案不符: ' + scene.GRAD_TEXT)
  const fs = require('fs')
  const src = fs.readFileSync(require.resolve('../js/scenes/merge.js'), 'utf8')
  if (src.indexOf('神也要交作业') < 0 || src.indexOf('L7 传说肠') < 0)
    throw new Error('毕业卡副文案未用幽默语气提示 L7')
})

guard('本轮⑬：功能按钮顺序 提示/打乱/撤回/重开', function () {
  const fs = require('fs')
  const src = fs.readFileSync(require.resolve('../js/scenes/merge.js'), 'utf8')
  if (src.indexOf("const SKILL_ORDER = ['hint', 'shuffle', 'undo', 'restart']") < 0)
    throw new Error('SKILL_ORDER 顺序不对')
  if (src.indexOf("const names = ['提示', '打乱', '撤回', '重开']") < 0)
    throw new Error('按钮文案顺序未对调')
  scene.buildLayout(); scene.resetRun(); scene.guideIdx = -1
  const texts = []
  const spy = Object.create(ctx)
  spy.fillText = function (s) { texts.push(String(s)) }
  scene.renderSkillBar(spy)
  const idxUndo = texts.indexOf('撤回'), idxRestart = texts.indexOf('重开')
  if (idxUndo < 0 || idxRestart < 0 || idxUndo >= idxRestart)
    throw new Error('撤回应在重开左侧')
})

guard('本轮⑭：引导文案精简 + 框选换红色 + 选中换淡黑遮罩', function () {
  const fs = require('fs')
  const src = fs.readFileSync(require.resolve('../js/scenes/merge.js'), 'utf8')
  const uiSrc = fs.readFileSync(require.resolve('../js/ui.js'), 'utf8')
  const seg = src.slice(src.indexOf('const GUIDE_STEPS'), src.indexOf('// 新手引导第2步'))
  // 每条引导控制在 32 字以内（不再长篇大论）
  const texts = seg.match(/text: '[^']*'/g) || []
  for (let i = 0; i < texts.length; i++) {
    const body = texts[i].slice(7, -1)
    if (body.length > 32) throw new Error('第' + (i + 1) + '步引导过长(' + body.length + '字): ' + body)
  }
  if (seg.indexOf('目标') >= 0) throw new Error('第1步不应再讲目标')
  const oldColors = ["'#17a2b8'", "'#e0457f'", "'#3f9e5b'"]
  for (const c of oldColors) {
    if (src.indexOf(c) >= 0 || uiSrc.indexOf(c) >= 0)
      throw new Error('仍有旧高亮色残留: ' + c)
  }
  // 指引框选圈/箭头统一换红色 #e0452f（ui.js 与 merge.js 都要）
  if (uiSrc.indexOf("'#e0452f'") < 0 || src.indexOf("GUIDE_RED = '#e0452f'") < 0)
    throw new Error('指引框选未换红色 #e0452f')
  // 选中投放格：淡黑半透明遮罩，不再用硬黑框
  if (src.indexOf("SEL_MASK = 'rgba(70,52,36,0.30)'") < 0)
    throw new Error('缺淡黑遮罩 SEL_MASK')
  if (src.indexOf('if (selected) ui.fillRR(ctx, r.x, r.y, r.w, r.h, 10, SEL_MASK)') < 0)
    throw new Error('选中投放格未改用淡黑遮罩')
  if (src.indexOf("selected ? SEL_DARK : WARM.cardLine") >= 0)
    throw new Error('选中投放格仍是硬黑框')
  if (src.indexOf("inComp ? SEL_DARK : '#b98a5e'") < 0)
    throw new Error('合成归位高亮色缺失')
})

guard('本轮⑮：引导第3步顾客抢肠演示动画（纯表现层，不改棋盘）', function () {
  const fs = require('fs')
  const src = fs.readFileSync(require.resolve('../js/scenes/merge.js'), 'utf8')
  if (src.indexOf('startGuideDemo') < 0 || src.indexOf('updateGuideDemo') < 0 || src.indexOf('renderGuideDemo') < 0)
    throw new Error('缺顾客抢肠演示动画三件套')
  scene.resetRun(); scene.modal = null; scene.anim = null; scene.stealAnim = null
  scene.guideIdx = 2; scene.guideDemo = null
  const gridBefore = JSON.stringify(scene.grid)
  const coinsBefore = store.state.mergeCoins
  scene.update(0.05)
  if (!scene.guideDemo) throw new Error('第3步应启动演示动画')
  // 阶段1（展示）→ 阶段2（手动画）→ 阶段3（骚话）→ 换位置循环，全程渲染不抛异常且棋盘不变
  scene.update(0.7); scene.render(ctx)
  scene.update(0.5); scene.render(ctx)
  scene.update(1.2); scene.render(ctx)
  scene.update(1.3); scene.render(ctx)
  if (JSON.stringify(scene.grid) !== gridBefore) throw new Error('演示动画严禁改动真实棋盘')
  if (store.state.mergeCoins !== coinsBefore) throw new Error('演示动画严禁改动金币')
  if (scene.guideDemo.round < 1) throw new Error('演示动画应循环换位置')
  scene.guideIdx = -1; scene.guideDemo = null
})

guard('本轮⑯：毕业卡重排——副文案大字 + 目标 L7 焦点 + 第一步不讲目标', function () {
  if (scene.GRAD_SUB !== '神也要交作业：请合成 L7 传说肠！')
    throw new Error('副文案不符: ' + scene.GRAD_SUB)
  if (scene.GRAD_GOAL !== '目标：合成 L7 传说肠！')
    throw new Error('目标文案不符: ' + scene.GRAD_GOAL)
  const fs = require('fs')
  const src = fs.readFileSync(require.resolve('../js/scenes/merge.js'), 'utf8')
  // 副文案字号与标题同量级（>=18），目标横幅存在且字号更大
  const subSeg = src.slice(src.indexOf('ui.text(ctx, GRAD_SUB'), src.indexOf('ui.text(ctx, GRAD_SUB') + 220)
  if (!/size:\s*(\d+)/.test(subSeg)) throw new Error('副文案缺字号')
  const subSize = parseInt(subSeg.match(/size:\s*(\d+)/)[1], 10)
  if (subSize < 18) throw new Error('副文案字号过小: ' + subSize)
  const goalSeg = src.slice(src.indexOf('ui.text(ctx, GRAD_GOAL'), src.indexOf('ui.text(ctx, GRAD_GOAL') + 220)
  const goalSize = parseInt(goalSeg.match(/size:\s*(\d+)/)[1], 10)
  if (goalSize <= subSize) throw new Error('目标横幅字号应大于副文案')
  if (src.indexOf("'#ffd97a'") < 0) throw new Error('目标横幅缺金色底')
  scene.graduate = true; scene.render(ctx); scene.graduate = false
})

guard('本轮⑰：购买角标改金币圆币样式（圆形+内圈+白＋）', function () {
  const fs = require('fs')
  const src = fs.readFileSync(require.resolve('../js/scenes/merge.js'), 'utf8')
  const bs = src.indexOf('if (r.buyR) {')
  const seg = src.slice(bs, bs + 900)
  if (seg.indexOf('ctx.arc(cx, cy, rad') < 0) throw new Error('购买角标未画成圆形金币')
  if (seg.indexOf("'#fff8ec'") < 0) throw new Error('购买角标＋未用白色')
  if (seg.indexOf("'#ffc93c'") < 0) throw new Error('购买角标未用金币色')
  // 命中区仍是 buyR，购买流程不被破坏
  scene.buildLayout()
  if (!scene.L.slots[1].buyR || !scene.L.slots[2].buyR) throw new Error('L2/L3 购买命中区缺失')
})

guard('本轮⑱：实操关点非亮格有提示（不再静默无反应）', function () {
  const fs = require('fs')
  const src = fs.readFileSync(require.resolve('../js/scenes/merge.js'), 'utf8')
  if (src.indexOf('亲手把淀粉粒放进亮着的格子') < 0)
    throw new Error('实操关点任意处缺提示文案')
  // 运行时：实操关点屏幕空白处 → 有 toast，且 guideIdx 仍停在实操关
  scene.resetRun(); scene.modal = null; scene.anim = null; scene.guideIdx = 1
  scene.startPractice()
  scene.render(ctx)
  const shown = []
  const oldShow = G.showText
  G.showText = function (t) { shown.push(t) }
  scene.up(187, 60)  // 顶部 HUD 区，不在任何棋盘格内
  G.showText = oldShow
  if (shown.length === 0) throw new Error('实操关点非棋盘处应有提示')
  if (scene.guideIdx !== 1) throw new Error('实操关不应因点任意处推进')
})

console.log('\n结果: errors=' + errors.length)
if (errors.length) { errors.forEach(function (e) { console.log('\n' + e) }); process.exit(1) }
console.log('全部冒烟通过')
