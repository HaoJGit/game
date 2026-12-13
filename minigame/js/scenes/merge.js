'use strict'
// 合成肠摊 · 纯合成版主场景（6x6 / 三合一 / 四方向连通 / 固定落点递归连锁）
// 规则来源：GDD v2 第3章；布局与交互来源：design/ux/merge-ux-spec.md
// 纯逻辑在 ../mergeLogic.js（已用 node 单测覆盖），本文件只负责渲染、动画、输入与辅助功能编排。

const SM = require('../scene.js')
const ui = require('../ui.js')
const audio = require('../audio.js')
const logic = require('../mergeLogic.js')
const store = require('../store.js')

// ============ 可配置常量 ============
// 填入微信激励视频广告位 ID 即接真实广告；留空则降级为模拟倒计时。
const AD_UNIT_ID = ''
const SIM_AD_SECONDS = 3           // 无广告 ID 时的模拟倒计时秒数（主理人拍板：3秒）
const AD_REWARD_CAP_PER_SKILL = 1  // 每功能每局广告补次上限（主理人拍板：最多补 1 次）

// ============ 顾客抢货机制（用户拍板：纯捣乱，不给任何奖励） ============
const CUSTOMER_INTERVAL = 14       // 到访基准间隔（秒），叠加 ±2s 抖动 → 12~16s
const CUSTOMER_JITTER = 2
const CUSTOMER_WAIT = 4            // 点名等级不在盘上时的等待秒数
const CUSTOMER_BUBBLE_LIFE = 3.5   // 顾客气泡卡片显示秒数
const CUSTOMER_AVATARS = ['👩', '🧑‍🎓', '🛵', '👨‍💻', '🧔', '👧', '👦', '👩‍🦰', '🧓', '👨‍🍳', '👩‍🔧', '🧑‍🌾']
// 夜市唠嗑风搞笑骚话：可爱不刺眼、健康幽默，每次抢走随机抽一条
const CUSTOMER_LINES = [
  '老板你这肠香得，我钱包自己跑出来了',
  '我盯这根三分钟了，让给我吧！',
  '别藏了，我闻味儿就知道你有',
  '这根我先替你消灭，不用谢',
  '老板，这根跟我有缘，我带它走了',
  '我就尝一口……好吧整根都归我了',
  '你这肠会勾人，我忍不住下手了',
  '就那根！别装没看见哈',
  '零钱都准备好了，肠快给我',
  '老板别慌，我抢的是肠不是锅',
  '这香味犯规啊，我必须带走一根',
  '我数三下不给我就……那我再数三下',
  '我妈说这肠好吃，我替她先试试',
  '排半天队就为这根，老板懂我',
  '你摊前风大，把这根吹我手里了',
  '我不管，我先抢为敬！',
  '这根我预定了——现在就取货',
  '闻着味就来了，空手回去多没面子'
]
function customerDelay() { return CUSTOMER_INTERVAL + (Math.random() * 2 - 1) * CUSTOMER_JITTER }
function customerLevel() { return Math.floor(Math.random() * 5) + 3 } // 随机点名 L3~L7

// 抢货手动画时长与三阶段切点（秒）：伸入 → 抓住停留 → 带棋子滑出
const STEAL_DUR = 1.05
const STEAL_P1 = 0.42  // 手伸入：0 ~ 0.42
const STEAL_P2 = 0.60  // 抓住停留：0.42 ~ 0.60（约 0.18s）
// 带棋子滑出：0.60 ~ 1.05

// 引导第3步「顾客会抢肠」演示动画：纯表现层，不改真实棋盘/金币/统计。
const GUIDE_DEMO_SHOW = 0.7   // 先亮出「被盯上」的那根肠
const GUIDE_DEMO_CYCLE = 3.6  // 一个循环：展示 → 伸爪 → 停留骚话 → 重来
const GUIDE_DEMO_CELLS = [[2, 2], [3, 4], [1, 2]] // 轮流演示的目标格

// 设计基准分辨率（所有布局坐标以此为准，运行时整体缩放居中）
const BW = 375
const BH = 667

// 投放等级配置（主理人最新拍板）：
// L1 淀粉粒无限、免费；L2/L3 每局先给 1 个，用完后可在游戏界面花金币购买；
// L4 每局给 1 个（不可购买）；L5/L6 每局各给 1 个，用完就没（不可购买）；
// L7 传说肠不允许直接投放（给 0，也不可购买）——只能靠三合一合成出来，这是本局目标。
const DROP_LIMITS = [0, Infinity, 1, 1, 1, 1, 1, 0]
// 可用金币购买的等级与单价（仅 L2/L3；价格对齐合成收益，合成可回收成本）
const BUY_PRICES = { 2: 3, 3: 8 }
const BUY_MAX_LEVEL = 3
// 每局运行态（不写入永久存档，每局重置）。投放次数按主理人要求落在 currentRun.specialDropCounts。
const currentRun = { specialDropCounts: DROP_LIMITS.slice() }

const SKILLS = {
  hint: { name: '提示', key: 'hintLeft' },
  shuffle: { name: '打乱', key: 'shuffleLeft' },
  restart: { name: '重开', key: 'restartLeft' },
  undo: { name: '撤回', key: 'undoLeft' }
}

// 合成奖励金币（下标=合成结果等级；L1=0 / L2=2 / … / L7=60）。连锁每一级都按结果等级给。
const COIN_REWARD = [0, 0, 2, 4, 8, 15, 30, 60]

// ============ 暖色板（对齐 menu.js / 视觉圣经第3、4节，仅本场景内覆盖，不改 ui.PAL 全局） ============
const WARM = {
  cream: '#fff3e0',
  creamDeep: '#f0d8bd',
  brown: '#7a3f22',
  brownDeep: '#4a2b17',
  orange: '#ff9a4d',
  amber: '#ffc93c',
  gold: '#ffd97a',
  card: 'rgba(255,243,224,0.92)',
  cardLine: 'rgba(122,63,34,0.35)'
}
// 指引框选=红色（醒目、贴合夜市氛围）；选中投放格=淡黑半透明遮罩（不再用硬黑框）
const GUIDE_RED = '#e0452f'
const GUIDE_RED_GLOW = 'rgba(224,69,47,0.6)'
const SEL_MASK = 'rgba(70,52,36,0.30)'
const SEL_DARK = '#463424' // 合成归位动画高亮（非选中态）
// 每级专属淡彩底：低饱和、同色温的柔和色，既能一眼区分等级，又不跟奶油棋盘/贴纸打架。
// L1 米白 / L2 雾蓝（面糊碗）/ L3 雾粉（生肠）/ L4 淡杏（烤肠）/ L5 蜜麦 / L6 浅珊瑚 / L7 淡金
const LEVEL_TINT = [null,
  '#f1e9d9', // L1 淀粉粒
  '#dcebf4', // L2 面糊
  '#f7e2e6', // L3 生肠
  '#fae7d0', // L4 烤肠
  '#f6ebcb', // L5 脆皮肠
  '#f8ddd4', // L6 爆辣肠
  '#fff1bd'  // L7 传说肠
]
// 四个辅助按钮的暖调同色温配色（视觉圣经第4节）：提示天蓝 / 打乱紫 / 重开暖橙红 / 撤回青绿
const SKILL_COLORS = [
  { fill: '#5fa8ee', dark: '#4a8ed0' }, // 提示（位置1）
  { fill: '#8c6cff', dark: '#6f52d6' }, // 打乱（位置2）
  { fill: '#40c4b5', dark: '#2ea395' }, // 撤回（位置3，与重开对调）
  { fill: '#ff8a5a', dark: '#d96f22' }  // 重开（位置4，与撤回对调）
]
// 四个按钮的新排列（撤回在前、重开在后）；颜色随按钮走，不随位置走
const SKILL_ORDER = ['hint', 'shuffle', 'undo', 'restart']
// 飘字专用深色字 + 奶油描边：暖色棋盘上黄字看不清，改用深棕系并加浅色描边保证对比
const FLOAT_STROKE = '#fff6e8'
const FLOAT_COLORS = {
  normal: '#6b3a1c',  // 普通合成「L2!」
  high: '#a8430e',    // 高级合成深橙棕
  chain: '#7a3f22',   // 连锁
  coin: '#8a5a1b',    // 金币
  stolen: '#b23a2b'   // 被抢走
}
// 今晚时间：一局 = 一晚营业，倒计时秒数（主理人后续可调此处）
const TIME_LIMIT = 240

function pad2(n) { return n < 10 ? '0' + n : '' + n }
function fmtClock(sec) {
  const s = Math.max(0, Math.ceil(sec))
  return pad2(Math.floor(s / 60)) + ':' + pad2(s % 60)
}
function easeOut(t) { return 1 - (1 - t) * (1 - t) }

// guide key 升到 v5：加入「金币购买 L2/L3 讲解」这一步（追加在末尾，不动实操=1/演示=2 的索引）
const GUIDE_KEY = 'merge_guide_seen_v5'
// 5 步：目标不在第1步讲（留给毕业卡重点突出），第3步播放抢肠演示，第5步讲金币购买。
// 注意：第2步=实操关(guideIdx===1)、第3步=演示(guideIdx===2) 有硬编码绑定，故购买步骤只能追加在末尾。
const GUIDE_STEPS = [
  { text: '选下面的等级 → 点棋盘空格放下。', area: 'slots' },
  { text: '放到亮格，做出横/竖/拐三种三连。结果留在最后落点，可连锁！', area: 'board' },
  { text: '顾客会抢肠，看紧点！', area: 'board' },
  { text: '四键各2次，用完看广告。L7 只能合成！', area: 'skills' },
  { text: 'L2/L3 右上角金币＋可花金币购买，补货不求人～', area: 'buy' }
]

// 新手引导第2步「实操关」：三种四方向连通形状，必须逐个亲手做出来才过关。
// 坐标均为 0..5 的 (row,col)；cells 为预置的两粒 L1，target 为玩家需投放第三粒 L1 的格子。
// 三格经四方向 floodFill 连通成 3（斜角不算），投放后触发三合一成 L2。
const PRACTICE_SHAPES = [
  { name: '横着排', cells: [[2, 1], [2, 2]], target: [2, 3] },
  { name: '竖着排', cells: [[1, 4], [2, 4]], target: [3, 4] },
  { name: '拐个弯', cells: [[4, 2], [5, 2]], target: [4, 1] }
]

// 新手毕业结束语（抽象幽默版：出师→封神→神也要交作业）
const GRAD_TEXT = '出师啦！恭喜晋升「烤淀粉肠大师」，江湖人称肠神。'
// 副文案放大为与标题同级的大字，并把「目标 L7」单独顶到最醒目位置
const GRAD_SUB = '神也要交作业：请合成 L7 传说肠！'
const GRAD_GOAL = '目标：合成 L7 传说肠！'

// ============ 图片资源（透明贴纸 + 4 张棋盘皮肤） ============
const imgs = {}
const imgState = {}
const SKINS = [
  { id: 'stall', name: '夜市摊', file: 'img/bg_board_stall.png' },
  { id: 'newyear', name: '新年', file: 'img/bg_board_newyear.png' },
  { id: 'snow', name: '雪夜', file: 'img/bg_board_snow.png' },
  { id: 'sakura', name: '樱花', file: 'img/bg_board_sakura.png' }
]
let skinIdx = 0

// skinIdx 由存档里当前装备的皮肤决定（商店购买/使用后在 enter 时同步）；找不到则回落到 0。
function syncSkinIdx() {
  const id = store.state.equippedSkin
  let idx = 0
  for (let i = 0; i < SKINS.length; i++) if (SKINS[i].id === id) { idx = i; break }
  skinIdx = idx
}

function ensureImg(key, path) {
  if (imgState[key]) return
  imgState[key] = 'loading'
  try {
    const im = wx.createImage()
    im.onload = function () { imgs[key] = im; imgState[key] = 'ok' }
    im.onerror = function () { imgState[key] = 'fail' }
    im.src = path
  } catch (e) {
    imgState[key] = 'fail'
  }
}
function getImg(key) { return imgs[key] || null }
for (let i = 1; i <= logic.MAX_LEVEL; i++) ensureImg('lv' + i, 'img/levels/L' + i + '.png')
for (let i = 0; i < SKINS.length; i++) ensureImg('skin' + i, SKINS[i].file)

// 等比 contain 绘制贴纸；返回是否成功
function drawSticker(ctx, key, x, y, w, h) {
  const im = getImg(key)
  if (!im) return false
  const iw = im.width || im.naturalWidth
  const ih = im.height || im.naturalHeight
  if (!iw || !ih) return false
  const sc = Math.min(w / iw, h / ih)
  const dw = iw * sc, dh = ih * sc
  try { ctx.drawImage(im, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh); return true } catch (e) { return false }
}

// 等比 cover 铺满（皮肤背景）
function drawCover(ctx, im, x, y, w, h) {
  if (!im) return false
  const iw = im.width || im.naturalWidth
  const ih = im.height || im.naturalHeight
  if (!iw || !ih) return false
  const sc = Math.max(w / iw, h / ih)
  const dw = iw * sc, dh = ih * sc
  try { ctx.drawImage(im, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh); return true } catch (e) { return false }
}

// ============ 胖按钮 / 胖标题（复用 menu.js 视觉规格） ============
function fatBtn(ctx, x, y, w, h, fill, dark, label, size, opts) {
  const r = Math.min(16, Math.round(h * 0.36))
  ui.fillRR(ctx, x, y + 3, w, h, r, dark)
  ui.fillRR(ctx, x, y, w, h, r, fill)
  ui.strokeRR(ctx, x, y, w, h, r, (opts && opts.border) || 'rgba(0,0,0,0.22)', 2)
  ui.text(ctx, label, x + w / 2, y + h / 2 + 1, {
    size: size, weight: 'bold', color: (opts && opts.color) || '#fff', align: 'center', baseline: 'middle'
  })
  return { x: x, y: y, w: w, h: h }
}
function fatTitle(ctx, str, x, y, size) {
  ctx.font = 'bold ' + size + 'px sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'
  ctx.lineJoin = 'round'
  ctx.strokeStyle = '#4a2b17'
  ctx.lineWidth = Math.max(5, size * 0.16)
  ctx.strokeText(str, x, y)
  ctx.fillStyle = '#ffffff'
  ctx.fillText(str, x, y)
}

// ============ 激励视频（统一入口） ============
let rewardedAd = null
let adPending = null

// 看完/中途退出/失败都只回调一次。onSuccess=看完（isEnded）；onFail=未看完或失败。
function requestAdReward(onSuccess, onFail) {
  const G = SM.G
  adPending = onSuccess
  if (AD_UNIT_ID && typeof wx !== 'undefined' && wx.createRewardedVideoAd) {
    try {
      if (!rewardedAd) {
        rewardedAd = wx.createRewardedVideoAd({ adUnitId: AD_UNIT_ID })
        rewardedAd.onClose(function (res) {
          const cb = adPending; adPending = null
          if (res && res.isEnded) { if (cb) cb() }
          else { if (onFail) onFail(); else if (G && G.showText) G.showText('广告未看完，次数未补充') }
        })
        rewardedAd.onError(function () {
          adPending = null
          if (onFail) onFail(); else if (G && G.showText) G.showText('广告加载失败，稍后再试')
        })
      }
      rewardedAd.load()
        .then(function () { return rewardedAd.show() })
        .catch(function () { return rewardedAd.load().then(function () { return rewardedAd.show() }) })
        .catch(function () {
          adPending = null
          if (onFail) onFail(); else if (G && G.showText) G.showText('广告加载失败，稍后再试')
        })
    } catch (e) {
      adPending = null
      if (onFail) onFail(); else if (G && G.showText) G.showText('广告加载失败，稍后再试')
    }
  } else {
    // 无广告 ID：由场景用 SIM_AD_SECONDS 倒计时驱动，计时结束调用 consumeAdReward()
  }
}
function hasRealAd() { return !!(AD_UNIT_ID && typeof wx !== 'undefined' && wx.createRewardedVideoAd) }
function consumeAdReward() {
  const cb = adPending; adPending = null
  if (cb) cb()
}
function cancelAdReward() { adPending = null }

// ============ 场景 ============
const scene = {
  L: null,
  grid: null,
  gt: 0,
  s: 1, ox: 0, oy: 0,
  WARM: WARM, // 暴露暖色板供冒烟测试断言
  LEVEL_TINT: LEVEL_TINT, // 暴露等级专属淡彩底供冒烟测试断言
  BUY_PRICES: BUY_PRICES, // 暴露购买价供冒烟测试断言
  BUY_MAX_LEVEL: BUY_MAX_LEVEL, // 暴露可购买等级上限供冒烟测试断言
  GRAD_TEXT: GRAD_TEXT, // 暴露结束语供冒烟测试断言
  GRAD_SUB: GRAD_SUB, // 暴露放大副文案供冒烟测试断言
  GRAD_GOAL: GRAD_GOAL, // 暴露毕业卡目标文案供冒烟测试断言
  PRACTICE_SHAPES: PRACTICE_SHAPES, // 暴露实操形状表供冒烟测试断言
  practice: null, // 引导第2步实操关状态 { shape:0|1|2, done:[bool,bool,bool] }
  guideDemo: null, // 引导第3步顾客抢肠演示动画状态（纯表现层，不改真实棋盘）
  graduate: false, // 新手关毕业祝贺卡（5步引导走完后停留，点「开始吧」才开局）

  enter() {
    audio.setBgmScene('grill')
    this.gt = 0
    this.buildLayout()
    this.resetRun()
    syncSkinIdx() // 皮肤由商店控制，进入合成页时读取当前装备
    let seen = false
    try { seen = !!wx.getStorageSync(GUIDE_KEY) } catch (e) { seen = false }
    this.guideIdx = seen ? -1 : 0
    this.practice = null // 实操关状态：进第2步时由 startPractice 初始化
    this.graduate = false // 新手毕业卡：仅引导走完后出现
    this.adSim = null
    this.modal = null
    cancelAdReward()
  },

  leave() {
    audio.setBgmScene('home')
    this.adSim = null
    this.modal = null
    this.customer = null // 清顾客气泡
    this.stealAnim = null // 清抢货手动画
    this.graduate = false
    cancelAdReward()
  },

  resetRun() {
    this.grid = logic.createGrid()
    this.selLevel = 1
    currentRun.specialDropCounts = DROP_LIMITS.slice()
    this.dropCounts = currentRun.specialDropCounts
    this.hintLeft = 2
    this.shuffleLeft = 2
    this.restartLeft = 2
    this.undoLeft = 2
    this.adUsed = {}
    this.placedCount = 0
    this.bestLevelThisRun = 1
    this.bestChainThisRun = 0
    this.mergeCount = 0
    this.snapshots = []
    this.hint = null
    this.anim = null
    this.animSteps = []
    this.floats = []
    this.shuffleT = 0
    this.stallTipCount = 0
    this.runOver = false
    // 今晚时间（一局=一晚营业）
    this.tonightLeft = TIME_LIMIT
    this.runCoinsStart = store.state.mergeCoins // 本局开始时金币，用于结算展示本局赚多少
    // 顾客抢货状态
    this.customer = null
    this.customerTimer = CUSTOMER_INTERVAL // 首次给足时间
    this.customerT = 0
    this.customerShown = 0
    this.stealAnim = null // 抢货手动画
    this.guideDemo = null // 引导第3步演示动画（离开该步即清）
    this.practice = null // 新一局不留实操关残局（引导期不会调用，仅为「再来一局」等路径兜底）
    if (this.graduate == null) this.graduate = false
  },

  buildLayout() {
    const G = SM.G
    const rw = G.W || BW, rh = G.H || BH
    this.s = Math.min(rw / BW, rh / BH)
    this.ox = (rw - BW * this.s) / 2
    this.oy = (rh - BH * this.s) / 2
    const L = { slots: [], cells: [], funcs: [] }
    // 顶部信息行：整体上移并加高（52/32 → 28/40），更贴近屏幕顶
    L.back = { x: 12, y: 28, w: 64, h: 40 }
    L.help = { x: 84, y: 28, w: 28, h: 40 }
    L.home = { x: 307, y: 28, w: 54, h: 40 }
    L.skin = { x: 336, y: 79, w: 24, h: 28 } // 皮肤铺入口（商店购买/使用，不再页内循环切换）
    L.gradBtn = { x: BW / 2 - 80, y: 470, w: 160, h: 50 } // 毕业卡「开始吧」按钮
    // 选材料行整体底板：一整块奶油卡托住 7 个等级格，不再孤零零浮在背景上
    L.dropPanel = { x: 10, y: 116, w: 355, h: 62 }
    for (let i = 0; i < 7; i++) {
      const lv = i + 1
      const slot = { x: 14 + i * 50, y: 120, w: 46, h: 54 }
      // L2/L3 右上角金币「+」购买按钮（独立于整格选中投放）；其余等级无购买入口
      if (lv === 2 || lv === 3) slot.buyR = { x: slot.x + slot.w - 18, y: slot.y + 1, w: 16, h: 15 }
      L.slots.push(slot)
    }
    // 棋盘加大：311² → 341²，格 47→51、步进 50→54；底 527 < 顾客栏 533
    L.board = { x: 17, y: 186, w: 341, h: 341 }
    for (let r = 0; r < 6; r++) {
      L.cells[r] = []
      // 格宽51 + 步进54（gap3），起点 x=24,y=193；最右345<358、最底514<527，6×6 完整落在 board 内
      for (let c = 0; c < 6; c++) L.cells[r][c] = { x: 24 + 54 * c, y: 193 + 54 * r, w: 51, h: 51 }
    }
    // 常驻顾客栏（棋盘与功能按钮之间）
    L.customerBar = { x: 12, y: 533, w: 351, h: 34 }
    // 功能按钮（顺序：提示/打乱/撤回/重开），高度40，580..620（整体再下移8px）
    for (let i = 0; i < 4; i++) {
      const r = { x: 12 + i * 90, y: 580, w: 80, h: 40 }
      // 次数角标锚点：按钮右上角顶点内缩3px，角标一半压在按钮上一半探出；尺寸渲染时按数字位数自适应
      const cx = r.x + r.w - 3, cy = r.y + 3
      r.badge = { x: cx - 12, y: cy - 12, w: 24, h: 24, r: 12, cx: cx, cy: cy }
      L.funcs.push(r)
    }
    // 今晚时间进度条：四个按钮下方（620 → 623），底部仍留36px安全区
    L.timeBar = { x: 12, y: 623, w: 351, h: 8 }
    this.L = L
  },

  canDrop(lv) {
    return lv >= 1 && lv <= logic.MAX_LEVEL && this.dropCounts[lv] > 0
  },

  // 当前仍有次数的可投放等级池（用于满盘判定 / 提示与打乱评分）。
  dropLevels() {
    const arr = []
    for (let lv = 1; lv <= logic.MAX_LEVEL; lv++) if (this.canDrop(lv)) arr.push(lv)
    return arr
  },

  // ---------- 统计 ----------
  pushSnapshot() {
    this.snapshots.push({
      grid: logic.cloneGrid(this.grid),
      selLevel: this.selLevel,
      dropCounts: this.dropCounts.slice(),
      placedCount: this.placedCount,
      bestLevelThisRun: this.bestLevelThisRun,
      bestChainThisRun: this.bestChainThisRun,
      mergeCount: this.mergeCount
    })
    if (this.snapshots.length > 24) this.snapshots.shift()
  },

  // ---------- 主循环 ----------
  update(dt) {
    this.gt += dt
    // 引导第2步实操关：进入即初始化局面（兼容 help 重看 / 直接置 guideIdx 的路径）
    if (this.guideIdx === 1 && !this.practice) this.startPractice()
    // 引导第3步演示：启动 + 推进顾客抢肠动画（纯表现层，不改真实棋盘）
    if (this.guideIdx === 2 && !this.guideDemo) this.startGuideDemo()
    if (this.guideIdx === 2) this.updateGuideDemo(dt)
    // 模拟广告倒计时
    if (this.adSim && !hasRealAd() && this.adSim.t > 0) {
      this.adSim.t -= dt
      if (this.adSim.t <= 0) {
        this.adSim = null
        consumeAdReward()
      }
    }
    // 连锁动画逐帧推进
    if (this.anim) {
      const a = this.anim
      a.t += dt
      const fr = a.frames[a.idx]
      const per = fr.prepare ? 0.14 : 0.24
      if (a.t >= per) {
        a.t -= per
        a.idx++
        if (a.idx >= a.frames.length) {
          this.anim = null
          this.onResolveDone()
        } else {
          this.onAnimStep(a.frames[a.idx])
        }
      }
    }
    // 提示高亮寿命
    if (this.hint) {
      this.hint.t -= dt
      if (this.hint.t <= 0) this.hint = null
    }
    // 打乱淡入
    if (this.shuffleT > 0) this.shuffleT = Math.max(0, this.shuffleT - dt)
    // 飘字
    for (let i = this.floats.length - 1; i >= 0; i--) {
      this.floats[i].life -= dt
      this.floats[i].y -= dt * 22
      if (this.floats[i].life <= 0) this.floats.splice(i, 1)
    }
    // 抢货手动画推进（三阶段：伸入 → 抓住 → 带棋子滑出淡出）
    if (this.stealAnim) {
      const sa = this.stealAnim
      sa.t += dt
      if (sa.t >= STEAL_DUR) {
        this.stealAnim = null
        this.customerTimer = customerDelay() // 动画结束后恢复顾客计时
      }
    }
    // 今晚时间：非弹窗/非广告/非引导/非毕业/非结束/非两类动画时推进；归零触发打烊结算
    if (!this.modal && !this.adSim && this.guideIdx < 0 && !this.graduate && !this.runOver && !this.anim && !this.stealAnim) {
      this.tonightLeft = Math.max(0, this.tonightLeft - dt)
      if (this.tonightLeft <= 0) this.showRunResult('time')
    }
    // 顾客抢货计时
    this.updateCustomer(dt)
  },

  addFloat(x, y, text, color, size) {
    this.floats.push({ x: x, y: y, text: text, color: color || FLOAT_COLORS.normal, size: size || 15, life: 0.9 })
  },

  // ---------- 顾客抢货（纯捣乱：不给钱/积分/图鉴，只添乱） ----------
  // 计时护栏：连锁动画、弹窗、引导、广告倒计时、本局结束期间一律暂停顾客计时。
  updateCustomer(dt) {
    if (this.runOver) { this.customer = null; return }
    if (this.anim || this.stealAnim || this.modal || this.guideIdx >= 0 || this.graduate || this.adSim) return

    // 等待态：递减等待计时；盘上点名等级若在此期间出现则抢走，等满则空手离开
    if (this.customer && this.customer.state === 'wait') {
      this.customer.t -= dt
      this.customer.life = Math.max(0, this.customer.t) // 同步寿命供渲染淡出
      const cells = this.cellsOfLevel(this.customer.level)
      if (cells.length) { this.stealOne(this.customer.level, cells, this.customer.avatar); return }
      if (this.customer.t <= 0) { // 没等到，空手离开
        this.customer = null
        this.customerTimer = customerDelay()
      }
      return
    }

    // 抢货气泡：只递减展示寿命
    if (this.customer && this.customer.state === 'got') {
      this.customer.life -= dt
      if (this.customer.life <= 0) this.customer = null
      return
    }

    // 无顾客：倒计时到下一位到访
    this.customerTimer -= dt
    if (this.customerTimer > 0) return
    this.triggerCustomer()
  },

  // 顾客到访：点名 L3~L7；盘上有该等级立刻抢一个，否则等待约 4 秒
  triggerCustomer() {
    const lv = customerLevel()
    const cells = this.cellsOfLevel(lv)
    const avatar = CUSTOMER_AVATARS[(Math.random() * CUSTOMER_AVATARS.length) | 0]
    this.customerShown++
    if (cells.length) {
      this.stealOne(lv, cells, avatar)
    } else {
      this.customer = { state: 'wait', level: lv, avatar: avatar, line: '', life: CUSTOMER_WAIT, t: CUSTOMER_WAIT }
    }
  },

  // 所有等级 == lv 的格子坐标
  cellsOfLevel(lv) {
    const arr = []
    for (let r = 0; r < 6; r++) {
      for (let c = 0; c < 6; c++) if (this.grid[r][c] === lv) arr.push({ row: r, col: c })
    }
    return arr
  },

  // 执行抢货：随机挑一个目标格置空。纯捣乱，不写任何统计/奖励；清撤回栈保持语义一致。
  // 采用「立即置空 + 视觉动画」方案：逻辑状态当场落定（撤回栈/护栏时序最稳），
  // 手抓着棋子飞出只是表现层，不影响 grid / 统计 / 顾客护栏。
  stealOne(lv, cells, avatar) {
    const pick = cells[(Math.random() * cells.length) | 0]
    this.grid[pick.row][pick.col] = logic.EMPTY
    this.snapshots = [] // 抢货后清撤回栈，避免撤回把已被抢走的物品「变回来」
    const line = CUSTOMER_LINES[(Math.random() * CUSTOMER_LINES.length) | 0]
    this.customer = {
      state: 'got', level: lv,
      avatar: avatar || CUSTOMER_AVATARS[(Math.random() * CUSTOMER_AVATARS.length) | 0],
      line: line, life: CUSTOMER_BUBBLE_LIFE
    }
    const cell = this.L.cells[pick.row][pick.col]
    // 抢货手动画：从棋盘右上边缘伸入到目标格，抓住棋子后带出屏幕
    this.stealAnim = {
      fromX: BW + 30, fromY: Math.max(30, cell.y - 70),
      targetR: pick.row, targetC: pick.col,
      toX: cell.x + cell.w / 2, toY: cell.y + cell.h / 2,
      lv: lv, t: 0
    }
    this.addFloat(cell.x + cell.w / 2, cell.y + 8, '被抢走!', FLOAT_COLORS.stolen, 14)
    audio.play('cut')
  },

  onAnimStep(fr) {
    const step = fr.step
    if (!step) return
    const name = logic.LEVELS[step.to].name
    const cell = this.L.cells[step.row][step.col]
    this.addFloat(cell.x + cell.w / 2, cell.y - 2, name + '!', step.to >= 5 ? FLOAT_COLORS.high : FLOAT_COLORS.normal, step.to >= 5 ? 17 : 14)
    if (step.to >= 5 || this.anim.idx > 1) audio.play('fever')
    else audio.play('perfect')
  },

  onResolveDone() {
    // 实操关的合成不计金币/纪录/投放数（教学关避免刷金币），只推进形状状态机
    if (this.guideIdx === 1 && this.practice) { this.onPracticeResolved(); return }
    const steps = this.animSteps || []
    if (steps.length > 0) {
      this.bestChainThisRun = Math.max(this.bestChainThisRun, steps.length)
      const last = steps[steps.length - 1]
      this.bestLevelThisRun = Math.max(this.bestLevelThisRun, last.to)
      this.mergeCount += steps.length
      if (steps.length >= 2) {
        const cell = this.L.cells[last.row][last.col]
        this.addFloat(cell.x + cell.w / 2, cell.y + 14, '连锁 x' + steps.length, FLOAT_COLORS.chain, 13)
      }
      // 合成奖励金币：连锁每一级按结果等级给（顾客抢货 stealOne 不在此处，故不给金币）
      let coinGain = 0
      for (let i = 0; i < steps.length; i++) coinGain += COIN_REWARD[steps[i].to] || 0
      if (coinGain > 0) {
        store.addMergeCoins(coinGain)
        const cell = this.L.cells[last.row][last.col]
        this.addFloat(cell.x + cell.w / 2, cell.y + 30, '+' + coinGain + ' 金币', FLOAT_COLORS.coin, 13)
        SM.G.showText('+' + coinGain + ' 金币')
      }
    }
    // 满盘处理
    if (logic.countEmpty(this.grid) === 0) {
      this.openFullBoardModal()
      return
    }
    // 空格充足但卡住：低频轻提示，不弹窗
    const levels = this.dropLevels()
    if (!logic.hasAnyMergeMove(this.grid, levels, logic.MAX_LEVEL) && this.stallTipCount < 2) {
      this.stallTipCount++
      SM.G.showText('凑够三个同类就能升级，试试提示')
    }
  },

  // ---------- 投放 ----------
  doDrop(row, col) {
    // 实操关拦截：只有「正确目标格 + L1 + 空格 + 四方向连通可合成」才放行，其余一律恢复局面且零消耗
    const isPractice = this.guideIdx === 1
    if (isPractice && !this.practice) this.startPractice()
    if (isPractice) {
      const tg = PRACTICE_SHAPES[this.practice.shape].target
      const sim = this.grid[row][col] === logic.EMPTY
        ? logic.simulatePlace(this.grid, row, col, 1, logic.MAX_LEVEL) : null
      const hit = this.selLevel === 1 && row === tg[0] && col === tg[1] && sim && sim.mergeCnt > 0
      if (!hit) {
        this.setupPracticeShape() // 恢复当前形状预置局面（含 L1 选中 + 目标高亮）
        SM.G.showText('要放在亮着的格子里哦～')
        return
      }
    }
    if (this.grid[row][col] !== logic.EMPTY) return
    const lv = this.selLevel
    if (!this.canDrop(lv)) {
      SM.G.showText(logic.LEVELS[lv].name + '本局次数已用完')
      return
    }
    if (!isPractice) this.pushSnapshot() // 教学投放不入撤回栈，避免污染正式局的撤回语义
    this.grid[row][col] = lv
    if (!isPractice) {
      this.placedCount++
      this.bestLevelThisRun = Math.max(this.bestLevelThisRun, lv)
    }
    if (this.dropCounts[lv] !== Infinity) {
      this.dropCounts[lv]--
      currentRun.specialDropCounts = this.dropCounts // 同步回每局运行态
    }
    this.hint = null
    audio.play('place')

    // 先记录「投放瞬间」快照，再用 resolve 逐级收集合成后快照（等价于 logic.place 的 set+resolve）。
    const frames = [{ grid: logic.cloneGrid(this.grid), prepare: true }]
    const steps = logic.resolve(this.grid, row, col, logic.MAX_LEVEL, (step) => {
      frames.push({ grid: logic.cloneGrid(this.grid), step: step })
    })
    this.animSteps = steps
    if (steps.length) {
      this.anim = { frames: frames, idx: 0, t: 0 }
    } else {
      this.onResolveDone()
    }
    // 当前等级次数用完，自动切回 L1
    if (lv > 1 && this.dropCounts[lv] <= 0) this.selLevel = 1
  },

  // ---------- 引导第2步：实操教学关 ----------
  // 进入第2步：初始化状态机并预置第一个形状局面
  startPractice() {
    this.practice = { shape: 0, done: [false, false, false] }
    this.setupPracticeShape()
  },

  // 按当前 shape 重建预置局面：2 粒 L1 + 选中 L1 + 目标格金色脉冲高亮（复用 hint 渲染）
  setupPracticeShape() {
    if (!this.practice) return
    const cfg = PRACTICE_SHAPES[this.practice.shape]
    this.grid = logic.createGrid()
    for (let i = 0; i < cfg.cells.length; i++) {
      this.grid[cfg.cells[i][0]][cfg.cells[i][1]] = 1
    }
    this.selLevel = 1 // 项目字段名为 selLevel（投放选中等级）；教学关强制选中 L1
    this.hint = {
      row: cfg.target[0], col: cfg.target[1], t: Infinity,
      text: '放这里！做出' + cfg.name + '（' + (this.practice.shape + 1) + '/3）'
    }
    this.animSteps = []
  },

  // 合成动画结束回调：当前形状 done → 下一形状；三种全 done → 推进第3步并恢复空盘
  onPracticeResolved() {
    const p = this.practice
    if (!p) return
    p.done[p.shape] = true
    this.animSteps = []
    if (p.shape + 1 < PRACTICE_SHAPES.length) {
      p.shape++
      this.setupPracticeShape()
      SM.G.showText('做得好！再试试' + PRACTICE_SHAPES[p.shape].name)
      return
    }
    // 三种全做出来：结束实操关，棋盘恢复空盘，从第3步正常开始
    this.practice = null
    this.grid = logic.createGrid()
    this.hint = null
    this.snapshots = []
    this.floats = []
    this.selLevel = 1
    this.anim = null
    this.guideIdx = 2
    SM.G.showText('三种形状都做出来啦！')
  },

  // ---------- 金币购买投放物（仅 L2/L3） ----------
  canBuy(lv) { return lv === 2 || lv === 3 },

  openBuyModal(lv) {
    const self = this
    if (!this.canBuy(lv)) return
    const price = BUY_PRICES[lv]
    const name = logic.LEVELS[lv].name
    this.openModal({
      title: '购买' + name,
      lines: [
        '花 ' + price + ' 金币，买 1 个 ' + name + '（L' + lv + '）。',
        '当前金币 ' + store.state.mergeCoins + ' · 合成可赚金币。'
      ],
      confirmLabel: '购买（- ' + price + ' 金币）', confirmColor: '#d2882b', cancelLabel: '暂不',
      onConfirm: function () { self.buyDrop(lv) }
    })
  },

  buyDrop(lv) {
    if (!this.canBuy(lv)) return
    const price = BUY_PRICES[lv]
    if (!store.spendMergeCoins(price)) {
      SM.G.showText('金币不够，先合成几根肠吧～')
      return
    }
    this.dropCounts[lv] += 1
    currentRun.specialDropCounts = this.dropCounts // 同步每局运行态
    this.selLevel = lv // 买完直接选中，方便连续投放
    audio.play('perfect')
    SM.G.showText('买到 1 个' + logic.LEVELS[lv].name + '（L' + lv + '）')
  },

  // ---------- 辅助功能 ----------
  doSkill(name) {
    const cfg = SKILLS[name]
    if (this[cfg.key] <= 0) { this.openAdModal(name); return }
    if (name === 'hint') this.doHint()
    else if (name === 'shuffle') this.doShuffle()
    else if (name === 'restart') this.askRestart()
    else if (name === 'undo') this.doUndo()
  },

  usableHintLevel() {
    return this.canDrop(this.selLevel) ? this.selLevel : 1
  },

  doHint() {
    const h = logic.findHint(this.grid, this.usableHintLevel(), logic.MAX_LEVEL)
    if (!h || h.mergeCnt <= 0) {
      this.openModal({
        title: '暂时没有合成机会',
        lines: [
          '现在没有能立刻合成的位置。',
          '可以先铺几粒淀粉，或用「打乱」重排棋盘。'
        ],
        buttons: ['知道了'],
        handlers: [function () {}]
      })
      return // 无解不扣次数
    }
    this.hintLeft--
    this.hint = {
      row: h.row, col: h.col, t: 6,
      text: h.mergeCnt === 1
        ? '放进这格，可合成' + logic.LEVELS[h.endLevel].name
        : '放进这格，可连升 ' + h.mergeCnt + ' 级到' + logic.LEVELS[h.endLevel].name
    }
    audio.play('flip')
  },

  doShuffle() {
    const s = logic.shuffleGrid(this.grid, this.usableHintLevel(), logic.MAX_LEVEL, 40)
    if (!s) { SM.G.showText('棋盘太空，先放几粒再打乱'); return } // 无效不扣次数
    this.grid = s
    this.shuffleLeft--
    this.shuffleT = 0.4
    this.hint = null
    audio.play('flip')
    const h = logic.findHint(this.grid, this.usableHintLevel(), logic.MAX_LEVEL)
    if (h && h.mergeCnt > 0) {
      this.hint = { row: h.row, col: h.col, t: 6, text: '已重排，试试这个位置' }
    } else {
      SM.G.showText('还是没凑上？试试「重开」')
    }
  },

  doUndo() {
    if (!this.snapshots.length) {
      SM.G.showText('还没有可以撤回的操作')
      return // 栈空不扣次数
    }
    const s = this.snapshots.pop()
    this.snapshots.length = 0 // 只撤最近 1 步：撤后清空栈，禁止连续回退
    this.grid = s.grid
    this.selLevel = s.selLevel
    this.dropCounts = s.dropCounts
    currentRun.specialDropCounts = this.dropCounts // 撤回也同步每局运行态
    this.placedCount = s.placedCount
    this.bestLevelThisRun = s.bestLevelThisRun
    this.bestChainThisRun = s.bestChainThisRun // 本局连锁统计回退；历史纪录不动
    this.mergeCount = s.mergeCount
    this.undoLeft--
    this.hint = null
    this.anim = null
    this.animSteps = []
    this.floats = []
    audio.play('flip')
    SM.G.showText('已撤回上一步')
  },

  restartRun() {
    // 重开（主理人拍板）：计入 2 次额度，消耗 1 次；只清棋盘、恢复投放次数、本局统计归零。
    // 辅助功能次数（提示/打乱/撤回/重开）与广告已用次数保留，不随重开回满。
    this.restartLeft--
    this.grid = logic.createGrid()
    this.selLevel = 1
    currentRun.specialDropCounts = DROP_LIMITS.slice()
    this.dropCounts = currentRun.specialDropCounts
    this.placedCount = 0
    this.bestLevelThisRun = 1
    this.bestChainThisRun = 0
    this.mergeCount = 0
    this.snapshots = []
    this.hint = null
    this.anim = null
    this.animSteps = []
    this.floats = []
    this.shuffleT = 0.35
    this.stallTipCount = 0
    this.runOver = false
    // 重开也是新的一晚：今晚时间与本局金币基线重置，清抢货动画
    this.tonightLeft = TIME_LIMIT
    this.runCoinsStart = store.state.mergeCoins
    this.stealAnim = null
    audio.play('flip')
    SM.G.showText('已重开本局')
  },

  askRestart() {
    const self = this
    this.openModal({
      title: '重开本局',
      lines: ['确定清空棋盘重新开始吗？', '永久进度会保留。'],
      confirmLabel: '重开', confirmColor: '#d92b1f', cancelLabel: '取消',
      onConfirm: function () { self.restartRun() }
    })
  },

  askBack() {
    const self = this
    if (this.placedCount === 0 && logic.countEmpty(this.grid) === 36) {
      SM.G.go('menu')
      return
    }
    this.openModal({
      title: '离开将结束本局',
      lines: ['当前棋盘进度不会保存。', '确定返回首页吗？'],
      confirmLabel: '返回首页', confirmColor: '#d92b1f', cancelLabel: '继续玩',
      onConfirm: function () { SM.G.go('menu') }
    })
  },

  // 某功能是否还能用（自身有次数，或广告补次未到上限）
  canStillUse(skill) {
    if (this[SKILLS[skill].key] > 0) return true
    return (this.adUsed[skill] || 0) < AD_REWARD_CAP_PER_SKILL
  },

  openFullBoardModal() {
    const self = this
    if (this.runOver) return // 已结束本局，不再弹满盘窗
    const levels = this.dropLevels()
    const hasMove = logic.hasAnyMergeMove(this.grid, levels, logic.MAX_LEVEL)
    if (hasMove) {
      this.openModal({
        title: '棋盘满了',
        lines: ['还有能合成的地方，用「提示」找一找，', '或「打乱」腾个位置。'],
        buttons: ['提示', '打乱', '重开'],
        handlers: [
          function () { self.doSkill('hint') },
          function () { self.doSkill('shuffle') },
          function () { self.doSkill('restart') }
        ]
      })
    } else {
      // 无解兜底：打乱和重开都彻底不可用（次数用尽且广告补次到上限）→ 直接结束本局看纪录，保证不卡死
      if (!this.canStillUse('shuffle') && !this.canStillUse('restart')) {
        this.showRunResult()
        return
      }
      this.openModal({
        title: '这局到头啦',
        lines: ['棋盘满了，也凑不出新的组合。', '可以「打乱」再试，或「重开」来一局。'],
        buttons: ['打乱', '重开', '结束本局'],
        handlers: [
          function () { self.doSkill('shuffle') },
          function () { self.doSkill('restart') },
          function () { self.showRunResult() }
        ]
      })
    }
  },

  showRunResult(reason) {
    const self = this
    if (this.runOver) return // 防重复弹结算（时间归零/满盘/手动可能同帧触发）
    this.runOver = true // 标记本局结束，满盘不再重复弹窗
    const earned = store.state.mergeCoins - (this.runCoinsStart || 0) // 本局赚的金币
    const isClosing = reason === 'time' // 今晚时间耗尽 → 打烊结算
    const lines = [
      '本局最高 ' + logic.LEVELS[this.bestLevelThisRun].name +
        ' · 最大连锁 x' + this.bestChainThisRun,
      '合成 ' + this.mergeCount + ' 次 · 本局赚 ' + earned + ' 金币',
      '累计金币 ' + store.state.mergeCoins + ' · 去商店买皮肤'
    ]
    // 打烊结算（时间到）：去商店花钱；满盘纪录（手动）：保持原「回首页」行为
    this.openModal({
      title: isClosing ? '今晚打烊' : '本局纪录',
      lines: lines,
      buttons: ['再来一局', isClosing ? '去商店' : '回首页'],
      handlers: [
        // 再来一局 = 开新局，所有功能次数 / 广告补次全部重置（区别于「重开」消耗额度）
        function () { self.resetRun(); SM.G.showText('新的一晚开张，次数已重置') },
        isClosing
          ? function () { SM.G.go('skinShop') }
          : function () { SM.G.go('menu') }
      ]
    })
  },

  // ---------- 广告补次 ----------
  openAdModal(name) {
    const self = this
    const used = this.adUsed[name] || 0
    if (AD_REWARD_CAP_PER_SKILL >= 0 && used >= AD_REWARD_CAP_PER_SKILL) {
      SM.G.showText('本局「' + SKILLS[name].name + '」补充次数已用完')
      return
    }
    const lines = [
      '「' + SKILLS[name].name + '」本局已用完次数。',
      '看一段广告，可再获得 1 次机会。'
    ]
    if (AD_REWARD_CAP_PER_SKILL >= 0) lines.push('本功能本局最多补充 ' + AD_REWARD_CAP_PER_SKILL + ' 次。')
    this.openModal({
      title: '次数用完啦',
      lines: lines,
      confirmLabel: '看广告 +1 次', confirmColor: '#e0452f', cancelLabel: '暂不',
      dismissOnOutside: true,
      onConfirm: function () { self.startAd(name) }
    })
  },

  startAd(name) {
    const self = this
    const grant = function () {
      self.adSim = null
      self.adUsed[name] = (self.adUsed[name] || 0) + 1
      self[SKILLS[name].key]++
      SM.G.showText(SKILLS[name].name + '次数 +1')
      audio.play('perfect')
    }
    const fail = function () {
      self.adSim = null
      SM.G.showText('广告未看完，次数未补充')
    }
    requestAdReward(grant, fail)
    // 无广告 ID：显示模拟倒计时遮罩；有则显示「加载中」遮罩，等 onClose 回调。
    this.adSim = { t: hasRealAd() ? -1 : SIM_AD_SECONDS, skill: name }
  },

  // ---------- 弹窗 ----------
  openModal(cfg) {
    const m = {
      title: cfg.title,
      lines: cfg.lines || [],
      confirmLabel: cfg.confirmLabel,
      confirmColor: cfg.confirmColor,
      cancelLabel: cfg.cancelLabel
    }
    const buttons = cfg.buttons || null
    if (buttons) { m.buttons = buttons; m.buttonSize = cfg.buttonSize || 14 }
    this.modal = {
      m: m,
      L: ui.modalLayout(BW, BH, m),
      buttons: buttons,
      handlers: cfg.handlers || null,
      onConfirm: cfg.onConfirm || null,
      onCancel: cfg.onCancel || null,
      dismissOnOutside: !!cfg.dismissOnOutside
    }
  },

  closeModal() { this.modal = null },

  // ---------- 渲染 ----------
  render(ctx) {
    const G = SM.G
    // ===== 全屏背景层（任务E修复黑边）：用真实屏幕宽高铺满，先于任何 translate/scale =====
    // 任何屏幕比例下都无上下黑边；缺图用暖色渐变兜底铺满（不留黑）
    const sw = G.W || BW, sh = G.H || BH
    if (!drawCover(ctx, getImg('skin' + skinIdx), 0, 0, sw, sh)) {
      const g = ctx.createLinearGradient(0, 0, 0, sh)
      g.addColorStop(0, WARM.creamDeep)
      g.addColorStop(1, WARM.cream)
      ctx.fillStyle = g
      ctx.fillRect(0, 0, sw, sh)
    }

    // ===== UI 层：保持等比 contain 缩放居中，按钮/棋盘不变形，触摸坐标仍对齐 =====
    ctx.save()
    ctx.translate(this.ox, this.oy)
    ctx.scale(this.s, this.s)

    // 顶部压暗渐变：与暖色背景协调的暖棕半透明，柔和衔接、不出现暗色硬边
    const shade = ctx.createLinearGradient(0, 0, 0, BH * 0.28)
    shade.addColorStop(0, 'rgba(74,43,23,0.22)')
    shade.addColorStop(1, 'rgba(74,43,23,0)')
    ctx.fillStyle = shade
    ctx.fillRect(0, 0, BW, BH * 0.28)

    this.renderHeader(ctx)
    this.renderHud(ctx)
    this.renderDropBar(ctx)
    this.renderBoard(ctx)
    // 抢货手动画：棋盘层之上、顾客气泡之下（手抓着棋子飞出）
    if (this.stealAnim) this.renderStealHand(ctx)
    this.renderSkillBar(ctx)

    // 顾客气泡卡片（棋盘内顶部浮层，不遮挡投放栏与功能按钮）
    this.renderCustomer(ctx)

    // 引导第3步演示：顾客抢肠循环动画（棋盘之上、引导卡之下）
    if (this.guideIdx === 2 && this.guideDemo) this.renderGuideDemo(ctx)

    // 棋盘上的落点提示气泡与飘字（在棋盘坐标系内）
    this.renderHintAndFloats(ctx)

    // 引导浮层
    if (this.guideIdx >= 0) this.renderGuide(ctx)

    // 新手毕业祝贺卡（盖住棋盘但保留背景氛围）
    if (this.graduate) this.renderGraduate(ctx)

    // 模态弹窗
    if (this.modal) ui.drawModal(ctx, BW, BH, this.modal.m, this.modal.L)

    // 广告遮罩（最高优先级）
    if (this.adSim) this.renderAdMask(ctx)

    ctx.restore()
  },

  renderHeader(ctx) {
    // 顶部信息行上移加高：按钮 28/40；fatTitle 白字+深棕描边，随行高居中
    const b = this.L.back, hp = this.L.help, hm = this.L.home
    fatBtn(ctx, b.x, b.y, b.w, b.h, '#a5673f', WARM.brown, '‹', 22)
    fatBtn(ctx, hp.x, hp.y, hp.w, hp.h, 'rgba(165,103,63,0.9)', WARM.brown, '?', 18)
    fatBtn(ctx, hm.x, hm.y, hm.w, hm.h, 'rgba(165,103,63,0.9)', WARM.brown, '首页', 14)
    // 合成页标题用简称「地摊淀粉肠」（游戏全称仍在首页/项目配置里，不变）
    fatTitle(ctx, '地摊淀粉肠', BW / 2, b.y + b.h / 2 + 7, 21)
  },

  renderHud(ctx) {
    // HUD 条随顶部行上移：原 96..132 → 76..112
    ui.fillRR(ctx, 12, 76, 351, 36, 18, 'rgba(74,43,23,0.82)')
    const cells = [
      '最高 L' + this.bestLevelThisRun,
      '连锁 x' + this.bestChainThisRun,
      '今晚 ' + fmtClock(this.tonightLeft == null ? TIME_LIMIT : this.tonightLeft),
      '🪙 ' + store.state.mergeCoins
    ]
    for (let i = 0; i < cells.length; i++) {
      const col = (i === 0 || i === 3) ? WARM.gold : (i === 2 ? WARM.amber : WARM.cream)
      ui.text(ctx, cells[i], 12 + 80 * i + 42, 94, {
        size: i === 3 ? 12 : 13, weight: 'bold', color: col,
        align: 'center', baseline: 'middle'
      })
    }
    // 今晚时间进度条：奶油槽 + 暖橙→金色渐变，随 tonightLeft 递减。放在四个功能按钮正下方。
    const bar = this.L.timeBar
    const barX = bar.x, barY = bar.y, barW = bar.w, barH = bar.h
    ui.fillRR(ctx, barX, barY, barW, barH, barH / 2, 'rgba(255,243,224,0.75)')
    const ratio = Math.max(0, Math.min(1, (this.tonightLeft == null ? TIME_LIMIT : this.tonightLeft) / TIME_LIMIT))
    if (ratio > 0) {
      const grad = ctx.createLinearGradient(barX, 0, barX + barW, 0)
      grad.addColorStop(0, WARM.orange)
      grad.addColorStop(1, WARM.gold)
      ctx.save()
      ui.fillRR(ctx, barX, barY, Math.max(barH, barW * ratio), barH, barH / 2, grad)
      ctx.restore()
    }
    // 皮肤铺入口：买/用皮肤在商店完成，这里只做跳转（不页内循环切换）
    const sk = this.L.skin
    fatBtn(ctx, sk.x, sk.y, sk.w, sk.h, 'rgba(255,217,122,0.18)', '#7a3f22', '铺', 12, { color: WARM.gold })
  },

  renderDropBar(ctx) {
    // 选材料行整体底板：奶油实底 + 深棕描边，七张等级卡统一托在面板上，不再和背景糊在一起
    const dp = this.L.dropPanel
    ui.fillRR(ctx, dp.x, dp.y, dp.w, dp.h, 12, 'rgba(255,246,232,0.92)')
    ui.strokeRR(ctx, dp.x, dp.y, dp.w, dp.h, 12, 'rgba(122,63,34,0.45)', 1.5)
    for (let i = 0; i < 7; i++) {
      const lv = i + 1
      const r = this.L.slots[i]
      const selected = this.selLevel === lv
      const usable = this.canDrop(lv)
      ctx.save()
      if (!usable) ctx.globalAlpha = 0.5
      // 投放格用该等级专属淡彩底；选中态改为盖一层淡黑半透明遮罩（不再用硬黑框）
      ui.fillRR(ctx, r.x, r.y, r.w, r.h, 10, LEVEL_TINT[lv])
      ui.strokeRR(ctx, r.x, r.y, r.w, r.h, 10, WARM.cardLine, 1)
      if (selected) ui.fillRR(ctx, r.x, r.y, r.w, r.h, 10, SEL_MASK)
      if (!drawSticker(ctx, 'lv' + lv, r.x + 5, r.y + 1, r.w - 10, 38)) {
        ui.fillRR(ctx, r.x + 12, r.y + 6, r.w - 24, 28, 8, logic.LEVELS[lv].color)
        ui.text(ctx, 'L' + lv, r.x + r.w / 2, r.y + 25, { size: 13, weight: 'bold', color: '#3a2c12', align: 'center', baseline: 'middle' })
      }
      ui.text(ctx, 'L' + lv, r.x + r.w / 2, r.y + 49, { size: 10, weight: 'bold', color: selected ? '#fff6e8' : 'rgba(122,63,34,0.7)', align: 'center', baseline: 'middle' })
      // 数量角标：L1 显示 ∞；L7 显示「目标」（只能合成、不能投放）；其余显示本局剩余次数，0 次灰化
      const qty = lv === 7 ? '★' : (this.dropCounts[lv] === Infinity ? '∞' : String(this.dropCounts[lv]))
      ui.fillRR(ctx, r.x + r.w - 18, r.y + r.h - 16, 16, 14, 7,
        lv === 7 ? '#c9973a' : (this.dropCounts[lv] === 0 ? '#a89a8a' : '#d2703a'))
      ui.text(ctx, qty, r.x + r.w - 10, r.y + r.h - 9, { size: 9, weight: 'bold', color: '#fff', align: 'center', baseline: 'middle' })
      ctx.restore()
      // L2/L3 右上角「购买币」角标：金色小圆币 + 深棕内圈 + 白色＋，比方块＋更像可点的金币按钮
      if (r.buyR) {
        const b = r.buyR
        const cx = b.x + b.w / 2, cy = b.y + b.h / 2, rad = Math.min(b.w, b.h) / 2
        const afford = store.state.mergeCoins >= BUY_PRICES[lv]
        ctx.save()
        ctx.shadowColor = 'rgba(74,43,23,0.45)'
        ctx.shadowBlur = 3
        ctx.beginPath(); ctx.arc(cx, cy, rad, 0, Math.PI * 2)
        ctx.fillStyle = afford ? '#ffc93c' : '#cbb99c'; ctx.fill()
        ctx.shadowBlur = 0
        ctx.lineWidth = 1.2; ctx.strokeStyle = '#7a3f22'; ctx.stroke()
        ctx.beginPath(); ctx.arc(cx, cy, rad - 3, 0, Math.PI * 2)
        ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(122,63,34,0.55)'; ctx.stroke()
        ctx.restore()
        ui.text(ctx, '+', cx, cy + 0.5, {
          size: 13, weight: 'bold', color: '#fff8ec', align: 'center', baseline: 'middle'
        })
      }
    }
  },

  renderBoard(ctx) {
    const L = this.L
    // 棋盘实底：不透明奶油米白 + 深棕描边，盖住背景中央净区（4张皮肤边框装饰仍露出）
    ui.fillRR(ctx, L.board.x, L.board.y, L.board.w, L.board.h, 16, '#fff6e8')
    ui.strokeRR(ctx, L.board.x, L.board.y, L.board.w, L.board.h, 16, '#7a3f22', 2)

    const dispGrid = this.anim ? this.anim.frames[this.anim.idx].grid : this.grid
    const curFr = this.anim ? this.anim.frames[this.anim.idx] : null
    const step = curFr && curFr.step
    const a = this.anim ? this.anim.t / (step && step.to >= 5 ? 0.24 : 0.24) : 0
    const bounce = 1 + (step ? Math.sin(Math.min(1, a) * Math.PI) * 0.18 : 0)

    ctx.save()
    if (this.shuffleT > 0) ctx.globalAlpha = Math.max(0.15, 1 - this.shuffleT / 0.4)

    for (let r = 0; r < 6; r++) {
      for (let c = 0; c < 6; c++) {
        const cell = L.cells[r][c]
        const lv = dispGrid[r][c]
        const isDrop = step && step.row === r && step.col === c
        const inComp = step && step.cells.some(function (p) { return p.row === r && p.col === c })
        // 格底全部实色不透明：空格略深奶油，有子格用该等级专属淡彩底，贴纸照常盖上
        ui.fillRR(ctx, cell.x, cell.y, cell.w, cell.h, 8,
          lv === logic.EMPTY ? '#f6e3c8' : LEVEL_TINT[lv])
        ui.strokeRR(ctx, cell.x, cell.y, cell.w, cell.h, 8,
          inComp ? SEL_DARK : '#b98a5e', inComp ? 3 : 1)
        if (lv !== logic.EMPTY) {
          let dw = cell.w - 4, dh = cell.h - 4
          if (isDrop) { dw *= bounce; dh *= bounce }
          drawSticker(ctx, 'lv' + lv, cell.x + 2, cell.y + 2, dw, dh)
        }
      }
    }
    ctx.restore()
  },

  // 抢货卡通手：奶白/肤色填充 + 深棕描边，几根圆手指抓着被抢等级的贴纸，三阶段移动 + 速度线点缀。
  renderStealHand(ctx, anim) {
    const sa = anim || this.stealAnim
    if (!sa) return
    const t = sa.t
    let hx, hy, alpha = 1
    if (t < STEAL_P1) { // 阶段1：从右上边缘伸入到目标格（easeOut）
      const k = easeOut(Math.max(0, t) / STEAL_P1)
      hx = sa.fromX + (sa.toX - sa.fromX) * k
      hy = sa.fromY + (sa.toY - sa.fromY) * k
    } else if (t < STEAL_P2) { // 阶段2：抓住棋子停留
      hx = sa.toX; hy = sa.toY
    } else { // 阶段3：带棋子向右上滑出并淡出
      const k = Math.min(1, (t - STEAL_P2) / (STEAL_DUR - STEAL_P2))
      const e = easeOut(k)
      hx = sa.toX + (BW + 60 - sa.toX) * e
      hy = sa.toY + (Math.max(20, sa.toY - 120) - sa.toY) * e
      alpha = 1 - e
    }

    ctx.save()
    ctx.globalAlpha = Math.max(0, alpha)
    // 速度线（伸入/滑出阶段）
    if (t < STEAL_P1 || t >= STEAL_P2) {
      ctx.strokeStyle = WARM.cream
      ctx.lineWidth = 2
      ctx.lineCap = 'round'
      for (let i = 0; i < 3; i++) {
        const off = (i - 1) * 12
        ctx.beginPath()
        ctx.moveTo(hx + 34 + off, hy - 26 + off)
        ctx.lineTo(hx + 52 + off, hy - 40 + off)
        ctx.stroke()
      }
    }
    // 手掌握心（在目标格下方偏右，食指拇指捏住棋子）
    const px = hx + 16, py = hy + 20
    // 手掌圆底
    ctx.fillStyle = '#ffe0c4'
    ctx.strokeStyle = WARM.brownDeep
    ctx.lineWidth = 2.5
    ctx.beginPath()
    ctx.arc(px, py, 17, 0, Math.PI * 2)
    ctx.fill(); ctx.stroke()
    // 三根圆手指（并拢在掌心上方）
    for (let i = 0; i < 3; i++) {
      const fx = px - 11 + i * 11
      ctx.beginPath()
      ctx.arc(fx, py - 12, 6, 0, Math.PI * 2)
      ctx.fill(); ctx.stroke()
    }
    // 拇指（斜搭在棋子上）
    ctx.beginPath()
    ctx.arc(px - 15, py - 4, 6.5, 0, Math.PI * 2)
    ctx.fill(); ctx.stroke()
    // 被抓着的等级贴纸（叠在手指之上，锁定阶段随手动，抓住后才完全跟手）
    const shrink = t < STEAL_P1 ? 1 : (t < STEAL_P2 ? 1 : 1 - Math.min(0.35, (t - STEAL_P2) / (STEAL_DUR - STEAL_P2) * 0.35))
    const ss = 34 * shrink
    drawSticker(ctx, 'lv' + sa.lv, hx - ss / 2, hy - ss / 2, ss, ss)
    // 星星点缀
    ctx.fillStyle = WARM.gold
    const stars = [[hx - 30, hy - 24, 4], [hx + 26, hy + 6, 3], [hx - 22, hy + 24, 3]]
    for (let i = 0; i < stars.length; i++) {
      const s = stars[i]
      ctx.beginPath()
      for (let k = 0; k < 8; k++) {
        const ang = k * Math.PI / 4
        const rr = k % 2 === 0 ? s[2] : s[2] * 0.42
        const X = s[0] + Math.cos(ang) * rr, Y = s[1] + Math.sin(ang) * rr
        if (k === 0) ctx.moveTo(X, Y); else ctx.lineTo(X, Y)
      }
      ctx.closePath(); ctx.fill()
    }
    ctx.restore()
  },

  // ---------- 引导第3步演示：顾客抢肠动画（纯表现层，绝不改真实棋盘/统计/金币） ----------
  // 进入第3步时启动；每轮亮出一根肠 → 手伸进来抓走 → 顾客骚话 → 换位置重来。
  startGuideDemo() {
    this.guideDemo = { t: 0, round: 0, row: 2, col: 2, lv: 5 }
  },

  updateGuideDemo(dt) {
    const d = this.guideDemo
    if (!d) return
    d.t += dt
    if (d.t >= GUIDE_DEMO_CYCLE) {
      d.t = 0
      d.round = (d.round + 1) % GUIDE_DEMO_CELLS.length
      const pos = GUIDE_DEMO_CELLS[d.round]
      d.row = pos[0]; d.col = pos[1]
      d.lv = 3 + (d.round % 5) // L3~L7 轮流演示
    }
  },

  renderGuideDemo(ctx) {
    const d = this.guideDemo
    if (!d) return
    const cell = this.L.cells[d.row][d.col]
    const cx = cell.x + cell.w / 2, cy = cell.y + cell.h / 2
    ctx.save()
    // 阶段1：亮出「被盯上的肠」——红色闪圈 + 真实等级贴纸（演示不占真实棋盘）
    if (d.t < GUIDE_DEMO_SHOW) {
      const pulse = 2 + Math.sin(this.gt * 6) * 2
      ui.strokeRR(ctx, cell.x - pulse, cell.y - pulse, cell.w + pulse * 2, cell.h + pulse * 2, 11, GUIDE_RED, 2.5)
      drawSticker(ctx, 'lv' + d.lv, cell.x + 4, cell.y + 4, cell.w - 8, cell.h - 8)
      ui.text(ctx, '顾客盯上了这根…', cx, cell.y - 12, {
        size: 12, weight: 'bold', color: GUIDE_RED, align: 'center', baseline: 'middle', maxWidth: this.L.board.w
      })
    } else if (d.t < GUIDE_DEMO_SHOW + STEAL_DUR) {
      // 阶段2：复用真实抢货手动画，从右边缘伸手抓走展示肠
      const sa = {
        fromX: BW + 30, fromY: Math.max(30, cell.y - 70),
        targetR: d.row, targetC: d.col,
        toX: cx, toY: cy, lv: d.lv, t: d.t - GUIDE_DEMO_SHOW
      }
      this.renderStealHand(ctx, sa)
    } else {
      // 阶段3：顾客骚话直接覆盖在顾客栏内（引导演示专用），不遮棋盘也不压按钮
      const avatar = CUSTOMER_AVATARS[d.round % CUSTOMER_AVATARS.length]
      const line = CUSTOMER_LINES[d.round % CUSTOMER_LINES.length]
      const bar = this.L.customerBar
      ui.fillRR(ctx, bar.x + 3, bar.y + 2, bar.w - 6, bar.h - 4, 10, '#fff6e8')
      ui.text(ctx, avatar, bar.x + 26, bar.y + bar.h / 2, { size: 20, align: 'center', baseline: 'middle' })
      ui.text(ctx, '被抢走啦！' + line, bar.x + 44, bar.y + bar.h / 2, {
        size: 11, color: '#4a3520', align: 'left', baseline: 'middle', maxWidth: bar.w - 52
      })
    }
    ctx.restore()
  },

  renderHintAndFloats(ctx) {
    // 提示气泡
    if (this.hint) {
      const cell = this.L.cells[this.hint.row][this.hint.col]
      const pulse = 3 + Math.sin(this.gt * 7) * 2
      ctx.shadowColor = GUIDE_RED_GLOW
      ctx.shadowBlur = 12
      ui.strokeRR(ctx, cell.x - pulse, cell.y - pulse, cell.w + pulse * 2, cell.h + pulse * 2, 12, GUIDE_RED, 3)
      ctx.shadowBlur = 0
      // 箭头
      const ax = cell.x + cell.w / 2
      const ay = this.hint.row === 0 ? cell.y + cell.h + 8 : cell.y - 10
      ctx.fillStyle = GUIDE_RED
      ctx.beginPath()
      if (this.hint.row === 0) { ctx.moveTo(ax - 7, ay); ctx.lineTo(ax + 7, ay); ctx.lineTo(ax, ay + 9) }
      else { ctx.moveTo(ax - 7, ay + 9); ctx.lineTo(ax + 7, ay + 9); ctx.lineTo(ax, ay) }
      ctx.closePath(); ctx.fill()
      // 文案气泡（限宽居中）
      const bw = Math.min(300, BW - 40)
      const bx = (BW - bw) / 2
      const by = this.hint.row === 0 ? cell.y + cell.h + 16 : Math.max(this.L.board.y, cell.y - 44)
      ui.fillRR(ctx, bx, by, bw, 30, 12, '#fff6e8')
      ui.strokeRR(ctx, bx, by, bw, 30, 12, '#7a3f22', 1.5)
      ui.text(ctx, this.hint.text, BW / 2, by + 15, { size: 12, color: '#7a3f22', align: 'center', baseline: 'middle' })
    }
    // 飘字：深色字 + 奶油色描边，和任何等级淡彩底都拉开对比，不再与背景糊在一起
    for (let i = 0; i < this.floats.length; i++) {
      const f = this.floats[i]
      ctx.save()
      ctx.globalAlpha = Math.max(0, Math.min(1, f.life / 0.4))
      ctx.font = 'bold ' + f.size + 'px sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.lineJoin = 'round'
      ctx.lineWidth = 4
      ctx.strokeStyle = FLOAT_STROKE
      ctx.strokeText(f.text, f.x, f.y)
      ctx.fillStyle = f.color
      ctx.fillText(f.text, f.x, f.y)
      ctx.restore()
    }
  },

  // 顾客气泡卡片：棋盘内顶部浮层，奶白底棕描边，末尾淡出。不遮挡投放栏与功能按钮。
  // 常驻顾客栏（棋盘与功能按钮之间）：无顾客低存在感，有顾客栏内显示头像+骚话+点名徽章。
  // 骚话直接显示在栏内，不再弹覆盖棋盘的浮层气泡（用户拍板：换个位置，别盖棋盘）。
  renderCustomer(ctx) {
    const C = this.customer
    const bar = this.L.customerBar
    ctx.save()
    // 常驻栏底：奶油底 + 深棕描边
    ui.fillRR(ctx, bar.x, bar.y, bar.w, bar.h, 12, 'rgba(255,246,232,0.9)')
    ui.strokeRR(ctx, bar.x, bar.y, bar.w, bar.h, 12, 'rgba(122,63,34,0.55)', 1.5)
    // 左侧「顾客」小标签
    ui.fillRR(ctx, bar.x + 6, bar.y + 7, 44, bar.h - 14, (bar.h - 14) / 2, 'rgba(122,63,34,0.14)')
    ui.text(ctx, '顾客', bar.x + 28, bar.y + bar.h / 2, {
      size: 12, weight: 'bold', color: WARM.brown, align: 'center', baseline: 'middle'
    })
    const textX = bar.x + 58
    const textMaxW = bar.w - 58 - 52

    if (!C) {
      // 无顾客：低存在感提示 + 小灯泡装饰（不刺眼）
      ui.text(ctx, '💡', textX + 8, bar.y + bar.h / 2, { size: 14, align: 'center', baseline: 'middle' })
      ui.text(ctx, '夜市暂时安静…', textX + 24, bar.y + bar.h / 2, {
        size: 12, color: 'rgba(122,63,34,0.55)', align: 'left', baseline: 'middle'
      })
      ctx.restore()
      return
    }

    // 有顾客：末尾 0.6s 淡出（只淡出内容，栏底常驻）
    const fade = Math.max(0, Math.min(1, C.life / 0.6))
    ctx.globalAlpha = fade
    // 头像
    ui.text(ctx, C.avatar, textX + 12, bar.y + bar.h / 2, {
      size: 22, align: 'center', baseline: 'middle'
    })
    // 骚话 / 等待提示（限宽单行，超出省略，保证在 36px 栏内）
    const msg = C.state === 'got' ? C.line
      : ('等 ' + logic.LEVELS[C.level].name + '（L' + C.level + '）…')
    let shown = msg
    while (shown.length > 2 && ctx.measureText(shown).width > textMaxW - 34) {
      shown = shown.slice(0, shown.length - 1)
    }
    if (shown !== msg) shown = shown.slice(0, Math.max(1, shown.length - 1)) + '…'
    ui.text(ctx, shown, textX + 28, bar.y + bar.h / 2, {
      size: 12, color: '#4a3520', align: 'left', baseline: 'middle'
    })
    // 点名等级徽章（栏内右侧）
    ui.fillRR(ctx, bar.x + bar.w - 46, bar.y + 8, 38, bar.h - 16, 10, '#d9883f')
    ui.text(ctx, 'L' + C.level, bar.x + bar.w - 27, bar.y + bar.h / 2, {
      size: 12, weight: 'bold', color: '#fff', align: 'center', baseline: 'middle'
    })
    ctx.restore()
  },

  renderSkillBar(ctx) {
    // 顺序改为：提示 / 打乱 / 撤回 / 重开（撤回与重开对调）
    const names = ['提示', '打乱', '撤回', '重开']
    const keys = ['hintLeft', 'shuffleLeft', 'undoLeft', 'restartLeft']
    const skillKeys = SKILL_ORDER
    for (let i = 0; i < 4; i++) {
      const r = this.L.funcs[i]
      const left = this[keys[i]]
      const col = SKILL_COLORS[i]
      const usable = this.canStillUse(skillKeys[i])
      const fill = left <= 0 && !usable ? '#c9bcb2' : col.fill
      const dark = left <= 0 && !usable ? '#b0a49a' : col.dark
      // 主文字恢复纯功能名；次数改由右上角独立角标显示（用户截图样式）
      fatBtn(ctx, r.x, r.y, r.w, r.h, fill, dark, names[i], 14, {
        color: (left <= 0 && !usable) ? '#6b6472' : '#fff'
      })
      // 角标紧贴按钮右上角：暖红底白字（0次灰化），深棕细描边；1位用圆、2位用胶囊，纯绘制不影响命中
      const b = r.badge
      const digits = String(left).length
      const bw = digits >= 2 ? 28 : 24
      const bh = digits >= 2 ? 22 : 24
      const brad = digits >= 2 ? 11 : 12
      const bx = b.cx - bw / 2, by = b.cy - bh / 2
      ui.fillRR(ctx, bx, by, bw, bh, brad, left <= 0 ? '#b9a99a' : '#e0452f')
      ui.strokeRR(ctx, bx, by, bw, bh, brad, '#7a3f22', 1)
      ui.text(ctx, String(left), b.cx, b.cy + 1, {
        size: 12, weight: 'bold', color: '#fff', align: 'center', baseline: 'middle'
      })
    }
  },

  renderGuide(ctx) {
    const st = GUIDE_STEPS[this.guideIdx]
    let rect = null
    if (st.area === 'slots') rect = this.L.dropPanel
    else if (st.area === 'board') rect = this.L.board
    else if (st.area === 'center') rect = this.L.cells[2][2]
    else if (st.area === 'skills') rect = { x: 12, y: 580, w: 348, h: 40 }
    else if (st.area === 'hud') rect = { x: 12, y: 76, w: 351, h: 36 }
    else if (st.area === 'buy') rect = this.L.dropPanel // 第5步讲解 L2/L3 金币＋，圈住选材料行
    // 第2步实操关：气泡显示形状进度，底部改「亲手做出来」提示，不误导为轻点继续
    const isPractice = this.guideIdx === 1 && !!this.practice
    const text = isPractice ? st.text + '（形状 ' + (this.practice.shape + 1) + '/3）' : st.text
    this.guideSkipR = ui.drawGuide(ctx, BW, BH, {
      text: text, rect: rect, idx: this.guideIdx, total: GUIDE_STEPS.length, time: this.gt,
      footText: isPractice ? '亲手做出三种形状才能继续哦' : '轻点任意处继续'
    })
  },

  // 新手毕业祝贺卡：全屏暖色卡片（盖住棋盘但保留背景），大师徽章 + 出师标题 + 结束语 + 开始吧按钮。
  renderGraduate(ctx) {
    ctx.save()
    // 柔和遮罩（保留背景氛围）
    ctx.fillStyle = 'rgba(74,43,23,0.55)'
    ctx.fillRect(0, 0, BW, BH)
    // 柔和金色光晕
    const glow = ctx.createRadialGradient(BW / 2, 250, 30, BW / 2, 250, 210)
    glow.addColorStop(0, 'rgba(255,217,122,0.42)')
    glow.addColorStop(1, 'rgba(255,217,122,0)')
    ctx.fillStyle = glow
    ctx.fillRect(0, 40, BW, 420)
    // 主卡片：奶油底 + 深棕描边
    const cx = 26, cy = 150, cw = BW - 52, ch = 400
    ui.fillRR(ctx, cx, cy, cw, ch, 24, WARM.cream)
    ui.strokeRR(ctx, cx, cy, cw, ch, 24, 'rgba(122,63,34,0.5)', 3)

    // 大师徽章：L7 皇冠黄金肠贴纸（缺图则用金色圆底 + 皇冠字形兜底）
    const badgeY = cy + 22, badgeS = 92
    ctx.save()
    ctx.shadowColor = 'rgba(255,201,60,0.85)'
    ctx.shadowBlur = 22
    if (!drawSticker(ctx, 'lv7', BW / 2 - badgeS / 2, badgeY, badgeS, badgeS)) {
      ui.fillRR(ctx, BW / 2 - 46, badgeY, 92, 92, 46, WARM.gold)
      ui.text(ctx, '★', BW / 2, badgeY + 60, { size: 54, weight: 'bold', color: WARM.brownDeep, align: 'center', baseline: 'middle' })
    }
    ctx.restore()

    // 标题：出师啦 + 大师称号（紧凑，把版面让给「目标」）
    fatTitle(ctx, '出师啦！', BW / 2, badgeY + badgeS + 28, 28)
    fatTitle(ctx, '烤淀粉肠大师', BW / 2, badgeY + badgeS + 58, 20)
    // 副文案：放大到与标题同量级的大字（不再是小字）
    ui.text(ctx, GRAD_SUB, BW / 2, badgeY + badgeS + 86, {
      size: 18, weight: 'bold', color: WARM.brown, align: 'center', baseline: 'middle', maxWidth: cw - 40
    })
    // ===== 视觉焦点：目标 L7 金色横幅（放大、发光、深棕大字）=====
    const goalY = badgeY + badgeS + 108
    const gw = cw - 40, gx = BW / 2 - gw / 2, gh = 46
    ctx.save()
    ctx.shadowColor = 'rgba(255,201,60,0.9)'
    ctx.shadowBlur = 18
    ui.fillRR(ctx, gx, goalY, gw, gh, 16, '#ffd97a')
    ctx.shadowBlur = 0
    ui.strokeRR(ctx, gx, goalY, gw, gh, 16, '#d2882b', 2.5)
    ctx.restore()
    ui.text(ctx, GRAD_GOAL, BW / 2, goalY + gh / 2 + 1, {
      size: 22, weight: 'bold', color: '#8a3f12', align: 'center', baseline: 'middle', maxWidth: gw - 16
    })
    // 结束语正文：缩为小字放在目标横幅下方，不抢焦点
    const lines = ui.wrapLines(ctx, GRAD_TEXT, cw - 52, 12)
    const bodyY = goalY + gh + 12
    for (let i = 0; i < lines.length; i++) {
      ui.text(ctx, lines[i], BW / 2, bodyY + i * 16, { size: 12, color: 'rgba(122,63,34,0.78)', align: 'center', baseline: 'middle' })
    }
    // 「开始吧」胖按钮（暖橙 + 深底边）
    const b = this.L.gradBtn
    fatBtn(ctx, b.x, b.y, b.w, b.h, '#ff8a3d', '#d96f22', '开始吧', 19)
    ctx.restore()
  },

  renderAdMask(ctx) {
    ctx.save()
    ctx.fillStyle = 'rgba(74,43,23,0.55)'
    ctx.fillRect(0, 0, BW, BH)
    const bw = Math.min(300, BW - 40)
    const bx = (BW - bw) / 2, by = BH / 2 - 60
    ui.fillRR(ctx, bx, by, bw, 120, 16, '#fff6e8')
    ui.strokeRR(ctx, bx, by, bw, 120, 16, '#7a3f22', 2)
    const t = this.adSim.t
    const label = t < 0 ? '广告加载中…' : '广告播放中… ' + Math.max(0, t).toFixed(1) + 's'
    ui.text(ctx, label, BW / 2, by + 48, { size: 18, weight: 'bold', color: '#7a3f22', align: 'center', baseline: 'middle' })
    ui.text(ctx, '看完即可获得 1 次机会', BW / 2, by + 82, { size: 13, color: '#8a5a2b', align: 'center', baseline: 'middle' })
    ctx.restore()
  },

  // ---------- 输入 ----------
  down(x, y) {
    // 触摸下沉只做记录（点击在 up 判定，避免滑动误触）
    this.press = { x: x, y: y }
  },

  move(x, y) { /* 逐帧重绘，无需处理 */ },

  up(x, y) {
    const lx = (x - this.ox) / this.s
    const ly = (y - this.oy) / this.s

    // 1) 广告遮罩：全部吞掉
    if (this.adSim) return

    // 2) 弹窗
    if (this.modal) { this.handleModalTouch(lx, ly); return }

    // 3) 毕业祝贺卡：只响应「开始吧」，其余触摸一律吞掉，防止误投放/误触功能键
    if (this.graduate) {
      if (ui.hit(this.L.gradBtn, lx, ly)) {
        this.graduate = false
        try { wx.setStorageSync(GUIDE_KEY, true) } catch (e) { /* 忽略 */ }
        audio.play('flip')
        SM.G.showText('出师啦！你的夜市摊开张了')
      }
      return
    }

    // 4) 引导：第2步实操关只能靠完成三种形状推进（或点「跳过指引」）；其余步轻点任意处继续
    if (this.guideIdx >= 0) {
      if (this.guideSkipR && ui.hit(this.guideSkipR, lx, ly)) {
        // 跳过：结束引导并记录已看（不进毕业卡）；清理实操关残局，避免预置 L1 流到正式游戏
        const hadPractice = !!this.practice
        this.guideIdx = -1
        this.guideDemo = null
        this.practice = null
        if (hadPractice) {
          this.grid = logic.createGrid()
          this.hint = null
          this.anim = null
          this.animSteps = []
          this.floats = []
        }
        try { wx.setStorageSync(GUIDE_KEY, true) } catch (e) { /* 忽略 */ }
        return
      }
      if (this.guideIdx === 1) {
        // 实操关：点任意处不推进；只接受棋盘投放（正确性拦截在 doDrop）
        if (!this.practice) this.startPractice()
        if (this.anim || this.shuffleT > 0 || this.stealAnim) return // 沿用现有动画输入锁
        for (let r = 0; r < 6; r++) {
          for (let c = 0; c < 6; c++) {
            if (ui.hit(this.L.cells[r][c], lx, ly)) { this.doDrop(r, c); return }
          }
        }
        // 点到非棋盘处：不再静默无反应，明确提示要亲手做出三种形状（实操要求保留）
        SM.G.showText('亲手把淀粉粒放进亮着的格子，做出三种形状才能继续哦～')
        return
      }
      this.guideIdx++
      if (this.guideIdx !== 2) this.guideDemo = null // 离开第3步清演示动画
      if (this.guideIdx === 1) this.startPractice() // 进入第2步即预置第一种局面
      if (this.guideIdx >= GUIDE_STEPS.length) {
        // 走完4步 → 进入毕业祝贺卡，暂不写 GUIDE_KEY，等「开始吧」才写
        this.guideIdx = -1
        this.graduate = true
        audio.play('fever')
      }
      return
    }

    // 4) 连锁动画 / 打乱动画 / 抢货手动画期间锁输入
    if (this.anim || this.shuffleT > 0 || this.stealAnim) return

    // 5) 皮肤铺入口（在商店买/用皮肤）
    if (ui.hit(this.L.skin, lx, ly)) { SM.G.go('skinShop'); return }
    // 6) 返回 / 首页 / 帮助（help 供玩家事后重放引导）
    if (ui.hit(this.L.back, lx, ly)) { this.askBack(); return }
    if (ui.hit(this.L.home, lx, ly)) { SM.G.go('menu'); return }
    if (ui.hit(this.L.help, lx, ly)) { this.guideIdx = 0; return }

    // 7) 投放栏：先判 L2/L3 金币「+」购买角标，再判整格选中投放
    for (let i = 0; i < 7; i++) {
      const slot = this.L.slots[i]
      const lv = i + 1
      if (slot.buyR && ui.hit(slot.buyR, lx, ly)) { this.openBuyModal(lv); return }
    }
    for (let i = 0; i < 7; i++) {
      if (ui.hit(this.L.slots[i], lx, ly)) {
        const lv = i + 1
        if (lv === 7) {
          SM.G.showText('传说肠 L7 只能靠合成获得，不能直接投放')
        } else if (!this.canDrop(lv)) {
          SM.G.showText(logic.LEVELS[lv].name + '本局次数已用完，点右上角＋可购买')
        } else {
          this.selLevel = lv
          audio.play('flip')
        }
        return
      }
    }
    // 8) 功能按钮（与渲染顺序一致：提示 / 打乱 / 撤回 / 重开）
    for (let i = 0; i < 4; i++) {
      if (ui.hit(this.L.funcs[i], lx, ly)) { this.doSkill(SKILL_ORDER[i]); return }
    }
    // 9) 棋盘投放
    for (let r = 0; r < 6; r++) {
      for (let c = 0; c < 6; c++) {
        if (ui.hit(this.L.cells[r][c], lx, ly)) { this.doDrop(r, c); return }
      }
    }
  },

  handleModalTouch(lx, ly) {
    const mo = this.modal
    const res = ui.modalTouch(mo.m, mo.L, lx, ly)
    if (res !== null && res !== undefined) {
      this.closeModal()
      if (mo.buttons) {
        const h = mo.handlers && mo.handlers[res]
        if (h) h()
      } else if (res === 'confirm') {
        if (mo.onConfirm) mo.onConfirm()
      } else if (res === 'cancel') {
        if (mo.onCancel) mo.onCancel()
      }
      return
    }
    if (mo.dismissOnOutside && ui.modalOutside(mo.L, lx, ly)) {
      this.closeModal()
      if (mo.onCancel) mo.onCancel()
    }
  }
}

SM.register('merge', scene)
module.exports = scene
