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
  createRewardedVideoAd: null,
  createInterstitialAd: null // 默认无插屏能力；广告测试组会临时注入 mock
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
const ML = L // mergeLogic 别名，避免被场景 L.cells 等局部变量遮蔽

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
  advance(1.6) // 覆盖 prepare(0.18s) + step(0.32s) 的合成动画（放慢后留足余量）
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
guard('重置本局', function () { scene.resetRun(); advance(0.5) })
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

// 暂停按钮 / 返回 / 帮助 / 首页
let goTarget = null
const savedGo = G.go
G.go = function (name) { goTarget = name }
guard('暂停按钮 → 弹暂停窗，点继续营业后关窗', function () {
  scene.guideIdx = -1; scene.modal = null
  scene.buildLayout()
  goTarget = null
  const pb = scene.L.pauseBtn
  scene.up(pb.x + pb.w / 2, pb.y + pb.h / 2)
  if (!scene.modal || scene.modal.m.title !== '歇口气') throw new Error('暂停按钮应弹暂停窗')
  if (goTarget !== null) throw new Error('暂停不应跳场景')
  const mo = scene.modal
  if (!mo.handlers || !mo.handlers[0]) throw new Error('暂停窗缺继续 handler')
  scene.modal = null // 模拟点「继续营业」关窗
  mo.handlers[0]()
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
  scene.resetRun()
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
guard('金币购买面板：滑块 + 一键最多 + 批量扣款（数字键盘已删）', function () {
  scene.resetRun(); scene.guideIdx = -1; scene.modal = null; scene.buyPanel = null
  store.state.mergeCoins = 100
  scene.buildLayout()
  // L2 购买角标命中 → 开专用面板（不是通用弹窗）
  const b2 = scene.L.slots[1].buyR
  scene.up(b2.x + b2.w / 2, b2.y + b2.h / 2)
  if (!scene.buyPanel || scene.buyPanel.lv !== 2) throw new Error('应打开 L2 购买面板')
  if (scene.modal) throw new Error('购买面板不应占用通用弹窗')
  if (scene.buyPanel.maxAffordable !== Math.floor(100 / scene.BUY_PRICES[2]))
    throw new Error('最多按钮应按当前金币计算可买数量')
  // 数字键盘与滑块两侧刻度数字已删（主理人 2026-12-14 拍板）
  if (scene.L.buyKeys) throw new Error('buyKeys 应彻底删除')
  const srcPanel = require('fs').readFileSync(require.resolve('../js/scenes/merge.js'), 'utf8')
  if (/L\.buyKeys|setBuyQty\(/.test(srcPanel)) throw new Error('数字键盘实现应彻底删除')
  // 一键最多 → 数量=钱够买的最多个数
  const mx = scene.L.buyMaxBtn
  scene.up(mx.x + mx.w / 2, mx.y + mx.h / 2)
  const maxN = Math.floor(100 / scene.BUY_PRICES[2])
  if (scene.buyPanel.qty !== maxN) throw new Error('最多按钮应设为 ' + maxN + '，实际 ' + scene.buyPanel.qty)
  // 滑块拖到中点 → 数量随比例变化（且不超过最多）
  const s = scene.L.buySlider
  scene.down(s.x + s.w / 2, s.y + s.h / 2)
  scene.move(s.x + s.w / 2, s.y + s.h / 2)
  scene.up(s.x + s.w / 2, s.y + s.h / 2)
  if (scene.buyPanel.qty < 1 || scene.buyPanel.qty > maxN) throw new Error('滑块数量应落在 [1,' + maxN + ']')
  // 确认购买：一次扣 单价×数量
  const qtyBuy = scene.buyPanel.qty
  const before2 = scene.dropCounts[2], coinsBefore = store.state.mergeCoins
  const cf = scene.L.buyConfirm
  scene.up(cf.x + cf.w / 2, cf.y + cf.h / 2)
  if (scene.buyPanel) throw new Error('购买后面板应关闭')
  if (scene.dropCounts[2] !== before2 + qtyBuy) throw new Error('应按数量加投放次数')
  if (store.state.mergeCoins !== coinsBefore - scene.BUY_PRICES[2] * qtyBuy)
    throw new Error('应一次扣 单价×数量')
  if (scene.selLevel !== 2) throw new Error('买完应自动选中 L2')
  // 关闭按钮可关面板
  scene.openBuyModal(2)
  const cl = scene.L.buyClose
  scene.up(cl.x + cl.w / 2, cl.y + cl.h / 2)
  if (scene.buyPanel) throw new Error('关闭按钮应关掉面板')
  // 单次上限
  if (scene.BUY_QTY_MAX !== 999) throw new Error('单次上限应为 999')
  // 面板无广告引导文案（渲染文本里不出现「看广告领」）
  scene.openBuyModal(2)
  const texts = []
  const spy = Object.create(ctx)
  spy.fillText = function (t) { texts.push(String(t)) }
  scene.renderBuyPanel(spy)
  if (texts.join('').indexOf('看广告领') >= 0) throw new Error('购买面板不应再引导看广告')
  scene.buyPanel = null; scene.modal = null
  scene.render(ctx)
})
guard('store API：spendMergeCoins 仅余额足时扣款', function () {
  store.state.mergeCoins = 10
  if (!store.spendMergeCoins(4) || store.state.mergeCoins !== 6) throw new Error('扣款失败')
  if (store.spendMergeCoins(0) || store.spendMergeCoins(-1)) throw new Error('非正数不应扣')
  if (store.spendMergeCoins(999) || store.state.mergeCoins !== 6) throw new Error('余额不足不应扣')
})
guard('拍板：重开已删，原第4格改为「交换」', function () {
  const fs = require('fs')
  const src = fs.readFileSync(require.resolve('../js/scenes/merge.js'), 'utf8')
  if (src.indexOf("const SKILL_ORDER = ['hint', 'shuffle', 'undo', 'swap']") < 0)
    throw new Error('SKILL_ORDER 应为提示/打乱/撤回/交换')
  if (src.indexOf("const names = ['提示', '打乱', '撤回', '交换']") < 0)
    throw new Error('按钮文案应为四个，末位「交换」')
  if (/restartLeft|askRestart|restartRun/.test(src))
    throw new Error('重开相关实现应彻底删除')
  scene.buildLayout(); scene.resetRun(); scene.guideIdx = -1
  if (scene.L.funcs.length !== 4) throw new Error('底部应为四个功能按钮')
  if (scene.L.funcs[3].x !== 282 || scene.L.funcs[3].w !== 80)
    throw new Error('交换应在原重开位 x=282 w=80，实际 ' + JSON.stringify(scene.L.funcs[3]))
  if (scene.L.funcs[3].x + scene.L.funcs[3].w !== 362)
    throw new Error('四按钮应铺满 12..362，实际右边界 ' + (scene.L.funcs[3].x + scene.L.funcs[3].w))
  if (scene.swapLeft !== 2) throw new Error('交换免费次数应为2，实际 ' + scene.swapLeft)
  scene.render(ctx)
})
guard('回归：askBack 空盘直接返回，落子后才弹确认', function () {
  const fs = require('fs')
  const src = fs.readFileSync(require.resolve('../js/scenes/merge.js'), 'utf8')
  if (src.indexOf('countEmpty(this.grid) === 36') >= 0)
    throw new Error('6×6 残留判断仍在，7×7 空盘永远不匹配')
  const savedGo = G.go
  let target = null
  G.go = function (name) { target = name }
  try {
    scene.resetRun(); scene.guideIdx = -1; scene.modal = null
    scene.askBack()
    if (target !== 'menu' || scene.modal) throw new Error('空盘点返回应直接回首页、不弹确认')
    target = null
    scene.selLevel = 1
    tapCell(2, 2)
    scene.askBack()
    if (target !== null || !scene.modal || scene.modal.m.title !== '离开将结束本局')
      throw new Error('落子后点返回应弹「离开将结束本局」确认')
  } finally {
    G.go = savedGo
  }
  scene.resetRun(); scene.modal = null; scene.render(ctx)
})
guard('拍板：广告补次上限=2（每个功能一局可看两次）', function () {
  scene.resetRun()
  scene.hintLeft = 0
  scene.adUsed.hint = 1 // 只看过1次，仍可再看1次
  scene.openAdModal('hint')
  if (!scene.modal || scene.modal.m.title !== '次数用完啦')
    throw new Error('已补1次仍应能进广告弹窗')
  scene.modal = null
  scene.adUsed.hint = 2 // 已看满2次
  scene.doSkill('hint') // 应提示「补充次数已用完」，不进广告弹窗
  if (scene.modal) throw new Error('已达上限不应再进广告弹窗')
  if (scene.placedCount !== 0) throw new Error('不应有副作用')
  scene.render(ctx)
})
guard('广告补次：同一功能连续看两次各 +1，第三次被拦', function () {
  scene.resetRun()
  scene.guideIdx = -1; scene.modal = null
  scene.hintLeft = 0
  for (let i = 1; i <= 2; i++) {
    scene.openAdModal('hint')
    if (!scene.modal || !scene.modal.L.confirm) throw new Error('第' + i + '次广告弹窗缺失')
    scene.handleModalTouch(scene.modal.L.confirm.x + 5, scene.modal.L.confirm.y + 5)
    advance(SIM_SECONDS() + 0.3)
    if (scene.hintLeft !== i) throw new Error('第' + i + '次广告后次数应=' + i + '，实际=' + scene.hintLeft)
    if (scene.adUsed.hint !== i) throw new Error('第' + i + '次广告后 adUsed.hint 应=' + i)
  }
  scene.openAdModal('hint')
  if (scene.modal) throw new Error('第三次广告应被上限拦住')
  scene.render(ctx)
})
guard('拍板：再来一局重置所有次数', function () {
  scene.hintLeft = 0; scene.adUsed.hint = 2
  scene.swapLeft = 0; scene.adUsed.swap = 2; scene.swapMode = true; scene.swapFirst = { row: 1, col: 1 }
  scene.showRunResult()
  // 点「再来一局」
  const b0 = scene.modal.L.btns[0]
  scene.handleModalTouch(b0.x + 5, b0.y + 5)
  if (scene.hintLeft !== 2 || scene.adUsed.hint || scene.swapLeft !== 2 || scene.adUsed.swap || scene.swapMode || scene.swapFirst) {
    throw new Error('再来一局应重置全部次数（含交换）')
  }
})
guard('拍板：满盘无解兜底走纪录页', function () {
  scene.resetRun()
  // 耗尽打乱次数与广告补次（重开已删，无解兜底只看打乱）
  scene.shuffleLeft = 0
  scene.adUsed.shuffle = 2
  for (let r = 0; r < L.SIDE; r++) for (let c = 0; c < L.SIDE; c++) scene.grid[r][c] = ((r * L.SIDE + c) % 7) + 1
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
guard('顾客到访间隔：10~30s 均匀随机（含首次）', function () {
  const fs = require('fs')
  const src = fs.readFileSync(require.resolve('../js/scenes/merge.js'), 'utf8')
  if (src.indexOf('const CUSTOMER_MIN = 10') < 0 || src.indexOf('const CUSTOMER_MAX = 30') < 0)
    throw new Error('到访区间常量应为 10~30')
  if (src.indexOf('CUSTOMER_MIN + Math.random() * (CUSTOMER_MAX - CUSTOMER_MIN)') < 0)
    throw new Error('customerDelay 未做 10~30 均匀随机')
  // 运行时：多次 resetRun，首次到访计时都应落在 [10,30]
  for (let i = 0; i < 40; i++) {
    scene.resetRun()
    if (scene.customerTimer < 10 || scene.customerTimer > 30)
      throw new Error('首次到访间隔越界：' + scene.customerTimer)
  }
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
guard('顾客：随机盯任意等级（L1~L7），无等级限制', function () {
  scene.resetRun(); scene.guideIdx = -1
  // 盘面只放 L1，顾客应能盯上（旧机制点名 L3~L7 会盯不到）
  scene.grid = L.createGrid()
  scene.grid[0][0] = 1; scene.grid[0][1] = 1
  scene.triggerCustomer()
  if (!scene.customer || scene.customer.state !== 'marked') throw new Error('盘上有 L1 应能盯上')
  if (scene.customer.level !== 1) throw new Error('应盯上 L1，实际 L' + scene.customer.level)
  // 同样：只放 L7 也能盯上
  scene.grid = L.createGrid(); scene.grid[3][3] = 7
  scene.triggerCustomer()
  if (scene.customer.state !== 'marked' || scene.customer.level !== 7)
    throw new Error('盘上有 L7 应能盯上，实际 ' + JSON.stringify(scene.customer))
  // 盯上的格子一定是有肠格，且坐标合法
  const C = scene.customer
  if (scene.grid[C.row][C.col] === 0) throw new Error('不应盯上空格')
})
guard('顾客：空盘进入等待态，出现任意肠即抢 / 超时空手离开', function () {
  scene.resetRun(); scene.guideIdx = -1
  scene.grid = L.createGrid() // 空盘
  scene.triggerCustomer()
  if (!scene.customer || scene.customer.state !== 'wait') throw new Error('空盘应进入等待态')
  // 出现任意等级（用 L1）即进入 marked
  scene.grid[0][0] = 1
  scene.updateCustomer(0.05)
  if (scene.customer.state !== 'marked') throw new Error('等待期出现任意肠应进入「记住这根」')
  // 超时离开
  scene.resetRun(); scene.guideIdx = -1; scene.grid = L.createGrid()
  scene.triggerCustomer()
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
  // COIN_REWARD[2]=1, COIN_REWARD[3]=2 → 共 +3（2026-12-14 压平曲线）
  const gain = store.state.mergeCoins - before
  if (gain !== 3) throw new Error('连锁金币应为 1+2=3，实际 ' + gain)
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
guard('换肤系统已删除：store 无皮肤 API / 场景不可达', function () {
  const fs = require('fs')
  const storeSrc = fs.readFileSync(require.resolve('../js/store.js'), 'utf8')
  if (store.buySkin || store.SKIN_PRICES) throw new Error('store 仍暴露皮肤 API')
  if (storeSrc.indexOf('ownedSkins') >= 0 || storeSrc.indexOf('equippedSkin') >= 0)
    throw new Error('store 仍保留皮肤存档字段')
  const gameSrc = fs.readFileSync(require.resolve('../game.js'), 'utf8')
  if (gameSrc.indexOf('skinShop') >= 0) throw new Error('入口仍 require skinShop')
  let missing = false
  try { require.resolve('../js/scenes/skinShop.js') } catch (e) { missing = true }
  if (!missing) throw new Error('skinShop.js 应已删除')
})
guard('存档迁移：老存档补默认字段不报错', function () {
  // 模拟 wx 返回缺少新字段的旧存档
  const oldGet = wx.getStorageSync
  wx.getStorageSync = function () { return { day: 7, money: 123 } }
  try {
    // 先把新字段抹掉，模拟老存档里根本没有这些键
    store.state.mergeCoins = undefined
    store.loadSave()
    if (store.state.mergeCoins == null) throw new Error('mergeCoins 未补默认')
    if (store.state.day !== 7 || store.state.money !== 123) throw new Error('旧字段被破坏')
  } finally { wx.getStorageSync = oldGet }
})
guard('resetSave：合成金币保留，经营进度重置', function () {
  store.state.mergeCoins = 99
  store.state.day = 30
  store.resetSave()
  if (store.state.mergeCoins !== 99) throw new Error('金币应保留')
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
  const names = ['提示', '打乱', '撤回', '交换']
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
guard('结算第二按钮改为回首页（换肤已删）', function () {
  const mo = scene.modal
  if (!mo || !mo.handlers || !mo.handlers[1]) throw new Error('结算缺第二 handler')
  let target = null
  const g = SM.G; const oldGo = g.go; g.go = function (n) { target = n }
  mo.handlers[1]()
  g.go = oldGo
  if (target !== 'menu') throw new Error('结算第二按钮应回首页，实际 ' + target)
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
  if (src.indexOf('merge_guide_seen_v6') < 0) throw new Error('GUIDE_KEY 未升 v6（机制变更需重看引导）')
  if (seg.indexOf('L7 传说肠') >= 0 || seg.indexOf('目标') >= 0) throw new Error('第1步不应再讲目标（留给毕业卡重点突出）')
  if (seg.indexOf('买') < 0 || seg.indexOf('＋可花金币购买') < 0) throw new Error('引导缺金币购买讲解')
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
guard('D：顶部称号含「肠神」（逐字）', function () {
  if (scene.GRAD_TITLE !== '烤淀粉肠大师·人称肠神')
    throw new Error('称号不符: ' + scene.GRAD_TITLE)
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
  if (key !== 'merge_guide_seen_v6' || val !== true) throw new Error('应写 GUIDE_KEY v6，实际 ' + key + '=' + val)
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
guard('E：缩放层内不再重复画背景（仅一次全屏铺底）', function () {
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
guard('标题：首页与合成页均用全称《重生之我在地摊卖淀粉》双行', function () {
  const fs = require('fs')
  const menuSrc = fs.readFileSync(require.resolve('../js/scenes/menu.js'), 'utf8')
  const mergeSrc = fs.readFileSync(require.resolve('../js/scenes/merge.js'), 'utf8')
  if (menuSrc.indexOf("'重生之我在'") < 0 || menuSrc.indexOf("'地摊卖淀粉肠'") < 0)
    throw new Error('首页标题缺游戏全称两行')
  // 合成页不再用简称：必须有两行全称字符串，且不再出现旧的简称 fatTitle
  if (mergeSrc.indexOf("'重生之我在'") < 0 || mergeSrc.indexOf("'地摊卖淀粉肠'") < 0)
    throw new Error('合成页标题缺游戏全称两行')
  if (mergeSrc.indexOf("fatTitle(ctx, '地摊淀粉肠'") >= 0)
    throw new Error('合成页仍在用旧简称「地摊淀粉肠」')
  const cfg = JSON.parse(fs.readFileSync(require.resolve('../project.config.json'), 'utf8'))
  if (cfg.description.indexOf('重生之我在地摊卖淀粉肠') < 0)
    throw new Error('project.config.json 项目描述缺游戏全称')
})
guard('G1：menu 单按钮 G.go 目标（merge）', function () {
  const menu = require('../js/scenes/menu.js')
  menu.enter({})
  const ctx2 = Object.create(ctx)
  ctx2.fillText = function () {}
  menu.render(ctx2)
  if (!menu.L.merge || menu.L.shop) throw new Error('menu 应只有继续合成一个按钮')
  const targets = []
  const g = SM.G; const oldGo = g.go; g.go = function (n) { targets.push(n) }
  menu.down(menu.L.merge.x + 5, menu.L.merge.y + 5); menu.up(menu.L.merge.x + 5, menu.L.merge.y + 5)
  g.go = oldGo
  if (targets[0] !== 'merge')
    throw new Error('menu 按钮目标应为 merge，实际 ' + JSON.stringify(targets))
})

// ===== 任务G2：顾客栏布局（棋盘底与功能按钮之间，不盖棋盘） =====
guard('G2：棋盘351²，' + ML.SIDE + '×' + ML.SIDE + '格完整落在棋盘内', function () {
  scene.buildLayout()
  const L = scene.L
  const b = L.board
  if (b.w !== 351 || b.h !== 351 || b.x !== 12) throw new Error('棋盘规格应为351²/x=12，实际 ' + JSON.stringify(b))
  if (b.y !== 194) throw new Error('棋盘 y 应为194（选材料底188+GAP6），实际 ' + b.y)
  for (let r = 0; r < ML.SIDE; r++) {
    for (let c = 0; c < ML.SIDE; c++) {
      const cell = L.cells[r][c]
      if (cell.x < b.x || cell.x + cell.w > b.x + b.w || cell.y < b.y || cell.y + cell.h > b.y + b.h)
        throw new Error('格子(' + r + ',' + c + ')超出棋盘')
      if (cell.w !== cell.h || cell.w < 40) throw new Error('格尺寸应为正方形且不小于40，实际 ' + cell.w)
    }
  }
  // 7×7 格子区应在 board 框内真正居中（四边留白相差不超过 1px）
  const left = L.cells[0][0].x - b.x
  const right = (b.x + b.w) - (L.cells[0][ML.SIDE - 1].x + L.cells[0][ML.SIDE - 1].w)
  const top = L.cells[0][0].y - b.y
  const bottom = (b.y + b.h) - (L.cells[ML.SIDE - 1][0].y + L.cells[ML.SIDE - 1][0].h)
  if (Math.abs(left - right) > 1 || Math.abs(top - bottom) > 1)
    throw new Error('棋盘未居中：左' + left + ' 右' + right + ' 上' + top + ' 下' + bottom)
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
  if (L.countEmpty(scene.grid) !== L.SIDE * L.SIDE) throw new Error('棋盘应恢复空盘')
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
  if (L.countEmpty(scene.grid) !== L.SIDE * L.SIDE) throw new Error('跳过后棋盘应清空，不留预置 L1')
})

guard('本轮⑦：顶部行 + 功能按钮移到最下方，角标锚点跟随', function () {
  scene.buildLayout()
  const Lay = scene.L
  if (Lay.back.y !== 28 || Lay.back.h !== 40) throw new Error('顶部返回行应 y=28 h=40')
  if (Lay.home.y !== 28 || Lay.home.h !== 40) throw new Error('顶部首页行应 y=28 h=40')
  // 顶部左右对称：左组(返回+帮助)总宽 == 首页宽，且标题中心落在两栏之间的中点（左右偏移≤2px）
  const leftRight = Math.max(Lay.back.x + Lay.back.w, Lay.help.x + Lay.help.w)
  const leftWidth = leftRight - Math.min(Lay.back.x, Lay.help.x)
  const homeWidth = Lay.home.w
  if (Math.abs(leftWidth - homeWidth) > 1)
    throw new Error('左组宽' + leftWidth + ' 应等于首页宽' + homeWidth)
  const gapCenter = (leftRight + Lay.home.x) / 2
  if (Math.abs(gapCenter - 375 / 2) > 2)
    throw new Error('标题中心应居中：栏间中点' + gapCenter + ' 屏中' + 375 / 2)
  if (!Lay.dropPanel || Lay.dropPanel.h < 56) throw new Error('选材料行缺整体背景')
  if (Lay.funcs.length !== 4) throw new Error('底部应为四个功能按钮')
  for (let i = 0; i < 4; i++) {
    const r = Lay.funcs[i]
    if (r.y !== 619 || r.h !== 40)
      throw new Error('按钮' + i + '几何应为 y=619 h=40，实际 ' + r.y + '/' + r.h)
    if (Math.abs(r.badge.cy - (r.y + 3)) > 0.01 || Math.abs(r.badge.cx - (r.x + r.w - 3)) > 0.01)
      throw new Error('按钮' + i + '角标锚点未跟随新几何: ' + JSON.stringify(r.badge))
  }
  if (Lay.funcs[0].y + Lay.funcs[0].h > 667 - 6) throw new Error('底部安全区不足6px')
  const fs = require('fs')
  const src = fs.readFileSync(require.resolve('../js/scenes/merge.js'), 'utf8')
  if (src.indexOf("st.area === 'skills') rect = { x: this.L.funcs[0].x, y: this.L.funcs[0].y, w: 351, h: this.L.funcs[0].h }") < 0)
    throw new Error('renderGuide skills 高亮矩形未跟随布局几何')
})

guard('本轮⑧：进度条在按钮上方且与顾客栏留白，暂停与时间条垂直居中', function () {
  scene.buildLayout()
  const Lay = scene.L
  if (!Lay.timeBar) throw new Error('缺 L.timeBar 进度条几何')
  const btnTop = Lay.funcs[0].y
  const barBottom = Lay.timeBar.y + Lay.timeBar.h
  if (barBottom > btnTop) throw new Error('进度条应在四个按钮上方，实际底 ' + barBottom)
  const gap = Math.min(Lay.timeBar.y, Lay.pauseBtn.y) - (Lay.customerBar.y + Lay.customerBar.h)
  if (gap !== 6) throw new Error('进度条行与顾客栏间距应=统一GAP6，实际 ' + gap)
  if (!Lay.pauseBtn || Lay.pauseBtn.x < Lay.timeBar.x + Lay.timeBar.w)
    throw new Error('暂停按钮应在时间条右侧')
  // 暂停按钮与时间条中心线对齐（垂直居中）
  const barCenter = Lay.timeBar.y + Lay.timeBar.h / 2
  const pauseCenter = Lay.pauseBtn.y + Lay.pauseBtn.h / 2
  if (Math.abs(barCenter - pauseCenter) > 1)
    throw new Error('暂停按钮应与时间条垂直居中：条心' + barCenter + ' 钮心' + pauseCenter)
  // 这一行与下方功能按钮留出 ≥8px margin-bottom
  const rowBottom = Math.max(Lay.timeBar.y + Lay.timeBar.h, Lay.pauseBtn.y + Lay.pauseBtn.h)
  const mb = btnTop - rowBottom
  if (mb !== 6) throw new Error('时间条行与按钮间距应=统一GAP6，实际 ' + mb)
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

guard('本轮⑫：毕业卡幽默文案 + 提示 L7 目标', function () {
  if (scene.GRAD_TITLE.indexOf('肠神') < 0 || scene.GRAD_TITLE.indexOf('烤淀粉肠大师') < 0)
    throw new Error('顶部称号应含「烤淀粉肠大师·人称肠神」: ' + scene.GRAD_TITLE)
  const fs = require('fs')
  const src = fs.readFileSync(require.resolve('../js/scenes/merge.js'), 'utf8')
  if (src.indexOf('成了神，也得乖乖交作业') < 0 || src.indexOf('L7 传说肠') < 0)
    throw new Error('毕业卡副文案未用幽默语气提示 L7')
})

guard('本轮⑬：功能按钮顺序 提示/打乱/撤回/交换（重开已删）', function () {
  const fs = require('fs')
  const src = fs.readFileSync(require.resolve('../js/scenes/merge.js'), 'utf8')
  if (src.indexOf("const SKILL_ORDER = ['hint', 'shuffle', 'undo', 'swap']") < 0)
    throw new Error('SKILL_ORDER 应为提示/打乱/撤回/交换')
  if (src.indexOf("const names = ['提示', '打乱', '撤回', '交换']") < 0)
    throw new Error('按钮文案应为四个')
  scene.buildLayout(); scene.resetRun(); scene.guideIdx = -1
  const texts = []
  const spy = Object.create(ctx)
  spy.fillText = function (s) { texts.push(String(s)) }
  scene.renderSkillBar(spy)
  const idxHint = texts.indexOf('提示'), idxShuffle = texts.indexOf('打乱')
  const idxUndo = texts.indexOf('撤回'), idxSwap = texts.indexOf('交换')
  if (idxHint < 0 || idxShuffle < 0 || idxUndo < 0 || idxSwap < 0 ||
      !(idxHint < idxShuffle && idxShuffle < idxUndo && idxUndo < idxSwap))
    throw new Error('顺序应为 提示 → 打乱 → 撤回 → 交换，实际 ' + JSON.stringify(texts))
  if (texts.indexOf('重开') >= 0) throw new Error('「重开」字样不应再绘制')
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
  if (src.indexOf("inComp ? MERGE_HL : '#b98a5e'") < 0 || src.indexOf("MERGE_HL = '#f5c518'") < 0)
    throw new Error('合成归位高亮未换暖金黄')
  if (src.indexOf('SEL_DARK') >= 0) throw new Error('旧近黑合成框色未清除')
})

guard('本轮⑮：引导第3步「记住这根」三段演示（纯表现层，可亲手点免抢）', function () {
  const fs = require('fs')
  const src = fs.readFileSync(require.resolve('../js/scenes/merge.js'), 'utf8')
  if (src.indexOf('startGuideDemo') < 0 || src.indexOf('updateGuideDemo') < 0 || src.indexOf('renderGuideDemo') < 0)
    throw new Error('缺演示动画三件套')
  if (src.indexOf('merge_guide_seen_v6') < 0) throw new Error('GUIDE_KEY 未升 v6')
  // 第3步文案讲清「记住这根/免抢」，且圈顾客栏——气泡才会落在栏上方不挡演示
  const seg = src.slice(src.indexOf('const GUIDE_STEPS'), src.indexOf('// 新手引导第2步'))
  if (seg.indexOf('记住这根') < 0 || seg.indexOf('免抢') < 0 || seg.indexOf("area: 'customer'") < 0)
    throw new Error('第3步缺机制讲解或未圈顾客栏')
  if (src.indexOf('GUIDE_DEMO_TEXTS') < 0) throw new Error('缺三段轮播文案')

  scene.resetRun(); scene.modal = null; scene.anim = null; scene.stealAnim = null
  scene.guideIdx = 2; scene.guideDemo = null
  const gridBefore = JSON.stringify(scene.grid)
  const coinsBefore = store.state.mergeCoins
  const skipBefore = scene.skipLeft
  scene.update(0.05); scene.render(ctx)
  if (!scene.guideDemo) throw new Error('第3步应启动演示动画')
  if (scene.guideDemo.phase !== 'warn') throw new Error('演示应从 warn 阶段开始')
  // 气泡必须落在顾客栏上方，否则会盖住「倒计时 + 免抢按钮」的演示
  if (!scene.guideSkipR || scene.guideSkipR.y + 30 > scene.L.customerBar.y)
    throw new Error('第3步引导气泡盖住了顾客栏演示')

  // warn → save → steal → 换格循环：全程渲染不抛异常，且棋盘/金币/次数都不变
  scene.update(2.9); scene.render(ctx) // t≈2.95 → save
  if (scene.guideDemo.phase !== 'save') throw new Error('应进入 save 阶段，实际 ' + scene.guideDemo.phase)
  scene.update(2.8); scene.render(ctx) // t≈5.75 → steal
  if (scene.guideDemo.phase !== 'steal') throw new Error('应进入 steal 阶段，实际 ' + scene.guideDemo.phase)
  scene.update(1.5); scene.render(ctx)
  scene.update(3.0); scene.render(ctx) // 跨过 8.4s 循环点
  if (JSON.stringify(scene.grid) !== gridBefore) throw new Error('演示动画严禁改动真实棋盘')
  if (store.state.mergeCoins !== coinsBefore) throw new Error('演示动画严禁改动金币')
  if (scene.skipLeft !== skipBefore) throw new Error('演示动画严禁改动真实免抢次数')
  if (scene.guideDemo.round < 1) throw new Error('演示动画应循环换位置')

  // 亲手点演示里的「免抢」：切到 save、记住 triedSkip，但不扣真实次数、不动真实顾客
  scene.resetRun(); scene.modal = null; scene.guideIdx = 2; scene.guideDemo = null
  scene.update(0.05); scene.render(ctx)
  const b = scene.L.skipBtn
  scene.up(b.x + b.w / 2, b.y + b.h / 2)
  if (!scene.guideDemo || scene.guideDemo.phase !== 'save' || !scene.guideDemo.triedSkip)
    throw new Error('点演示免抢应切到 save 并记录 triedSkip')
  if (scene.skipLeft !== skipBefore) throw new Error('点演示免抢不应扣真实次数')
  if (scene.customer !== null) throw new Error('点演示免抢不应改动真实顾客状态')
  scene.guideIdx = -1; scene.guideDemo = null
})

guard('本轮⑯：毕业卡重设计——称号含肠神 + 单行 + 删底部小字 + 目标焦点', function () {
  if (scene.GRAD_TITLE !== '烤淀粉肠大师·人称肠神')
    throw new Error('顶部称号应含「肠神」: ' + scene.GRAD_TITLE)
  if (scene.GRAD_SUB !== '成了神，也得乖乖交作业')
    throw new Error('副文案不符: ' + scene.GRAD_SUB)
  if (scene.GRAD_GOAL !== '目标：合成 L7 传说肠！')
    throw new Error('目标文案不符: ' + scene.GRAD_GOAL)
  const fs = require('fs')
  const src = fs.readFileSync(require.resolve('../js/scenes/merge.js'), 'utf8')
  // 旧底部小字常量与其换行绘制必须彻底删除
  if (src.indexOf('GRAD_TEXT') >= 0) throw new Error('底部小字常量 GRAD_TEXT 未删')
  if (src.indexOf('wrapLines(ctx, GRAD_') >= 0) throw new Error('毕业卡仍在换行绘制文字')
  // 称号用金色；目标横幅存在、发光金底、字号大于副文案
  if (src.indexOf("fatTitle(ctx, GRAD_TITLE") < 0) throw new Error('称号未走 fatTitle 单行绘制')
  if (src.indexOf("'#ffcf5a'") < 0) throw new Error('称号缺金色')
  const goalSeg = src.slice(src.indexOf('ui.text(ctx, GRAD_GOAL'), src.indexOf('ui.text(ctx, GRAD_GOAL') + 220)
  const goalSize = parseInt(goalSeg.match(/size:\s*(\d+)/)[1], 10)
  if (goalSize < 20) throw new Error('目标横幅字号过小: ' + goalSize)
  if (src.indexOf("'#ffd97a'") < 0) throw new Error('目标横幅缺金色底')
  scene.graduate = true; scene.render(ctx); scene.graduate = false
})

guard('本轮⑰：购买角标红底白＋，锚在元素右上角外沿', function () {
  const fs = require('fs')
  const src = fs.readFileSync(require.resolve('../js/scenes/merge.js'), 'utf8')
  const bs = src.indexOf('if (r.buyR) {')
  const seg = src.slice(bs, bs + 500)
  if (seg.indexOf("'#e0452f'") < 0) throw new Error('购买角标未用红底')
  if (seg.indexOf("'#fff'") < 0) throw new Error('购买角标＋未用白色')
  if (seg.indexOf('ctx.arc(cx, cy, rad') >= 0) throw new Error('购买角标仍画金币圆币')
  if (seg.indexOf("'#ffc93c'") >= 0 || seg.indexOf("'#fff8ec'") >= 0) throw new Error('旧金币角标色残留')
  // 命中区：仅 L2/L3，L4 起没有
  scene.buildLayout()
  const s2 = scene.L.slots[1]
  const b2 = s2.buyR
  if (!b2 || !scene.L.slots[2].buyR) throw new Error('L2/L3 购买命中区缺失')
  if (scene.L.slots[3].buyR) throw new Error('L4 不应有购买入口')
  // 与功能按钮次数角标同款锚点：元素右上角顶点内缩3px，一半探出格外
  if (b2.cx !== s2.x + s2.w - 3 || b2.cy !== s2.y + 3)
    throw new Error('购买＋锚点不在元素右上角顶点内缩3px')
  if (!(b2.y < s2.y && b2.x + b2.w > s2.x + s2.w))
    throw new Error('购买＋没有一半探出元素外')
  if (b2.w !== 14 || b2.h !== 14) throw new Error('购买＋角标应缩小到14px')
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

guard('本轮⑲：被盯格角标置于顶层 + 不透明底 + 无 globalAlpha', function () {
  const fs = require('fs')
  const src = fs.readFileSync(require.resolve('../js/scenes/merge.js'), 'utf8')
  // render 顺序：renderMarkedCell 必须在 renderHintAndFloats 之后（棋盘元素最顶层）
  const hf = src.indexOf('this.renderHintAndFloats(ctx)')
  const mc = src.indexOf('this.renderMarkedCell(ctx)', hf)
  if (hf < 0 || mc < hf) throw new Error('被盯格角标应画在提示/飘字之后（顶层）')
  // renderMarkedCell 函数体：不得再有 globalAlpha，且角标要铺不透明底圆
  const bs = src.indexOf('renderMarkedCell(ctx) {')
  const fn = src.slice(bs, bs + 1200)
  if (fn.indexOf('globalAlpha') >= 0) throw new Error('被盯格角标不应有透明度')
  if (fn.indexOf("fillStyle = '#fff6e8'") < 0) throw new Error('被盯格角标缺不透明奶白底')
  // 运行时：marked 态渲染不抛异常，角标几何落在格子右上角
  scene.resetRun(); scene.modal = null; scene.guideIdx = -1
  scene.grid[2][2] = 3
  scene.customer = { state: 'marked', row: 2, col: 2, level: 3, avatar: '😄',
    line: '他记住你这根了！', life: 8, t: 8, maxT: 8 }
  scene.render(ctx)
  scene.customer = null
})

guard('本轮⑳：两个真实广告位 ID 已接入（激励补次 + 暂停插屏）', function () {
  if (scene.AD_UNIT_ID !== 'adunit-6ef5ba3f4aa56cb4')
    throw new Error('激励视频广告位 ID 不符: ' + scene.AD_UNIT_ID)
  if (scene.INTERSTITIAL_UNIT_ID !== 'adunit-37aae262001e1975')
    throw new Error('插屏广告位 ID 不符: ' + scene.INTERSTITIAL_UNIT_ID)
  const fs = require('fs')
  const src = fs.readFileSync(require.resolve('../js/scenes/merge.js'), 'utf8')
  if (src.indexOf('requestAdReward(grant, fail)') < 0)
    throw new Error('按钮/免抢补次未走激励视频统一入口')
  if (src.indexOf('if (name === \'skip\'') < 0)
    throw new Error('免抢看完广告自动救场逻辑缺失')
})

guard('本轮㉑：广告提前预热 + 延迟 show + 暂停触发插屏', function () {
  const fs = require('fs')
  const src = fs.readFileSync(require.resolve('../js/scenes/merge.js'), 'utf8')
  // 修复 insertImageView:fail parent not found：enter 时预热 + show 延迟一帧 + 插屏 onError
  if (src.indexOf('preloadAds() // 提前创建') < 0) throw new Error('enter 未提前预热广告实例')
  if (src.indexOf('interstitialAd.onError') < 0) throw new Error('插屏缺 onError 监听')
  if (src.indexOf('setTimeout(function () {') < 0) throw new Error('广告 show 未延迟到下一帧')

  const realTimeout = global.setTimeout
  global.setTimeout = function (fn) { fn(); return 0 } // 延迟一帧 → 测试同步执行
  try {
    const calls = []
    global.wx.createInterstitialAd = function (cfg) {
      calls.push(cfg && cfg.adUnitId)
      return {
        onError: function () {},
        show: function () { calls.push('show'); return Promise.resolve() },
        load: function () { calls.push('load'); return Promise.resolve() }
      }
    }
    scene.guideIdx = -1; scene.modal = null
    scene.openPauseModal()
    if (calls[0] !== scene.INTERSTITIAL_UNIT_ID) throw new Error('插屏实例未用正确广告位 ID')
    if (calls.indexOf('show') < 0) throw new Error('点暂停应触发插屏 show')
    if (!scene.modal || scene.modal.m.title !== '歇口气') throw new Error('插屏不应影响暂停弹窗')
    scene.modal = null
    // 无插屏能力：静默跳过，不抛异常、仍弹暂停窗
    global.wx.createInterstitialAd = null
    scene.openPauseModal()
    if (!scene.modal || scene.modal.m.title !== '歇口气') throw new Error('无插屏能力也应正常弹暂停窗')
    scene.modal = null
  } finally {
    global.setTimeout = realTimeout
  }
})

guard('本轮㉒：免抢倒计时秒数与按钮留间距（不被挡）', function () {
  const fs = require('fs')
  const src = fs.readFileSync(require.resolve('../js/scenes/merge.js'), 'utf8')
  const seg = src.slice(src.indexOf("const trackX = textX + 26"), src.indexOf("const trackX = textX + 26") + 120)
  if (seg.indexOf('textMaxW - 46') < 0) throw new Error('进度条右侧留白未生效（应 textMaxW-46）')
  // 几何校验：秒数中心 = trackX + trackW + 12，须 < 免抢按钮 x(279) 且有间距
  scene.buildLayout()
  const bar = scene.L.customerBar, skip = scene.L.skipBtn
  const textX = bar.x + 58, textMaxW = bar.w - 58 - 92
  const trackX = textX + 26, trackW = textMaxW - 46
  const secsCenter = trackX + trackW + 12
  if (secsCenter >= skip.x - 6) throw new Error('秒数中心(' + secsCenter + ')太靠近免抢按钮(' + skip.x + ')')
})

// ===== 本轮㉓：首页图鉴 / 日历 / 称号铺（永久收集，纯装饰） =====
const fs = require('fs')
guard('本轮㉓-1：图鉴点亮 unlockCodex（首次 true / 重复 false / 非法等级拒绝）', function () {
  store.state.mergeCodex = []
  if (store.unlockCodex(4) !== true) throw new Error('首次点亮应 true')
  if (store.unlockCodex(4) !== false) throw new Error('重复点亮应 false')
  if (store.unlockCodex(7) !== true) throw new Error('L7 应可点亮')
  if (store.unlockCodex(0) !== false || store.unlockCodex(8) !== false) throw new Error('非法等级应拒绝')
  for (let i = 0; i < store.state.mergeCodex.length - 1; i++) {
    if (store.state.mergeCodex[i] > store.state.mergeCodex[i + 1]) throw new Error('图鉴应升序')
  }
})

guard('本轮㉓-2：出摊记录（结算记局数 / 合成即出摊 / 当日最高等级）', function () {
  store.state.mergeRuns = 0
  store.state.mergeDays = {}
  store.recordMergeRun()
  store.recordMergeRun()
  if (store.state.mergeRuns !== 2) throw new Error('累计局数应 +2')
  const keys = Object.keys(store.state.mergeDays)
  if (keys.length !== 1) throw new Error('两次同日应记为同一天')
  let rec = store.state.mergeDays[keys[0]]
  if (!rec || rec.runs !== 2 || rec.out !== true) throw new Error('当日记录应为 { out:true, runs:2 }')
  // 合成即出摊：不结算也标记，且 best 取最大值
  store.state.mergeDays = {}
  store.markMergeDay(2)
  rec = store.state.mergeDays[keys[0]]
  if (!rec || rec.out !== true || rec.best !== 2 || rec.runs !== 0)
    throw new Error('合成后应算出摊但不加完成局数: ' + JSON.stringify(rec))
  store.markMergeDay(5)
  store.markMergeDay(3)
  rec = store.state.mergeDays[keys[0]]
  if (rec.best !== 5) throw new Error('当日最高等级应保留 5，实际 ' + rec.best)
  // 老档数字迁移
  store.state.mergeDays[keys[0]] = 4
  store.markMergeDay(6)
  rec = store.state.mergeDays[keys[0]]
  if (rec.runs !== 4 || rec.best !== 6 || rec.out !== true)
    throw new Error('旧档数字迁移失败: ' + JSON.stringify(rec))
  // 日历只记正反馈：不因某天没玩而清零累计
  if (store.state.mergeRuns < 2) throw new Error('累计局数不应被日历清零')
})

guard('本轮㉓-3：合成产出点亮图鉴（教学关不污染）', function () {
  const fs = require('fs')
  const src = fs.readFileSync(require.resolve('../js/scenes/merge.js'), 'utf8')
  if (src.indexOf('store.unlockCodex(steps[k].to)') < 0) throw new Error('合成结果未点亮图鉴')
  if (src.indexOf('store.recordMergeRun()') < 0) throw new Error('结算未记录出摊')
  // 教学关 early return 在图鉴点亮之前 → 教学合成不写图鉴
  const teachReturn = src.indexOf("if (this.guideIdx === 1 && this.practice) { this.onPracticeResolved(); return }")
  const codexCall = src.indexOf('store.unlockCodex(steps[k].to)')
  if (!(teachReturn >= 0 && teachReturn < codexCall)) throw new Error('教学关必须在图鉴点亮前拦截')
})

guard('本轮㉓-4：称号购买纯装饰（含价格 / 装备 / 无数值加成）', function () {
  if (!store.MERGE_TITLES || store.MERGE_TITLES.length < 4) throw new Error('称号表缺失')
  // 默认见习免费，其余价格递增
  if (store.MERGE_TITLES[0].price !== 0) throw new Error('默认称号应免费')
  for (let i = 1; i < store.MERGE_TITLES.length; i++) {
    if (store.MERGE_TITLES[i].price <= store.MERGE_TITLES[i - 1].price) throw new Error('称号价应递增')
  }
  store.state.mergeCoins = 100
  store.state.ownedMergeTitles = ['rookie']
  store.state.mergeTitle = 'rookie'
  const src = fs.readFileSync(require.resolve('../js/store.js'), 'utf8')
  // 购买 API 绝不触碰任何数值字段 / 投放次数
  const seg = src.slice(src.indexOf('function buyMergeTitle'), src.indexOf('function equipMergeTitle'))
  const banned = ['sausageStock', 'mergeRuns', 'addMergeCoins', 'spendMergeCoins(', 'dropCounts', 'money']
  for (let i = 0; i < banned.length; i++) {
    if (seg.indexOf(banned[i]) >= 0) throw new Error('称号购买不应触碰数值字段: ' + banned[i])
  }
  if (!store.buyMergeTitle('regular')) throw new Error('余额足应能买 regular')
  if (store.state.mergeCoins !== 100 - 30) throw new Error('应扣 30 金币，实际 ' + store.state.mergeCoins)
  if (store.state.mergeTitle !== 'regular') throw new Error('购买后应自动装备')
  if (store.buyMergeTitle('regular')) throw new Error('重复购买应失败')
  store.state.mergeCoins = 0
  if (store.buyMergeTitle('legend')) throw new Error('余额不足应失败')
  // 装备只改展示
  if (!store.equipMergeTitle('rookie')) throw new Error('已拥有称号应可装备')
  if (store.state.mergeTitle !== 'rookie') throw new Error('装备未生效')
  if (store.equipMergeTitle('legend')) throw new Error('未拥有称号不可装备')
  if (store.currentTitleName() !== '见习摊主') throw new Error('称号展示名不符')
})

guard('本轮㉓-5：称号铺场景（注册 / 渲染 / 购买 / 装备 / 返回）', function () {
  const titleShop = require('../js/scenes/titleShop.js')
  SM.switch('titleShop')
  if (SM.current !== 'titleShop') throw new Error('titleShop 未注册')
  store.state.mergeCoins = 500
  store.state.ownedMergeTitles = ['rookie']
  store.state.mergeTitle = 'rookie'
  titleShop.enter(); titleShop.render(ctx)
  if (!titleShop.L.cards || titleShop.L.cards.length !== store.MERGE_TITLES.length)
    throw new Error('称号卡数量不符')
  // 点第2张(regular)购买按钮 → 弹确认 → 确认 → 入库装备
  const c2 = titleShop.L.cards[1]
  titleShop.down(c2.btn.x + 2, c2.btn.y + 2); titleShop.up(c2.btn.x + 2, c2.btn.y + 2)
  if (!titleShop.modal) throw new Error('购买应弹确认窗')
  titleShop.render(ctx) // 确认窗按钮在此帧绘制
  if (!titleShop.L.modalBtns) throw new Error('确认窗缺按钮布局')
  titleShop.down(titleShop.L.modalBtns.yes.x + 2, titleShop.L.modalBtns.yes.y + 2)
  titleShop.up(titleShop.L.modalBtns.yes.x + 2, titleShop.L.modalBtns.yes.y + 2)
  if (store.state.ownedMergeTitles.indexOf('regular') < 0) throw new Error('购买未入库')
  if (store.state.mergeTitle !== 'regular') throw new Error('购买未自动装备')
  // 返回按钮 → menu
  let target = null
  const g = SM.G; const oldGo = g.go; g.go = function (n) { target = n }
  titleShop.render(ctx)
  titleShop.down(titleShop.L.back.x + 2, titleShop.L.back.y + 2)
  titleShop.up(titleShop.L.back.x + 2, titleShop.L.back.y + 2)
  g.go = oldGo
  if (target !== 'menu') throw new Error('返回应去 menu，实际 ' + target)
  SM.switch('merge'); scene.render(ctx)
})

guard('本轮㉓-6：首页图鉴+日历卡布局（单行不换行 / 称号入口 / 主按钮在屏内）', function () {
  const menu = require('../js/scenes/menu.js')
  menu.enter({})
  const ctx2 = Object.create(ctx)
  ctx2.fillText = function () {}
  menu.render(ctx2)
  if (!menu.L.titleBtn) throw new Error('首页缺称号铺入口')
  if (!menu.L.merge) throw new Error('首页缺继续合成按钮')
  if (menu.L.shop) throw new Error('旧皮肤铺入口不应残留')
  if (!menu.L.cards || menu.L.cards.length !== 2) throw new Error('首页应有图鉴+日历两张卡')
  // 主按钮在屏幕内
  if (menu.L.merge.y + menu.L.merge.h > 667) throw new Error('继续合成按钮溢出屏幕')
  // 源码：称号入口跳 titleShop，且无换行绘制（wrapLines）在图鉴/日历里
  const fs = require('fs')
  const src = fs.readFileSync(require.resolve('../js/scenes/menu.js'), 'utf8')
  if (src.indexOf("G.go('titleShop')") < 0) throw new Error('称号入口未跳 titleShop')
  if (src.indexOf('renderCodex') < 0 || src.indexOf('renderCalendar') < 0) throw new Error('首页缺图鉴/日历绘制')
  const codexSeg = src.slice(src.indexOf('renderCodex('), src.indexOf('renderCalendar('))
  if (codexSeg.indexOf('wrapLines') >= 0) throw new Error('图鉴卡不应有换行绘制')
  // 称号入口点击
  let target = null
  const g = SM.G; const oldGo = g.go; g.go = function (n) { target = n }
  menu.down(menu.L.titleBtn.x + 2, menu.L.titleBtn.y + 2)
  menu.up(menu.L.titleBtn.x + 2, menu.L.titleBtn.y + 2)
  g.go = oldGo
  if (target !== 'titleShop') throw new Error('点称号入口应跳 titleShop，实际 ' + target)
})

guard('本轮㉔：首页整体下移 + 游玩界面展示当前称号', function () {
  const menu = require('../js/scenes/menu.js')
  menu.enter({})
  menu.render(ctx)
  const H = SM.G.H || 667
  if (menu.L.merge.y < H * 0.6) throw new Error('首页主按钮仍太靠上: y=' + menu.L.merge.y)
  if (menu.L.merge.y + menu.L.merge.h > H) throw new Error('首页主按钮溢出屏幕')

  const fs = require('fs')
  const mergeSrc = fs.readFileSync(require.resolve('../js/scenes/merge.js'), 'utf8')
  if (mergeSrc.indexOf('store.currentTitleName()') < 0 || mergeSrc.indexOf('ui.text(ctx, titleName') < 0)
    throw new Error('游玩界面未绘制当前称号')
  const shopSrc = fs.readFileSync(require.resolve('../js/scenes/titleShop.js'), 'utf8')
  if (shopSrc.indexOf('纯装饰 · 游玩时可见') < 0)
    throw new Error('称号铺未说明购买后的展示位置')
  // 称号小牌在两行标题上方（chipY < lineY < bigY），不再和标题挤一行
  if (mergeSrc.indexOf('chipY = b.y - 6') < 0 || mergeSrc.indexOf('const lineY = chipY + chipH + 14') < 0)
    throw new Error('称号小牌未放在标题上方')
})

guard('本轮㉕：日历按日期显示最高等级，合成即出摊', function () {
  const fs = require('fs')
  const mergeSrc = fs.readFileSync(require.resolve('../js/scenes/merge.js'), 'utf8')
  if (mergeSrc.indexOf('store.markMergeDay(last.to)') < 0)
    throw new Error('真实合成未标记当天出摊')
  const teachReturn = mergeSrc.indexOf("if (this.guideIdx === 1 && this.practice) { this.onPracticeResolved(); return }")
  const markCall = mergeSrc.indexOf('store.markMergeDay(last.to)')
  if (!(teachReturn >= 0 && teachReturn < markCall)) throw new Error('教学关不应算出摊')
  const menuSrc = fs.readFileSync(require.resolve('../js/scenes/menu.js'), 'utf8')
  const seg = menuSrc.slice(menuSrc.indexOf('renderCalendar('), menuSrc.indexOf('down(x, y)'))
  if (seg.indexOf('weekNames') >= 0 || seg.indexOf("'周'") >= 0)
    throw new Error('日历仍在显示周几')
  if (seg.indexOf("(d.getMonth() + 1) + '/' + d.getDate()") < 0)
    throw new Error('日历没显示日期')
  if (seg.indexOf("'L' + rec.best") < 0) throw new Error('日历没显示当天最高等级')
  const menu = require('../js/scenes/menu.js')
  menu.enter({})
  menu.render(ctx)
  if (!menu.L.cards || menu.L.cards.length !== 2) throw new Error('首页卡片布局异常')
})

// ===== 金币广告：顶部＋看广告领金币（每局 2 次） =====
guard('本轮㉖：金币旁＋按钮 → 看广告 +50 金币，每局最多 2 次', function () {
  scene.resetRun()
  scene.guideIdx = -1; scene.modal = null; scene.adSim = null
  scene.ox = 0; scene.oy = 0; scene.s = 1
  const ca = scene.L.coinAddR
  if (!ca || ca.x < 300 || ca.x + ca.w > 363) throw new Error('金币＋命中区应贴 HUD 右端')
  if (scene.COIN_AD_REWARD !== 50) throw new Error('金币广告应给 50 金币')
  const before = store.state.mergeCoins
  for (let i = 1; i <= 2; i++) {
    scene.up(ca.cx, ca.cy)
    if (!scene.modal || scene.modal.m.title !== '金币不够啦') throw new Error('第' + i + '次点＋未弹金币广告窗')
    if (scene.modal.m.confirmLabel.indexOf('50') < 0) throw new Error('确认按钮未写 +50 金币')
    scene.handleModalTouch(scene.modal.L.confirm.x + 5, scene.modal.L.confirm.y + 5)
    advance(4) // 无广告 ID：3 秒模拟倒计时走完
    if (store.state.mergeCoins !== before + 50 * i)
      throw new Error('第' + i + '次应 +50，实际 ' + store.state.mergeCoins)
    if (scene.adUsed.coin !== i) throw new Error('第' + i + '次 adUsed.coin 应=' + i)
  }
  scene.up(ca.cx, ca.cy)
  if (scene.modal) throw new Error('第三次应被每局 2 次上限拦住')
  if (store.state.mergeCoins !== before + 100) throw new Error('被拦不应加金币')
  scene.render(ctx)
  store.state.mergeCoins = before
})
guard('本轮㉖：买肠钱不够 → 弹同款金币广告窗（不直接扣款）', function () {
  scene.resetRun()
  scene.guideIdx = -1; scene.modal = null; scene.adSim = null
  const before = store.state.mergeCoins
  store.state.mergeCoins = 0
  scene.buyDrop(2)
  if (!scene.modal || scene.modal.m.title !== '金币不够啦') throw new Error('钱不够应弹金币广告窗')
  if (scene.modal.m.confirmLabel.indexOf('50') < 0) throw new Error('弹窗确认应写 +50')
  if (store.state.mergeCoins !== 0) throw new Error('钱不够不应扣款')
  scene.modal = null
  store.state.mergeCoins = before
  scene.render(ctx)
})
guard('本轮㉖：格子小红框留光晕；引导大框去光晕只留红实线', function () {
  const fs = require('fs')
  const src = fs.readFileSync(require.resolve('../js/scenes/merge.js'), 'utf8')
  if (src.indexOf("GUIDE_RED_GLOW, 3)") < 0) throw new Error('目标格小框的光晕不应删除')
  if (src.indexOf("GUIDE_RED, 2)") < 0) throw new Error('目标格细红实线未保留（2px）')
  const uiSrc = fs.readFileSync(require.resolve('../js/ui.js'), 'utf8')
  if (uiSrc.indexOf('rgba(224,69,47,0.28)') >= 0) throw new Error('drawGuide 大框的外层光晕未删')
  if (uiSrc.indexOf("o.rect.w + pulse * 2, o.rect.h + pulse * 2, 16, '#e0452f', 4)") < 0)
    throw new Error('drawGuide 大框的红实线未保留')
  scene.hint = { row: 2, col: 3, t: 5, text: '放这里！做出横着排（1/3）' }
  scene.render(ctx)
  scene.hint = null
})
guard('实操竖着排：小气泡标记 below，落点在目标格下方不压上方预置肠', function () {
  const vertical = scene.PRACTICE_SHAPES.filter(function (s) { return s.name === '竖着排' })[0]
  if (!vertical.bubbleBelow) throw new Error('竖着排应标记 bubbleBelow=true')
  const horizontal = scene.PRACTICE_SHAPES.filter(function (s) { return s.name === '横着排' })[0]
  if (horizontal.bubbleBelow) throw new Error('横着排不应标记 below')
  // 几何核对：竖排目标 row3，预置在 row1/2；气泡放下方（目标格底+16）应落在所有预置格之下
  scene.resetRun(); scene.guideIdx = 1; scene.practice = { shape: 1, done: [false, false, false] }
  scene.setupPracticeShape()
  if (!scene.hint.below) throw new Error('setupPracticeShape 未把 below 传给 hint')
  const target = scene.L.cells[vertical.target[0]][vertical.target[1]]
  const bubbleTop = target.y + target.h + 16
  for (let i = 0; i < vertical.cells.length; i++) {
    const pre = scene.L.cells[vertical.cells[i][0]][vertical.cells[i][1]]
    if (pre.y + pre.h >= bubbleTop) throw new Error('气泡仍压住预置格 row' + vertical.cells[i][0])
  }
  scene.render(ctx)
  scene.guideIdx = -1; scene.practice = null; scene.hint = null
})

guard('交换：进入选择态→空格拒绝→同格取消→两粒互换→撤回还原', function () {
  scene.resetRun(); scene.guideIdx = -1; scene.modal = null; scene.anim = null
  scene.adSim = null; scene.hint = null; scene.graduate = false
  scene.shuffleT = 0; scene.stealAnim = null
  scene.hintLeft = 2; scene.undoLeft = 2
  scene.grid[1][1] = 1
  scene.grid[3][3] = 2
  const snapBefore = scene.snapshots.length
  // 点底部第4格进入交换态
  const b = scene.L.funcs[3]
  scene.up(b.x + b.w / 2, b.y + b.h / 2)
  if (!scene.swapMode) throw new Error('点「交换」应进入选择态')
  // 空格：拒绝选择（第一粒仍为空）且不扣次数
  tapCell(0, 0)
  if (scene.swapFirst !== null) throw new Error('空格不应被选为第一粒')
  const leftBeforeSpace = scene.swapLeft
  tapCell(1, 1)
  if (!scene.swapFirst || scene.swapFirst.row !== 1 || scene.swapFirst.col !== 1)
    throw new Error('第一粒应记在 (1,1)')
  // 空格作为第二粒：拒绝且不扣次数
  tapCell(0, 0)
  if (scene.swapLeft !== leftBeforeSpace) throw new Error('空格式不应扣交换次数')
  if (!scene.swapMode || !scene.swapFirst) throw new Error('空格式不应结束选择态')
  // 同格取消（退出选择态）
  tapCell(1, 1)
  if (scene.swapMode || scene.swapFirst) throw new Error('点同一格应取消交换')
  if (scene.swapLeft !== leftBeforeSpace) throw new Error('取消不应扣次数')
  // 完整走一次交换
  scene.up(b.x + b.w / 2, b.y + b.h / 2)
  tapCell(1, 1)
  tapCell(3, 3)
  if (scene.swapLeft !== leftBeforeSpace - 1) throw new Error('交换一次应扣1次')
  if (scene.grid[1][1] !== 2 || scene.grid[3][3] !== 1)
    throw new Error('两粒应已互换：' + scene.grid[1][1] + '/' + scene.grid[3][3])
  if (scene.swapMode || scene.swapFirst) throw new Error('交换后应退出选择态')
  if (scene.snapshots.length !== snapBefore + 1) throw new Error('交换前应压一张撤回快照')
  // 撤回可还原
  scene.doUndo()
  if (scene.grid[1][1] !== 1 || scene.grid[3][3] !== 2)
    throw new Error('撤回应还原换位前的棋盘')
  scene.hint = null
  scene.render(ctx)
})
guard('交换护栏：只换已有肠、交换前压快照、自动触发合成', function () {
  const fs = require('fs')
  const src = fs.readFileSync(require.resolve('../js/scenes/merge.js'), 'utf8')
  const seg = src.slice(src.indexOf('pickSwapCell(row, col)'), src.indexOf('askBack()'))
  if (seg.indexOf('logic.EMPTY') < 0) throw new Error('缺少空格判定')
  if (seg.indexOf('this.pushSnapshot()') < 0) throw new Error('交换前应压快照供撤回')
  if (seg.indexOf('logic.resolve') < 0) throw new Error('交换后未自动触发合成')
  if (src.indexOf("if (this.swapMode) this.pickSwapCell(r, c)") < 0)
    throw new Error('棋盘点格未接入交换选择态')
  if (src.indexOf('const SWAP_EMPTY_TIP') < 0) throw new Error('空格应给出明确提示')
})
guard('交换广告补次：免费2次用尽后看2次广告各+1，第三次被拦', function () {
  scene.resetRun(); scene.guideIdx = -1; scene.modal = null; scene.adSim = null
  if (scene.swapLeft !== 2) throw new Error('交换初始应为2次')
  scene.swapLeft = 0
  for (let i = 1; i <= 2; i++) {
    scene.openAdModal('swap')
    if (!scene.modal || !scene.modal.L.confirm) throw new Error('第' + i + '次广告弹窗缺失')
    scene.handleModalTouch(scene.modal.L.confirm.x + 5, scene.modal.L.confirm.y + 5)
    advance(SIM_SECONDS() + 0.3)
    if (scene.swapLeft !== i) throw new Error('第' + i + '次广告后次数应=' + i + '，实际=' + scene.swapLeft)
    if (scene.adUsed.swap !== i) throw new Error('第' + i + '次广告后 adUsed.swap 应=' + i)
  }
  scene.openAdModal('swap')
  if (scene.modal) throw new Error('第三次广告应被上限拦住')
  scene.render(ctx)
})
guard('合成动画节奏放慢：准备帧0.18s / 每步0.32s', function () {
  const fs = require('fs')
  const src = fs.readFileSync(require.resolve('../js/scenes/merge.js'), 'utf8')
  if (src.indexOf('const ANIM_PREPARE_SEC = 0.18') < 0) throw new Error('准备帧时长未放慢')
  if (src.indexOf('const ANIM_STEP_SEC = 0.32') < 0) throw new Error('逐级动画时长未放慢')
  if (src.indexOf('fr.prepare ? ANIM_PREPARE_SEC : ANIM_STEP_SEC') < 0)
    throw new Error('update 未使用新动画节奏')
  if (src.indexOf('curFr && curFr.prepare ? ANIM_PREPARE_SEC : ANIM_STEP_SEC') < 0)
    throw new Error('renderBoard 弹跳节奏未同步')
})

guard('出摊局数：中途退出也记一局，结算与退出不重复', function () {
  const before = store.state.mergeRuns || 0
  scene.resetRun(); scene.guideIdx = -1; scene.modal = null
  scene.leave() // 进局后直接退出
  if (store.state.mergeRuns !== before + 1) throw new Error('中途退出应记一局')
  scene.leave() // 重复 leave 不应重复记
  if (store.state.mergeRuns !== before + 1) throw new Error('同一局重复 leave 不应再记')
  scene.showRunResult() // 结算也不应再记
  if (store.state.mergeRuns !== before + 1) throw new Error('已退出记过，结算不应重复记')
  scene.resetRun() // 再来一局 → 新局可再记
  scene.leave()
  if (store.state.mergeRuns !== before + 2) throw new Error('新的一局退出应再记一局')
  scene.modal = null
})

guard('交换成功自动触发合成并走结算（无落点提示）', function () {
  scene.resetRun(); scene.guideIdx = -1; scene.modal = null; scene.anim = null
  scene.adSim = null; scene.hint = null; scene.graduate = false
  scene.shuffleT = 0; scene.stealAnim = null
  // 布局：(2,1)=L1 (2,3)=L1 (2,2)=L2；把 (0,0) 的 L1 换到 (2,2) 位置不成立，
  // 改为 (2,2)=L1、(3,2)=L1，交换 (2,2)<->(2,1) 让 L1 三连成 L2
  scene.grid[2][1] = 1; scene.grid[2][2] = 2; scene.grid[2][3] = 1
  scene.grid[1][2] = 2; scene.grid[0][0] = 1
  // 交换 (0,0) L1 与 (2,2) L2 → (2,2)=L1 与左右两粒 L1 三连 → 自动合成为 L2
  scene.doSkill('swap')
  tapCell(0, 0)
  tapCell(2, 2)
  if (!scene.anim || !scene.animSteps.length) throw new Error('交换后应自动触发合成动画')
  if (scene.hint) throw new Error('交换后不应再弹落点提示')
  advance(2)
  if (scene.grid[2][2] !== 2) throw new Error('自动合成应得到 L2，实际 ' + scene.grid[2][2])
  if (scene.mergeCount < 1) throw new Error('自动合成应计入合成统计')
  scene.modal = null
})

guard('打乱后自动合成：全盘三连被消解且走结算，打乱不可撤回', function () {
  scene.resetRun(); scene.guideIdx = -1; scene.modal = null; scene.anim = null
  scene.adSim = null; scene.hint = null; scene.graduate = false
  scene.shuffleT = 0; scene.stealAnim = null
  // 直接给定带两处三连的盘面，锁定 shuffleGrid 输出以消除随机性
  const forced = L.createGrid()
  forced[0][0] = 1; forced[0][1] = 1; forced[0][2] = 1
  forced[3][5] = 2; forced[4][5] = 2; forced[5][5] = 2
  const origShuffle = L.shuffleGrid
  L.shuffleGrid = function () { return forced }
  try {
    const coinsBefore = store.state.mergeCoins
    const cntBefore = scene.mergeCount
    // 先制造一个快照，验证打乱会清空它（打乱不可撤回）
    scene.pushSnapshot()
    if (!scene.snapshots.length) throw new Error('前置：应有快照')
    // 记录打乱前布局：漩涡前半段应据此从旧位置收拢，而非一上来跳到新布局
    const oldLayout = JSON.stringify(scene.grid)
    scene.doSkill('shuffle')
    if (!scene.shuffleFrom) throw new Error('打乱应保存打乱前布局 shuffleFrom')
    if (JSON.stringify(scene.shuffleFrom) !== oldLayout)
      throw new Error('shuffleFrom 应为打乱前的旧布局')
    if (JSON.stringify(scene.shuffleFrom) === JSON.stringify(scene.grid))
      throw new Error('旧布局与新布局不应相同（forced 局面）')
    if (scene.snapshots.length !== 0) throw new Error('打乱必须清空快照栈，不允许撤回')
    if (!scene.anim || !scene.animSteps.length) throw new Error('打乱后应自动触发合成动画')
    // 漩涡特效：打乱后 shuffleT>0（漩涡时长），合成动画带 delay 等漩涡先播
    if (!(scene.shuffleT > 0)) throw new Error('打乱后应播放漩涡特效（shuffleT>0）')
    if (!(scene.anim.delay > 0)) throw new Error('有合成时动画应延迟到漩涡结束后')
    const gridBeforeDelay = JSON.stringify(scene.anim.frames[scene.anim.idx].grid)
    advance(0.2) // 漩涡期间：合成帧不推进
    if (scene.anim && scene.anim.idx !== 0) throw new Error('漩涡播放期间不应推进合成帧')
    if (JSON.stringify(scene.anim.frames[scene.anim.idx].grid) !== gridBeforeDelay)
      throw new Error('漩涡期间合成帧不应变化')
    advance(3)
    if (scene.grid[0][0] !== 2 || scene.grid[3][5] !== 3)
      throw new Error('打乱自动合成应得 L2/L3，实际 ' + scene.grid[0][0] + '/' + scene.grid[3][5])
    if (scene.mergeCount !== cntBefore + 2) throw new Error('两处合成都应计入统计')
    if (store.state.mergeCoins <= coinsBefore) throw new Error('打乱自动合成应结算金币')
    if (scene.hint) throw new Error('打乱后不应弹落点提示')
  } finally {
    L.shuffleGrid = origShuffle
  }
})

guard('顾客加权抢肠：高级肠被盯上的概率显著高于低级肠', function () {
  scene.resetRun(); scene.guideIdx = -1
  // 盘面：1 粒 L1 + 1 粒 L6。均匀随机各 50%，加权应≈15:1 偏向 L6。
  const sample = function () {
    scene.grid = L.createGrid()
    scene.grid[0][0] = 1; scene.grid[6][6] = 6
    scene.triggerCustomer()
    return scene.customer.level
  }
  let hi = 0
  const N = 600
  for (let i = 0; i < N; i++) if (sample() === 6) hi++
  const ratio = hi / N
  if (ratio < 0.8) throw new Error('高级肠被盯概率应显著偏高，实际 ' + ratio.toFixed(3))
  // 单等级盘面仍必中该等级
  scene.grid = L.createGrid(); scene.grid[2][2] = 4
  scene.triggerCustomer()
  if (scene.customer.level !== 4) throw new Error('单等级盘面应必中该等级')
})

guard('打乱漩涡：收拢到中心再散回 + 全局提示框已移除（源码断言）', function () {
  const src = require('fs').readFileSync(require.resolve('../js/scenes/merge.js'), 'utf8')
  const gameSrc = require('fs').readFileSync(require.resolve('../game.js'), 'utf8')
  // 漩涡时长（0.7s 让收拢/散开两段都看得清）
  if (src.indexOf('const SHUFFLE_DUR = 0.7') < 0) throw new Error('缺漩涡时长常量')
  if (src.indexOf('delay: SHUFFLE_DUR') < 0) throw new Error('合成动画应延迟到漩涡结束')
  if (src.indexOf('this.shuffleT = SHUFFLE_DUR') < 0) throw new Error('打乱应启动漩涡计时')
  // 两段运动：前半收拢到棋盘中心、后半散回新格；自转 2 圈归零
  const startIdx = src.indexOf('打乱漩涡特效：棋盘底板')
  const block = src.slice(startIdx, src.indexOf('// 交换选择态', startIdx))
  if (block.indexOf('gathering') < 0 || block.indexOf('收拢到棋盘中心') < 0 || block.indexOf('切到【打乱后新布局】') < 0)
    throw new Error('漩涡应有「前半收拢到中心 / 后半散开到新格」两段')
  if (block.indexOf('ctx.rotate(ang)') < 0 || block.indexOf('ctx.translate(gx, gy)') < 0)
    throw new Error('元素应有位移+自转变换')
  if (block.indexOf('TWO_PI * (1 + e)') < 0) throw new Error('自转应累计 2 圈末态归零')
  // 顺序修复：收拢阶段必须用打乱前布局 shuffleFrom（不能一上来就显示新位置）
  if (block.indexOf('gathering && this.shuffleFrom') < 0)
    throw new Error('收拢阶段应用打乱前旧布局 shuffleFrom，避免先跳到新位置')
  // doShuffle 必须在改 this.grid 之前保存旧布局快照
  const dseg = src.slice(src.indexOf('doShuffle() {'), src.indexOf('doUndo() {'))
  const saveIdx = dseg.indexOf('this.shuffleFrom = logic.cloneGrid(this.grid)')
  const setIdx = dseg.indexOf('this.grid = s')
  if (!(saveIdx >= 0 && saveIdx < setIdx))
    throw new Error('doShuffle 应先保存旧布局 shuffleFrom，再写入新布局')
  // 只旋转元素：棋盘底板绘制在变换之前（框架保持静止），且格子底/描边不在旋转块内
  const boardIdx = src.indexOf('ui.fillRR(ctx, L.board.x')
  const swirlBlockIdx = src.indexOf('打乱漩涡特效：棋盘底板')
  if (!(boardIdx >= 0 && boardIdx < swirlBlockIdx)) throw new Error('棋盘底板应先绘制，框架不旋转')
  // 黑色提示框：全局 showText 不再产生 toast，也不再绘制
  if (!/showText\(text\)\s*\{\s*\}/.test(gameSrc)) throw new Error('showText 应已置空，不再弹提示框')
  if (gameSrc.indexOf('rgba(0,0,0,0.75)') >= 0 || gameSrc.indexOf('G.toast.life') >= 0)
    throw new Error('黑色提示框绘制应已删除')
})

guard('无可撤回步骤：栈空时按钮上方飘字提示、不扣次数', function () {
  // 用干净的 scene 快照：清空撤回栈，记录次数与飘字
  scene.snapshots = []
  scene.floats = []
  const leftBefore = scene.undoLeft
  scene.doUndo()
  if (scene.undoLeft !== leftBefore) throw new Error('无可撤回时不应扣撤回次数')
  const tip = scene.floats.filter(function (f) { return f.text.indexOf('无可撤回步骤') >= 0 })
  if (!tip.length) throw new Error('无可撤回时应显示「无可撤回步骤」飘字')
  // 提示位置应在撤回按钮上方（按钮 y=606 附近），不落在棋盘内
  const btn = scene.L.funcs[2]
  if (!(tip[0].y < btn.y && tip[0].x > 0)) throw new Error('提示应位于撤回按钮上方，不挡棋盘')
  // 源码断言：栈空分支改用 addFloat 而非已删除的全局 showText
  const src = require('fs').readFileSync(require.resolve('../js/scenes/merge.js'), 'utf8')
  const seg = src.slice(src.indexOf('doUndo() {'), src.indexOf('askBack()'))
  const emptyBranch = seg.slice(0, seg.indexOf('this.snapshots.pop()')) // 仅栈空分支
  if (emptyBranch.indexOf("'无可撤回步骤'") < 0 || emptyBranch.indexOf('addFloat') < 0)
    throw new Error('栈空提示应走局部飘字 addFloat')
  if (emptyBranch.indexOf('showText') >= 0) throw new Error('栈空提示不应依赖已删除的全局 showText')
})

guard('等级卡右下角数字角标：改成+同款探出式圆徽章、颜色沿用', function () {
  // 运行时：每个 slot 都有 qtyR 锚点，位于右下角顶点内缩3px，半径9 → 探出格右/下各6px
  const slots = scene.L.slots
  if (!slots || slots.length !== 7) throw new Error('前置：应有7个等级卡槽位')
  for (let i = 0; i < slots.length; i++) {
    const q = slots[i].qtyR, r = slots[i]
    if (!q) throw new Error('第' + (i + 1) + '卡缺右下角数字角标锚点 qtyR')
    const overRight = (q.cx + q.r) - (r.x + r.w)
    const overBottom = (q.cy + q.r) - (r.y + r.h)
    if (!(overRight > 0 && overBottom > 0)) throw new Error('角标应探出格子右下角外')
    if (!(q.cx - q.r < r.x + r.w && q.cy - q.r < r.y + r.h))
      throw new Error('角标应一半压在格内')
    if (Math.abs(q.cx - (r.x + r.w - 3)) > 0.01 || Math.abs(q.cy - (r.y + r.h - 3)) > 0.01)
      throw new Error('角标锚点应为右下角顶点内缩3px')
  }
  // 源码断言：圆形徽章 + 颜色沿用原数字角标配色 + 绘制在 restore 之后（不被半透明稀释）
  const src = require('fs').readFileSync(require.resolve('../js/scenes/merge.js'), 'utf8')
  const seg = src.slice(src.indexOf('renderDropBar(ctx) {'), src.indexOf('renderBoard(ctx) {'))
  if (seg.indexOf('ui.fillRR(ctx, q.x, q.y, q.w, q.h, q.r,') < 0)
    throw new Error('数字角标应画成圆形徽章')
  if (seg.indexOf("lv === 7 ? '#c9973a' : (this.dropCounts[lv] === 0 ? '#a89a8a' : '#d2703a')") < 0)
    throw new Error('应沿用原数字角标配色（金/灰/棕橙）')
  const restoreIdx = seg.indexOf('ctx.restore()')
  const qtyIdx = seg.indexOf('ui.fillRR(ctx, q.x, q.y')
  if (!(restoreIdx >= 0 && restoreIdx < qtyIdx))
    throw new Error('角标应在 restore 之后绘制，探出部分不被半透明稀释')
})

guard('选材料行底板加高：卡片垂直居中、右下角角标不探出底板', function () {
  const Lay = scene.L
  const dp = Lay.dropPanel
  const s = Lay.slots[0]
  if (!dp || dp.h < 70) throw new Error('底板应加高到至少 70')
  const topGap = s.y - dp.y
  const bottomGap = (dp.y + dp.h) - (s.y + s.h)
  if (Math.abs(topGap - bottomGap) > 0.5) throw new Error('卡片应在底板内垂直居中（上下留白相等），实测 ' + topGap + '/' + bottomGap)
  const q = s.qtyR
  if (q.cy + q.r > dp.y + dp.h + 0.5) throw new Error('右下角角标不应探出底板下沿')
  if (q.cy + q.r <= s.y + s.h) throw new Error('角标仍应探出等级卡本身（保持+同款样式）')
})

guard('整体布局：HUD 以下各模块垂直间距统一为 6px', function () {
  scene.buildLayout()
  const L = scene.L
  const gap = L.gap
  if (gap !== 6) throw new Error('应定义统一 GAP=6，实际 ' + gap)
  const hudBottom = 76 + 36 // renderHud 里写死的 HUD 条
  const rowTop = Math.min(L.timeBar.y, L.pauseBtn.y)
  const rowBottom = Math.max(L.timeBar.y + L.timeBar.h, L.pauseBtn.y + L.pauseBtn.h)
  const pairs = [
    ['HUD→选材料行', L.dropPanel.y - hudBottom],
    ['选材料行→棋盘', L.board.y - (L.dropPanel.y + L.dropPanel.h)],
    ['棋盘→顾客栏', L.customerBar.y - (L.board.y + L.board.h)],
    ['顾客栏→时间条行', rowTop - (L.customerBar.y + L.customerBar.h)],
    ['时间条行→功能键', L.funcs[0].y - rowBottom]
  ]
  for (const [name, g] of pairs) {
    if (Math.abs(g - gap) > 0.01) throw new Error(name + ' 间距应为' + gap + '，实际 ' + g)
  }
  // 卡片在底板内垂直居中
  const s = L.slots[0]
  const topGap = s.y - L.dropPanel.y
  const botGap = (L.dropPanel.y + L.dropPanel.h) - (s.y + s.h)
  if (Math.abs(topGap - botGap) > 0.5) throw new Error('卡片应在底板内垂直居中，实测 ' + topGap + '/' + botGap)
  // 底部安全区
  if (L.funcs[0].y + L.funcs[0].h > 667 - 6) throw new Error('底部安全区不足6px')
})

console.log('\n结果: errors=' + errors.length)
if (errors.length) { errors.forEach(function (e) { console.log('\n' + e) }); process.exit(1) }
console.log('全部冒烟通过')
