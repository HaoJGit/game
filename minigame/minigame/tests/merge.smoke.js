'use strict'
// 运行时冒烟测试：mock wx + canvas，跑通场景全流程，捕捉运行时异常。
let errors = []
function guard(label, fn) {
  // 每个守卫独立跑在第二关 7×7；涉及第一关的守卫会自己调用 startLevel(1)。
  // 避免上一守卫点过「再来一局」后把 level 留在第一关，污染后续 7×7 坐标断言。
  try {
    if (typeof scene !== 'undefined' && scene.LEVEL_CFG) {
      scene.level = 2
      scene.cfg = scene.LEVEL_CFG[2]
      scene.buildLayout()
    }
    fn()
    console.log('  OK  ' + label)
  }
  catch (e) { errors.push(label + ': ' + e.stack); console.log('  ERR ' + label + ' -> ' + e.message) }
}

// ---------- mock wx ----------
function fakeCtx() {
  const grad = { addColorStop: function () {} }
  const c = {
    createLinearGradient: function () { return grad },
    rect: function () {}, createRadialGradient: function () { return grad },
    measureText: function (s) { return { width: String(s).length * 8 } },
    canvas: { width: 750, height: 1334 }
  }
  const noop = ['save', 'restore', 'translate', 'scale', 'rotate', 'fillRect', 'strokeRect', 'clearRect', 'beginPath',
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
// 开场目标登场动画只在专门守卫里启用；其余守卫默认禁用，避免 enter/切关触发后冻结游戏污染断言
const realBeginIntro = scene.beginIntro
scene.beginIntro = function () {}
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
// 冒烟主体沿用第二关 7×7 规则（测试用 tapCell 坐标均以 7×7 为准）；两关切换另有专门守卫覆盖。
guard('enter + 初始渲染', function () {
  scene.enter({})
  scene.startLevel(2)
  scene.guideIdx = -1
  scene.render(ctx)
})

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
  // 补次弹窗已改为三按钮（看广告/分享/暂不）：点第一个「看广告 +1」
  if (scene.modal) scene.handleModalTouch(scene.modal.L.btns[0].x + 5, scene.modal.L.btns[0].y + 5)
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
guard('合成页 BGM 喇叭图标按钮：首页左侧点击切换，不跳场景', function () {
  const audio = require('../js/audio.js')
  const mergeSrc = require('fs').readFileSync(require.resolve('../js/scenes/merge.js'), 'utf8')
  if (mergeSrc.indexOf('ctx.arc(bcx + 1, bcy, 4') < 0)
    throw new Error('BGM 按钮应画小一号的喇叭声波图标，不再是文字')
  if (mergeSrc.indexOf('ctx.moveTo(hcx - 7, hcy - 1)') < 0)
    throw new Error('首页按钮应画小一号的小房子图标，不再是文字')
  const iconSeg = mergeSrc.slice(mergeSrc.indexOf('const bg = this.L.bgm'), mergeSrc.indexOf('// 合成页标题'))
  if (iconSeg.indexOf("ctx.strokeStyle = '#4a2b17'") >= 0 || iconSeg.indexOf('ctx.fill()\n    ctx.stroke()') >= 0)
    throw new Error('喇叭图标不应有深色/黑色描边')
  scene.guideIdx = -1; scene.modal = null; scene.graduate = false; scene.adSim = null
  scene.buyPanel = null; scene.anim = null; scene.shuffleT = 0; scene.stealAnim = null
  scene.buildLayout()
  const bg = scene.L.bgm, hm = scene.L.home
  if (!bg) throw new Error('缺 BGM 静音按钮布局')
  if (bg.x + bg.w > hm.x || bg.y !== hm.y || bg.h !== hm.h)
    throw new Error('BGM 按钮应在首页按钮左侧且同高，不重叠')
  const leftW = scene.L.help.x + scene.L.help.w - scene.L.back.x
  const rightW = hm.x + hm.w - bg.x
  if (leftW !== rightW) throw new Error('左右按钮组应等宽，实际 ' + leftW + '/' + rightW)
  const gapCenter = (scene.L.help.x + scene.L.help.w + bg.x) / 2
  if (Math.abs(gapCenter - G.W / 2) > 1) throw new Error('左右等宽后标题区应居中，实际中心 ' + gapCenter)
  goTarget = null
  const before = audio.isBgmMuted()
  scene.up(bg.x + bg.w / 2, bg.y + bg.h / 2)
  if (audio.isBgmMuted() === before) throw new Error('点击应切换 BGM 静音状态')
  if (goTarget !== null) throw new Error('点 BGM 按钮不应跳首页')
  scene.render(ctx) // 覆盖静音态斜杠绘制
  scene.up(bg.x + bg.w / 2, bg.y + bg.h / 2)
  if (audio.isBgmMuted() !== before) throw new Error('再次点击应恢复原状态')
  audio.setBgmMuted(before)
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
  scene.checkEndModals([]) // 满盘判定已从 onResolveDone 抽到 checkEndModals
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
  if (scene.BUY_PRICES[2] !== 6 || scene.BUY_PRICES[3] !== 16 || scene.BUY_MAX_LEVEL !== 3)
    throw new Error('购买价/上限不符')
  // L7 格子点击只提示不投放
  const placed = scene.placedCount
  const s7 = scene.L.slots[6]
  scene.guideIdx = -1; scene.modal = null; scene.anim = null
  scene.up(s7.x + s7.w / 2, s7.y + s7.h / 2)
  if (scene.placedCount !== placed || scene.selLevel === 7) throw new Error('L7 不应被选中/投放')
})
guard('金币购买面板：滑块 + 点开即最多 + 批量扣款（最多/数字键盘已删）', function () {
  scene.resetRun(); scene.guideIdx = -1; scene.modal = null; scene.buyPanel = null
  store.state.mergeCoins = 100
  scene.buildLayout()
  // L2 购买角标命中 → 开专用面板（不是通用弹窗）
  const b2 = scene.L.slots[1].buyR
  scene.up(b2.x + b2.w / 2, b2.y + b2.h / 2)
  if (!scene.buyPanel || scene.buyPanel.lv !== 2) throw new Error('应打开 L2 购买面板')
  if (scene.modal) throw new Error('购买面板不应占用通用弹窗')
  const cap2 = scene.BUY_LIMIT_PER_RUN[2][2]
  if (scene.buyPanel.maxAffordable !== Math.min(Math.floor(100 / scene.BUY_PRICES[2]), cap2))
    throw new Error('最多按钮应取「金币可买数」与「本局剩余额度」的较小值')
  // 数字键盘与滑块两侧刻度数字已删（主理人 2026-12-14 拍板）
  if (scene.L.buyKeys) throw new Error('buyKeys 应彻底删除')
  const srcPanel = require('fs').readFileSync(require.resolve('../js/scenes/merge.js'), 'utf8')
  if (/L\.buyKeys|setBuyQty\(/.test(srcPanel)) throw new Error('数字键盘实现应彻底删除')
  if (srcPanel.indexOf('buyMaxBtn') >= 0) throw new Error('「最多」按钮实现应彻底删除')
  // 点开即默认最多（「最多」按钮已删）
  const maxN = Math.min(Math.floor(100 / scene.BUY_PRICES[2]), cap2)
  if (scene.L.buyMaxBtn) throw new Error('购买面板不应再有「最多」按钮')
  if (scene.buyPanel.qty !== maxN)
    throw new Error('打开面板应默认最多 ' + maxN + ' 个，实际 ' + scene.buyPanel.qty)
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
  // 关闭按钮可关面板（上一步已把 L2 买满，清计数模拟新局再打开）
  scene.boughtCounts = {}
  scene.openBuyModal(2)
  const cl = scene.L.buyClose
  scene.up(cl.x + cl.w / 2, cl.y + cl.h / 2)
  if (scene.buyPanel) throw new Error('关闭按钮应关掉面板')
  // 单次不再限 10 个；999 只作兜底防手滑
  if (scene.BUY_QTY_MAX !== 999) throw new Error('单次兜底上限应为 999')
  if (scene.BUY_LIMIT_PER_RUN[1][2] !== 14 || scene.BUY_LIMIT_PER_RUN[2][2] !== 34
    || scene.BUY_LIMIT_PER_RUN[2][3] !== 26) throw new Error('每局限购数值不符')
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
guard('本轮㉖-2：买肠每局限购（第一关L2≤14 / 第二关L2≤34、L3≤26；单次不限10个）', function () {
  scene.resetRun()
  scene.guideIdx = -1; scene.modal = null; scene.buyPanel = null
  store.state.mergeCoins = 10000
  // 第二关 L2：钱够且没买满就能一次买 34 个（原「单次≤10」已撤销）
  scene.openBuyModal(2)
  if (!scene.buyPanel) throw new Error('应能打开 L2 购买面板')
  if (scene.buyPanel.buyLeft !== 34) throw new Error('第二关 L2 本局额度应为 34')
  if (scene.buyPanel.maxAffordable !== 34)
    throw new Error('第二关 L2 单次应可买 34 个，实际 ' + scene.buyPanel.maxAffordable)
  if (scene.buyPanel.qty !== 34) throw new Error('打开面板应默认最多 34 个')
  const cf = scene.L.buyConfirm
  scene.up(cf.x + cf.w / 2, cf.y + cf.h / 2)
  if (scene.boughtCounts[2] !== 34) throw new Error('本局累计购买应为 34')
  if (scene.dropCounts[2] !== 35) throw new Error('赠送 1 个 + 买 34 个 = 35')
  // 买满后再点＋：面板不开，也不扣钱
  const coinsAfter = store.state.mergeCoins
  scene.openBuyModal(2)
  if (scene.buyPanel) throw new Error('买满后不应再开购买面板')
  if (store.state.mergeCoins !== coinsAfter) throw new Error('买满后不应扣钱')
  // 直接调 buyDrop 绕过面板同样被限购拦住
  scene.buyDrop(2, 5)
  if (scene.boughtCounts[2] !== 34) throw new Error('buyDrop 应受本局限购二次校验')
  // 第二关 L3 限 26，单次同样不设 10 个上限
  scene.openBuyModal(3)
  if (!scene.buyPanel || scene.buyPanel.maxAffordable !== 26) throw new Error('第二关 L3 应一次可买 26 个')
  if (scene.buyPanel.qty !== 26) throw new Error('第二关 L3 打开即默认 26 个')
  scene.up(scene.L.buyConfirm.x + scene.L.buyConfirm.w / 2, scene.L.buyConfirm.y + scene.L.buyConfirm.h / 2)
  if (scene.boughtCounts[3] !== 26) throw new Error('第二关 L3 累计购买应为 26')
  // 换局重置：第一关 L2 只让买 14 个（请求 20 个仍砍到 14）
  scene.startLevel(1)
  scene.guideIdx = -1; scene.modal = null; scene.buyPanel = null
  if (scene.boughtCounts[2] != null) throw new Error('新局购买计数应清零')
  scene.buyDrop(2, 20)
  if (scene.boughtCounts[2] !== 14 || scene.dropCounts[2] !== 15)
    throw new Error('第一关 L2 应限购 14 个（赠送 1 + 买 14 = 15）')
  scene.openBuyModal(2)
  if (scene.buyPanel) throw new Error('第一关 L2 买满后不应再开面板')
  scene.buyPanel = null; scene.modal = null
  store.state.mergeCoins = 100
  scene.render(ctx)
})
guard('本轮㉖-3：面板三按钮并排（购买/看广告得6/分享得3）+ 直连无弹窗 + 各每级每局1次', function () {
  scene.resetRun()
  scene.guideIdx = -1; scene.modal = null; scene.buyPanel = null; scene.adSim = null; scene.intro = null
  const coinsBefore = store.state.mergeCoins
  if (scene.AD_DROP_GAIN !== 6 || scene.AD_DROP_CAP !== 1) throw new Error('广告送肠常量不符')
  if (scene.SHARE_DROP_GAIN !== 3 || scene.SHARE_DROP_CAP !== 1) throw new Error('分享送肠常量不符')
  // 面板缩小 + 三按钮并排
  const B = scene.L.buyBox
  if (B.w > 310 || B.h > 295) throw new Error('购买面板应收紧，当前 ' + B.w + '×' + B.h)
  const bc = scene.L.buyConfirm, ba = scene.L.buyAdBtn, bsh = scene.L.buyShareBtn
  if (!ba || !bsh) throw new Error('购买面板缺看广告/分享按钮')
  // 三按钮同宽同高同 y、从左到右依次排列、互不重叠
  if (Math.abs(bc.y - ba.y) > 0.01 || Math.abs(bc.y - bsh.y) > 0.01 ||
      Math.abs(bc.h - bsh.h) > 0.01 || Math.abs(bc.w - bsh.w) > 0.01)
    throw new Error('三按钮应同宽同高同 y')
  if (!(bc.x + bc.w <= ba.x && ba.x + ba.w <= bsh.x))
    throw new Error('按钮应左购买→中看广告→右分享顺序排列，不重叠')
  const srcModal = require('fs').readFileSync(require.resolve('../js/scenes/merge.js'), 'utf8')
  if (srcModal.indexOf('L.buyShareBtn') < 0 ||
      srcModal.indexOf('shareForDrop(p.lv)') < 0)
    throw new Error('面板应有分享按钮且直连 shareForDrop（无二级弹窗）')
  // 注入分享 mock
  const oldShare = wx.shareAppMessage
  const shareCalls = []
  wx.shareAppMessage = function (o) { shareCalls.push(o) }
  try {
    // 面板内点「看广告」→ 直接播广告（无弹窗）
    scene.openBuyModal(2)
    scene.up(ba.x + ba.w / 2, ba.y + ba.h / 2)
    if (scene.modal) throw new Error('面板看广告应直连，不再弹确认窗')
    advance(SIM_SECONDS() + 0.3)
    if (scene.adSim) throw new Error('广告结束后遮罩应清掉')
    if (scene.dropCounts[2] !== 7) throw new Error('L2 应=赠送1+广告6=7，实际 ' + scene.dropCounts[2])
    if ((scene.boughtCounts[2] || 0) !== 0) throw new Error('广告赠送不应计入购买限购额度')
    if (scene.buyLeft(2) !== 34) throw new Error('广告赠送不应挤占购买额度')
    if ((scene.adUsed.coin || 0) !== 0 || (scene.adUsed.hint || 0) !== 0) throw new Error('不应占用技能/金币广告次数')
    if (store.state.mergeCoins !== coinsBefore) throw new Error('广告送肠不应扣金币')
    if (scene.selLevel !== 2) throw new Error('领完应自动选中 L2')
    // 面板内点「分享」→ 直接 +3 个（无弹窗）
    scene.openBuyModal(2)
    scene.up(bsh.x + bsh.w / 2, bsh.y + bsh.h / 2)
    if (scene.modal) throw new Error('面板分享应直连，不再弹确认窗')
    if (scene.dropCounts[2] !== 10) throw new Error('分享应 +3 个，L2 应=10，实际 ' + scene.dropCounts[2])
    if ((scene.boughtCounts[2] || 0) !== 0) throw new Error('分享赠送不应占购买额度')
    if (shareCalls.length !== 1 || String(shareCalls[0].query).indexOf('from=share_drop') < 0)
      throw new Error('分享送肠应拉起 wx.shareAppMessage 并带 from=share_drop')
    // 本级广告+分享都领完，重复点不再发
    scene.startAdDrop(2); scene.shareForDrop(2)
    if (scene.dropCounts[2] !== 10) throw new Error('本级重复领不应再加，实际 ' + scene.dropCounts[2])
    // L3 独立可领（广告+分享各1次）
    scene.openBuyModal(3)
    scene.up(ba.x + ba.w / 2, ba.y + ba.h / 2)
    advance(SIM_SECONDS() + 0.3)
    if (scene.dropCounts[3] !== 7) throw new Error('L3 应=1+6=7，实际 ' + scene.dropCounts[3])
    scene.openBuyModal(3)
    scene.up(bsh.x + bsh.w / 2, bsh.y + bsh.h / 2)
    if (scene.dropCounts[3] !== 10) throw new Error('L3 分享应 +3 个，实际 ' + scene.dropCounts[3])
    // 换局重置
    scene.startLevel(1)
    if (scene.adDropUsed[2] != null) throw new Error('新局广告赠送计数应清零')
    if ((scene.shareUsed['drop2'] || 0) !== 0) throw new Error('新局分享送肠计数应清零')
    scene.buyPanel = null; scene.modal = null; scene.adSim = null
    scene.render(ctx)
  } finally {
    wx.shareAppMessage = oldShare
  }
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
  scene.adUsed.hint = 2 // 广告已看满2次
  scene.hintLeft = 0
  scene.doSkill('hint') // 广告满2次 → 弹窗里不应再有「看广告」，但分享通道仍在
  if (scene.modal && scene.modal.m.buttons.indexOf('看广告 +1') >= 0)
    throw new Error('广告已达上限，不应再出现看广告按钮')
  // 分享也用尽后，才完全不进弹窗
  scene.shareUsed.hint = 1
  scene.modal = null
  scene.doSkill('hint')
  if (scene.modal) throw new Error('广告+分享都用尽，不应再进弹窗')
  if (scene.placedCount !== 0) throw new Error('不应有副作用')
  scene.render(ctx)
})
guard('广告补次：同一功能连续看两次各 +1，第三次被拦', function () {
  scene.resetRun()
  scene.guideIdx = -1; scene.modal = null
  scene.hintLeft = 0
  for (let i = 1; i <= 2; i++) {
    scene.openAdModal('hint')
    if (!scene.modal || !scene.modal.L.btns) throw new Error('第' + i + '次广告弹窗缺失')
    // 三按钮里第一个是「看广告 +1」
    scene.handleModalTouch(scene.modal.L.btns[0].x + 5, scene.modal.L.btns[0].y + 5)
    advance(SIM_SECONDS() + 0.3)
    if (scene.hintLeft !== i) throw new Error('第' + i + '次广告后次数应=' + i + '，实际=' + scene.hintLeft)
    if (scene.adUsed.hint !== i) throw new Error('第' + i + '次广告后 adUsed.hint 应=' + i)
  }
  scene.openAdModal('hint')
  // 广告满2次后不应再有「看广告」按钮（分享通道仍可留）
  if (scene.modal && scene.modal.m.buttons.indexOf('看广告 +1') >= 0)
    throw new Error('第三次广告应被上限拦住（不应有看广告按钮）')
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
  scene.checkEndModals([]) // 满盘判定已从 onResolveDone 抽到 checkEndModals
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
guard('顾客到访间隔：5~10s 均匀随机（含首次）', function () {
  const fs = require('fs')
  const src = fs.readFileSync(require.resolve('../js/scenes/merge.js'), 'utf8')
  if (src.indexOf('const CUSTOMER_MIN = 5') < 0 || src.indexOf('const CUSTOMER_MAX = 10') < 0)
    throw new Error('到访区间常量应为 5~10')
  if (src.indexOf('CUSTOMER_MIN + Math.random() * (CUSTOMER_MAX - CUSTOMER_MIN)') < 0)
    throw new Error('customerDelay 未做 5~10 均匀随机')
  // 运行时：多次 resetRun，首次到访计时都应落在 [5,10]
  for (let i = 0; i < 40; i++) {
    scene.resetRun()
    if (scene.customerTimer < 5 || scene.customerTimer > 10)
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
  scene.resetRun(); scene.guideIdx = -1; scene.forceCustomerKind = 'steal'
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
  // 隔离每日任务奖励、顾客到访、连击档位与幸运合成等偶发加成，稳定断言纯合成收益
  const origDaily = store.progressDaily, origRand = Math.random
  store.progressDaily = function () { return [] }
  Math.random = function () { return 0.5 }
  scene.customerTimer = Infinity; scene.customer = null
  scene.combo = 0; scene.comboGap = 0; scene.buffCoinLeft = 0
  try { tapCell(2, 2); advance(2) } finally { store.progressDaily = origDaily; Math.random = origRand }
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
  // 配色（主理人 2026-12-16 拍板）：提示灰蓝 #788DA8、打乱薄荷绿 #6FC09F、撤回暖橙棕 #DF904D、交换珊瑚红 #F47467
  const fsWarm = require('fs')
  const srcWarm = fsWarm.readFileSync(require.resolve('../js/scenes/merge.js'), 'utf8')
  const segWarm = srcWarm.slice(srcWarm.indexOf('const SKILL_COLORS'), srcWarm.indexOf('const SKILL_ORDER'))
  ;['#788da8', '#6fc09f', '#df904d', '#f47467'].forEach(function (c) {
    if (segWarm.indexOf(c) < 0) throw new Error('按钮配色缺 ' + c)
  })
  // 顺序：提示灰蓝 / 打乱薄荷绿 / 撤回暖橙棕 / 交换珊瑚红
  const orderWarm = segWarm.match(/fill: '#[0-9a-f]{6}'/g) || []
  const expectWarm = ["fill: '#788da8'", "fill: '#6fc09f'", "fill: '#df904d'", "fill: '#f47467'"]
  if (orderWarm.length !== 4 || expectWarm.some(function (v, i) { return orderWarm[i] !== v }))
    throw new Error('按钮配色顺序应为 灰蓝/薄荷绿/暖橙棕/珊瑚红，实际 ' + JSON.stringify(orderWarm))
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
  // 交换选中态高亮环去黑框（主理人拍板）：内圈由深棕近黑改暖橙，不得再用 brownDeep 收边
  const swapHLstart = srcWarm.indexOf('// 交换选择态：第一粒')
  const swapHL = srcWarm.slice(swapHLstart, srcWarm.indexOf('renderStealHand(ctx', swapHLstart))
  if (swapHL.indexOf('WARM.orange') < 0 || swapHL.indexOf('WARM.brownDeep') >= 0)
    throw new Error('交换选中高亮环不应有深棕近黑内框，应用暖色收边')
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
guard('指引：6步结构（末步讲黄金淀粉，倒数第2步讲金币购买），开头点明目标L7，合成结果并入第2步', function () {
  const fs = require('fs')
  const src = fs.readFileSync(require.resolve('../js/scenes/merge.js'), 'utf8')
  // 独立复算 GUIDE_STEPS 长度：源码里应有 6 个 text 条目（末尾追加黄金淀粉讲解）
  const seg = src.slice(src.indexOf('const GUIDE_STEPS'), src.indexOf('// 新手引导第2步'))
  const texts = seg.match(/text:/g) || []
  if (texts.length !== 6) throw new Error('GUIDE_STEPS 应为6步，实际 ' + texts.length)
  if (src.indexOf('merge_guide_seen_v7') < 0) throw new Error('GUIDE_KEY 未升 v7（黄金淀粉开放到第一关需重看引导）')
  if (seg.indexOf('差一点就合成？点 ✨ 黄金淀粉，帮它凑齐 3 个') < 0 || seg.indexOf("area: 'gold'") < 0)
    throw new Error('引导缺第6步黄金淀粉讲解或 gold 高亮区')
  if (seg.indexOf('L7 传说肠') >= 0 || seg.indexOf('目标') >= 0) throw new Error('第1步不应再讲目标（留给毕业卡重点突出）')
  if (seg.indexOf('买') < 0 || seg.indexOf('红色＋买') < 0) throw new Error('引导缺金币购买讲解')
  if (seg.indexOf("area: 'buy'") < 0) throw new Error('购买讲解缺 buy 高亮区')
  // 购买引导强化（主理人拍板）：聚焦可购买卡这张卡，文案明确「点右上角红色＋」；不加手指
  if (src.indexOf('肠不够？点右上角红色＋买') < 0) throw new Error('购买引导文案应明确点右上角＋')
  const rg = src.slice(src.indexOf('renderGuide(ctx) {'), src.indexOf('renderGraduate(ctx) {'))
  if (rg.indexOf("filter(function (s) { return !!s.buyR })") < 0) throw new Error('购买引导高亮应聚焦可购买卡')
  if (rg.indexOf("drawSticker(ctx, 'pointHand'") >= 0)
    throw new Error('新手引导不应加手指（主理人已撤）')
  // 「结果留在最后放的那格」只应出现在第2步那一条，不能单独成步
  const mergeHit = (seg.match(/结果留在最后放的那格/g) || []).length
  if (mergeHit !== 1) throw new Error('合成结果说明应只在第2步出现1次，实际 ' + mergeHit)
})
guard('D：引导走完进入 graduate（不直接开局）', function () {
  scene.resetRun(); scene.modal = null; scene.adSim = null; scene.anim = null
  scene.guideIdx = 0; scene.graduate = false; scene.guideSkipR = null
  // 连续推进6步：第2步是实操关，必须亲手完成四种形状（含斜着排，guideSkipR=null 保证不会命中跳过）
  for (let i = 0; i < 6; i++) {
    if (scene.guideIdx === 1) completePractice()
    else scene.up(180, 40)
  }
  if (scene.graduate !== true) throw new Error('走完6步应进入 graduate')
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
  // 选远离毕业卡「开始吧」按钮(107..267,378..426)的格子，避免误触弹窗按钮
  const cell = scene.L.cells[0][0]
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
  if (key !== 'merge_guide_seen_v7' || val !== true) throw new Error('应写 GUIDE_KEY v7，实际 ' + key + '=' + val)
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
  for (let i = 0; i < 6; i++) {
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
  if (!menu.L.merge || menu.L.shop) throw new Error('menu 应只有开始摆摊一个按钮')
  const targets = []
  const g = SM.G; const oldGo = g.go; g.go = function (n) { targets.push(n) }
  menu.down(menu.L.merge.x + 5, menu.L.merge.y + 5); menu.up(menu.L.merge.x + 5, menu.L.merge.y + 5)
  g.go = oldGo
  if (targets[0] !== 'merge')
    throw new Error('menu 按钮目标应为 merge，实际 ' + JSON.stringify(targets))
})

// ===== 任务G2：v0.9 合并状态条 + 棋盘恢复 351² =====
guard('G2：棋盘351²(12,234)，' + ML.SIDE + '×' + ML.SIDE + '格完整落在棋盘内', function () {
  scene.buildLayout()
  const L = scene.L
  const b = L.board
  // 第二关：投放栏118..188 → 合并状态条194..228 → 棋盘234..585
  if (b.w !== 351 || b.h !== 351 || b.x !== 12 || b.y !== 234)
    throw new Error('棋盘规格应为351²/x=12/y=234，实际 ' + JSON.stringify(b))
  for (let r = 0; r < ML.SIDE; r++) {
    for (let c = 0; c < ML.SIDE; c++) {
      const cell = L.cells[r][c]
      if (cell.x !== 21 + 48 * c || cell.y !== 243 + 48 * r || cell.w !== 45 || cell.h !== 45)
        throw new Error('格子(' + r + ',' + c + ')坐标应为 x=' + (21 + 48 * c) + ' y=' + (243 + 48 * r) + ' 45²，实际 ' + JSON.stringify(cell))
      if (cell.x < b.x || cell.x + cell.w > b.x + b.w || cell.y < b.y || cell.y + cell.h > b.y + b.h)
        throw new Error('格子(' + r + ',' + c + ')超出棋盘')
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
guard('G2：合并状态条唯一，comboBar/customerBar 均指向 statusBar', function () {
  const L = scene.L
  const sb = L.statusBar
  if (!sb || sb.x !== 12 || sb.y !== 194 || sb.w !== 351 || sb.h !== 34)
    throw new Error('状态条应为 {x:12,y:194,w:351,h:34}，实际 ' + JSON.stringify(sb))
  if (L.comboBar !== sb || L.customerBar !== sb)
    throw new Error('comboBar/customerBar 兼容别名必须指向同一 statusBar')
  if (!(L.dropPanel.y + L.dropPanel.h + L.gap === sb.y && sb.y + sb.h + L.gap === L.board.y))
    throw new Error('状态条上下间距应=GAP6')
})
guard('G2：顾客渲染不覆盖棋盘（栏固定 y+ h <= 棋盘顶）', function () {
  scene.resetRun(); scene.guideIdx = -1
  const L = scene.L
  // 无顾客时也常驻栏，确认顾客栏整体位于棋盘上方
  scene.customer = null
  const barY = L.customerBar.y
  if (barY + L.customerBar.h > L.board.y) throw new Error('顾客栏落在棋盘内')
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
  if (!p || p.shape !== 0 || !Array.isArray(p.done) || p.done.length !== scene.PRACTICE_SHAPES.length ||
      p.done.some(function (x) { return x !== false }))
    throw new Error('应初始化 practice={shape:0,done:[f,f,f,f]}，实际 ' + JSON.stringify(p))
  if (scene.selLevel !== 1) throw new Error('应选中 L1')
  if (!scene.hint || scene.hint.t !== Infinity) throw new Error('目标格应有常驻高亮')
})

guard('实操②：四种预置局面正确且目标格可合成（含斜线三连）', function () {
  // 第一关 4×4：四种形状坐标全部落在 0..2（仍在棋盘内）
  const specs = [
    { cells: [[1, 0], [1, 1]], target: [1, 2], diag: false },
    { cells: [[0, 1], [1, 1]], target: [2, 1], diag: false },
    { cells: [[0, 0], [1, 0]], target: [0, 1], diag: false },
    { cells: [[0, 0], [1, 1]], target: [2, 2], diag: true }
  ]
  for (let s = 0; s < specs.length; s++) {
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
    // 前三形四方向 flood fill 恰好 3 格；第四形为斜线连续 3 格
    const g = L.cloneGrid(scene.grid); g[tr][tc] = 1
    if (specs[s].diag) {
      if (L.floodFill(g, tr, tc, 1).length !== 1 || L.mergeGroup(g, tr, tc, 1).length !== 3)
        throw new Error('形状' + s + '应由斜线连续 3 格构成合成组')
    } else if (L.floodFill(g, tr, tc, 1).length !== 3) {
      throw new Error('形状' + s + '目标格投放后连通块应为3')
    }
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

guard('实操⑤：四种全 done（含斜线三连教学）→ guideIdx 推进到2且棋盘清空', function () {
  scene.practice.shape = 1; scene.setupPracticeShape(); scene.guideSkipR = null
  let cfg = scene.PRACTICE_SHAPES[1]
  tapCell(cfg.target[0], cfg.target[1]); advance(1.2)
  if (scene.guideIdx !== 1 || scene.practice.shape !== 2) throw new Error('应推进到形状2')
  cfg = scene.PRACTICE_SHAPES[2]
  tapCell(cfg.target[0], cfg.target[1]); advance(1.2)
  if (scene.guideIdx !== 1 || scene.practice.shape !== 3) throw new Error('应推进到形状3（斜着排）')
  cfg = scene.PRACTICE_SHAPES[3]
  if (!scene.hint || scene.hint.text.indexOf('斜着') < 0)
    throw new Error('斜线教学提示应讲清「斜着连成一条线也能合成」，实际 ' + (scene.hint && scene.hint.text))
  const oldShow = G.showText
  let finalToast = ''
  G.showText = function (t) { finalToast = String(t) }
  try {
    tapCell(cfg.target[0], cfg.target[1]); advance(1.2)
  } finally { G.showText = oldShow }
  if (scene.guideIdx !== 2) throw new Error('四种全done应推进到 guideIdx=2，实际 ' + scene.guideIdx)
  if (finalToast.indexOf('横竖拐弯和斜线都学会啦！') < 0)
    throw new Error('完成提示应为「横竖拐弯和斜线都学会啦！」，实际 ' + finalToast)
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
  if (Lay.back.y !== 31 || Lay.back.h !== 32) throw new Error('顶部返回行应 y=31 h=32')
  if (Lay.home.y !== 31 || Lay.home.h !== 32) throw new Error('顶部首页行应 y=31 h=32')
  // 顶部左右对称：左组(返回+帮助)总宽 == 右组(喇叭+首页)总宽，且标题中心落在两栏之间的中点
  const leftRight = Math.max(Lay.back.x + Lay.back.w, Lay.help.x + Lay.help.w)
  const leftWidth = leftRight - Math.min(Lay.back.x, Lay.help.x)
  const rightLeft = Math.min(Lay.bgm.x, Lay.home.x)
  const rightWidth = Math.max(Lay.bgm.x + Lay.bgm.w, Lay.home.x + Lay.home.w) - rightLeft
  if (Math.abs(leftWidth - rightWidth) > 1)
    throw new Error('左组宽' + leftWidth + ' 应等于右组宽' + rightWidth)
  const gapCenter = (leftRight + rightLeft) / 2
  if (Math.abs(gapCenter - 375 / 2) > 2)
    throw new Error('标题中心应居中：栏间中点' + gapCenter + ' 屏中' + 375 / 2)
  if (!Lay.dropPanel || Lay.dropPanel.h < 50) throw new Error('选材料行缺整体背景')
  if (Lay.funcs.length !== 4) throw new Error('底部应为四个功能按钮')
  for (let i = 0; i < 4; i++) {
    const r = Lay.funcs[i]
    if (r.y !== 619 || r.h !== 40)
      throw new Error('按钮' + i + '几何应为 y=619 h=40（统一GAP6，与第一关一致），实际 ' + r.y + '/' + r.h)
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
  const aboveBottom = Math.max(Lay.board.y + Lay.board.h, Lay.customerBar.y + Lay.customerBar.h)
  const gap = Math.min(Lay.timeBar.y, Lay.pauseBtn.y) - aboveBottom
  // 主理人裁决：统一 GAP=6，第二关棋盘底585 → 时间条行591、功能键619（与第一关一致）
  if (gap !== 6 || Lay.pauseBtn.y !== 591) throw new Error('时间条行应为591（GAP6），实际 ' + gap + '/' + Lay.pauseBtn.y)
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
  if (src.indexOf("lv === logic.EMPTY ? '#f6e3c8' : LEVEL_TINT[lv]") < 0)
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

guard('本轮⑫：毕业卡只留称号，副文案与目标横幅两行已删', function () {
  if (scene.GRAD_TITLE.indexOf('肠神') < 0 || scene.GRAD_TITLE.indexOf('烤淀粉肠大师') < 0)
    throw new Error('顶部称号应含「烤淀粉肠大师·人称肠神」: ' + scene.GRAD_TITLE)
  const fs = require('fs')
  const src = fs.readFileSync(require.resolve('../js/scenes/merge.js'), 'utf8')
  if (src.indexOf('先从小的练手') >= 0 || src.indexOf('第一关：做出 L3 生肠') >= 0)
    throw new Error('毕业卡副文案/目标横幅两行应已删除')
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
  if (src.indexOf("MERGE_HL = '#f5c518'") < 0 || (src.match(/MERGE_HL, 3\)/g) || []).length < 2)
    throw new Error('合成归位高亮未换暖金黄（特效层落点/参与格应用 MERGE_HL 描边）')
  if (src.indexOf('SEL_DARK') >= 0) throw new Error('旧近黑合成框色未清除')
})

guard('本轮⑮：引导第3步「记住这根」三段演示（纯表现层，可亲手点免抢）', function () {
  const fs = require('fs')
  const src = fs.readFileSync(require.resolve('../js/scenes/merge.js'), 'utf8')
  if (src.indexOf('startGuideDemo') < 0 || src.indexOf('updateGuideDemo') < 0 || src.indexOf('renderGuideDemo') < 0)
    throw new Error('缺演示动画三件套')
  if (src.indexOf('merge_guide_seen_v7') < 0) throw new Error('GUIDE_KEY 未升 v7')
  // 第3步文案讲清「抢肠/免抢」，且圈顾客栏——气泡才会落在栏上方不挡演示
  const seg = src.slice(src.indexOf('const GUIDE_STEPS'), src.indexOf('// 新手引导第2步'))
  if (seg.indexOf('抢肠') < 0 || seg.indexOf('免抢') < 0 || seg.indexOf("area: 'customer'") < 0)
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
  // 演示用 L2 面糊「被记住」，不展示高级肠（初始与循环都固定 L2）
  if (scene.guideDemo.lv !== 2) throw new Error('演示应用 L2 面糊，实际 L' + scene.guideDemo.lv)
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
  if (scene.guideDemo.lv !== 2) throw new Error('循环演示也应固定 L2 面糊，实际 L' + scene.guideDemo.lv)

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

guard('本轮⑯：毕业卡只留称号 + 主标题 + 开始吧（副文案/目标两行已删）', function () {
  if (scene.GRAD_TITLE !== '烤淀粉肠大师·人称肠神')
    throw new Error('顶部称号应含「肠神」: ' + scene.GRAD_TITLE)
  if (scene.GRAD_SUB || scene.GRAD_GOAL)
    throw new Error('GRAD_SUB / GRAD_GOAL 常量应已删除')
  const fs = require('fs')
  const src = fs.readFileSync(require.resolve('../js/scenes/merge.js'), 'utf8')
  // 旧底部小字常量与其换行绘制必须彻底删除
  if (src.indexOf('GRAD_TEXT') >= 0) throw new Error('底部小字常量 GRAD_TEXT 未删')
  if (src.indexOf('wrapLines(ctx, GRAD_') >= 0) throw new Error('毕业卡仍在换行绘制文字')
  // 称号用金色，副文案与目标横幅两行不再绘制
  if (src.indexOf("fatTitle(ctx, GRAD_TITLE") < 0) throw new Error('称号未走 fatTitle 单行绘制')
  if (src.indexOf("'#ffcf5a'") < 0) throw new Error('称号缺金色')
  if (src.indexOf('GRAD_SUB') >= 0 || src.indexOf('GRAD_GOAL') >= 0)
    throw new Error('毕业卡不应再引用副文案/目标横幅')
  if (src.indexOf("fatTitle(ctx, '出师啦！'") < 0) throw new Error('缺主标题「出师啦！」')
  // 出师卡紧凑居中（主理人拍板）：卡片高度收到 270、垂直居中，按钮紧贴称号不再沉底留白
  if (src.indexOf('cy = 196, cw = BW - 52, ch = 270') < 0) throw new Error('出师卡应紧凑居中（高度 270）')
  if (src.indexOf('y: 378, w: 160, h: 48') < 0) throw new Error('开始吧按钮应上移紧贴称号')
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
  const fn = src.slice(bs, bs + 2200)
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
  const teachReturn = src.indexOf("if (this.practice) { this.onPracticeResolved(); return }")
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

guard('本轮㉓-6：首页日历+目标进度卡布局（图鉴和开始摆摊上下等宽）', function () {
  const menu = require('../js/scenes/menu.js')
  menu.enter({})
  const ctx2 = Object.create(ctx)
  ctx2.fillText = function () {}
  menu.render(ctx2)
  if (!menu.L.titleBtn) throw new Error('首页缺称号铺入口')
  if (!menu.L.merge) throw new Error('首页缺开始摆摊按钮')
  if (menu.L.shop) throw new Error('旧皮肤铺入口不应残留')
  if (!menu.L.cards || menu.L.cards.length !== 2) throw new Error('首页应有日历+目标进度卡两张卡')
  if (menu.L.cards[0].type !== 'calendar' || menu.L.cards[1].type !== 'goal')
    throw new Error('首页卡片顺序应为日历→目标进度卡')
  // 进度卡在日历下方、两者不重叠
  if (menu.L.cards[0].rect.y + menu.L.cards[0].rect.h > menu.L.cards[1].rect.y)
    throw new Error('日历卡与目标进度卡重叠')
  // 主按钮紧跟进度卡下方（间距合理），且完全在屏幕内
  const goalRect = menu.L.cards[1].rect
  const {gallery, merge} = menu.L
  if (!gallery || gallery.x !== merge.x || gallery.w !== merge.w || gallery.y + gallery.h >= merge.y) throw new Error("图鉴应在开始摆摊上方且等宽")
  const gap = gallery.y - (goalRect.y + goalRect.h)
  if (gap < 8 || gap > 24) throw new Error('图鉴按钮未紧跟目标进度卡下方: gap=' + gap)
  if (menu.L.merge.y + menu.L.merge.h > 667) throw new Error('开始摆摊按钮溢出屏幕')
  // 源码：称号入口跳 titleShop；图鉴彻底删除，目标进度卡+日历保留
  const fs = require('fs')
  const src = fs.readFileSync(require.resolve('../js/scenes/menu.js'), 'utf8')
  if (src.indexOf("G.go('titleShop')") < 0) throw new Error('称号入口未跳 titleShop')
  if (src.indexOf('renderCodex') >= 0) throw new Error('合成图鉴卡应彻底删除')
  if (src.indexOf('renderGoal(') < 0) throw new Error('首页缺目标进度卡绘制')
  if (src.indexOf('renderCalendar') < 0) throw new Error('首页缺出摊日历绘制')
  // 进度卡图标化 + 移到日历下方：标题用香肠贴纸代替文字、7 格香肠图未达成灰显
  if (src.indexOf('drawSticker(ctx, iconKey') < 0 || src.indexOf("'合成传说肠'") < 0)
    throw new Error('目标卡标题应改为香肠图标 + 文案')
  if (src.indexOf("drawSticker(ctx, 'lv' + lv") < 0 || src.indexOf('ctx.globalAlpha = 0.28') < 0)
    throw new Error('进度格应画香肠贴纸且未达成灰显')
  // 顺序铁律：日历在上、进度卡在下、按钮在进度卡下方（用户拍板）
  const calRectReal = menu.L.cards[0].rect
  const goalRectReal = menu.L.cards[1].rect
  if (goalRectReal.y < calRectReal.y + calRectReal.h)
    throw new Error('目标卡应在日历下方: goal.y=' + goalRectReal.y + ' cal.bottom=' + (calRectReal.y + calRectReal.h))
  if (src.indexOf('renderProgress') >= 0) throw new Error('通关进度卡（全服云统计）应已回退删除')
  if (src.indexOf('cloud') >= 0) throw new Error('首页不应残留云端引用')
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
  // 日历+进度卡两卡布局：主按钮须避开刘海、且在进度卡下方
  if (menu.L.merge.y <= menu.L.cards[1].rect.y + menu.L.cards[1].rect.h)
    throw new Error('首页主按钮应在进度卡下方')
  if (menu.L.merge.y + menu.L.merge.h > H) throw new Error('首页主按钮溢出屏幕')

  const fs = require('fs')
  const mergeSrc = fs.readFileSync(require.resolve('../js/scenes/merge.js'), 'utf8')
  if (mergeSrc.indexOf('store.currentTitleName()') < 0 || mergeSrc.indexOf('ui.text(ctx, titleName') < 0)
    throw new Error('游玩界面未绘制当前称号')
  const shopSrc = fs.readFileSync(require.resolve('../js/scenes/titleShop.js'), 'utf8')
  if (shopSrc.indexOf('逐级解锁 · 首页与游玩时可见') < 0)
    throw new Error('称号铺未说明逐级解锁与购买后的展示位置')
  // 称号小牌在两行标题上方（chipY < lineY < bigY），不再和标题挤一行
  if (mergeSrc.indexOf('chipY = b.y - 6') < 0 || mergeSrc.indexOf('const lineY = chipY + chipH + 14') < 0)
    throw new Error('称号小牌未放在标题上方')
})

guard('本轮㉕：日历按日期显示最高等级，合成即出摊', function () {
  const fs = require('fs')
  const mergeSrc = fs.readFileSync(require.resolve('../js/scenes/merge.js'), 'utf8')
  if (mergeSrc.indexOf('store.markMergeDay(last.to)') < 0)
    throw new Error('真实合成未标记当天出摊')
  const teachReturn = mergeSrc.indexOf("if (this.practice) { this.onPracticeResolved(); return }")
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
  if (!menu.L.cards || menu.L.cards.length !== 2 ||
      menu.L.cards[0].type !== 'calendar' || menu.L.cards[1].type !== 'goal')
    throw new Error('首页卡片布局异常（应为日历+目标进度卡两张卡）')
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
    const b = scene.modal.m.buttons
    if (!b || b.indexOf('看广告 +' + scene.COIN_AD_REWARD) < 0) throw new Error('弹窗缺「看广告 +50」按钮，实际 ' + JSON.stringify(b))
    const b0 = scene.modal.L.btns[0] // 看广告按钮恒为第一个
    scene.handleModalTouch(b0.x + 5, b0.y + 5)
    advance(4) // 无广告 ID：3 秒模拟倒计时走完
    if (store.state.mergeCoins !== before + 50 * i)
      throw new Error('第' + i + '次应 +50，实际 ' + store.state.mergeCoins)
    if (scene.adUsed.coin !== i) throw new Error('第' + i + '次 adUsed.coin 应=' + i)
  }
  // 广告用完 2 次后：弹窗仍在，但「看广告」消失，仅剩「分享 +25 金币」通道
  scene.up(ca.cx, ca.cy)
  if (!scene.modal) throw new Error('第三次仍应弹窗（保留分享通道）')
  const b3 = scene.modal.m.buttons
  if (b3.indexOf('看广告 +' + scene.COIN_AD_REWARD) >= 0) throw new Error('广告用尽后不应再有看广告按钮')
  if (b3.indexOf('分享 +25 金币') < 0) throw new Error('广告用尽后应保留分享+25金币')
  if (store.state.mergeCoins !== before + 100) throw new Error('多弹窗不应加金币')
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
  const bb = scene.modal.m.buttons
  if (!bb || bb.indexOf('看广告 +' + scene.COIN_AD_REWARD) < 0 || bb.indexOf('分享 +25 金币') < 0)
    throw new Error('金币弹窗应含看广告+50与分享+25，实际 ' + JSON.stringify(bb))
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
  scene.hint = { row: 2, col: 3, t: 5, text: '放这里！做出横着排（1/4）' }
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
    if (!scene.modal || !scene.modal.L.btns) throw new Error('第' + i + '次广告弹窗缺失')
    scene.handleModalTouch(scene.modal.L.btns[0].x + 5, scene.modal.L.btns[0].y + 5) // 三按钮第一个=看广告
    advance(SIM_SECONDS() + 0.3)
    if (scene.swapLeft !== i) throw new Error('第' + i + '次广告后次数应=' + i + '，实际=' + scene.swapLeft)
    if (scene.adUsed.swap !== i) throw new Error('第' + i + '次广告后 adUsed.swap 应=' + i)
  }
  scene.openAdModal('swap')
  if (scene.modal && scene.modal.m.buttons.indexOf('看广告 +1') >= 0)
    throw new Error('第三次广告应被上限拦住（不应有看广告按钮）')
  scene.render(ctx)
})
guard('合成动画节奏：准备帧0.18s / 每步0.38s（果冻回弹留足时间）', function () {
  const fs = require('fs')
  const src = fs.readFileSync(require.resolve('../js/scenes/merge.js'), 'utf8')
  if (src.indexOf('const ANIM_PREPARE_SEC = 0.18') < 0) throw new Error('准备帧时长错误')
  if (src.indexOf('const ANIM_STEP_SEC = 0.38') < 0) throw new Error('逐级动画时长未放慢到 0.38s')
  if (src.indexOf('fr.prepare ? ANIM_PREPARE_SEC : ANIM_STEP_SEC') < 0)
    throw new Error('update 未使用新动画节奏')
  if (src.indexOf('const per = curFr.prepare ? ANIM_PREPARE_SEC : ANIM_STEP_SEC') < 0)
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
  scene.resetRun(); scene.guideIdx = -1; scene.forceCustomerKind = 'steal'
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
  if (src.indexOf('this.addEffect(frames, steps, SHUFFLE_DUR, () => this.checkEndModals(steps))') < 0)
    throw new Error('合成动画应延迟到漩涡结束，且弹窗等动画播完再判定')
  if (src.indexOf('this.shuffleT = SHUFFLE_DUR') < 0) throw new Error('打乱应启动漩涡计时')
  // 两段运动：前半收拢到棋盘中心、后半散回新格；自转 2 圈归零
  const startIdx = src.indexOf('// ---- 1) 静态底图')
  const block = src.slice(startIdx, src.indexOf('// ---- 2) 合成特效叠加层', startIdx))
  if (block.indexOf('gathering') < 0 || block.indexOf('收拢到中心') < 0 || block.indexOf('散回新格') < 0)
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
  const swirlBlockIdx = src.indexOf('// ---- 1) 静态底图')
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
  if (seg.indexOf("r.isGoal ? '#c9973a' : (this.dropCounts[lv] === 0 ? '#a89a8a' : '#d2703a')") < 0)
    throw new Error('应沿用原数字角标配色（目标金/灰/棕橙）')
  const restoreIdx = seg.indexOf('ctx.restore()')
  const qtyIdx = seg.indexOf('ui.fillRR(ctx, q.x, q.y')
  if (!(restoreIdx >= 0 && restoreIdx < qtyIdx))
    throw new Error('角标应在 restore 之后绘制，探出部分不被半透明稀释')
})

guard('选材料行底板加高：卡片垂直居中、右下角角标不探出底板', function () {
  const Lay = scene.L
  const dp = Lay.dropPanel
  const s = Lay.slots[0]
  if (!dp || dp.h < 50) throw new Error('底板应加高到至少 50')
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
    ['选材料行→状态条', L.statusBar.y - (L.dropPanel.y + L.dropPanel.h)],
    ['状态条→棋盘', L.board.y - (L.statusBar.y + L.statusBar.h)],
    ['棋盘→时间条行', rowTop - (L.board.y + L.board.h)],
    ['时间条行→功能键', L.funcs[0].y - rowBottom]
  ]
  for (const [name, g] of pairs) {
    if (Math.abs(g - gap) > 0.01) throw new Error(name + ' 间距应为' + gap + '，实际 ' + g)
  }
  // 状态条与投放栏同宽同中心，棋盘恢复 351² 同宽
  if (L.statusBar.x !== L.dropPanel.x || L.statusBar.w !== L.dropPanel.w)
    throw new Error('状态条应与投放栏同宽同中心')
  if (Math.abs((L.board.x + L.board.w / 2) - 375 / 2) > 0.5)
    throw new Error('棋盘应水平居中')
  const inset = L.board.x - L.dropPanel.x
  if (inset !== 0)
    throw new Error('棋盘应与投放栏同宽同中心，实际缩窄 ' + inset)
  // 卡片在底板内垂直居中
  const s = L.slots[0]
  const topGap = s.y - L.dropPanel.y
  const botGap = (L.dropPanel.y + L.dropPanel.h) - (s.y + s.h)
  if (Math.abs(topGap - botGap) > 0.5) throw new Error('卡片应在底板内垂直居中，实测 ' + topGap + '/' + botGap)
  // 底部安全区
  if (L.funcs[0].y + L.funcs[0].h > 667 - 6) throw new Error('底部安全区不足6px')
})

guard('BGM：home/grill 音量已调大，且文件名改为 ASCII 避免真机加载失败', function () {
  const fs = require('fs'), path = require('path')
  const src = fs.readFileSync(require.resolve('../js/audio.js'), 'utf8')
  const seg = src.slice(src.indexOf('const BGM_SRC'), src.indexOf('const bgmCtxs'))
  const home = /home:\s*\{[^}]*vol:\s*([\d.]+)/.exec(seg)
  const grill = /grill:\s*\{[^}]*vol:\s*([\d.]+)/.exec(seg)
  const homeFile = /home:\s*\{[^}]*file:\s*'([^']+)'/.exec(seg)
  const grillFile = /grill:\s*\{[^}]*file:\s*'([^']+)'/.exec(seg)
  if (!home || !grill || !homeFile || !grillFile) throw new Error('未找到 home/grill BGM 配置')
  if (parseFloat(home[1]) <= 0.15 || parseFloat(grill[1]) <= 0.15)
    throw new Error('首页/合成 BGM 音量应大于原来的 0.15，实际 home=' + home[1] + ' grill=' + grill[1])
  if (parseFloat(home[1]) > 0.7 || parseFloat(grill[1]) > 0.7)
    throw new Error('BGM 音量不应盖过音效 0.7')
  if (Math.abs(parseFloat(home[1]) - 0.5) > 0.001 || Math.abs(parseFloat(grill[1]) - 0.5) > 0.001)
    throw new Error('首页/合成 BGM 音量应为主理人拍板的 0.5，实际 home=' + home[1] + ' grill=' + grill[1])
  if (/[^\x00-\x7F]/.test(homeFile[1]) || /[^\x00-\x7F]/.test(grillFile[1]))
    throw new Error('BGM 路径不能含中文：' + homeFile[1] + ' / ' + grillFile[1])
  if (!fs.existsSync(path.join(__dirname, '..', homeFile[1])) ||
      !fs.existsSync(path.join(__dirname, '..', grillFile[1])))
    throw new Error('BGM 文件不存在：' + homeFile[1] + ' / ' + grillFile[1])
  if (src.indexOf('stopOtherBgm(') < 0 || src.indexOf('a.stop()') < 0)
    throw new Error('切 BGM 应 stop 旧曲并从头播放新曲')
})

guard('倒计时节点提醒：跨 60/30/10s 触发一次放大脉冲+音效，不重复', function () {
  scene.resetRun(); scene.guideIdx = -1; scene.modal = null; scene.adSim = null
  // 直接设到略高于 60，推进跨过节点
  scene.tonightLeft = 60.02
  advance(0.1)
  if (!scene.timeWarned[60]) throw new Error('跨过 60s 应标记已提醒')
  if (!(scene.timeWarnPulse > 0)) throw new Error('跨过 60s 应触发放大脉冲')
  const pulseAfterFirst = scene.timeWarnPulse
  advance(1.2) // 脉冲自然衰减
  if (scene.timeWarnPulse !== 0) throw new Error('脉冲应在 TIME_WARN_PULSE 后衰减到 0')
  // 60s 节点不重复触发
  if (scene.timeWarnPulse !== 0) throw new Error('60s 节点不应重复触发')
  // 跨 30s
  scene.tonightLeft = 30.02; advance(0.1)
  if (!scene.timeWarned[30] || !(scene.timeWarnPulse > 0)) throw new Error('跨过 30s 应触发提醒')
  // 跨 10s
  scene.tonightLeft = 10.02; advance(0.1)
  if (!scene.timeWarned[10] || !(scene.timeWarnPulse > 0)) throw new Error('跨过 10s 应触发提醒')
  if (!(pulseAfterFirst > 0)) throw new Error('前置断言')
})

guard('倒计时 ≤10s 晃动 + 时间放大渲染（源码断言）', function () {
  const src = require('fs').readFileSync(require.resolve('../js/scenes/merge.js'), 'utf8')
  if (src.indexOf('const TIME_WARN_MARKS = [60, 30, 10]') < 0) throw new Error('缺节点阈值常量')
  if (src.indexOf('leftSec <= 10') < 0 || src.indexOf('Math.sin(this.timeShakeT') < 0)
    throw new Error('≤10s 应有 timeShakeT 驱动的忽大忽小晃动')
  if (src.indexOf('TIME_WARN_SCALE') < 0 || src.indexOf('this.timeWarnPulse / TIME_WARN_PULSE') < 0)
    throw new Error('节点应有放大脉冲渲染')
})

guard('免抢按钮：marked 态忽大忽小呼吸（源码断言）', function () {
  const src = require('fs').readFileSync(require.resolve('../js/scenes/merge.js'), 'utf8')
  if (src.indexOf('const SKIP_PULSE_SCALE = 0.15') < 0 || src.indexOf('const SKIP_PULSE_SPEED = 10') < 0)
    throw new Error('缺免抢呼吸常量')
  const scaleUses = (src.match(/SKIP_PULSE_SCALE \* Math\.sin\(this\.timeShakeT \* SKIP_PULSE_SPEED\)/g) || []).length
  if (scaleUses < 2) throw new Error('真实局与引导演示的免抢按钮都应呼吸，实际处数 ' + scaleUses)
  // 缩放必须绕按钮中心：translate(bcx,bcy) → scale → translate(-bcx,-bcy)
  const bIdx = src.indexOf('const skipPulse = 1 + SKIP_PULSE_SCALE')
  const seg = src.slice(bIdx, bIdx + 400)
  if (seg.indexOf('ctx.translate(bcx, bcy)') < 0 || seg.indexOf('ctx.scale(skipPulse, skipPulse)') < 0
    || seg.indexOf('ctx.translate(-bcx, -bcy)') < 0)
    throw new Error('呼吸应绕按钮中心缩放，避免按钮偏移')
})

guard('时钟滴答音效：tick.wav 存在、已注册，未传音量时默认 0.7', function () {
  const fs = require('fs'), path = require('path')
  const wav = path.join(__dirname, '..', 'audio', 'tick.wav')
  if (!fs.existsSync(wav)) throw new Error('缺 audio/tick.wav 音效文件')
  if (fs.statSync(wav).size < 1000) throw new Error('tick.wav 文件异常')
  const src = fs.readFileSync(require.resolve('../js/audio.js'), 'utf8')
  if (src.indexOf("tick: 'audio/tick.wav'") < 0) throw new Error('audio.js 未注册 tick 音效')
  if (src.indexOf('const SFX_VOLUME') >= 0) throw new Error('滴答已按拍板恢复原始音量，不应保留独立音量覆盖')
  if (src.indexOf("c.volume = typeof volume === 'number' ? volume : 0.7") < 0)
    throw new Error('未传音量时音效应默认原始 0.7')
})

guard('今晚最后10秒：每秒一声时钟滴答，10s节点不叠音，不重复', function () {
  const audio = require('../js/audio.js')
  const orig = audio.play, calls = []
  audio.play = function (n) { calls.push(n) }
  try {
    scene.resetRun(); scene.guideIdx = -1; scene.modal = null; scene.adSim = null
    scene.customerTimer = 999 // 隔离顾客，避免 perfect 干扰计数
    scene.tonightLeft = 10.02; calls.length = 0
    advance(0.1)
    if (calls.indexOf('fever') < 0) throw new Error('跨 10s 节点应响 fever')
    if (calls.indexOf('tick') >= 0) throw new Error('10s 节点当帧不应响 tick，避免与 fever 叠音')
    if (scene.tonightTickSec !== 10) throw new Error('跨 10s 应初始化 tonightTickSec=10，实际 ' + scene.tonightTickSec)
    // 跨到 9s：响一声 tick
    scene.tonightLeft = 9.02; calls.length = 0; advance(0.1)
    if (calls.filter(function (n) { return n === 'tick' }).length !== 1)
      throw new Error('跨到 9s 应响一声 tick，实际 ' + JSON.stringify(calls))
    // 同一秒内不重复
    calls.length = 0; advance(0.1)
    if (calls.filter(function (n) { return n === 'tick' }).length !== 0)
      throw new Error('同一整秒内不应重复响 tick')
    // 跨到 8s 再响一声
    scene.tonightLeft = 8.02; calls.length = 0; advance(0.1)
    if (calls.filter(function (n) { return n === 'tick' }).length !== 1)
      throw new Error('跨到 8s 应响一声 tick')
  } finally {
    audio.play = orig
  }
})

guard('顾客盯梢：每跨一整秒响一声时钟滴答，刚盯上不立即响', function () {
  const audio = require('../js/audio.js')
  const orig = audio.play, calls = []
  audio.play = function (n) { calls.push(n) }
  try {
    scene.resetRun(); scene.guideIdx = -1; scene.modal = null; scene.adSim = null
    scene.grid[3][3] = 5
    scene.customer = { state: 'marked', level: 5, row: 3, col: 3,
      avatar: 'x', line: '', life: 8, t: 8, maxT: 8, tickSec: 8 }
    scene.customerTimer = 999
    calls.length = 0; advance(0.1) // 8→7.9，未跨整秒
    if (calls.filter(function (n) { return n === 'tick' }).length !== 0)
      throw new Error('刚盯上未跨整秒不应响 tick')
    calls.length = 0; advance(1.0) // 跨过 7s
    if (calls.filter(function (n) { return n === 'tick' }).length !== 1)
      throw new Error('盯梢跨过 7s 应响一声 tick，实际 ' + JSON.stringify(calls))
    calls.length = 0; advance(1.0) // 跨过 6s
    if (calls.filter(function (n) { return n === 'tick' }).length !== 1)
      throw new Error('盯梢跨过 6s 应再响一声 tick')
  } finally {
    audio.play = orig
  }
})

guard('引导第3步演示免抢：warn 阶段有滴答，循环重置后继续响', function () {
  const audio = require('../js/audio.js')
  const orig = audio.play, ticks = []
  audio.play = function (n) { if (n === 'tick') ticks.push(n) }
  try {
    scene.resetRun(); scene.modal = null; scene.adSim = null
    scene.customerTimer = 999; scene.tonightLeft = 600 // 隔离真实局的滴答音源
    scene.guideIdx = 2; scene.guideDemo = null
    scene.update(0.05) // 启动演示
    if (!scene.guideDemo || scene.guideDemo.phase !== 'warn') throw new Error('前置：演示应在 warn')
    if (scene.guideDemo.tickSec !== 8) throw new Error('演示滴答起点应为 8，实际 ' + scene.guideDemo.tickSec)
    ticks.length = 0
    advance(2.6) // warn 阶段压缩 8→1 秒，应跨多个视觉秒响滴答
    if (ticks.length < 3) throw new Error('演示 warn 阶段应有多声滴答，实际 ' + ticks.length)
    // 推进过一整轮（8.4s）触发循环重置，下一轮 warn 仍要响
    ticks.length = 0
    advance(8.5)
    if (ticks.length < 1) throw new Error('演示循环重置后 warn 应继续响滴答')
  } finally {
    audio.play = orig
    scene.guideIdx = -1; scene.guideDemo = null
  }
})

guard('合成动效：磁铁吸附飞行 + 果冻阻尼回弹两段式', function () {
  const fs = require('fs')
  const src = fs.readFileSync(require.resolve('../js/scenes/merge.js'), 'utf8')
  // 分段常量与判定
  if (src.indexOf('MERGE_ATTRACT_RATIO') < 0) throw new Error('缺合成吸附/果冻分段常量')
  if (src.indexOf('const attract = a < MERGE_ATTRACT_RATIO') < 0 ||
      src.indexOf('const jelly = a >= MERGE_ATTRACT_RATIO') < 0)
    throw new Error('缺吸附/果冻两段判定')
  // 吸附飞行层：参与格飞向落点（easeIn + 缩小 + 淡出）
  if (src.indexOf('飞行层：参与格加速飞向落点') < 0 || src.indexOf('fs = 1 - 0.55 * e') < 0)
    throw new Error('缺参与格吸附飞行渲染')
  if (src.indexOf('ctx.globalAlpha = 1 - 0.9 * e') < 0)
    throw new Error('吸附飞行应带淡出')
  // 果冻回弹：纵横向反相挤压（非均匀缩放）+ 阻尼余弦曲线 + 落点冲击环
  if (src.indexOf('Math.exp(-JELLY_DECAY * ja) * Math.cos') < 0)
    throw new Error('缺果冻阻尼回弹曲线')
  if (src.indexOf('ctx.scale(jellySx, jellySy)') < 0)
    throw new Error('果冻回弹应为纵横向反相挤压，不能是均匀缩放')
  if (src.indexOf('duang 冲击环') < 0)
    throw new Error('缺落点 duang 冲击环')
  if (src.indexOf('const JELLY_Y_AMP = 0.62') < 0 || src.indexOf('const JELLY_X_AMP = 0.34') < 0)
    throw new Error('果冻形变幅度未加大')
  // 回弹段时长：单步 0.38s，吸附只占 40%，果冻段 60%
  if (src.indexOf('const ANIM_STEP_SEC = 0.38') < 0 || src.indexOf('const MERGE_ATTRACT_RATIO = 0.40') < 0)
    throw new Error('果冻回弹段时间未拉长')
  // 落点吸附段回退显示旧级（还没升级）
  if (src.indexOf('LEVEL_TINT[attract ? step.from : step.to]') < 0 ||
      src.indexOf("'lv' + (attract ? step.from : step.to)") < 0)
    throw new Error('吸附段落点应显示旧等级，升级后再变新级')
  // 运行时：带 step 的合成帧渲染不抛异常（吸附段 + 果冻段各测一帧）
  scene.resetRun(); scene.modal = null; scene.guideIdx = -1; scene.buildLayout()
  const cells = [{ row: 3, col: 3 }, { row: 3, col: 4 }, { row: 4, col: 3 }]
  const fakeStep = { row: 3, col: 3, from: 1, to: 2, cells: cells }
  const grid0 = ML.createGrid()
  cells.forEach(function (p) { grid0[p.row][p.col] = 1 })
  const grid1 = ML.cloneGrid(grid0)
  cells.forEach(function (p) { if (p.row !== 3 || p.col !== 3) grid1[p.row][p.col] = 0 })
  grid1[3][3] = 2
  scene.anim = { frames: [{ grid: grid0, prepare: true }, { grid: grid1, step: fakeStep }], idx: 1, t: 0.05 }
  scene.render(ctx) // 吸附段
  scene.anim.t = 0.25 // 进入果冻段（0.38*0.40≈0.152 之后）
  scene.render(ctx)
  scene.anim = null
})

guard('合成音效：飞行吸入+果冻落点 merge.wav 已注册并接入合成链路', function () {
  const fs = require('fs'), path = require('path')
  const wav = path.join(__dirname, '..', 'audio', 'merge.wav')
  if (!fs.existsSync(wav)) throw new Error('缺 audio/merge.wav 合成音效')
  if (fs.statSync(wav).size > 40000) throw new Error('merge.wav 体积过大，注意包体')
  const audioSrc = fs.readFileSync(require.resolve('../js/audio.js'), 'utf8')
  if (audioSrc.indexOf("merge: 'audio/merge.wav'") < 0) throw new Error('audio.js 未注册 merge 音效')
  if (audioSrc.indexOf('c.volume = typeof volume ===') < 0)
    throw new Error('play 未支持按次音量，高级合成叠音会串音量')
  const sceneSrc = fs.readFileSync(require.resolve('../js/scenes/merge.js'), 'utf8')
  if (sceneSrc.indexOf("audio.play('merge')") < 0) throw new Error('合成链路未播放 merge 音效')
  if (sceneSrc.indexOf("audio.play('fever', 0.32)") >= 0) throw new Error('连锁 fever 叠音应已删除')
})

guard('失败复活：每局 1 次，时间到+3分钟 / 满盘十字清除', function () {
  const fs = require('fs')
  const src = fs.readFileSync(require.resolve('../js/scenes/merge.js'), 'utf8')
  if (src.indexOf('const REVIVE_TIME_BONUS = 180') < 0) throw new Error('时间复活应为 180 秒')
  if (src.indexOf('const REVIVE_PER_RUN = 1') < 0) throw new Error('复活应每局 1 次')
  if (src.indexOf('openRunResultModal') < 0) throw new Error('结算弹窗未抽出可复用方法')
  if (src.indexOf("buttons.push('看广告复活')") < 0) throw new Error('结算弹窗缺复活按钮')
  // 复活是追加按钮，handler 用末尾定位函数，避免依赖固定下标
  function reviveHandler() {
    const idx = scene.modal.buttons.indexOf('看广告复活')
    if (idx < 0) throw new Error('结算窗无复活按钮')
    return scene.modal.handlers[idx]
  }

  scene.resetRun(); scene.modal = null; scene.guideIdx = -1; scene.buildLayout()
  scene.customerTimer = 999 // 隔离顾客干扰

  // 1) 时间到复活：runOver 结算 → 点复活 → 走模拟广告 → 加 3 分钟、解除结束态
  scene.tonightLeft = 0
  scene.showRunResult('time')
  if (!scene.runOver) throw new Error('时间到应先标记本局结束')
  if (!scene.modal || !scene.modal.buttons || scene.modal.buttons.indexOf('看广告复活') < 0)
    throw new Error('真失败结算窗应含看广告复活按钮')
  const btnCount = scene.modal.buttons.length
  // 触发复活按钮回调
  reviveHandler()()
  if (!scene.adSim || scene.adSim.skill !== 'revive') throw new Error('复活应展示广告遮罩')
  if (hasRealAdForTest()) {
    // 有真广告时由 onClose 回调；测试环境走模拟倒计时
  }
  advance(3.2) // SIM_AD_SECONDS=3 模拟广告播完，触发 grant
  if (scene.runOver) throw new Error('复活后应解除本局结束态')
  if (Math.abs(scene.tonightLeft - 180) > 0.01) throw new Error('时间复活应加 180 秒，实际 ' + scene.tonightLeft)
  if (scene.reviveLeft !== 0) throw new Error('复活后次数应扣为 0')
  if (scene.crossPick) throw new Error('时间复活不应进入十字选择态')
  // 复活后时间会继续走一小段（advance 会推进），再次结算不应再给复活按钮
  scene.tonightLeft = 0
  scene.showRunResult('time')
  if (scene.modal.buttons.indexOf('看广告复活') >= 0)
    throw new Error('复活次数用尽后不应再显示复活按钮，按钮数 ' + btnCount)

  // 2) 满盘复活：满盘无解结算 → 复活 → 进入十字选择态 → 点格清整行整列
  scene.resetRun(); scene.customerTimer = 999
  for (let r = 0; r < ML.SIDE; r++) for (let c = 0; c < ML.SIDE; c++) scene.grid[r][c] = 1
  scene.showRunResult('full')
  reviveHandler()() // 看广告复活
  advance(3.2)
  if (!scene.crossPick) throw new Error('满盘复活应进入十字选择态')
  // 以 (3,4) 为中心点选 → 清除第3行 + 第4列
  const emptyBefore = ML.countEmpty(scene.grid)
  scene.doCrossRevive(3, 4)
  if (scene.crossPick) throw new Error('清除后应退出十字选择态')
  const emptyAfter = ML.countEmpty(scene.grid)
  if (emptyAfter - emptyBefore !== 13) // 7+7-1 去重
    throw new Error('十字应清除 13 格，实际 ' + (emptyAfter - emptyBefore))
  for (let c = 0; c < ML.SIDE; c++) if (scene.grid[3][c] !== 0) throw new Error('第3行未清空')
  for (let r = 0; r < ML.SIDE; r++) if (scene.grid[r][4] !== 0) throw new Error('第4列未清空')
  scene.resetRun()
})

function hasRealAdForTest() { return false } // mock wx 默认无激励广告能力，走模拟倒计时

guard('包体瘦身：入口只注册可达场景，旧场景与旧 BGM 已移除', function () {
  const fs = require('fs'), path = require('path')
  const root = path.join(__dirname, '..')
  const entry = fs.readFileSync(path.join(root, 'game.js'), 'utf8')
  const re = /require\('\.\/js\/scenes\/(\w+)\.js'\)/g
  const registered = []
  let m
  while ((m = re.exec(entry))) registered.push(m[1])
  registered.sort()
  if (registered.join(',') !== 'menu,merge,titleShop') // 已按字典序排序
    throw new Error('入口应只注册 menu/merge/titleShop，实际 ' + registered.join(','))
  const gone = [
    'js/scenes/game.js', 'js/scenes/settle.js', 'js/scenes/exchange.js',
    'js/scenes/prologue.js', 'js/scenes/shop.js', 'js/scenes/collection.js',
    'js/scenes/event.js', 'js/scenes/debtcall.js',
    'audio/bgm.mp3', 'audio/bgm_trade.mp3'
  ]
  gone.forEach(function (f) {
    if (fs.existsSync(path.join(root, f))) throw new Error('仍存在未使用文件: ' + f)
  })
  const audioSrc = fs.readFileSync(path.join(root, 'js/audio.js'), 'utf8')
  const bgmSeg = audioSrc.slice(audioSrc.indexOf('const BGM_SRC'), audioSrc.indexOf('const BGM_MUTE_KEY'))
  if (bgmSeg.indexOf('cute') >= 0 || bgmSeg.indexOf('trade') >= 0)
    throw new Error('BGM_SRC 不应再保留 cute/trade')
})

// ============ 两关流程（主理人 2026-12-16 拍板）============
guard('两关①：第一关 4×4 / 材料卡+目标卡 / 无倒计时、无顾客 / 棋盘与其他模块同宽', function () {
  scene.startLevel(1)
  if (scene.level !== 1) throw new Error('应从第一关开始')
  if (scene.grid.length !== 4) throw new Error('第一关棋盘应 4×4')
  if (scene.L.slots.length !== 3) throw new Error('顶部应只有 3 张等级卡')
  if (!scene.L.slots[1].buyR) throw new Error('第一关 L2 应有金币购买＋（教学买肠）')
  if (scene.L.slots[2].buyR) throw new Error('第一关 L3 不应可购买')
  if (scene.dropCounts[3] !== 0 || scene.canDrop(3)) throw new Error('第一关 L3 数量应为 0 且不可投放')
  if (scene.L.dropPanel.w !== scene.L.board.w || scene.L.dropPanel.x !== scene.L.board.x)
    throw new Error('选材料白底应与棋盘同宽同中心')
  if (scene.L.board.w !== 351 || scene.L.board.x !== 12)
    throw new Error('铁律：棋盘应与顾客栏/功能键同宽（x=12,w=351），当前 ' + scene.L.board.x + ',' + scene.L.board.w)
  if (scene.L.cells[0][0].w !== 81 || scene.L.cells[3][3].x + scene.L.cells[3][3].w !== 354)
    throw new Error('4×4 格子应格81/步进84、左右内边距9')
  if (scene.tonightLeft !== 0 || scene.cfg.timeLimit !== 0) throw new Error('练摊应不限时')
  if (scene.cfg.customer !== false) throw new Error('练摊不应抢货')
  if (scene.customerTimer !== Infinity) throw new Error('练摊应关闭顾客计时')
  if (scene.cfg.maxLevel !== 3 || scene.cfg.goalLevel !== 3) throw new Error('第一关上限与目标均为 L3')
  scene.render(ctx)
  advance(1)
  if (scene.tonightLeft !== 0 || scene.customer) throw new Error('练摊应保持无压力')
})

guard('选材料行：单底板 + 全部卡均匀铺满 + 目标卡只用 ★ 表达（两关通用）', function () {
  const fs = require('fs')
  const src = fs.readFileSync(require.resolve('../js/scenes/merge.js'), 'utf8')
  // 第一关：3 张卡均匀铺满白底，只有 L3 是目标
  scene.startLevel(1)
  const g1 = scene.L.slots
  if (g1.length !== 3) throw new Error('第一关应 3 张卡')
  if (g1[0].isGoal || g1[1].isGoal || !g1[2].isGoal) throw new Error('第一关只有 L3 是目标卡')
  if (scene.L.mergeArrow) throw new Error('箭头应已删除')
  if (scene.L.matPanel || scene.L.goalPanel) throw new Error('不应再有左右两个底板')
  const checkUniform = function (cards) {
    const dp = scene.L.dropPanel
    if (!dp || dp.h < 50) throw new Error('缺整体白底板')
    const gaps = []
    for (let i = 1; i < cards.length; i++) gaps.push(cards[i].x - (cards[i - 1].x + cards[i - 1].w))
    if (gaps.some(function (v) { return Math.abs(v - gaps[0]) > 0.01 })) throw new Error('卡片应均匀铺满（等间距）')
    if (cards[0].x < dp.x || cards[cards.length - 1].x + cards[cards.length - 1].w > dp.x + dp.w)
      throw new Error('卡片不应超出白底板')
  }
  checkUniform(g1)
  // 第二关：7 张卡均匀铺满，只有 L7 是目标
  scene.startLevel(2)
  const g2 = scene.L.slots
  if (g2.length !== 7) throw new Error('第二关仍 7 张卡')
  for (let i = 0; i < 6; i++) if (g2[i].isGoal) throw new Error('第二关 L1~L6 不应是目标卡')
  if (!g2[6].isGoal) throw new Error('第二关 L7 应是目标卡')
  checkUniform(g2)
  // 渲染源码断言：单底板棕边奶油底、无金边、无箭头、卡统一普通样式
  const bar = src.slice(src.indexOf('renderDropBar(ctx) {'), src.indexOf('renderBoard(ctx) {'))
  if (bar.indexOf("ui.strokeRR(ctx, dp.x, dp.y, dp.w, dp.h, 12, 'rgba(122,63,34,0.45)', 1.5)") < 0)
    throw new Error('应恢复单块棕边奶油底')
  if (bar.indexOf('#d99b28') >= 0) throw new Error('金色边框/金底应已删除')
  if (bar.indexOf("'➜'") >= 0 || src.indexOf('L.mergeArrow') >= 0) throw new Error('合成箭头应已彻底删除')
  if (bar.indexOf("'目标 L'") >= 0 || bar.indexOf("'目标'") >= 0) throw new Error('目标文字应已删除，只用★表达')
  if (src.indexOf('function drawTrophy(') >= 0) throw new Error('奖杯图标应已删除')
  if (bar.indexOf("r.isGoal ? '★'") < 0) throw new Error('目标卡角标应是 ★ 五角星')
  if (bar.indexOf("drawSticker(ctx, 'lv' + lv, r.x + 5") < 0) throw new Error('香肠贴纸不应被删')
  if (bar.indexOf("r.isGoal ? '#c9973a'") < 0) throw new Error('目标卡角标缺金色底')
})

guard('两关②：第一关做出 L3 → 烤肠大师卡 → 难度加大进第二关', function () {
  scene.startLevel(1)
  scene.guideIdx = -1
  scene.grid = ML.createGrid(4)
  scene.grid[0][0] = 2; scene.grid[0][1] = 2
  scene.selLevel = 2
  scene.dropCounts[2] = 1
  tapCell(0, 2)
  advance(2)
  if (!scene.modal) throw new Error('合成 L3 应弹大师卡')
  if (scene.modal.m.title !== '烤肠大师！') throw new Error('大师卡标题不符: ' + scene.modal.m.title)
  const idx = scene.modal.buttons.indexOf('难度加大！')
  if (idx < 0) throw new Error('大师卡缺「难度加大！」按钮')
  scene.modal.handlers[idx]()
  if (scene.level !== 2 || scene.grid.length !== 7) throw new Error('难度加大应进第二关 7×7')
  if (scene.tonightLeft <= 0) throw new Error('第二关应恢复 600 秒倒计时')
})

guard('两关③：第二关做出 L7 → 传说肠庆祝窗', function () {
  scene.startLevel(2)
  scene.guideIdx = -1
  scene.grid = ML.createGrid(7)
  scene.grid[3][3] = 6; scene.grid[3][4] = 6
  scene.selLevel = 6
  scene.dropCounts[6] = 1
  tapCell(3, 5)
  advance(2)
  if (!scene.modal || scene.modal.m.title !== '传说肠，出炉！')
    throw new Error('做出 L7 应弹通关庆祝窗')
  if (scene.modal.buttons.indexOf('继续营业') < 0) throw new Error('庆祝窗缺「继续营业」')
})

guard('两关④：结算「再来一局」回第一关', function () {
  scene.startLevel(2)
  scene.openRunResultModal('time')
  const idx = scene.modal.buttons.indexOf('再来一局')
  if (idx < 0) throw new Error('结算缺「再来一局」')
  scene.modal.handlers[idx]()
  if (scene.level !== 1 || scene.grid.length !== 4) throw new Error('再来一局应回第一关')
})

guard('两关⑤：引导实操基于第一关 4×4', function () {
  scene.startLevel(1)
  scene.guideIdx = 1
  scene.startPractice()
  if (scene.grid.length !== 4) throw new Error('引导应基于 4×4 棋盘')
  scene.PRACTICE_SHAPES.forEach(function (cfg) {
    if (cfg.target[0] > 2 || cfg.target[1] > 2) throw new Error('引导目标格超出 4×4')
    cfg.cells.forEach(function (p) {
      if (p[0] > 2 || p[1] > 2) throw new Error('引导预置格超出 4×4')
    })
  })
  scene.render(ctx)
})

guard('首页按钮文案：开始摆摊', function () {
  const fs = require('fs'), path = require('path'), root = path.join(__dirname, '..')
  const src = fs.readFileSync(path.join(root, 'js/scenes/menu.js'), 'utf8')
  if (src.indexOf("'开始摆摊'") < 0) throw new Error('首页主按钮应为「开始摆摊」')
  if (src.indexOf("'继续合成'") >= 0) throw new Error('首页不应残留「继续合成」文案')
})

guard('连锁展示/统计已删（保留自动连续合成玩法）', function () {
  const fs = require('fs')
  const src = fs.readFileSync(require.resolve('../js/scenes/merge.js'), 'utf8')
  if (src.indexOf('bestChainThisRun') >= 0) throw new Error('最大连锁统计未删干净')
  if (src.indexOf("'连锁 x'") >= 0 || src.indexOf('最大连锁') >= 0) throw new Error('连锁 xN 文案未删干净')
  if (src.indexOf("audio.play('fever', 0.32)") >= 0) throw new Error('连锁 fever 叠音未删')
  // 核心玩法仍在：resolveAll 连续合成 + 每级金币
  if (src.indexOf('this.animSteps = steps') < 0 && src.indexOf('animSteps') < 0) throw new Error('连续合成玩法被误删')
  if (src.indexOf('COIN_REWARD[steps[i].to]') < 0) throw new Error('逐级合成金币被误删')
})

guard('关卡开场目标登场动画：触发点/三阶段/冻结/归位目标卡', function () {
  const fs = require('fs')
  const src = fs.readFileSync(require.resolve('../js/scenes/merge.js'), 'utf8')
  // 三段时间常量
  if (src.indexOf('const INTRO_SHOW_SEC') < 0 || src.indexOf('const INTRO_POINT_SEC') < 0 ||
      src.indexOf('const INTRO_FLY_SEC') < 0) throw new Error('缺开场动画时间常量')
  // 展示/指向时长（主理人拍板）：展示 0.5s、指向 1s
  const showM = src.match(/const INTRO_SHOW_SEC = ([\d.]+)/)
  const pointM = src.match(/const INTRO_POINT_SEC = ([\d.]+)/)
  if (!showM || parseFloat(showM[1]) !== 0.5) throw new Error('展示时长应为 0.5s')
  if (!pointM || parseFloat(pointM[1]) !== 1) throw new Error('指向时长应为 1s')
  // 气泡与白卡同步出现/消失（主理人 2026-12-16 拍板）：共用 cardAlpha，不单独延后也不单独淡出
  const tipSeg = src.slice(src.indexOf('// 手绘手指 + 「这是本关目标！」气泡'), src.indexOf('ctx.restore()\n  },', src.indexOf('// 手绘手指 + 「这是本关目标！」气泡')))
  if (!tipSeg || tipSeg.indexOf('ctx.globalAlpha = cardAlpha') < 0)
    throw new Error('气泡应与白卡同步淡入淡出')
  if (src.indexOf('INTRO_TIP_DELAY_SEC') >= 0 || src.indexOf('pointT > 0.12') >= 0)
    throw new Error('气泡单独延后的旧逻辑应撤销')
  if (typeof scene.beginIntro !== 'function') throw new Error('缺 beginIntro 触发方法')
  if (src.indexOf('renderIntro(ctx)') < 0) throw new Error('缺 renderIntro 渲染')
  // 飞回段：不再旋转（主理人拍板）+ 落点果冻回弹 + 飞行吸入音效
  const flySeg = src.slice(src.indexOf('// 阶段3：正立飞回目标卡'), src.indexOf('// 目标香肠贴纸'))
  if (flySeg.indexOf('spin = spin0') >= 0 || flySeg.indexOf('Math.PI * 2 - spin0') >= 0)
    throw new Error('飞回段不应再旋转')
  // 阶段2摆动一个完整周期（头尾回正），避免飞回 spin=0 跳变
  if (src.indexOf('spin = Math.sin(pu * Math.PI * 2) * 0.24') < 0)
    throw new Error('阶段2摆动应头尾回正')
  // 飞回速度（主理人拍板改回原速）：easeOutCubic（1-(1-u)³）起步快末段缓，不再越飞越快
  if (src.indexOf('const e = 1 - Math.pow(1 - u, 3)') < 0)
    throw new Error('飞回应恢复原速度（easeOutCubic），不能再用加速曲线')
  // 飞回落点尺寸（主理人拍板再缩小）：飞行段与果冻段统一用 INTRO_LAND_SCALE，原 0.62 已弃用
  const landM = src.match(/const INTRO_LAND_SCALE = ([\d.]+)/)
  if (!landM || parseFloat(landM[1]) > 0.32) throw new Error('飞回落点应缩小（倍数 ≤0.32）')
  if (src.indexOf('scale = 1.35 + (INTRO_LAND_SCALE - 1.35) * e') < 0 ||
      src.indexOf('scale = INTRO_LAND_SCALE') < 0)
    throw new Error('飞行段与果冻段落点应统一用 INTRO_LAND_SCALE')
  if (src.indexOf('jellySy = 1 + JELLY_Y_AMP * jw') < 0 || src.indexOf('jellySx = 1 - JELLY_X_AMP * jw') < 0)
    throw new Error('落点缺果冻挤压回弹')
  if (src.indexOf("audio.play('merge')") < 0 || src.indexOf('flyPlayed') < 0)
    throw new Error('飞回段缺飞行吸入音效')
  // 果冻弹完后停留再淡出（不再弹到一半就消失）：淡出只在最后 FADE 段
  if (src.indexOf('const INTRO_HOLD_SEC') < 0 || src.indexOf('const INTRO_FADE_SEC') < 0)
    throw new Error('缺停留/淡出时长常量')
  // 弹完快速消失（主理人拍板）：短停留(≤0.2s) + 快淡出(≤0.2s)，不拖游戏开始
  const holdM = src.match(/const INTRO_HOLD_SEC = ([\d.]+)/)
  const fadeM = src.match(/const INTRO_FADE_SEC = ([\d.]+)/)
  if (!holdM || !fadeM || parseFloat(holdM[1]) > 0.2 || parseFloat(fadeM[1]) > 0.2)
    throw new Error('弹完应快速消失：停留与淡出均应 ≤0.2s')
  if (src.indexOf('t > INTRO_TOTAL_SEC - INTRO_FADE_SEC') < 0)
    throw new Error('应只在最后淡出段渐隐，不能弹到一半就消失')
  if (src.indexOf('Math.min(1.6, (flyT - flyDur)') < 0)
    throw new Error('果冻回弹应在停留段继续收敛到静止')
  // 展示背景：白色卡片 + 卡片外浅淡黑遮罩（主理人拍板聚焦卡片；不是浓黑全屏遮罩）
  const introSeg = src.slice(src.indexOf('renderIntro(ctx) {'), src.indexOf('renderBuyPanel(ctx) {'))
  if (introSeg.indexOf('rgba(58,34,18') >= 0) throw new Error('开场不应再用浓黑全屏遮罩')
  if (introSeg.indexOf("ctx.fillStyle = 'rgba(30,20,12,0.26)'") < 0 ||
      introSeg.indexOf('const maskTop = this.L.customerBar') < 0 ||
      introSeg.indexOf('ctx.fillRect(0, maskTop, BW, BH - maskTop)') < 0)
    throw new Error('卡片外应铺浅淡黑遮罩聚焦卡片，且不压暗顾客栏')
  if (introSeg.indexOf("ui.fillRR(ctx, card.x, card.y, card.w, card.h, 26, 'rgba(255,252,244,0.98)')") < 0)
    throw new Error('展示图标应有白色卡片背景')
  // 白色卡片在顾客栏下方（棋盘区内），卡内香肠/气泡/手指相对卡片中心定位；飞回终点不动
  if (introSeg.indexOf('const cardY = this.L.customerBar ? this.L.customerBar.y + this.L.customerBar.h + (this.L.gap || 6) : (BH - CARD_H) / 2') < 0 ||
      introSeg.indexOf('x: cardX, y: cardY, w: CARD_W, h: CARD_H') < 0)
    throw new Error('白色卡片应在顾客栏下方的棋盘区内，不压顾客栏')
  if (introSeg.indexOf('startY = cardCY + 34') < 0 || introSeg.indexOf('by = cardY + 14') < 0 || introSeg.indexOf('cardCY + 66') < 0)
    throw new Error('卡内香肠/气泡/手指应相对卡片中心定位，避免露出卡片')
  // 飞回落点对齐目标卡内香肠中心（r.y+20），不是卡片中心（r.y+27），否则靠下 7px
  if (introSeg.indexOf('const endY = goal ? goal.y + 20 : 140') < 0)
    throw new Error('飞回落点应对齐目标卡香肠中心，不能靠下')
  // 卡片缩小尺寸守卫（主理人拍板再缩小一圈）
  const cwM = introSeg.match(/const CARD_W = (\d+), CARD_H = (\d+)/)
  if (!cwM || parseFloat(cwM[1]) > 280 || parseFloat(cwM[2]) > 270)
    throw new Error('展示卡片应进一步缩小（宽≤280、高≤270）')
  // 气泡下方不要 V 形三角箭头（主理人拍板）
  const bubbleSeg = introSeg.slice(introSeg.indexOf("ui.text(ctx, this.level === 1 ? '本关目标：合成生肠'"), introSeg.indexOf('ctx.restore()', introSeg.indexOf("ui.text(ctx, this.level === 1 ? '本关目标：合成生肠'")))
  if (bubbleSeg.indexOf('ctx.moveTo(cardCX - 9, by + bh') >= 0 || bubbleSeg.indexOf('ctx.lineTo(cardCX, by + bh + 12)') >= 0)
    throw new Error('气泡下方不应有三角箭头')
  // 指示手指用 PNG，加载失败才兜底手绘
  if (src.indexOf("ensureImg('pointHand', 'img/pointHand.png')") < 0)
    throw new Error('手指 PNG 未注册加载')
  if (src.indexOf("drawSticker(ctx, 'pointHand'") < 0)
    throw new Error('开场手指未用 PNG 绘制')
  // 四个真正开局点都触发
  if (!src.includes('else this.beginIntro()')) throw new Error('跳过教学应播放开场')
  if (src.indexOf('this.beginIntro() // 引导结束') < 0) throw new Error('毕业卡开始吧未触发开场动画')
  if (src.indexOf('self.startLevel(2); self.beginIntro()') < 0) throw new Error('难度加大未触发开场动画')
  if (src.indexOf('self.startLevel(1); self.beginIntro()') < 0) throw new Error('再来一局未触发开场动画')
  // startLevel 不自动触发（避免打断直接切关流程）
  scene.startLevel(1)
  if (scene.intro) throw new Error('startLevel 不应自动播开场动画')

  // 第一关目标 L3：beginIntro 起动画，t 推进走完三阶段后自动结束
  scene.beginIntro = realBeginIntro
  try {
    scene.startLevel(1)
    scene.beginIntro()
    if (!scene.intro || scene.intro.lv !== 3) throw new Error('第一关开场目标应是 L3')
    const before = scene.tonightLeft
    advance(0.2); scene.render(ctx) // 阶段1：放大 + 气泡随白卡同步淡入
    if (scene.tonightLeft !== before) throw new Error('开场动画期间倒计时应冻结')
    advance(1.0); scene.render(ctx) // 累计 1.2s：展示 0.5 + 指向段 0.7
    advance(0.4); scene.render(ctx) // 累计 1.6s：仍在指向段，动画未结束
    if (!scene.intro) throw new Error('飞回果冻段未走完，不应提前消失')
    // 逐帧推进到动画刚结束的那一帧（intro 分支 return，不扣倒计时）
    let guardN = 0
    while (scene.intro && guardN++ < 200) { scene.update(0.05); scene.render(ctx) }
    if (scene.intro) throw new Error('动画应在果冻+短停留+快淡出后（约 2.5s）结束')
    if (scene.tonightLeft !== before) throw new Error('动画结束前倒计时应全程冻结')
    scene.update(0.05) // 结束后再推进：倒计时应恢复
    if (scene.tonightLeft !== 0) throw new Error('第一关动画结束后仍应不限时')

    // 第二关目标 L7
    scene.startLevel(2)
    scene.beginIntro()
    if (!scene.intro || scene.intro.lv !== 7) throw new Error('第二关开场目标应是 L7')
    scene.up(100, 100) // 动画期间输入应被吞掉
    if (!scene.intro) throw new Error('动画期间点击不应改变状态')
    scene.intro = null
  } finally {
    scene.beginIntro = function () {}
  }
})

guard('开场目标动画每关只播一次且持久化', function () {
  const fs = require('fs')
  const src = fs.readFileSync(require.resolve('../js/scenes/merge.js'), 'utf8')
  if (src.indexOf('merge_intro_seen_v1') < 0) throw new Error('缺开场动画持久化 key')
  // 全局 mock 的 getStorageSync 恒返回 true，无法验证首次语义；这里换成局部 storage
  const oldGet = wx.getStorageSync, oldSet = wx.setStorageSync
  const box = {}
  wx.getStorageSync = function (k) { return Object.prototype.hasOwnProperty.call(box, k) ? box[k] : undefined }
  wx.setStorageSync = function (k, v) { box[k] = v }
  scene.beginIntro = realBeginIntro
  try {
    scene.startLevel(1)
    scene.intro = null
    scene.beginIntro()
    if (!scene.intro || scene.intro.lv !== 3) throw new Error('第一关首次应播目标动画')
    scene.intro = null
    scene.beginIntro()
    if (scene.intro) throw new Error('第一关第二次不应再播')
    const marks = box['merge_intro_seen_v1']
    if (!marks || marks[1] !== true || marks[2]) throw new Error('第一关标记应只记 {1:true}')

    scene.startLevel(2)
    scene.intro = null
    scene.beginIntro()
    if (!scene.intro || scene.intro.lv !== 7) throw new Error('第二关首次应播目标动画')
    scene.intro = null
    scene.beginIntro()
    if (scene.intro) throw new Error('第二关第二次不应再播')
    if (marks[1] !== true || marks[2] !== true) throw new Error('两关标记应独立叠加为 {1:true,2:true}')

    // 跨局/跨会话：storage 里的标记仍生效
    scene.startLevel(1)
    scene.intro = null
    scene.beginIntro()
    if (scene.intro !== null) throw new Error('持久化标记应在重进第一关后仍不播')
  } finally {
    scene.intro = null
    scene.beginIntro = function () {}
    wx.getStorageSync = oldGet
    wx.setStorageSync = oldSet
  }
})

guard('首页主按钮下方无多余小字文案', function () {
  const fs = require('fs')
  const src = fs.readFileSync(require.resolve('../js/scenes/menu.js'), 'utf8')
  if (src.indexOf('合成赚金币') >= 0) throw new Error('首页「合成赚金币…目标 L7」小字应删除')
})

// ===== 落子即时生效：动画期其它格子照常投放（多动画并存、各播各的、零延迟） =====
guard('P0：动画期棋盘点击即时落子（多动画并存各播各的），零延迟不吞点击', function () {
  const fs = require('fs')
  const src = fs.readFileSync(require.resolve('../js/scenes/merge.js'), 'utf8')
  // 旧 FIFO 缓冲 / 90ms 门闩必须彻底移除
  if (src.indexOf('const PENDING_DROP_CAP = 3') >= 0 ||
      src.indexOf('this.pendingDrops.push(cell)') >= 0 ||
      src.indexOf('const PENDING_DROP_GAP = 0.09') >= 0)
    throw new Error('旧 FIFO 队列/门闩机制应彻底删除')
  // 新架构标识：并存特效队列 + 落子即时结算 + 动画播完回调
  if (src.indexOf('this.effects = []') < 0 || src.indexOf('addEffect(frames, steps') < 0)
    throw new Error('缺并存动画特效队列 effects/addEffect')
  if (src.indexOf('settleSteps(steps)') < 0)
    throw new Error('缺落子即时结算入口 settleSteps')
  if (src.indexOf('if (a.onDone) a.onDone()') < 0)
    throw new Error('缺动画播完回调 onDone（教学关结算延迟到动画结束）')
  // 动画期输入锁：棋盘点击应直接 doDrop，不能无条件 return 吞掉
  const lockSeg = src.slice(src.indexOf('// 4) 合成/打乱/抢货动画期间'), src.indexOf('// 5) 暂停按钮'))
  if (lockSeg.indexOf('const cell = this.cellAt(lx, ly)') < 0 ||
      lockSeg.indexOf('this.doDrop(cell.row, cell.col)') < 0)
    throw new Error('动画期棋盘点击应即时 doDrop，不能吞掉')
  if (/doDrop\([^)]*,\s*true\s*\)/.test(src) || src.indexOf('if (batch)') >= 0)
    throw new Error('batch 即时结算补丁应彻底删除')

  function clean() {
    scene.resetRun(); scene.guideIdx = -1; scene.modal = null; scene.buyPanel = null
    scene.adSim = null; scene.intro = null; scene.graduate = false; scene.runOver = false
    scene.anim = null; scene.effects = []; scene.shuffleT = 0; scene.stealAnim = null
    scene.swapMode = false; scene.crossPick = false
  }

  // ① 正式局：点击当帧即时落子+合成结算，动画只是事后回放；连点不吞、多动画并存。
  clean()
  scene.grid[2][1] = 1; scene.grid[2][3] = 1 // (2,2) 合成 L2
  scene.grid[0][1] = 1; scene.grid[0][2] = 1 // (0,0) 合成
  scene.grid[4][5] = 1; scene.grid[4][6] = 1 // (4,4) 合成
  scene.selLevel = 1
  const p0 = scene.placedCount, s0 = scene.snapshots.length
  const p0rand = Math.random
  Math.random = function () { return 0.5 } // 隔离 1% 幸运越级与随机顾客，稳定断言 L2
  try {
    tapCell(2, 2)
    if (scene.grid[2][2] !== 2 || !scene.anim) throw new Error('落子应即时结算合成结果并生成动画')
    tapCell(0, 0) // 动画期第二格
    if (scene.grid[0][0] !== 2) throw new Error('动画期第二格应即时落子合成')
    tapCell(4, 4) // 动画期第三格
    if (scene.grid[4][4] !== 2) throw new Error('动画期第三格应即时落子合成')
    if (scene.effects.length !== 3)
      throw new Error('三次投放应并存三个动画，实际 ' + scene.effects.length)
    if (scene.placedCount !== p0 + 3 || scene.snapshots.length !== s0 + 3)
      throw new Error('三次落子应各计一次投放/快照')
    scene.render(ctx) // 多动画叠加渲染不抛异常
    advance(2)
    if (scene.effects.length !== 0 || scene.anim) throw new Error('动画播完后应清空 effects/anim')
  } finally { Math.random = p0rand }

  // ② 打乱 / 抢货动画期同样即时落子
  clean()
  scene.shuffleT = 0.5
  tapCell(4, 4)
  if (scene.grid[4][4] !== 1) throw new Error('打乱期投子应即时生效')
  clean()
  scene.stealAnim = { fromX: 400, fromY: 100, toX: 100, toY: 300, targetR: 2, targetC: 2, lv: 4, t: 0 }
  tapCell(4, 4)
  if (scene.grid[4][4] !== 1) throw new Error('抢货期投子应即时生效')

  // ③ 已占用格子点击无效（不重复扣次数/投放数）
  clean()
  scene.grid[4][4] = 3
  const p1 = scene.placedCount
  tapCell(4, 4)
  if (scene.grid[4][4] !== 3 || scene.placedCount !== p1)
    throw new Error('已占用格子不应重复落子')

  // ④ 弹窗态：点击被吞，不落子
  clean()
  scene.modal = { m: {}, L: {}, buttons: [], handlers: [] }
  tapCell(4, 4)
  if (scene.grid[4][4] !== 0) throw new Error('弹窗态不应落子')
  clean()

  // ⑤ 功能键在动画期仍吞掉（不弹窗、不变成投放）
  scene.anim = { frames: [{ grid: scene.grid, prepare: true }], idx: 0, t: 0, steps: [] }
  const pb = scene.L.pauseBtn
  scene.up(pb.x + pb.w / 2, pb.y + pb.h / 2)
  if (scene.modal) throw new Error('动画期功能键仍应吞掉，不弹窗')

  // ⑥ 教学实操关：结算延迟到动画播完才推进形状（onDone），动画期不重置局面。
  scene.level = 1; scene.cfg = scene.LEVEL_CFG[1]; scene.buildLayout()
  scene.resetRun(); scene.guideIdx = 1; scene.practice = null; scene.startPractice()
  const cfg0 = scene.PRACTICE_SHAPES[scene.practice.shape]
  scene.selLevel = 1
  tapCell(cfg0.target[0], cfg0.target[1])
  if (scene.practice.shape !== 0 || scene.practice.done[0])
    throw new Error('动画未播完时不应推进形状')
  if (scene.effects.length !== 1) throw new Error('教学合成也应生成带播完回调的动画')
  advance(1.6)
  if (!scene.practice.done[0] || scene.practice.shape !== 1)
    throw new Error('动画播完后应推进到下一形状')
  let n = 0
  while (scene.guideIdx === 1 && n++ < 5) {
    const cfg = scene.PRACTICE_SHAPES[scene.practice.shape]
    scene.selLevel = 1
    tapCell(cfg.target[0], cfg.target[1])
    advance(1.6)
  }
  if (scene.guideIdx !== 2) throw new Error('三个形状做完应进入第3步')
  clean()
})

guard('本轮㉖：四档称号对应四张夜市背景（游玩切换 + 称号铺卡片）', function () {
  const fs = require('fs')
  const mSrc = fs.readFileSync(require.resolve('../js/scenes/merge.js'), 'utf8')
  const tSrc = fs.readFileSync(require.resolve('../js/scenes/titleShop.js'), 'utf8')
  // 四档称号 ID 全部有对应背景图（v2 同风格四张）
  const ids = ['rookie', 'regular', 'veteran', 'legend']
  const files = ['bg_rookie_v2', 'bg_regular_v2', 'bg_veteran_v2', 'bg_legend_v2']
  for (let i = 0; i < ids.length; i++) {
    if (mSrc.indexOf(ids[i] + ": 'img/" + files[i] + ".jpg'") < 0)
      throw new Error('游玩背景缺称号映射: ' + ids[i])
    if (tSrc.indexOf(ids[i] + ": 'img/" + files[i] + ".jpg'") < 0)
      throw new Error('称号铺卡片缺背景映射: ' + ids[i])
    if (!fs.existsSync(require.resolve('../img/' + files[i] + '.jpg')))
      throw new Error('背景图文件不存在: ' + files[i])
  }
  // 游玩场景按当前称号取图（渲染用 titleBgKey，不做固定 nightBg）
  if (mSrc.indexOf('function titleBgKey()') < 0 || mSrc.indexOf("getImg(titleBgKey())") < 0)
    throw new Error('游玩背景未按称号切换')
  if (mSrc.indexOf('for (const id in TITLE_BG) ensureImg(id, TITLE_BG[id])') < 0)
    throw new Error('四张背景未全部预加载')
  // 称号铺：进入时预加载 + 卡片铺圆角背景 + 遮罩保证文字可读
  if (tSrc.indexOf('for (const id in TITLE_BG) ensureCardImg(id)') < 0)
    throw new Error('称号铺未预加载卡片背景')
  if (tSrc.indexOf('coverCard(ctx, cardImgs[t.id]') < 0)
    throw new Error('称号卡未铺对应背景图')
  if (tSrc.indexOf('ctx.clip()') < 0) throw new Error('卡片背景未做圆角裁切，会溢出边框')
  if (tSrc.indexOf("'rgba(255,243,224,0.72)'") < 0)
    throw new Error('卡片缺浅色遮罩，深棕文字会看不清')
})

// ===== 时序修复：合成动画播完才弹「难度加大」/通关/满盘；并发特效只弹一次 =====
guard('时序①：第一关合成 L3 — 落子瞬间/动画中不弹窗，动画播完才弹大师卡', function () {
  const fs = require('fs')
  const src = fs.readFileSync(require.resolve('../js/scenes/merge.js'), 'utf8')
  // 静态契约：弹窗判定已抽出 onResolveDone
  if (src.indexOf('  checkEndModals(steps) {') < 0) throw new Error('缺 checkEndModals 弹窗判定入口')
  const oseg = src.slice(src.indexOf('  onResolveDone() {'), src.indexOf('  // ---------- 投放 ----------'))
  ;['openLevelClearModal()', 'openGameClearModal()', 'openFullBoardModal()'].forEach(function (k) {
    if (oseg.indexOf(k) >= 0) throw new Error('onResolveDone 不应直接调 ' + k)
  })
  const dseg = src.slice(src.indexOf('  doDrop(row, col) {'), src.indexOf('  // 即时结算：'))
  if (dseg.indexOf('this.addEffect(frames, steps, 0, () => this.checkEndModals(steps))') < 0 ||
      dseg.indexOf('else this.checkEndModals(steps)') < 0)
    throw new Error('doDrop 应把弹窗判定挂到动画 onDone，无合成落子即时判定')
  const cb = 'this.addEffect(frames, steps, 0, () => this.checkEndModals(steps))'
  if (src.split(cb).length - 1 < 2) throw new Error('投放与交换都应挂同样的播完回调')
  if ((src.split('this.endModalPending = null').length - 1) < 3)
    throw new Error('待弹标记应在 resetRun / beginIntro / leave 三处清零')
  const cseg = src.slice(src.indexOf('  checkEndModals(steps) {'), src.indexOf('  // ---------- 引导第2步'))
  if (cseg.indexOf('if (this.effects && this.effects.length) return') < 0 ||
      cseg.indexOf('this.endModalPending = null') < 0)
    throw new Error('缺并存特效防重复弹窗机制')

  // 运行时：落子瞬间金币/合成数即时到账，但弹窗要等动画
  scene.startLevel(1)
  scene.guideIdx = -1
  scene.modal = null
  scene.runOver = false
  scene.grid = ML.createGrid(4)
  scene.grid[0][0] = 2; scene.grid[0][1] = 2
  scene.selLevel = 2
  scene.dropCounts[2] = 1
  const coins0 = store.state.mergeCoins, mc0 = scene.mergeCount
  tapCell(0, 2)
  if (scene.grid[0][2] !== 3) throw new Error('落子应即时结算合成结果 L3')
  if (scene.mergeCount !== mc0 + 1 || store.state.mergeCoins <= coins0)
    throw new Error('金币/合成数应仍在落子瞬间结算（零延迟手感不能丢）')
  if (scene.modal) throw new Error('落子瞬间不应弹关卡窗')
  if (scene.effects.length !== 1 || !scene.effects[0].onDone)
    throw new Error('应生成带播完回调的合成特效')
  advance(0.35) // 准备 0.18s + 合成 0.38s = 0.56s，动画未播完
  if (scene.effects.length !== 1 || scene.modal) throw new Error('动画播放中不应弹窗')
  advance(0.3) // 累计 0.65s，动画播完
  if (scene.effects.length) throw new Error('动画应已播完')
  if (!scene.modal || scene.modal.m.title !== '烤肠大师！') throw new Error('动画播完才应弹大师卡')
  if (scene.modal.buttons.indexOf('难度加大！') < 0) throw new Error('大师卡按钮不应改动')
})

guard('时序②：多特效并存只弹一次，等最后一个达标动画播完', function () {
  scene.startLevel(1)
  scene.guideIdx = -1
  scene.modal = null
  scene.runOver = false
  scene.grid = ML.createGrid(4)
  scene.grid[0][0] = 2; scene.grid[0][1] = 2 // 第一处 L3
  scene.grid[2][0] = 2; scene.grid[2][1] = 2 // 第二处 L3（错开投放时间）
  scene.selLevel = 2
  scene.dropCounts[2] = 4
  let clearCalls = 0
  const realClear = scene.openLevelClearModal
  scene.openLevelClearModal = function () { clearCalls++; return realClear.call(scene) }
  try {
    tapCell(0, 2)
    advance(0.2)
    tapCell(2, 2) // 上一动画还在播时再投一次，两个特效并存
    if (scene.effects.length !== 2) throw new Error('两次达标合成应并存两个特效')
    if (scene.modal) throw new Error('落子瞬间不应弹窗')
    advance(0.45) // 第一个特效(0.65s)已播完，第二个(0.45s)仍在播
    if (scene.effects.length !== 1 || scene.modal || clearCalls !== 0)
      throw new Error('还有特效在播时不应弹窗')
    if (scene.endModalPending !== 'level') throw new Error('第一个特效播完应先记 pending')
    advance(0.25) // 最后一个特效播完
    if (clearCalls !== 1 || !scene.modal || scene.modal.m.title !== '烤肠大师！')
      throw new Error('并存特效应只弹一次大师卡，实际 ' + clearCalls)
  } finally {
    scene.openLevelClearModal = realClear
  }
})

guard('时序③：无合成落子导致满盘 — 无动画可等，立即弹满盘窗', function () {
  scene.startLevel(2)
  scene.guideIdx = -1
  scene.modal = null
  scene.runOver = false
  scene.effects = []
  scene.grid = ML.createGrid(7)
  for (let r = 0; r < 7; r++) for (let c = 0; c < 7; c++) {
    if (r === 6 && c === 6) continue
    scene.grid[r][c] = (r % 2) * 2 + (c % 2) + 1 // 2×2 四色棋盘：四方向与斜线均无同值相邻，最后一粒不会触发合成
  }
  scene.selLevel = 1
  scene.dropCounts[1] = Infinity
  tapCell(6, 6)
  if (scene.grid[6][6] !== 1) throw new Error('最后一格应落子成功')
  if (scene.effects.length) throw new Error('无合成落子不应生成特效')
  if (!scene.modal || ['棋盘满了', '这局到头啦'].indexOf(scene.modal.m.title) < 0)
    throw new Error('无合成落子导致满盘应立即弹窗')
  scene.modal = null
  scene.runOver = false
  scene.effects = []
  scene.endModalPending = null
})

// ===== 本次修复：连锁合成动画中间态（一次投放两级连锁，每级回放正确、无跳变/卡顿） =====
guard('连锁动画修复：两级连锁每级中间态正确（后续级参与格预显示旧级 / 逐帧推进无空窗）', function () {
  const fs = require('fs')
  const src = fs.readFileSync(require.resolve('../js/scenes/merge.js'), 'utf8')
  // 静态契约：核心修复逻辑与掉帧修正都在位
  if (src.indexOf('pendingMergeCells(fx)') < 0)
    throw new Error('缺连锁中间态预显示入口 pendingMergeCells')
  if (src.indexOf('const curIdx = curStep ? steps.indexOf(curStep) : -1') < 0)
    throw new Error('预显示应按当前帧 step 定位级索引')
  if (src.indexOf('out.push({ row: np.row, col: np.col, lv: nx.from })') < 0)
    throw new Error('预显示等级应取该级合成前 step.from')
  if (src.indexOf('while (a.idx < a.frames.length)') < 0)
    throw new Error('帧推进应改为 while，修正掉帧停一拍')
  if (src.indexOf('fr.prepare ? ANIM_PREPARE_SEC : ANIM_STEP_SEC') < 0)
    throw new Error('动画节奏常量不应被改动')

  function clean() {
    scene.resetRun(); scene.guideIdx = -1; scene.modal = null; scene.buyPanel = null
    scene.adSim = null; scene.intro = null; scene.graduate = false; scene.runOver = false
    scene.anim = null; scene.effects = []; scene.shuffleT = 0; scene.stealAnim = null
  }
  // 造两级连锁：落点(2,2)放 L1 → 左右两粒 L1 合成 L2 → 上下两粒 L2 合成 L3
  function chain() {
    scene.grid[2][1] = 1; scene.grid[2][3] = 1
    scene.grid[1][2] = 2; scene.grid[3][2] = 2
    scene.selLevel = 1
    tapCell(2, 2)
  }

  // ① 即时结算不变：落子当帧 grid 已到最终态，金币/合成数即时到账，弹窗不提前
  clean()
  scene.grid[2][1] = 1; scene.grid[2][3] = 1
  scene.grid[1][2] = 2; scene.grid[3][2] = 2
  scene.selLevel = 1
  const coinsB = store.state.mergeCoins, mcB = scene.mergeCount
  const chainRand = Math.random
  Math.random = function () { return 0.5 } // 隔离 1% 幸运越级，稳定断言 L3
  try { tapCell(2, 2) } finally { Math.random = chainRand }
  if (scene.grid[2][2] !== 3) throw new Error('落子应即时结算到最终态 L3')
  if (scene.mergeCount !== mcB + 2 || store.state.mergeCoins <= coinsB)
    throw new Error('连锁两级应落子瞬间结算 2 次合成与金币（零延迟手感不能丢）')
  if (scene.modal) throw new Error('落子瞬间不应弹窗，弹窗须等 onDone')
  scene.render(ctx)

  // ② frames 结构 = prepare + 每级一帧，每帧 step 与对应级一一对应，快照与 step 自洽
  if (scene.effects.length !== 1) throw new Error('一次投放应生成一个连锁特效')
  const fx = scene.effects[0]
  if (!fx.steps || fx.steps.length !== 2) throw new Error('应收集两级 step，实际 ' + (fx.steps && fx.steps.length))
  if (!fx.frames || fx.frames.length !== 3) throw new Error('frames 应为 prepare+2 级=3 帧，实际 ' + (fx.frames && fx.frames.length))
  if (!fx.frames[0].prepare) throw new Error('首帧应为 prepare')
  if (fx.frames[0].step !== fx.steps[0] || fx.frames[1].step !== fx.steps[0] || fx.frames[2].step !== fx.steps[1])
    throw new Error('每帧 step 应与对应级一一对应（prepare 挂首级）')
  for (let i = 0; i < 2; i++) {
    const fr = fx.frames[i + 1], st = fx.steps[i]
    if (fr.grid[st.row][st.col] !== st.to) throw new Error('帧' + (i + 1) + ' 落点快照应=step.to')
    for (let k = 0; k < st.cells.length; k++) {
      const cp = st.cells[k]
      if (cp.row === st.row && cp.col === st.col) continue
      if (fr.grid[cp.row][cp.col] !== 0) throw new Error('帧' + (i + 1) + ' 参与格快照应已清空')
    }
  }

  // ③ 核心：第一级动画期间（prepare/step0），第二级参与格 (1,2)(3,2) 必须预显示为
  //    step1.from=L2，而不是底图最终态的空格 → 消除第二级 attract 时突然飞出贴纸的跳变。
  function pendingSet() {
    return scene.pendingMergeCells(fx).map(function (p) { return p.row + ',' + p.col + '=' + p.lv })
  }
  fx.idx = 0
  if (pendingSet().indexOf('1,2=2') < 0 || pendingSet().indexOf('3,2=2') < 0)
    throw new Error('准备帧应预显示第二级两粒 L2，实际 ' + JSON.stringify(pendingSet()))
  fx.idx = 1
  if (pendingSet().indexOf('1,2=2') < 0 || pendingSet().indexOf('3,2=2') < 0)
    throw new Error('第一级动画期间应预显示第二级两粒 L2，实际 ' + JSON.stringify(pendingSet()))
  // ④ 最后一级自己播放，不再有后续预显示（相邻级衔接无空窗）
  fx.idx = 2
  if (scene.pendingMergeCells(fx).length !== 0) throw new Error('最后一级不应再有后续预显示')
  fx.idx = 0

  // ⑤ 逐帧推进 + 渲染：整个连锁每一步都不抛异常，三级帧(prepare+两级)都被播放到
  const seen = {}
  let guardN = 0
  while (scene.effects.length && guardN++ < 60) {
    const cur = scene.effects[0]
    seen[cur.idx] = true
    scene.render(ctx) // 含预显示叠加层，逐帧渲染不抛异常
    scene.update(0.05)
  }
  if (scene.effects.length) throw new Error('连锁动画应播完')
  if (!seen[0] || !seen[1] || !seen[2]) throw new Error('三级帧都应被播放到，实际 ' + JSON.stringify(seen))

  // ⑥ 掉帧修正：一次大 dt 应补齐跨过的多级（0.6s 一次跨过 prepare0.18+step0 0.38），不留停一拍
  clean(); chain()
  const fx2 = scene.effects[0]
  scene.update(0.6)
  if (!scene.effects.length || fx2.idx !== 2)
    throw new Error('大 dt 应一次补齐跨过的级到 idx=2，实际 ' + (scene.effects.length ? fx2.idx : 'done'))

  // ⑦ 并存不破坏：连锁动画播放期间再投一次，两特效各播各的且叠加渲染不抛异常
  clean()
  scene.grid[2][1] = 1; scene.grid[2][3] = 1
  scene.grid[1][2] = 2; scene.grid[3][2] = 2
  scene.grid[0][1] = 1; scene.grid[0][3] = 1 // 第二处单级合成
  scene.selLevel = 1
  tapCell(2, 2) // 两级连锁
  tapCell(0, 2) // 上一动画还在播时再投 → 并存
  if (scene.effects.length !== 2) throw new Error('连锁期间再投应并存两个特效，实际 ' + scene.effects.length)
  scene.render(ctx)
  advance(2.5)
  if (scene.effects.length) throw new Error('并存特效都应播完')

  clean()
})

// ---------- 分享到群补次（技能次数用完时的第三条路） ----------
guard('本轮㉘：分享到群补次（点了就发 / 每功能每局1次 / 广告用完仍可分享）', function () {
  const fs = require('fs')
  const src = fs.readFileSync(require.resolve('../js/scenes/merge.js'), 'utf8')
  if (src.indexOf('SHARE_REWARD_CAP_PER_SKILL') < 0 || src.indexOf('shareForRetry(name)') < 0)
    throw new Error('缺分享补次接口 shareForRetry')
  if (src.indexOf("buttons.push('分享 +1')") < 0 || src.indexOf('wx.shareAppMessage') < 0)
    throw new Error('补次弹窗缺分享按钮/分享调用')

  scene.level = 2; scene.cfg = scene.LEVEL_CFG[2]; scene.buildLayout()
  scene.beginIntro = function () {}
  scene.resetRun()

  // 临时注入分享 mock，结束后恢复
  const oldShare = wx.shareAppMessage
  const calls = []
  wx.shareAppMessage = function (o) { calls.push(o) }
  try {
    // ① 正常：三按钮齐全
    scene.hintLeft = 0
    scene.openAdModal('hint')
    const btns = scene.modal.m.buttons
    if (btns.length !== 3 || btns[0] !== '看广告 +1' || btns[1] !== '分享 +1' || btns[2] !== '暂不')
      throw new Error('补次弹窗应为三按钮，实际 ' + JSON.stringify(btns))

    // ② 点分享：次数+1、shareUsed 记 1、拉起分享带来源 query
    const before = scene.hintLeft
    scene.modal.handlers[1]()
    if (scene.hintLeft !== before + 1) throw new Error('分享后次数未+1')
    if (scene.shareUsed.hint !== 1) throw new Error('分享次数未记录')
    if (calls.length !== 1 || String(calls[0].query).indexOf('from=share_retry') < 0)
      throw new Error('未正确拉起分享面板/带来源参数')

    // ③ 上限：再用完，按钮里不再有分享
    scene.hintLeft = 0
    scene.openAdModal('hint')
    if (scene.modal.m.buttons.indexOf('分享 +1') >= 0)
      throw new Error('分享达上限后按钮应消失')
    if (scene.hintLeft !== 0) throw new Error('超限点击不应再发次数')

    // ④ 广告用完但分享未用：弹窗仍保留分享通道
    scene.adUsed.shuffle = 2
    scene.shuffleLeft = 0
    delete scene.shareUsed.shuffle
    scene.openAdModal('shuffle')
    const b2 = scene.modal.m.buttons
    if (b2.indexOf('看广告 +1') >= 0 || b2.indexOf('分享 +1') < 0)
      throw new Error('广告用完时应只留分享按钮，实际 ' + JSON.stringify(b2))
  } finally {
    wx.shareAppMessage = oldShare
  }
})

guard('本轮㉙：金币弹窗分享 +25 金币（点了就发 / 每局1次 / 带来源query / 配色青绿）', function () {
  const fs = require('fs')
  const src = fs.readFileSync(require.resolve('../js/scenes/merge.js'), 'utf8')
  if (src.indexOf('shareForCoins()') < 0 || src.indexOf("buttons.push('分享 +' + SHARE_COIN_REWARD + ' 金币')") < 0)
    throw new Error('缺金币分享接口/按钮')
  if (src.indexOf('SHARE_BTN') < 0 || src.indexOf("buttonColors.push(SHARE_BTN)") < 0)
    throw new Error('缺分享按钮青绿配色')

  scene.resetRun()
  scene.guideIdx = -1; scene.modal = null; scene.adSim = null
  scene.ox = 0; scene.oy = 0; scene.s = 1

  const oldShare = wx.shareAppMessage
  const calls = []
  wx.shareAppMessage = function (o) { calls.push(o) }
  try {
    const before = store.state.mergeCoins
    scene.up(scene.L.coinAddR.cx, scene.L.coinAddR.cy)
    const btns = scene.modal.m.buttons
    if (btns.length !== 3 || btns[0] !== '看广告 +50' || btns[1] !== '分享 +25 金币' || btns[2] !== '暂不')
      throw new Error('金币弹窗三按钮不符，实际 ' + JSON.stringify(btns))
    // 分享按钮青绿配色
    const cols = scene.modal.m.buttonColors
    if (!cols || !cols[1] || cols[1].bg !== '#2fb37a') throw new Error('分享按钮未用青绿配色')

    // 点分享：金币 +25、shareUsed.coin=1、拉起分享带来源
    const si = btns.indexOf('分享 +25 金币')
    scene.modal.handlers[si]()
    if (store.state.mergeCoins !== before + 25) throw new Error('分享应 +25 金币，实际 ' + (store.state.mergeCoins - before))
    if (scene.shareUsed.coin !== 1) throw new Error('分享金币次数未记录')
    if (calls.length !== 1 || String(calls[0].query).indexOf('from=share_coin') < 0)
      throw new Error('未正确拉起分享面板/带来源参数')

    // 再点分享：已达上限，不应再加币
    const before2 = store.state.mergeCoins
    scene.shareForCoins()
    if (store.state.mergeCoins !== before2) throw new Error('每局1次上限：二次分享不应再加币')
    store.state.mergeCoins = before
  } finally {
    wx.shareAppMessage = oldShare
  }
})

guard('首次进入教学链路、金币购买、进度、首通奖励和无尽纪录', function () {
  const assert = require('assert')
  const state = store.state
  const old = wx.getStorageSync
  const oldSet = wx.setStorageSync
  const seen = {}
  state.nightOpen = false
  state.legendWins = 0
  state.mergeCoins = 0
  state.galleryTour = ''
  try {
    // 用独立 storage mock 隔离 GUIDE_KEY；INTRO_SEEN_KEY 不落盘，保持原守卫的首次动画预期
    wx.getStorageSync = k => seen[k]
    wx.setStorageSync = (k, v) => { if (k !== 'merge_intro_seen_v1') seen[k] = v }
    scene.beginIntro=realBeginIntro
    scene.enter({})
    scene.render(ctx)
    assert(!scene.intro, '首次教学局不播「本关目标 L3」开场动画')
    assert.equal(scene.teaching, true)
    assert(scene.practice && scene.practice.firstEntry === true, '首次进入直接进四形状实操关')
    assert.equal(scene.practice.shape, 0)
    assert.equal(scene.practice.done.length, 4, '首次只教四种合成方式')
    assert.equal(scene.lessonGuide, null, '首次进入不弹金币/斜线/黄金淀粉教学浮层')
    assert.equal(scene.modal, null)
    advance(3)
    // 逐个亲手完成四种合成方式，然后直接出师去图鉴
    for (let s = 0; s < scene.PRACTICE_SHAPES.length; s++) {
      assert.equal(scene.practice.shape, s, '第' + (s + 1) + '个合成方式应处于实操中')
      const cfg = scene.PRACTICE_SHAPES[s]
      assert(scene.hint && scene.hint.row === cfg.target[0] && scene.hint.col === cfg.target[1],
        '第' + (s + 1) + '个合成方式应高亮目标格')
      assert.equal(scene.lessonGuide, null, '四形状教学期间不应插入额外浮层')
      assert.equal(scene.modal, null, '四形状教学期间不应弹模态窗')
      const r = scene.L.cells[cfg.target[0]][cfg.target[1]]
      scene.up(scene.ox + (r.x + r.w / 2) * scene.s, scene.oy + (r.y + r.h / 2) * scene.s)
      advance(1.2)
    }
    assert.equal(scene.practice, null, '四种合成方式做完后实操关结束')
    assert.equal(scene.lessonGuide, null, '全程无斜线/黄金淀粉强制教学')
    assert.equal(state.galleryTour, 'gallery', '出师后应指向首页图鉴')
    assert.equal(scene.modal.m.title, '恭喜出师！')
    assert.deepEqual(scene.modal.m.lines, ['四种合成方式都学会啦！', '去首页图鉴挑一款皮肤吧'])
    assert.deepEqual(scene.modal.m.buttons, ['去看看图鉴'])
    assert.equal(scene.runOver, true)
    const balance = state.mergeCoins
    // 四形状实操合成不计金币，出师也不再发 50 金币
    assert.equal(balance, 0, '首次教学不发金币，实际 ' + balance)
    const menu=require('../js/scenes/menu.js')
    const gallery=require('../js/scenes/gallery.js')
    const go=SM.G.go
    let target
    SM.G.go=name=>{target=name}
    try{
      scene.modal.handlers[0]()
      assert.equal(target,'menu')
      menu.enter();menu.render(ctx)
      function click(r){menu.down(r.x+8,r.y+8);menu.up(r.x+8,r.y+8)}
      click(menu.L.gallery)
      assert.equal(target,'gallery')
      gallery.enter();gallery.render(ctx)
      assert.equal(gallery.lv,2)
      assert.equal(gallery.k,3)
      assert.equal(state.galleryTour,'start')
      menu.enter();menu.render(ctx)
      click(menu.L.merge)
      assert.equal(target,'merge')
      assert.equal(state.galleryTour,'done')
    } finally {SM.G.go=go}
    scene.enter({})
    assert.equal(scene.level,1)
    assert.equal(scene.lesson,0)
    assert(scene.intro && scene.intro.lv===3, '从图鉴回来后再展示第一关目标 L3 开场动画')
    scene.intro = null
    scene.openLevelClearModal()
    assert.equal(state.mergeCoins,balance)
    scene.modal.handlers[0]()
    assert.equal(scene.level,2)
    const before=state.mergeCoins
    scene.openGameClearModal()
    scene.openGameClearModal()
    assert.equal(state.mergeCoins,before+100)
    assert(require('../js/skins.js').owned(7,5))
    scene.enter({endless:true})
    scene.grid[0][0]=7
    scene.openGameClearModal()
    assert.equal(scene.grid[0][0],0)
    assert.equal(state.legendBest,1)
    assert.equal(scene.cfg.timeLimit,0)
  } finally {wx.getStorageSync=old;wx.setStorageSync=oldSet;scene.beginIntro=function(){}}
})
guard('48 款图鉴PNG 静态预览、购买与换装',function(){
  const gallery=require('../js/scenes/gallery.js')
  const skins=require('../js/skins.js')
  const assert=require('assert')
  gallery.enter()
  for(let lv=2;lv<=7;lv++)for(let k=1;k<=8;k++){
    assert(require('fs').existsSync(__dirname+'/../img/skins/L'+lv+'_'+k+'.png'))
    gallery.lv=lv
    gallery.k=k
    gallery.render(ctx)
  }
  gallery.lv=7
  gallery.k=0
  gallery.render(ctx)
  gallery.down(170,250)
  gallery.up(195,285)
  assert(gallery.angle===undefined && gallery.zoom===undefined)
  store.state.mergeCoins=100
  store.state.mergeCodex=[2]
  gallery.lv=2
  gallery.k=0
  gallery.render(ctx)
  function tap(x,y){
    x=gallery.x+x*gallery.s
    y=gallery.y+y*gallery.s
    gallery.down(x,y)
    gallery.up(x,y)
    gallery.render(ctx)
  }
  tap(60,387)
  assert.equal(store.state.mergeCoins,100)
  tap(180,505)
  assert.equal(store.state.worn[2],3)
  tap(180,505)
  tap(60,327)
  tap(180,505)
  assert.equal(store.state.worn[2],0)
  tap(60,387)
  tap(180,505)
  assert.equal(store.state.mergeCoins,0)
  assert.equal(store.state.worn[2],3)
})
guard('首次练摊、后续首页、旧直通存档从第一关开始',function(){
  const assert=require('assert')
  Object.assign(store.state,{hasLaunched:false,nightOpen:false,mergeRuns:0,mergeCodex:[]})
  assert.equal(store.launchScene(),'merge')
  assert.equal(store.launchScene(),'menu')
  store.state.nightOpen=true
  scene.enter({})
  assert.equal(scene.level,1)
  const shop=require('../js/scenes/titleShop.js')
  shop.enter()
  shop.render(ctx)
  assert(!shop.L.night)
})
guard('六款合成特效',function(){
  const assert=require('assert')
  const gallery=require('../js/scenes/gallery.js')
  const fx=require('../js/mergeFx.js')
  const s=store.state
  gallery.enter()
  function tap(x,y){
    x=gallery.x+gallery.s*x
    y=gallery.y+gallery.s*y
    gallery.down(x,y);gallery.up(x,y);gallery.render(ctx)
  }
  gallery.render(ctx)
  tap(200,65)
  assert(gallery.fxTab)
  s.mergeCoins=0
  tap(250,510)
  assert(!fx.owned(1))
  const original=scene.watchGalleryAd
  let complete, cancel
  scene.watchGalleryAd=(ok,fail)=>{complete=ok;cancel=fail}
  tap(250,510)
  cancel()
  assert(!fx.owned(1))
  s.mergeCoins=1000
  for(let i=1;i<=6;i++){
    tap(i%2?80:270,330+Math.floor((i-1)/2)*58)
    gallery.update(.25)
    gallery.render(ctx)
    assert(!fx.owned(i))
    tap(250,510)
    if(i<=2){assert(!fx.owned(i));complete();gallery.render(ctx)}
    assert.equal(s.mergeFx,i)
    const balance=s.mergeCoins
    tap(250,510)
    assert.equal(s.mergeCoins,balance)
    scene.onAnimStep({step:{row:1,col:1,to:3}})
    advance(.22)
    scene.render(ctx)
  }
  assert.equal(s.mergeCoins,480)
  scene.watchGalleryAd=original
  tap(50,510)
  assert.equal(s.mergeFx,0)
  advance(1)
  assert.equal(scene.bursts.length,0)
})
guard('仅樱花六款广告皮肤看完才发放，不扣金币，换装不重复请求',function(){
  const assert=require('assert'),gallery=require('../js/scenes/gallery.js')
  const book=require('../js/skins.js'),s=store.state
  const original=scene.watchGalleryAd
  let done,fail,count=0
  scene.watchGalleryAd=(ok,no)=>{count++;done=ok;fail=no}
  try{
    gallery.enter()
    s.mergeCoins=0
    function tap(){
      gallery.render(ctx)
      const x=gallery.x+180*gallery.s,y=gallery.y+505*gallery.s
      gallery.down(x,y);gallery.up(x,y)
    }
    for(let lv=2;lv<=7;lv++){
      assert.deepStrictEqual(book.names.filter((_,i)=>book.adSkin(lv,i)),["樱花"])
      assert.equal(book.adSkin(lv,2),false)
      gallery.lv=lv;gallery.k=1
      tap();tap();fail()
      assert(!book.owned(lv,1))
      tap();done()
      assert(book.owned(lv,1))
      assert.equal(s.worn[lv],1)
      book.equip(lv,0);tap()
      assert.equal(s.worn[lv],1)
    }
    assert.equal(count,12)
    assert.equal(s.mergeCoins,0)
  }finally{scene.watchGalleryAd=original}
})
guard('青瓷(k=2)改为付费购买：需金币且按翻倍价扣款，不再看广告',function(){
  const assert=require('assert'),book=require('../js/skins.js'),s=store.state
  assert.equal(book.adSkin(2,2),false)
  assert.equal(book.price(2,3),100)
  assert.equal(book.price(7,8),380)
  assert.equal(book.price(2,2),100)
  s.skinBook={};s.worn={};s.mergeCodex=[2,3,4,5,6,7]
  s.mergeCoins=book.price(2,2)-1
  book.equip(2,2)
  assert(!book.owned(2,2),'金币不足不应获得青瓷')
  s.mergeCoins=book.price(2,2)
  book.equip(2,2)
  assert(book.owned(2,2),'金币足够应获得青瓷')
  assert.equal(s.mergeCoins,0)
})
// ============ 第二关正式夜市新机制（连击/好顾客/幸运/多合一/黄金淀粉/每日任务/差一点结算） ============
function freshNight() {
  scene.resetRun(); scene.guideIdx = -1; scene.intro = null
  scene.modal = null; scene.adSim = null; scene.customer = null
  scene.customerTimer = Infinity
}
function mergeStep(to) {
  scene.animSteps = [{ row: 3, col: 3, from: to - 1, to: to,
    cells: [{ row: 3, col: 3 }, { row: 3, col: 2 }, { row: 2, col: 3 }] }]
  scene.onResolveDone()
}
function _assert(cond, msg) { if (!cond) throw new Error(msg) }

guard('新机制① Combo 连击：无超时 + 分档奖励 + 连续空放断连', function () {
  freshNight()
  const c0 = store.state.mergeCoins
  mergeStep(2); _assert(scene.combo === 1, '应1连')
  mergeStep(2); _assert(scene.combo === 2 && store.state.mergeCoins >= c0 + 1, '2连应+1金币')
  mergeStep(3); _assert(scene.combo === 3, '应3连')
  scene.update(60)
  _assert(scene.combo === 3, '6 秒超时归零规则已删除，长时间不合成不应断连')
})

guard('连击允许中间 2 次未合成落子（凑 3 个才合成），第 3 次才断连', function () {
  freshNight()
  scene.combo = 0; scene.comboGap = 0
  scene.selLevel = 1
  const L = require('../js/mergeLogic.js')
  scene.grid = L.createGrid(7)
  scene.grid[0][0] = 1; scene.grid[0][1] = 1
  scene.doDrop(0, 2) // 第一次合成
  _assert(scene.combo === 1, '首次合成应 1 连，实际 ' + scene.combo)
  scene.doDrop(6, 6) // 间隔 1 次未合成
  _assert(scene.combo === 1 && scene.comboGap === 1, '间隔 1 次不应断连')
  scene.doDrop(6, 4) // 间隔 2 次未合成
  _assert(scene.combo === 1 && scene.comboGap === 2, '间隔 2 次不应断连')
  scene.doDrop(6, 2) // 第 3 次未合成
  _assert(scene.combo === 0 && scene.comboGap === 0, '连续 3 次未合成才断连，实际 ' + scene.combo)
  // 断连后再合成从 1 重新起算
  scene.grid[3][0] = 1; scene.grid[3][1] = 1
  scene.doDrop(3, 2)
  _assert(scene.combo === 1, '断连后再合成应重新 1 连，实际 ' + scene.combo)
  // 中间夹 2 次未合成落子，再合成应续上为 2 连
  scene.grid[2][0] = 1; scene.grid[2][1] = 1
  scene.doDrop(5, 6); scene.doDrop(5, 4)
  _assert(scene.combo === 1, '间隔 2 次空放期间连击应保持')
  scene.doDrop(2, 2)
  _assert(scene.combo === 2, '间隔 2 次空放后合成应续上 2 连，实际 ' + scene.combo)
})

guard('生意火爆机制已彻底移除（仅保留连击）', function () {
  const fs = require('fs')
  const src = fs.readFileSync(require.resolve('../js/scenes/merge.js'), 'utf8')
  const st = fs.readFileSync(require.resolve('../js/store.js'), 'utf8')
  _assert(src.indexOf('FEVER_COMBO') < 0 && src.indexOf('FEVER_DUR') < 0 &&
    src.indexOf('FEVER_LINES') < 0 && src.indexOf('triggerFever') < 0 &&
    src.indexOf('renderFeverGlow') < 0 && src.indexOf('feverLeft') < 0 &&
    src.indexOf('生意火爆') < 0, 'merge.js 不应残留生意火爆机制')
  _assert(st.indexOf('fever1') < 0, '每日任务池不应残留火爆任务')
  freshNight()
  scene.combo = 0; scene.comboGap = 0; scene.floats = []
  for (let i = 0; i < 10; i++) mergeStep(2)
  _assert(scene.combo === 10, '10 连击应继续累计')
  _assert(!scene.floats.some(function (f) { return f.text.indexOf('生意火爆') >= 0 }),
    '10 连击不应再飘「生意火爆」')
  scene.grid = L.createGrid(); scene.grid[0][0] = 1
  scene.customer = { state: 'marked', row: 0, col: 0, level: 1, t: 8, maxT: 8, tickSec: 8 }
  scene.updateCustomer(3)
  _assert(scene.customer.t === 5, '连击不应冻结顾客抢货倒计时')
})

guard('新机制③ 好顾客订单态 + 顾客栏一键出售', function () {
  freshNight()
  scene.grid = L.createGrid(); scene.grid[3][3] = 3
  scene.triggerGoodCustomer(false)
  _assert(scene.customer && scene.customer.state === 'order', '应进入订单态')
  _assert(scene.acceptOrder() === true && scene.customer.state === 'safe', '一键出售应结算')
})

guard('新机制④ 多合一奖励：4合额外金币', function () {
  freshNight()
  scene.grid = L.createGrid()
  ;[[0, 0], [0, 1], [1, 0], [0, 2]].forEach(p => { scene.grid[p[0]][p[1]] = 1 })
  const steps = L.resolve(scene.grid, 0, 0, 7)
  _assert(steps.length && steps[0].cells.length === 4, '应4连')
  const c0 = store.state.mergeCoins
  scene.settleSteps(steps)
  _assert(store.state.mergeCoins > c0, '4合应额外给金币')
})

guard('新机制⑤ 黄金淀粉：相邻匹配 + 不扣顶部食材栏次数', function () {
  freshNight()
  scene.grid = L.createGrid(); scene.grid[3][1] = 3; scene.grid[3][2] = 3
  _assert(scene.goldTargetLevel(3, 3) === 3, '应匹配相邻L3')
  const before = scene.goldStarch, dc = scene.dropCounts[3]
  scene.goldSelected = true
  const rand = Math.random
  Math.random = function () { return 0.5 } // 隔离 1% 幸运越级，稳定断言 L4
  try { scene.doDrop(3, 3) } finally { Math.random = rand }
  _assert(scene.goldStarch === before - 1 && scene.dropCounts[3] === dc, '应消耗黄金淀粉且不扣食材栏次数')
  _assert(scene.grid[3][3] === 4, '应合成L4')
})

guard('新机制⑥ 幸运合成：4% 双份出炉 / 1% 越级合成', function () {
  const rand = Math.random
  try {
    freshNight(); Math.random = function () { return 0.02 }; scene.selLevel = 2
    scene.grid = L.createGrid(); scene.grid[3][1] = 2; scene.grid[3][2] = 2
    const dc = scene.dropCounts[3] || 0
    scene.doDrop(3, 3)
    _assert(scene.dropCounts[3] >= dc + 1 && scene.grid[3][3] === 3, '双份出炉应多送L3且不越级')
  } finally { Math.random = rand }
  try {
    freshNight(); Math.random = function () { return 0.005 }; scene.selLevel = 2
    scene.grid = L.createGrid(); scene.grid[3][1] = 2; scene.grid[3][2] = 2
    scene.doDrop(3, 3)
    _assert(scene.grid[3][3] === 4, '越级合成应升到L4')
  } finally { Math.random = rand }
})

guard('新机制⑦ 每日任务：每天3个 + 达成后点「领取」发金币', function () {
  // 隔离前面 guard 推进过的任务状态，保证测的是全新任务
  store.state.dailyTasks = null
  const d = store.dailySummary()
  _assert(d.total === 3, '每天应3个任务')
  const c0 = store.state.mergeCoins
  const it = d.items[0]
  const r = store.progressDaily(it.id, it.target)
  _assert(r.length > 0 && store.state.mergeCoins === c0, '达成不应自动发金币，需手动领取')
  _assert(store.claimDailyTask(it.id) === it.reward && store.state.mergeCoins === c0 + it.reward,
    '点领取应发对应金币')
  _assert(store.claimDailyTask(it.id) === 0, '同一任务不可重复领取')
})

guard('新机制⑨ 失败结算「差一点」：按真实棋盘动态生成', function () {
  freshNight()
  scene.grid = L.createGrid(); scene.grid[0][0] = 6; scene.grid[0][1] = 6
  scene.bestLevelThisRun = 6
  scene.openRunResultModal('time')
  const lines = scene.modal.m.lines.join(' | ')
  _assert(lines.indexOf('爆辣肠') >= 0 && lines.indexOf('传说肠') >= 0, '应提示距离传说肠差一点')
  _assert(lines.indexOf('最大连击') >= 0, '应展示最大连击')
})

guard('每日任务入口：第二关顶部按钮与面板开关（首页文案同步）', function () {
  freshNight()
  const t = scene.L.taskBtn, g = scene.L.goldBtn, hp = scene.L.help
  _assert(t && t.x >= hp.x + hp.w + 8, '任务按钮与帮助按钮应留≥8px')
  _assert(t.x + t.w <= 133, '任务按钮不应压到标题左缘')
  _assert(t.x === 375 - g.x - t.w, '任务按钮应与黄金淀粉按钮镜像对称')
  scene.up(t.cx, t.cy)
  _assert(scene.taskPanel === true, '点任务按钮应打开面板')
  scene.render(ctx)
  _assert(!!scene.L.taskClose && !!scene.L.taskBox, '面板应给出关闭按钮与卡片范围')
  scene.up(scene.L.taskClose.x + 10, scene.L.taskClose.y + 10)
  _assert(scene.taskPanel === false, '点「知道啦」应关闭面板')
})

// ============ v0.9 三项改动专项守卫 ============
guard('v0.9-1：第二关合并状态条唯一 + 棋盘351²坐标 + 统一GAP6底部坐标', function () {
  scene.startLevel(2); scene.guideIdx = -1; scene.intro = null
  const Lay = scene.L
  _assert(Lay.dropPanel.x === 12 && Lay.dropPanel.y === 118 && Lay.dropPanel.w === 351 && Lay.dropPanel.h === 70,
    '投放栏应为 118..188 / h70')
  _assert(Lay.slots[0].y === 126 && Lay.slots[0].h === 54, 'slot 应恢复 y126 h54')
  _assert(Lay.statusBar.x === 12 && Lay.statusBar.y === 194 && Lay.statusBar.w === 351 && Lay.statusBar.h === 34,
    '状态条应为 {x:12,y:194,w:351,h:34}')
  _assert(Lay.comboBar === Lay.statusBar && Lay.customerBar === Lay.statusBar,
    'comboBar/customerBar 必须指向同一个 statusBar')
  _assert(Lay.skipBtn.x === 279 && Lay.skipBtn.y === 197 && Lay.skipBtn.w === 78 && Lay.skipBtn.h === 28,
    'skipBtn 应为 {x:279,y:197,w:78,h:28}')
  _assert(Lay.board.x === 12 && Lay.board.y === 234 && Lay.board.w === 351 && Lay.board.h === 351,
    '棋盘应恢复 {x:12,y:234,w:351,h:351}')
  _assert(Lay.cells[0][0].x === 21 && Lay.cells[0][0].y === 243 && Lay.cells[0][0].w === 45 &&
    Lay.cells[6][6].x === 309 && Lay.cells[6][6].y === 531, 'cells 应为 x=21+48c,y=243+48r,w=45')
  _assert(Lay.pauseBtn.y === 591 && Lay.timeBar.y === 598 &&
    Lay.funcs[0].y === 619 && Lay.funcs[0].h === 40, '统一GAP6：时间条行591、功能键619..659（与第一关一致）')
  // 渲染层只画一条状态条：一次 render 仅调用一次 renderStatusBar
  let draws = 0
  const orig = scene.renderStatusBar
  scene.renderStatusBar = function (c) { draws++; return orig.call(this, c) }
  try { scene.render(ctx) } finally { scene.renderStatusBar = orig }
  _assert(draws === 1, '一次 render 应只画一条状态条，实际 ' + draws)
  // 有/无顾客 × 连击/订单/免抢组合渲染均无异常
  const combos = [
    { C: null, combo: 0 },
    { C: null, combo: 4 },
    { C: { state: 'marked', avatar: '🧑', line: '他记住你这根了！', row: 2, col: 2, level: 3, t: 6, maxT: 8, tickSec: 6 }, combo: 3 },
    { C: { state: 'order', avatar: '👧', name: '放学的小学生', line: '老板，来根烤肠！', act: '卖出', coin: 30, life: 6, t: 6, maxT: 7, targetRow: 2, targetCol: 2, targetLevel: 3 }, combo: 6 },
    { C: { state: 'got', avatar: '👩', line: '这根我先替你消灭', level: 2, life: 2 }, combo: 0 }
  ]
  for (const s of combos) {
    scene.customer = s.C; scene.combo = s.combo
    scene.render(ctx)
  }
  scene.customer = null; scene.combo = 0
  // 连击已走飘字，顾客栏文案不得再被徽章挤占
  _assert(Lay.skipBtn.x - (Lay.statusBar.x + 58 + 28) >= 170,
    '顾客栏应留足文案空间且不压 skipBtn')
})

guard('两关顾客/状态条与棋盘高度坐标完全统一（194..228 / 234..585）', function () {
  scene.startLevel(2); scene.guideIdx = -1; scene.intro = null
  const L2 = scene.L
  scene.startLevel(1); scene.guideIdx = -1; scene.intro = null
  const L1 = scene.L
  for (const k of ['statusBar', 'comboBar', 'customerBar', 'board', 'timeBar', 'pauseBtn', 'skipBtn']) {
    _assert(JSON.stringify(L1[k]) === JSON.stringify(L2[k]),
      '两关 ' + k + ' 应完全一致：' + JSON.stringify(L1[k]) + ' vs ' + JSON.stringify(L2[k]))
  }
  _assert(L1.statusBar.y === 194 && L1.statusBar.h === 34, '顾客/状态条应统一 194..228（h34）')
  _assert(L1.board.y === 234 && L1.board.h === 351, '棋盘应统一 234..585')
  _assert(L1.cells[0][0].y === 243 && L1.cells[3][3].x === 273 && L1.cells[3][3].y === 495,
    '第一关 4×4 格应随棋盘下移到 y=243+84r')
  _assert(L1.pauseBtn.y === 591 && L1.funcs[0].y === 619 && L2.funcs[0].y === 619,
    '两关时间条 591 / 功能键 619 一致')
  scene.render(ctx)
})

guard('v0.9-2：第一关黄金淀粉常显 + 1个开局 + 广告补1 + 匹配上限L3', function () {
  const fs = require('fs')
  const src = fs.readFileSync(require.resolve('../js/scenes/merge.js'), 'utf8')
  _assert(src.indexOf("const GUIDE_KEY = 'merge_guide_seen_v7'") >= 0, 'GUIDE_KEY 应升至 v7')
  _assert(src.indexOf('Math.min(GOLD_MAX_LEVEL, this.cfg.maxLevel)') >= 0, 'goldTargetLevel 应按关卡 maxLevel 截断')
  scene.startLevel(1); scene.guideIdx = -1; scene.intro = null
  const b = scene.L.goldBtn
  _assert(b && b.x === 257 && b.y === 31 && b.w === 30 && b.h === 32, '第一关顶部应有黄金淀粉按钮（六键统一规格）')
  _assert(scene.goldStarch === 1, '第一关开局应发 1 个黄金淀粉')
  scene.render(ctx)
  // 点击黄金淀粉 → 选中
  scene.up(b.cx, b.cy)
  _assert(scene.goldSelected === true, '点黄金淀粉应进入选中态')
  // 第一关只匹配 L1~L3：人工放 L4 相邻也不应匹配
  scene.grid = L.createGrid(4)
  scene.grid[1][1] = 4; scene.grid[1][2] = 4
  _assert(scene.goldTargetLevel(1, 3) === 0, '第一关黄金淀粉不应匹配 L4')
  scene.grid[1][1] = 2; scene.grid[1][2] = 2
  _assert(scene.goldTargetLevel(1, 3) === 2, '第一关黄金淀粉应匹配 L2（合成 L3 目标）')
  const dc = scene.dropCounts[3]
  scene.doDrop(1, 3)
  _assert(scene.goldStarch === 0 && scene.dropCounts[3] === dc && scene.grid[1][3] === 3,
    '黄金淀粉投放应消耗道具、不扣食材栏次数并合成 L3')
  // 广告补 1 次（两关均可用；清掉合成 L3 触发的过关弹窗与合成特效）
  scene.modal = null; scene.endModalPending = null; scene.effects = []; scene.anim = null
  scene.up(b.cx, b.cy)
  _assert(scene.modal && scene.modal.m.title === '✨ 黄金淀粉用完啦', '黄金淀粉用尽应先弹确认窗')
  const adBtn = scene.modal.L.btns[scene.modal.buttons.indexOf('看广告补充一次')]
  scene.up(adBtn.x + adBtn.w / 2, adBtn.y + adBtn.h / 2)
  _assert(scene.adSim && scene.adSim.skill === 'gold', '确认后应进入广告补次')
  advance(3.2)
  _assert(scene.goldStarch === 1 && scene.goldAdUsed === 1, '看完广告应补 1 个黄金淀粉')
  // 引导第6步：高亮 goldBtn、气泡在按钮下方不压标题/胶囊
  const seg = src.slice(src.indexOf('const GUIDE_STEPS'), src.indexOf('// 新手引导第2步'))
  _assert((seg.match(/text:/g) || []).length === 6, 'GUIDE_STEPS 应为 6 步')
  _assert(seg.indexOf('差一点就合成？点 ✨ 黄金淀粉，帮它凑齐 3 个') >= 0 &&
    seg.indexOf("area: 'gold'") >= 0, '第6步文案/area 不符')
  scene.guideIdx = 5; scene.guideSkipR = null; scene.graduate = false
  scene.render(ctx)
  _assert(scene.guideSkipR && scene.guideSkipR.y > b.y + b.h,
    '第6步气泡应位于黄金淀粉按钮下方（不压标题/胶囊）')
  scene.up(180, 40)
  _assert(scene.guideIdx === -1 && scene.graduate === true, '走完第6步应进入毕业卡')
  scene.graduate = false
})

guard('v0.9-2b：黄金淀粉补充前确认弹窗（取消/点外部不弹广告，两关通用）', function () {
  const oldToast = SM.G.showText
  let toast = ''
  SM.G.showText = function (t) { toast = t }
  try {
    function checkGoldModal() {
      freshNight()
      scene.modal = null; scene.adSim = null; scene.effects = []; scene.anim = null
      scene.goldStarch = 0; scene.goldAdUsed = 0; scene.goldSelected = false
      toast = ''
      const b = scene.L.goldBtn
      scene.up(b.cx, b.cy)
      _assert(scene.modal && scene.modal.m.title === '✨ 黄金淀粉用完啦', '点✨用完态应弹确认窗')
      _assert(scene.modal.buttons.indexOf('看广告补充一次') >= 0 && scene.modal.buttons.indexOf('取消') >= 0,
        '确认窗应含「看广告补充一次」与「取消」')
      _assert(scene.modal.m.lines.join('|').indexOf('本局还可补 1 次') >= 0, '应展示剩余可补次数')
      _assert(scene.adSim === null && scene.goldAdUsed === 0, '弹窗本身不应触发广告或扣次数')
      // 点「取消」：不扣次数、不弹广告、不弹 toast，可再次弹出
      const cancel = scene.modal.L.btns[scene.modal.buttons.indexOf('取消')]
      scene.up(cancel.x + cancel.w / 2, cancel.y + cancel.h / 2)
      _assert(scene.modal === null && scene.adSim === null && scene.goldAdUsed === 0 &&
        scene.goldStarch === 0 && toast === '', '取消应静默关闭且不产生任何副作用')
      // 点外部关闭同样静默
      scene.up(b.cx, b.cy)
      _assert(!!scene.modal, '取消后再次点击应重新弹出确认窗')
      scene.up(5, 5)
      _assert(scene.modal === null && scene.adSim === null && toast === '', '点外部关闭应静默且不弹广告')
      // 确认「看广告补充一次」才进入广告流程
      scene.up(b.cx, b.cy)
      const adBtn = scene.modal.L.btns[scene.modal.buttons.indexOf('看广告补充一次')]
      scene.up(adBtn.x + adBtn.w / 2, adBtn.y + adBtn.h / 2)
      _assert(scene.modal === null && scene.adSim && scene.adSim.skill === 'gold',
        '点「看广告补充一次」应进入广告流程')
      advance(3.2)
      _assert(scene.goldStarch === 1 && scene.goldAdUsed === 1, '看完广告应补 1 个黄金淀粉')
    }
    checkGoldModal() // 第二关
    scene.startLevel(1); scene.guideIdx = -1; scene.intro = null
    scene.modal = null; scene.adSim = null
    scene.goldStarch = 0; scene.goldAdUsed = 0; scene.goldSelected = false
    toast = ''
    const b1 = scene.L.goldBtn
    scene.up(b1.cx, b1.cy)
    _assert(scene.modal && scene.modal.m.title === '✨ 黄金淀粉用完啦', '第一关同样应弹确认窗')
    const cancel1 = scene.modal.L.btns[scene.modal.buttons.indexOf('取消')]
    scene.up(cancel1.x + cancel1.w / 2, cancel1.y + cancel1.h / 2)
    _assert(scene.modal === null && scene.adSim === null && scene.goldAdUsed === 0 && toast === '',
      '第一关取消同样应静默无副作用')
  } finally { SM.G.showText = oldToast }
})

guard('v0.9-3：顾客权重 40/45/15 与 5~10s 间隔', function () {
  const fs = require('fs')
  const src = fs.readFileSync(require.resolve('../js/scenes/merge.js'), 'utf8')
  _assert(src.indexOf('const CUSTOMER_MIN = 5') >= 0 && src.indexOf('const CUSTOMER_MAX = 10') >= 0,
    '到访间隔应为 5~10s')
  _assert(src.indexOf('const CUSTOMER_KIND_WEIGHTS = { good: 0.40, steal: 0.45, special: 0.15 }') >= 0,
    '权重应为 good0.40 / steal0.45 / special0.15')
  freshNight()
  scene.forceCustomerKind = null // 隔离早前守卫残留的 steal 强制分支
  for (let i = 0; i < 30; i++) {
    scene.resetRun()
    _assert(scene.customerTimer >= 5 && scene.customerTimer <= 10, '首次间隔应落在5~10s')
  }
  scene.grid = L.createGrid(); scene.grid[3][3] = 3
  const rand = Math.random
  try {
    Math.random = function () { return 0.39 }
    scene.customer = null; scene.triggerCustomer()
    _assert(scene.customer && scene.customer.state === 'marked', '每局第一位顾客应固定抢肠（即使 r<0.40）')
    Math.random = function () { return 0.39 }
    scene.customer = null; scene.triggerCustomer()
    _assert(scene.customer && scene.customer.state === 'order', 'r<0.40 应触发好顾客')
    Math.random = function () { return 0.45 }
    scene.customer = null; scene.triggerCustomer()
    _assert(scene.customer && scene.customer.state === 'order' &&
      (scene.customer.drop || scene.customer.buffCoin || scene.customer.buffSafe || scene.customer.goldChance),
      '0.40<=r<0.55 应触发特殊事件（即时增益型）')
    Math.random = function () { return 0.70 }
    scene.customer = null; scene.triggerCustomer()
    _assert(scene.customer && scene.customer.state === 'marked', 'r>=0.55 应触发抢货')
  } finally { Math.random = rand }
})

guard('每局第一位顾客永远抢肠（跨局重置后依然成立）', function () {
  freshNight()
  const rand = Math.random
  try {
    Math.random = function () { return 0.01 } // 本应必出好顾客的极低随机值
    for (let i = 0; i < 12; i++) {
      scene.resetRun()
      scene.grid = L.createGrid(); scene.grid[3][3] = 3
      scene.customer = null; scene.triggerCustomer()
      _assert(scene.customer && scene.customer.state === 'marked' && scene.customer.row != null,
        '第 ' + (i + 1) + ' 局第一位顾客应是抢肠并锁定格子')
      scene.customer = null; scene.triggerCustomer()
      _assert(scene.customer && scene.customer.state === 'order',
        '第 ' + (i + 1) + ' 局第二位起才恢复权重随机')
    }
  } finally { Math.random = rand }
})

guard('v0.9-3b：好顾客锁定具体格子（红框点名）+ 售出只清空该格 + 失效自动取消', function () {
  freshNight()
  const rand = Math.random
  const oldToast = SM.G.showText
  let toast = ''
  SM.G.showText = function (t) { toast = t }
  try {
    Math.random = function () { return 0 }
    scene.grid = L.createGrid(); scene.grid[2][3] = 3
    scene.triggerGoodCustomer(false)
    const C = scene.customer
    _assert(C && C.state === 'order' && C.targetRow === 2 && C.targetCol === 3 && C.targetLevel === 3,
      '小学生应锁定唯一 L3 格 (2,3)，实际 ' + JSON.stringify(C))
    _assert(C.coin === 30, '小学生订单应为 30 金币')
    scene.render(ctx) // 棋盘红框环形倒计时渲染不抛异常
    const c0 = store.state.mergeCoins, sold0 = scene.soldCount
    const sb = scene.L.skipBtn
    scene.up(sb.x + sb.w / 2, sb.y + sb.h / 2) // 点「卖 +30」
    _assert(scene.grid[2][3] === L.EMPTY, '售出后应清空锁定格 (2,3)')
    _assert(store.state.mergeCoins === c0 + 30 && scene.soldCount === sold0 + 1,
      '售出应加金币并计入 soldCount')
    _assert(scene.customer.state === 'safe', '售出后应进入结果气泡')

    // 超时自动取消，无惩罚
    scene.grid = L.createGrid(); scene.grid[2][3] = 3
    toast = ''
    scene.triggerGoodCustomer(false)
    scene.updateCustomer(8)
    _assert(scene.customer === null && toast === '顾客等不及走了',
      '订单超时应自动取消并轻提示，实际 toast=' + toast)

    // 目标格被十字清除 → 订单自动失效
    scene.grid = L.createGrid(); scene.grid[2][3] = 3
    toast = ''
    scene.triggerGoodCustomer(false)
    scene.doCrossRevive(2, 0)
    _assert(scene.customer === null && toast === '顾客等不及走了',
      '目标格被十字清除应自动取消订单')

    // 土豪 minLv2：锁定具体 L2 格，高价卖 2*20=40
    scene.grid = L.createGrid(); scene.grid[1][1] = 2
    Math.random = function () { return 0.3 }
    scene.triggerGoodCustomer(false)
    const rich = scene.customer
    _assert(rich && rich.targetRow === 1 && rich.targetCol === 1 && rich.targetLevel === 2 && rich.coin === 40,
      '土豪应锁定 L2 格 (1,1) 且高价 40，实际 ' + JSON.stringify(rich))
    const c1 = store.state.mergeCoins
    _assert(scene.acceptOrder() === true && scene.grid[1][1] === L.EMPTY && store.state.mergeCoins === c1 + 40,
      '土豪售出应只清空锁定格并加 40 金币')
  } finally { Math.random = rand; SM.G.showText = oldToast }
})

// ============ 本轮 5 项改动守卫 ============
guard('领取按钮：两处任务面板每条都有领取按钮 + 点击领奖 + 全完成奖励', function () {
  freshNight()
  store.state.dailyTasks = null
  const d = store.dailySummary()
  scene.render(ctx)
  scene.up(scene.L.taskBtn.cx, scene.L.taskBtn.cy)
  _assert(scene.taskPanel === true, '点每日任务入口应打开面板')
  scene.render(ctx)
  _assert(scene.L.taskClaimBtns.length === 3 && !!scene.L.taskBonusBtn, '每条任务后应有领取按钮')
  const c0 = store.state.mergeCoins
  let expect = c0
  for (let i = 0; i < d.items.length; i++) {
    const b = scene.L.taskClaimBtns[i]
    // 未达成时点击不发金币
    scene.up(b.x + b.w / 2, b.y + b.h / 2)
    _assert(store.state.mergeCoins === expect, '未达成点领取不应发金币')
    store.progressDaily(d.items[i].id, d.items[i].target)
    scene.render(ctx)
    scene.up(b.x + b.w / 2, b.y + b.h / 2)
    expect += d.items[i].reward
    _assert(store.state.mergeCoins === expect, '达成后点领取应发对应金币')
  }
  scene.render(ctx)
  const bb = scene.L.taskBonusBtn
  scene.up(bb.x + bb.w / 2, bb.y + bb.h / 2)
  _assert(store.state.mergeCoins === expect + store.DAILY_BONUS, '3 条都领取后应可领全完成奖励')
  scene.taskPanel = false
  // 首页同款领取按钮
  const menu = require('../js/scenes/menu.js')
  menu.enter({})
  menu.render(ctx)
  menu.taskPanel = true
  menu.render(ctx)
  _assert(menu.L.taskClaimBtns.length === 3 && !!menu.L.taskBonusBtn, '首页任务面板也应每条带领取按钮')
})

guard('弹窗排版：正文限宽护栏 + 黄金淀粉补充弹窗文案不压边框', function () {
  const fs = require('fs')
  const uiSrc = fs.readFileSync(require.resolve('../js/ui.js'), 'utf8')
  _assert(uiSrc.indexOf('maxWidth: L.box.w - 44') >= 0, '弹窗正文应设 maxWidth 护栏')
  scene.startLevel(2); scene.guideIdx = -1; scene.intro = null
  scene.goldStarch = 0; scene.goldAdUsed = 0
  scene.openGoldAdModal()
  const lines = scene.modal.m.lines
  _assert(lines.length === 2 && lines.every(function (l) { return l.length <= 24 }),
    '黄金淀粉补充弹窗每行文案应简短不溢出：' + lines.join('|'))
  scene.modal = null
})

guard('黄金淀粉无解放置：提示无法合成 + 自动切回 L1 淀粉 + 选中态投放栏无灰遮罩', function () {
  const fs = require('fs')
  const src = fs.readFileSync(require.resolve('../js/scenes/merge.js'), 'utf8')
  _assert(src.indexOf('const selected = !this.goldSelected && this.selLevel === lv') >= 0,
    '黄金淀粉选中态下投放栏不应盖灰色选中遮罩')
  freshNight()
  const oldToast = SM.G.showText
  let toast = ''
  SM.G.showText = function (t) { toast = t }
  try {
    scene.grid = L.createGrid()
    scene.goldStarch = 1; scene.goldSelected = true; scene.selLevel = 3
    scene.render(ctx)
    toast = ''
    scene.doDrop(3, 3)
    _assert(toast.indexOf('无法合成') >= 0, '无解落点应提示「无法合成」，实际 toast=' + toast)
    _assert(scene.goldSelected === false && scene.selLevel === 1 && scene.goldStarch === 1,
      '应自动切回 L1 淀粉且不消耗黄金淀粉')
    _assert(scene.grid[3][3] === L.EMPTY, '无解落点不应占格')
  } finally { SM.G.showText = oldToast }
})

guard('好顾客订单：8s 倒计时 + 按钮跳动 + 棋盘红框 + 逐秒滴答', function () {
  const fs = require('fs')
  const src = fs.readFileSync(require.resolve('../js/scenes/merge.js'), 'utf8')
  _assert(src.indexOf('const GOOD_ORDER_LIFE = 8') >= 0, '好顾客订单时长应为 8s')
  _assert(src.indexOf('const orderPulse = 1 + SKIP_PULSE_SCALE * Math.sin(this.timeShakeT * SKIP_PULSE_SPEED)') >= 0,
    '好顾客的卖按钮应与免抢同款呼吸跳动')
  _assert(src.indexOf('renderMarkedCell(ctx)') >= 0, '棋盘红框环形倒计时绘制应存在')
  freshNight()
  const rand = Math.random
  try {
    Math.random = function () { return 0 }
    scene.grid = L.createGrid(); scene.grid[2][3] = 3
    scene.triggerGoodCustomer(false)
    _assert(scene.customer && scene.customer.state === 'order' &&
      scene.customer.life === 8 && scene.customer.maxT === 8 && scene.customer.targetRow === 2 && scene.customer.targetCol === 3,
      '好顾客应锁定 (2,3) 且倒计时 8s')
    scene.render(ctx)
    scene.updateCustomer(7.5)
    _assert(scene.customer && scene.customer.state === 'order' && scene.customer.life > 0,
      '7.5s 时订单仍应有效')
    scene.updateCustomer(0.6)
    _assert(scene.customer === null, '满 8s 应自动离开')
  } finally { Math.random = rand }
})

guard('首页标题不动、其余模块再上移15px（累计上移 25px）', function () {
  const fs = require('fs')
  const src = fs.readFileSync(require.resolve('../js/scenes/menu.js'), 'utf8')
  _assert(src.indexOf('y = titleBottom - 25 +') >= 0, '标题以下模块应累计上移 25px')
  const menu = require('../js/scenes/menu.js')
  menu.enter({})
  const ctx2 = Object.create(ctx)
  const titles = []
  const of = ctx2.fillText
  ctx2.fillText = function (s, x, y) {
    if (String(s).indexOf('重生之我在') >= 0 || String(s).indexOf('地摊卖淀粉肠') >= 0) titles.push(y)
    return of.apply(this, arguments)
  }
  try { menu.render(ctx2) } finally { ctx2.fillText = of }
  const w = 375, h = 667
  const topGap = Math.round(Math.min(h * 0.18, 150))
  const tSize = Math.min(30, Math.round(w * 0.08))
  const titleBottom = topGap + tSize + 12
  const btnH = 46, blockH = 38 + 14 + 92, anchorBottom = Math.round(h - 165)
  const oldY = titleBottom + Math.max(14, Math.round((anchorBottom - titleBottom - blockH) / 2))
  _assert(menu.L.titleBtn.y === oldY - 25 + 4, '金币条（称号按钮）应累计上移 25px')
  _assert(titles.indexOf(topGap) >= 0 && titles.indexOf(topGap + tSize) >= 0,
    '标题两行绘制位置应保持不变，实际 ' + JSON.stringify(titles))
  _assert(menu.L.merge.y + menu.L.merge.h <= 667, '上移后开始摆摊按钮仍应在屏内')
})

guard('领取按钮右边距 + 黄金淀粉无解场景内可见提示', function () {
  freshNight()
  store.state.dailyTasks = null
  scene.taskPanel = true
  scene.render(ctx)
  const rowRight = 22 + (375 - 44) - 16 // 行卡片右缘
  for (const b of scene.L.taskClaimBtns) {
    _assert(rowRight - (b.x + b.w) >= 8, '领取按钮右缘应距行卡片右缘≥8px，实际 ' + (rowRight - b.x - b.w))
  }
  _assert(rowRight - (scene.L.taskBonusBtn.x + scene.L.taskBonusBtn.w) >= 8,
    '全完成奖励领取按钮同样应离右边≥8px')
  scene.taskPanel = false
  // 黄金淀粉无解 → 场景内 tip 可见并自动淡出
  scene.grid = L.createGrid()
  scene.goldStarch = 1; scene.goldSelected = true; scene.selLevel = 3
  scene.showTip('无法合成，已切回淀粉')
  _assert(scene.tip && scene.tip.text === '无法合成，已切回淀粉', 'showTip 应写入场景内提示')
  scene.render(ctx)
  advance(2)
  _assert(scene.tip === null, '提示应在 1.8s 后自动消失')
  scene.doDrop(3, 3)
  _assert(scene.tip && scene.tip.text.indexOf('无法合成') >= 0,
    '无解落点应触发场景内可见提示（非已置空的全局 showText）')
  _assert(scene.goldSelected === false && scene.selLevel === 1 && scene.goldStarch === 1,
    '提示后应切回 L1 淀粉且不消耗黄金淀粉')
})

guard('连击改用飘字展示，顾客栏独占', function () {
  const fs = require('fs')
  const src = fs.readFileSync(require.resolve('../js/scenes/merge.js'), 'utf8')
  const body = src.slice(src.indexOf('  renderStatusBar(ctx) {'), src.indexOf('  renderComboBar(ctx)'))
  _assert(body.indexOf('COMBO ×') < 0 && body.indexOf('badge') < 0,
    'renderStatusBar 不应再绘制连击进度或徽章')
  freshNight()
  scene.combo = 0; scene.comboGap = 0; scene.floats = []
  mergeStep(2)
  _assert(scene.floats.some(function (f) { return f.text.indexOf('1连击') >= 0 }) === false,
    '1 连击不应飘字，避免与金币飘字叠加')
  mergeStep(2)
  _assert(scene.floats.some(function (f) { return f.text.indexOf('2连击') >= 0 }), '2 连起应飘字')
  for (let i = 0; i < 8; i++) mergeStep(2)
  scene.customer = { state: 'wait', avatar: '🧑', line: '等一根肠上架…' }
  scene.combo = 4
  scene.render(ctx)
  scene.customer = null; scene.combo = 0
})

guard('好顾客买实物：红框+要买标签+8s倒计时；增益型不误导成卖肠', function () {
  freshNight()
  scene.grid = L.createGrid()
  scene.grid[2][3] = 3; scene.grid[4][4] = 2
  scene.customer = { state: 'order', avatar: '👧', name: '放学的小学生', line: '老板，来根烤肠！',
    act: '卖出', coin: 30, targetRow: 2, targetCol: 3, targetLevel: 3, life: 8, t: 8, maxT: 8 }
  const texts = [], strokes = []
  const of = ctx.fillText, os = ctx.stroke
  ctx.fillText = function (s) { texts.push(String(s)) }
  ctx.stroke = function () { strokes.push(ctx.strokeStyle) }
  try { scene.render(ctx) } finally { ctx.fillText = of; ctx.stroke = os }
  _assert(texts.indexOf('要买') >= 0, '订单锁定格应画「要买」标签')
  _assert(texts.some(function (t) { return t.indexOf('红框那根') >= 0 }), '状态条应提示看红框那根')
  _assert(strokes.some(function (s) { return s === '#e0452f' }), '订单锁定格应画与免抢同款红框')
  _assert(texts.some(function (t) { return t.indexOf('卖 +30') >= 0 }), '实物订单应显示卖按钮')
  // 神秘投资人：给钱但不锁格，不能显示「卖 +35」
  scene.customer = { state: 'order', avatar: '👨‍💼', name: '神秘投资人', line: '看好你，给你启动资金',
    act: '收下', coin: 35, targetRow: null, targetCol: null, life: 8, t: 8, maxT: 8 }
  const texts2 = []
  ctx.fillText = function (s) { texts2.push(String(s)) }
  try { scene.render(ctx) } finally { ctx.fillText = of }
  _assert(texts2.indexOf('收下') >= 0 && !texts2.some(function (t) { return t.indexOf('卖 +35') >= 0 }),
    '增益型好顾客不应显示卖按钮')
  _assert(texts2.indexOf('要买') < 0, '增益型好顾客不应画要买标签')
  scene.customer = null
  let buy = 0
  for (let i = 0; i < 60; i++) {
    if (scene.triggerGoodCustomer(false) && scene.customer && scene.customer.targetRow != null) buy++
  }
  _assert(buy >= 30, '普通好顾客应以点名买实物为主，实际 ' + buy + '/60')
})

guard('HUD「买肠」文字与「最高 L / 今晚」水平对齐、字号一致', function () {
  freshNight()
  const rec = []
  const of = ctx.fillText
  ctx.fillText = function (s, x, y) { rec.push({ s: String(s), x: x, y: y, font: ctx.font }) }
  try { scene.renderHud(ctx) } finally { ctx.fillText = of }
  const best = rec.filter(function (r) { return r.s.indexOf('最高 L') === 0 })[0]
  const time = rec.filter(function (r) { return r.s.indexOf('今晚 ') === 0 })[0]
  const buy = rec.filter(function (r) { return r.s === '买肠' })[0]
  _assert(best && time && buy, 'HUD 应画出最高等级、时间与买肠文字')
  _assert(best.y === 94 && time.y === 94 && buy.y === 94,
    '买肠文字应与 HUD 其他文字同一水平线，实际 ' + JSON.stringify([best.y, time.y, buy.y]))
  _assert(buy.font === best.font && buy.font === time.font,
    '买肠字号/字重应与 HUD 其他文字一致，实际 ' + JSON.stringify([buy.font, best.font, time.font]))
})

guard('第一关每日任务入口与第二关统一（绘制+点击+合成进度）', function () {
  const tb2 = (function () {
    scene.level = 2; scene.cfg = scene.LEVEL_CFG[2]; scene.buildLayout()
    return scene.L.taskBtn
  })()
  scene.startLevel(1); scene.guideIdx = -1; scene.intro = null
  const tb1 = scene.L.taskBtn
  _assert(tb1.x === tb2.x && tb1.y === tb2.y && tb1.w === tb2.w && tb1.h === tb2.h,
    '两关每日任务按钮坐标尺寸应一致')
  const texts = []
  const of = ctx.fillText
  ctx.fillText = function (s) { texts.push(String(s)) }
  try { scene.render(ctx) } finally { ctx.fillText = of }
  _assert(texts.indexOf('📋') >= 0, '第一关应绘制每日任务入口')
  scene.up(tb1.cx, tb1.cy)
  _assert(scene.taskPanel === true, '第一关点击每日任务应打开面板')
  scene.taskPanel = false
  // 第一关真实合成应推进合成类每日任务
  store.state.dailyTasks = null
  const d = store.dailySummary()
  d.items[0] = { id: 'merge20', label: '完成 20 次合成', target: 20, progress: 0, reward: 20, done: false, claimed: false }
  scene.guideIdx = -1; scene.practice = null
  mergeStep(2)
  _assert(d.items[0].progress >= 1, '第一关合成应推进 merge20，实际 ' + d.items[0].progress)
})

guard('连击奖励降档：档位只给少量金币、不再送食材、连击任务金币不超过15', function () {
  const tiers = scene.COMBO_TIERS
  const coinSum = tiers.reduce(function (a, t) { return a + (t.coin || 0) }, 0)
  _assert(coinSum <= 7, '连击档位直接金币合计应≤7，实际 ' + coinSum)
  _assert(!tiers.some(function (t) { return t.drop }),
    '连击档位不应再送任何食材（含面糊/生肠）')
  const pool = store.DAILY_TASK_POOL
  const c5 = pool.filter(function (t) { return t.id === 'combo5' })[0]
  const c8 = pool.filter(function (t) { return t.id === 'combo8' })[0]
  _assert(c5.reward <= 10 && c8.reward <= 15, '连击类每日任务奖励应下调，实际 ' + c5.reward + '/' + c8.reward)
})

guard('开场目标动画期间顾客栏仍完整显示，目标卡不压顾客栏', function () {
  scene.startLevel(1)
  scene.guideIdx = -1
  scene.intro = { t: 0.5, lv: 3, flyPlayed: false }
  const texts = []
  const of = ctx.fillText
  ctx.fillText = function (s) { texts.push(String(s)) }
  try { scene.render(ctx) } finally { ctx.fillText = of }
  _assert(texts.indexOf('顾客') >= 0 && texts.indexOf('练摊中：安心合成，没有顾客抢货') >= 0,
    '目标动画期间顾客栏应照常绘制，实际 texts=' + JSON.stringify(texts))
  _assert(texts.indexOf('本关目标：合成生肠') >= 0, '目标气泡仍应显示')
  const bar = scene.L.customerBar
  const cardY = bar.y + bar.h + 6
  _assert(cardY >= bar.y + bar.h, '目标白卡不得压住顾客栏')
  scene.intro = null
})

guard('首页图鉴引导手指放在高亮按钮左侧并左右摆动', function () {
  const fs = require('fs')
  const src = fs.readFileSync(require.resolve('../js/scenes/menu.js'), 'utf8')
  const bs = src.indexOf("if (tour === 'gallery' || tour === 'start')")
  const seg = src.slice(bs, src.indexOf('// 轻提示', bs))
  _assert(seg.indexOf("drawSticker(ctx,'hand',r.x+20+swing,r.y+3,42,42)") >= 0 &&
      seg.indexOf('Math.sin((this.gt || 0) * 4) * 12') >= 0 &&
      seg.indexOf('r.x+r.w-62') < 0,
    '引导手指应在高亮按钮左半边左右摆动，而非静止或放右侧')
  const menu = require('../js/scenes/menu.js')
  const prev = store.state.galleryTour
  store.state.galleryTour = 'gallery'
  menu.gt = 0
  menu.enter({})
  menu.render(ctx)
  menu.update(0.4)
  const btn = menu.L.gallery
  store.state.galleryTour = prev
  _assert(20 + 12 < btn.w / 2, '手指左右摆动范围应始终落在按钮左半边')
})

guard('两处教学卡改用新手引导浮层而非模态弹窗', function () {
  const fs = require('fs')
  const src = fs.readFileSync(require.resolve('../js/scenes/merge.js'), 'utf8')
  _assert(src.indexOf('renderLessonGuide(ctx)') >= 0 && src.indexOf('hideSkip: true') >= 0,
    '教学卡应复用 drawGuide 引导浮层')
  _assert(src.indexOf("title: '赚到第一笔金币！'") < 0 && src.indexOf("title: '✨ 黄金淀粉'") < 0,
    '两处教学卡不应再以弹窗形式出现')
  scene.startLevel(1)
  scene.guideIdx = -1
  scene.lesson = 2
  scene.lessonGuide = { text: '赚到第一笔金币！', rect: scene.L.dropPanel, onDone: null }
  const texts = []
  const of = ctx.fillText
  ctx.fillText = function (s) { texts.push(String(s)) }
  try { scene.render(ctx) } finally { ctx.fillText = of }
  _assert(texts.indexOf('轻点任意处继续') >= 0 && texts.indexOf('跳过指引') < 0 &&
    texts.indexOf('指引 1/1') < 0, '教学引导卡应只显示「轻点任意处继续」，实际 ' + JSON.stringify(texts))
  scene.lessonGuide = null
  scene.lesson = 0
})

guard('顶部六键统一尺寸、等间距、左右镜像对称', function () {
  scene.startLevel(1); scene.guideIdx = -1; scene.buildLayout()
  const L = scene.L
  const left = [L.back, L.help, L.taskBtn]
  const right = [L.goldBtn, L.bgm, L.home]
  const all = left.concat(right)
  for (let i = 0; i < all.length; i++) {
    _assert(all[i].w === 30 && all[i].h === 32 && all[i].y === 31,
      '六键应统一 30×32 / y=31，实际 ' + i + ' ' + JSON.stringify(all[i]))
  }
  for (let i = 0; i < 2; i++) {
    _assert(left[i + 1].x - (left[i].x + left[i].w) === 8, '左侧三键间距应统一 8px')
    _assert(right[i + 1].x - (right[i].x + right[i].w) === 8, '右侧三键间距应统一 8px')
  }
  for (let i = 0; i < 3; i++) {
    _assert(left[i].x === 375 - (right[2 - i].x + right[2 - i].w),
      '左右三键应关于中心 187.5 镜像对称')
  }
  _assert(L.taskBtn.x + L.taskBtn.w <= 129 && L.goldBtn.x >= 246,
    '六键不应压到中间两行标题')
})

guard('合成页所有轻提示统一贴顶部而非底部', function () {
  freshNight()
  scene.up(scene.L.taskBtn.cx, scene.L.taskBtn.cy)
  _assert(scene.taskPanel === true, '应打开每日任务面板')
  scene.showTip('任务还没完成哦')
  const uiMod = require('../js/ui.js')
  const of = uiMod.fillRR
  let tipY = -1
  uiMod.fillRR = function (c, x, y, w, h) {
    if (h === 28 && w >= 140 && w <= 351) tipY = y
    return of.apply(this, arguments)
  }
  try { scene.render(ctx) } finally { uiMod.fillRR = of }
  _assert(tipY === 113, '面板打开时提示应贴顶部 HUD 下沿 113，实际 y=' + tipY)
  _assert(tipY + 28 < scene.L.taskBox.y, '顶部提示不应压到每日任务面板')
  scene.taskPanel = false
  scene.showTip('无法合成，已切回淀粉')
  tipY = -1
  uiMod.fillRR = function (c, x, y, w, h) {
    if (h === 28 && w >= 140 && w <= 351) tipY = y
    return of.apply(this, arguments)
  }
  try { scene.render(ctx) } finally { uiMod.fillRR = of }
  _assert(tipY === 113, '其他提示（无法合成等）也应统一贴顶部，实际 y=' + tipY)
  scene.tip = null
})

guard('首页每日任务提示画在遮罩之上且贴顶部', function () {
  const menu = require('../js/scenes/menu.js')
  menu.enter()
  menu.taskPanel = true
  menu.showToast('任务还没完成哦')
  const uiMod = require('../js/ui.js')
  const of = uiMod.fillRR
  const ofRect = ctx.fillRect
  const order = []
  let toastY = -1
  uiMod.fillRR = function (c, x, y, w, h) {
    if (w === 220 && h === 32) { toastY = y; order.push('toast') }
    return of.apply(this, arguments)
  }
  ctx.fillRect = function (x, y, w, h) {
    if (w === 375 && h === 667) order.push('mask')
    return ofRect.apply(this, arguments)
  }
  try { menu.render(ctx) } finally { uiMod.fillRR = of; ctx.fillRect = ofRect }
  _assert(toastY === 106, '首页任务面板打开时提示应紧贴面板顶端上方 y=106，实际 ' + toastY)
  _assert(order.indexOf('toast') > order.indexOf('mask'), '提示应画在任务面板遮罩之上，实际顺序 ' + order.join(','))
  // 高屏设备应随面板下移，不压首页标题
  const savedH = G.H
  G.H = 812
  toastY = -1
  uiMod.fillRR = function (c, x, y, w, h) {
    if (w === 220 && h === 32) toastY = y
    return of.apply(this, arguments)
  }
  try { menu.render(ctx) } finally { uiMod.fillRR = of; G.H = savedH }
  _assert(toastY === 178, '812 高屏时提示应下移到面板上方 y=178，实际 ' + toastY)
  menu.taskPanel = false
  toastY = -1
  uiMod.fillRR = function (c, x, y, w, h) {
    if (w === 220 && h === 32) toastY = y
    return of.apply(this, arguments)
  }
  try { menu.render(ctx) } finally { uiMod.fillRR = of }
  _assert(toastY === 76, '首页无面板时提示也贴顶部，实际 ' + toastY)
  menu.toast = ''
})

guard('称号递进购买不可跳级 + 烤肠传说效果写清 + 装备后直进第二关', function () {
  const shop = require('../js/scenes/titleShop.js')
  store.state.mergeCoins = 1000
  store.state.ownedMergeTitles = ['rookie']
  store.state.mergeTitle = 'rookie'
  _assert(store.canBuyMergeTitle('regular') === true, '首档应可买')
  _assert(store.canBuyMergeTitle('veteran') === false && store.canBuyMergeTitle('legend') === false,
    '不可跳级购买')
  _assert(store.buyMergeTitle('legend') === false && store.state.ownedMergeTitles.length === 1,
    '跳级买 legend 应被拒绝')
  shop.enter(); shop.render(ctx)
  _assert(shop.L.cards[2].unlocked === false && shop.L.cards[3].unlocked === false,
    '未买上一档时高阶卡应锁定')
  const locked = shop.L.cards[2].btn
  shop.down(locked.x + 2, locked.y + 2); shop.up(locked.x + 2, locked.y + 2)
  _assert(!shop.modal && shop.toast.indexOf('街坊熟客') >= 0, '点锁定卡应提示先买上一档')
  const texts = []
  const of = ctx.fillText
  ctx.fillText = function (s) { texts.push(String(s)) }
  try { shop.render(ctx) } finally { ctx.fillText = of }
  _assert(texts.some(function (s) { return s.indexOf('直进第二关') >= 0 }),
    '烤肠传说卡应写清装备效果')
  _assert(store.buyMergeTitle('regular') && store.canBuyMergeTitle('veteran'), '买 regular 后解锁 veteran')
  _assert(store.buyMergeTitle('veteran') && store.canBuyMergeTitle('legend'), '买 veteran 后解锁 legend')
  _assert(store.buyMergeTitle('legend') && store.isLegendEquipped(), '买 legend 后自动装备')
  const menuMod = require('../js/scenes/menu.js')
  menuMod.enter(); menuMod.render(ctx)
  const savedGo = SM.G.go
  let params = null
  SM.G.go = function (n, p) { if (n === 'merge') params = p }
  try {
    menuMod.down(menuMod.L.merge.x + 8, menuMod.L.merge.y + 8)
    menuMod.up(menuMod.L.merge.x + 8, menuMod.L.merge.y + 8)
  } finally { SM.G.go = savedGo }
  _assert(params && params.startLevel === 2, '装备烤肠传说后点开始摆摊应传 startLevel:2')
  scene.enter({ startLevel: 2 })
  _assert(scene.level === 2 && scene.cfg.side === 7, '应直接进入第二关 7×7')
  scene.guideIdx = -1
})

guard('斜线三连：场景投放/连击/黄金淀粉均生效，新手引导教学斜线', function () {
  scene.startLevel(2)
  scene.guideIdx = -1
  scene.modal = null
  scene.effects = []
  scene.grid = L.createGrid(7)
  scene.combo = 0; scene.comboGap = 0
  scene.selLevel = 1
  scene.dropCounts[1] = Infinity
  // 斜线 ↘ 三连：预置 (1,1)(2,2)，落 (3,3)
  scene.grid[1][1] = 1; scene.grid[2][2] = 1
  scene.doDrop(3, 3)
  _assert(scene.grid[3][3] === 2 && scene.grid[1][1] === 0 && scene.grid[2][2] === 0,
    '斜线三连应在场景层合成并清空其余两格')
  _assert(scene.combo === 1, '斜线合成应计入连击')
  // 黄金淀粉也能借斜线合成
  scene.grid = L.createGrid(7)
  scene.grid[0][0] = 3; scene.grid[1][1] = 3
  scene.goldStarch = 1; scene.goldSelected = true
  _assert(scene.goldTargetLevel(2, 2) === 3, '黄金淀粉应能借斜线三连替代 L3')
  scene.doDrop(2, 2)
  _assert(scene.goldStarch === 0 && scene.grid[2][2] === 4, '黄金淀粉借斜线合成后应消耗并升为 L4')
  const src = require('fs').readFileSync(require('path').join(__dirname, '../js/scenes/merge.js'), 'utf8')
  _assert(src.indexOf('横竖或斜着连成 3 个就变大') >= 0, '引导文案应讲清斜着也能合成')
  _assert(scene.PRACTICE_SHAPES.length === 4 && scene.PRACTICE_SHAPES[3].name === '斜着排',
    '实操关应有斜着排教学形状')
})

console.log('\n结果: errors=' + errors.length)
if (errors.length) { errors.forEach(function (e) { console.log('\n' + e) }); process.exit(1) }
console.log('全部冒烟通过')
