'use strict'
// 合成肠摊 · 纯合成版主场景（两关：4x4 练摊 / 7x7 夜市；三合一 / 四方向连通 / 固定落点连续合成）
// 规则来源：GDD v2 第3章；布局与交互来源：design/ux/merge-ux-spec.md
// 纯逻辑在 ../mergeLogic.js（已用 node 单测覆盖），本文件只负责渲染、动画、输入与辅助功能编排。

const mergeFx = require('../mergeFx.js')
const skins = require('../skins.js')
const SM = require('../scene.js')
const ui = require('../ui.js')
const audio = require('../audio.js')
const logic = require('../mergeLogic.js')
const store = require('../store.js')

// ============ 可配置常量 ============
// 激励视频广告位：功能按钮补次 + 免抢救场共用（看完才发奖励）。
// 真机填了 ID 走真实广告；无 ID / 无 wx 能力时降级为 SIM_AD_SECONDS 模拟倒计时（方便调试）。
const AD_UNIT_ID = 'adunit-6ef5ba3f4aa56cb4'
// 插屏广告位：点「暂停」时展示（无奖励，纯展示；失败静默降级，绝不影响游戏）
const INTERSTITIAL_UNIT_ID = 'adunit-37aae262001e1975'
const SIM_AD_SECONDS = 3           // 无广告 ID 时的模拟倒计时秒数（主理人拍板：3秒）
const AD_REWARD_CAP_PER_SKILL = 2  // 每功能每局广告补次上限（主理人拍板：最多补 2 次）
// 分享到群换次数：微信无法验证是否真分享成功（shareAppMessage 成功回调只代表面板拉起），
// 采用「点了就发」并与广告等值；每个功能每局限 1 次，压住白嫖。
const SHARE_REWARD_CAP_PER_SKILL = 1  // 每功能每局分享补次上限
const SHARE_COIN_REWARD = 25          // 分享领金币（主理人拍板 2026-12-18：金币弹窗加「分享 +25 金币」）
const SHARE_COIN_CAP = 1              // 金币分享每局上限（每局 1 次，与广告金币 2 次互不占用）
const SHARE_DROP_GAIN = 3             // 分享送肠（主理人拍板 2026-12-18：看广告送 6 个弹窗加「分享得 3 个」）
const SHARE_DROP_CAP = 1              // 送肠分享每级每局上限（L2/L3 各 1 次，与广告赠送 1 次互不占用）
const SHARE_TITLE = '重生之我在地摊卖淀粉肠'
// 「分享」按钮专属配色：青绿色，与「看广告」暖橙明显区分（主理人拍板按钮改名「分享」并换色）
const SHARE_BTN = { bg: '#2fb37a', edge: '#1e8a5a', border: '#18704a', color: '#ffffff' }
// 分享卡片不指定 imageUrl：微信默认截取当前画面，避免本地路径真机 404（后续有网络图再补）
const COIN_AD_REWARD = 50          // 金币旁「+」看广告领金币（主理人拍板 2026-12-14：一次 50，每局最多领 2 次；原 200 通胀过快）
const REVIVE_TIME_BONUS = 180      // 失败复活（时间到）：看完广告追加 3 分钟（主理人 2026-12-16 拍板）
const REVIVE_PER_RUN = 1           // 每局复活机会次数（主理人拍板：一次）
// 合成动画节奏（主理人 2026-12-16 拍板：果冻回弹要明显，单步再放慢一点）
const ANIM_PREPARE_SEC = 0.18       // 准备帧
const ANIM_STEP_SEC = 0.38          // 每一级合成（原 0.32，拉长给回弹留时间）
// 合成动效分段：前段把参与格吸向落点（磁铁感），后段落点升级并像果冻一样 duang 回弹
const MERGE_ATTRACT_RATIO = 0.40    // 吸附段占比（原 0.55）；果冻段拉到 60%，回弹看得清
const JELLY_DECAY = 2.6             // 回弹衰减（越小荡得越久）
const JELLY_WAVES = 3               // 果冻晃动圈数（3π → 一个半来回）
const JELLY_Y_AMP = 0.62            // 纵向拉伸/压扁峰值：1.62 ↔ 0.74
const JELLY_X_AMP = 0.34            // 横向反相挤压：0.66 ↔ 1.14
// 关卡开场「目标登场」动画（主理人 2026-12-16 拍板）：居中放大旋转 + 手指指向 → 缩回目标卡 → 游戏开始
// 「这是本关目标！」气泡与白卡同步出现、同步消失（主理人 2026-12-16 拍板）
const INTRO_SHOW_SEC = 0.5          // 阶段1：目标图标居中放大登场
const INTRO_POINT_SEC = 1.0         // 阶段2：旋转 + 手指指向 + 「这是目标」气泡
const INTRO_FLY_SEC = 0.65          // 阶段3：旋转飞回落入选材料行的目标卡
const INTRO_HOLD_SEC = 0.15         // 阶段4：果冻弹到静止即止，几乎不留白（弹完立刻进入淡出，不拖游戏）
const INTRO_FADE_SEC = 0.18         // 阶段5：快速淡出，尽快把画面还给游戏
const INTRO_TOTAL_SEC = INTRO_SHOW_SEC + INTRO_POINT_SEC + INTRO_FLY_SEC + INTRO_HOLD_SEC + INTRO_FADE_SEC
const INTRO_LAND_SCALE = 0.30          // 飞回目标卡时的落点尺寸倍数（主理人拍板再缩小：0.62→0.46→0.30，约 38px 对齐目标卡香肠高度）

// ============ 顾客抢货机制（用户拍板：纯捣乱，不给任何奖励） ============
const CUSTOMER_MIN = 10            // 顾客到访最短间隔（秒）
const CUSTOMER_MAX = 30            // 顾客到访最长间隔（秒）→ 10~30s 均匀随机
const CUSTOMER_WAIT = 4            // 空盘（无可抢的肠）时的等待秒数
const CUSTOMER_BUBBLE_LIFE = 3.5   // 顾客气泡卡片显示秒数
const MARK_CATCH_SECONDS = 8        // 「记住这根」倒计时秒数：期间化解则免抢
const SKIP_FREE_USES = 2            // 免抢按钮每局免费次数；用完看广告+1
// 免抢按钮「忽大忽小」呼吸：marked 态持续缩放脉动（主理人反馈原静态不醒目）。
// 幅度 15%——按钮右端 357、栏右端 363，放大后不越栏；周期约 0.63s，明显但不晃眼。
const SKIP_PULSE_SCALE = 0.15
const SKIP_PULSE_SPEED = 10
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
function customerDelay() { return CUSTOMER_MIN + Math.random() * (CUSTOMER_MAX - CUSTOMER_MIN) }
function catchDelay() { return MARK_CATCH_SECONDS }
// 顾客不再点名等级：直接从棋盘上所有有肠的格子随机盯一根（L1~L7 一视同仁）。

// 抢货手动画时长与三阶段切点（秒）：伸入 → 抓住停留 → 带棋子滑出
const STEAL_DUR = 1.05
const STEAL_P1 = 0.42  // 手伸入：0 ~ 0.42
const STEAL_P2 = 0.60  // 抓住停留：0.42 ~ 0.60（约 0.18s）
// 带棋子滑出：0.60 ~ 1.05

// 引导第3步「记住这根」演示动画：纯表现层，不改真实棋盘/金币/统计。
// 一轮三段：warn（红圈+倒计时+免抢按钮）→ save（三招化解）→ steal（超时真抢），约 8.4s 循环。
const GUIDE_DEMO_WARN_END = 2.8
const GUIDE_DEMO_SAVE_END = 5.6
const GUIDE_DEMO_CYCLE = 8.4
const GUIDE_DEMO_CELLS = [[1, 2], [1, 5], [2, 4]] // 目标格都在引导气泡上方，玩家看得见
// 气泡文案随演示阶段轮播：停留越久，看到的机制越完整
const GUIDE_DEMO_TEXTS = {
  warn: '他记住你这根了！8 秒内不处理，顾客就真抢走',
  save: '用掉它 / 打乱 / 点「免抢」，三招都能让他扑空',
  steal: '倒计时归零 → 手伸进来，这根肠就没了！'
}

// 设计基准分辨率（所有布局坐标以此为准，运行时整体缩放居中）
const BW = 375
const BH = 667

// 投放等级配置（主理人最新拍板）：
// L1 淀粉粒无限、免费；L2/L3 每局先给 1 个，用完后可在游戏界面花金币购买；
// L4/L5/L6 每局各给 1 个，用完就没（不可购买）；
// L7 传说肠不允许直接投放（给 0，也不可购买）——只能靠三合一合成出来，这是本局目标。
const DROP_LIMITS = [0, Infinity, 1, 1, 1, 1, 1, 0]
// 可用金币购买的等级与单价（仅 L2/L3；价格对齐合成收益，合成可回收成本）
const BUY_PRICES = { 2: 6, 3: 16 } // 单价×2（主理人 2026-12-21 拍板：原价太便宜）
// 批量购买面板（主理人 2026-12-14 拍板）：数字键盘输入 + 可拖滑块 + 一键「最多」（按当前金币能买的最大数量）
const BUY_QTY_MAX = 999 // 单次数量兜底上限（防手滑输入天文数字）
// 每局买肠限购（主理人 2026-12-16 拍板）：第一关 L2≤14；第二关 L2≤34、L3≤26。
// 只限制本局累计「购买」数量，每局赠送的那 1 个不计入；单次不设额外上限（原「≤10」已撤销），
// 钱够且没买满就能一次买完。金币跨局累积，限购用于防止攒币后一局暴力堆砌。
const BUY_LIMIT_PER_RUN = { 1: { 2: 14 }, 2: { 2: 34, 3: 26 } }
// 看广告直接送肠（主理人 2026-12-16 拍板）：看一段广告，直接送 6 个 L2 或 6 个 L3 投放物。
// 两等级分开计、每局各最多领 1 次；属于赠送，不占每局购买限购额度，也不动金币。
// 与技能/金币广告的 2 次上限互不影响。
const AD_DROP_GAIN = 6
const AD_DROP_CAP = 1
const BUY_MAX_LEVEL = 3
// 每局运行态（不写入永久存档，每局重置）。投放次数按主理人要求落在 currentRun.specialDropCounts。
const currentRun = { specialDropCounts: DROP_LIMITS.slice() }

const SKILLS = {
  hint: { name: '提示', key: 'hintLeft' },
  shuffle: { name: '打乱', key: 'shuffleLeft' },
  undo: { name: '撤回', key: 'undoLeft' },
  swap: { name: '交换', key: 'swapLeft' }, // 底部第4格（原重开位）：选两粒已放下的肠互换位置；用完看广告+1
  skip: { name: '免抢', key: 'skipLeft' } // 侧边「免抢」：化解被顾客盯上的那根；用完看广告+1
}
// 交换交互态：swapMode=是否处于选择态；swapFirst 为已选第一粒坐标 {row,col}
const SWAP_EMPTY_TIP = '要选已经放下的肠哦，空格不能交换'

// 合成奖励金币（下标=合成结果等级；L1=0 / L2=1 / … / L7=12）。连续合成的每一级都按结果等级给。
// 2026-12-14 拍板压平：原 2/4/8/15/30/60 通胀过快，改 1/2/3/5/8/12。
const COIN_REWARD = [0, 0, 1, 2, 3, 5, 8, 12]

// 打乱漩涡特效时长（秒）：元素先旋转收拢到棋盘中心，再旋转四散回各自格子，替代原 0.4s 淡入「一闪」
const SHUFFLE_DUR = 0.7

// 顾客盯梢权重（下标=等级）：等级越高越容易被记住/抢走（主理人 2026-12-14 拍板「高级肠概率变高」）。
// L1=1 为基线，逐级递增到 L7=20；盘上同时有多级肠时，高级肠被盯上的概率显著高于均匀随机。
// 只有一种等级时仍必然盯它（单等级盘面不受影响）。
const STEAL_WEIGHT = [0, 1, 2, 3, 6, 10, 15, 20]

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
const MERGE_HL = '#f5c518' // 合成归位动画高亮：暖金黄（原深褐近黑框太丑，用户拍板换黄）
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
// 四个辅助按钮配色（主理人 2026-12-16 拍板）：提示灰蓝 #788DA8、打乱薄荷绿 #6FC09F、
// 撤回暖橙棕 #DF904D、交换珊瑚红 #F47467。原先整体转暖色/原色方案均已撤销。
// 重开已删：返回主页再进来即可重开；原第4格改放「交换」（主理人 2026-12-14 拍板）
const SKILL_COLORS = [
  { fill: '#788da8', dark: '#5c6f87' }, // 提示（位置1）：灰蓝 #788DA8
  { fill: '#6fc09f', dark: '#599a7f' }, // 打乱（位置2）：薄荷绿 #6FC09F
  { fill: '#df904d', dark: '#b2733e' }, // 撤回（位置3）：暖橙棕 #DF904D
  { fill: '#f47467', dark: '#c35d52' }  // 交换（位置4）：珊瑚红 #F47467
]
// 颜色随按钮走，不随位置走
const SKILL_ORDER = ['hint', 'shuffle', 'undo', 'swap']
// 飘字专用深色字 + 奶油描边：暖色棋盘上黄字看不清，改用深棕系并加浅色描边保证对比
const FLOAT_STROKE = '#fff6e8'
const FLOAT_COLORS = {
  normal: '#6b3a1c',  // 普通合成「L2!」
  high: '#a8430e',    // 高级合成深橙棕
  chain: '#7a3f22',   // 连锁
  coin: '#8a5a1b',    // 金币
  stolen: '#b23a2b'   // 被抢走
}
// 今晚时间：一局 = 一晚营业，倒计时秒数（主理人拍板：L7毕业目标需10分钟才够）
const TIME_LIMIT = 600
// 倒计时节点提醒：跨过 60/30/10s 时触发一次「时间放大」脉冲；≤10s 时文本持续忽大忽小晃动。
// TIME_WARN_PULSE = 脉冲放大状态持续秒数（放大幅度随时间衰减）；TIME_WARN_SCALE = 放大峰值倍数。
const TIME_WARN_MARKS = [60, 30, 10]
const TIME_WARN_PULSE = 0.9
const TIME_WARN_SCALE = 1.9

function pad2(n) { return n < 10 ? '0' + n : '' + n }
function fmtClock(sec) {
  const s = Math.max(0, Math.ceil(sec))
  return pad2(Math.floor(s / 60)) + ':' + pad2(s % 60)
}
function easeOut(t) { return 1 - (1 - t) * (1 - t) }

// guide key 升到 v6：第3步改为「记住这根 / 免抢」三段演示（机制变更，老玩家也需重看）
const GUIDE_KEY = 'merge_guide_seen_v6'
// 开场目标动画：每关只在第一次到达时播放，独立持久化 key（与 GUIDE_KEY / 主存档隔离）
const INTRO_SEEN_KEY = 'merge_intro_seen_v1'
function isIntroSeen(lv) {
  let seen
  try { seen = wx.getStorageSync(INTRO_SEEN_KEY) } catch (e) { return false }
  // 只认形如 {1:true, 2:true} 的对象；异常值（如 mock 的 true）一律视为未播，避免误吞首次动画
  return !!(seen && typeof seen === 'object' && seen[lv])
}
function markIntroSeen(lv) {
  let seen
  try { seen = wx.getStorageSync(INTRO_SEEN_KEY) } catch (e) { seen = null }
  if (!seen || typeof seen !== 'object') seen = {}
  seen[lv] = true
  try { wx.setStorageSync(INTRO_SEEN_KEY, seen) } catch (e) { /* 忽略 */ }
}
// 5 步：目标不在第1步讲（留给毕业卡重点突出），第3步演示「记住这根」三段机制，第5步讲金币购买。
// 注意：第2步=实操关(guideIdx===1)、第3步=演示(guideIdx===2) 有硬编码绑定，故购买步骤只能追加在末尾。
const GUIDE_STEPS = [
  { text: '选下面的肠，点空格放下', area: 'slots' },
  { text: '3 个连一起就变大！结果留在最后放的那格', area: 'board' },
  { text: '有人来抢肠！8 秒内点「免抢」救它', area: 'customer' },
  { text: '这 4 个按钮，各能免费用 2 次', area: 'skills' },
  { text: '肠不够？点右上角红色＋买', area: 'buy' }
]

// 新手引导第2步「实操关」：三种四方向连通形状，必须逐个亲手做出来才过关。
// 坐标均为第一关 3×3 的 0..2 (row,col)；cells 为预置的两粒 L1，target 为玩家需投放第三粒 L1 的格子。
// 三格经四方向 floodFill 连通成 3（斜角不算），投放后触发三合一成 L2。
const PRACTICE_SHAPES = [
  { name: '横着排', cells: [[1, 0], [1, 1]], target: [1, 2] },
  { name: '竖着排', cells: [[0, 1], [1, 1]], target: [2, 1], bubbleBelow: true }, // 预置肠在目标格上方，小气泡改放下方免得压住图标
  { name: '拐个弯', cells: [[0, 0], [1, 0]], target: [0, 1], bubbleBelow: true }  // 目标贴顶行，气泡改放下方
]

// 新手毕业卡文案（主理人 2026-12-16 拍板）：只留主标题 + 称号 + 开始吧；副文案与目标横幅两行已删。
const GRAD_TITLE = '烤淀粉肠大师·人称肠神'

// ============ 两关配置（主理人 2026-12-16 拍板）============
// 第一关 = 新手练摊：4×4、只到 L3、顶部 3 张等级卡（L3 带★角标为目标）、完整体验（600s+顾客抢货）。
// 第二关 = 正式夜市：现有一切规则（7×7、目标 L7、600s、顾客抢货），顶部 7 张等级卡（L7 带★角标为目标）。
// 每次重新开局都从第一关开始；逻辑层按 grid.length 自适应边长。
// 铁律：两关棋盘宽度都与其他模块（顾客栏/功能键/时间条）同宽 = 351、x=12。
const LEVEL_CFG = {
  1: {
    label: '第一关 · 练摊', side: 4, maxLevel: 3, goalLevel: 3,
    slotCount: 3, dropLimits: [0, Infinity, 1, 0], // L1 无限、L2 先给 1、L3 数量 0（只能靠合成）
    timeLimit: 0, customer: false, buyEnabled: true, buyLevels: [2] // 不限时、无顾客；只教 L2 购买
  },
  2: {
    label: '第二关 · 夜市', side: 7, maxLevel: logic.MAX_LEVEL, goalLevel: 7,
    slotCount: 7, dropLimits: DROP_LIMITS,
    timeLimit: TIME_LIMIT, customer: true, buyEnabled: true, buyLevels: [2, 3]
  }
}

// ============ 图片资源（透明贴纸 + 称号夜市背景） ============
// 四档称号各对应一张夜市背景，随当前装备称号切换（纯装饰，不影响任何数值）。
// 场景递进：见习摊主=普通夜市 → 街坊熟客=社区巷口 → 夜市老手=江边夜市 → 烤肠传说=古城牌坊。
const imgs = {}
const imgState = {}
const TITLE_BG = {
  rookie: 'img/bg_rookie_v2.jpg',      // 见习摊主：普通小夜市（v2 同风格重绘）
  regular: 'img/bg_regular_v2.jpg',    // 街坊熟客：黄昏社区巷口
  veteran: 'img/bg_veteran_v2.jpg',    // 夜市老手：江边夜市广场
  legend: 'img/bg_legend_v2.jpg'       // 烤肠传说：古城牌坊不夜街
}
// 按当前称号取背景 key：未装备/异常 id 一律回落到 rookie，绝不缺图
function titleBgKey() {
  const id = (store.state && store.state.mergeTitle) || 'rookie'
  return Object.prototype.hasOwnProperty.call(TITLE_BG,id) ? id : 'rookie'
}

function ensureImg(key, path) {
  if (imgState[key]) return
  imgState[key] = 'loading'
  try {
    const im = wx.createImage()
    im.onload = function () { imgs[key] = im; imgState[key] = 'ok' }
    im.onerror = function (e) {
      console.warn('[merge] 贴纸加载失败:', path, e)
      // 诊断探测：status=404 → 文件没进编译包（清缓存重启工具）；status=200 → 文件在包里，加载失败（模拟器视图层问题）
      try {
        const xhr = new XMLHttpRequest()
        xhr.open('GET', path, true)
        xhr.onreadystatechange = function () {
          if (xhr.readyState === 4) console.warn('[merge] 贴纸XHR探测:', path, 'status=' + xhr.status, 'len=' + ((xhr.response && xhr.response.length) || 0))
        }
        xhr.send()
      } catch (err) { console.warn('[merge] XHR探测不可用:', err && err.message) }
      imgState[key] = 'fail'
    }
    im.src = path
  } catch (e) {
    imgState[key] = 'fail'
  }
}
function getImg(key) { return imgs[key] || null }
ensureImg('lv1', 'img/L1.png')
ensureImg('lv2', 'img/L2.png')
ensureImg('lv3', 'img/L3.png')
ensureImg('lv4', 'img/L4.png')
ensureImg('lv5', 'img/L5.png')
ensureImg('lv6', 'img/L6.png')
ensureImg('lv7', 'img/L7.png')
// 四档称号背景：全部预加载，切换称号时无需等待解码
for (const id in TITLE_BG) ensureImg(id, TITLE_BG[id])
ensureImg('nightBg', TITLE_BG.rookie) // 兼容旧 key（历史断言/兜底）
ensureImg('pointHand', 'img/pointHand.png') // 开场「这是目标」指示手指（用户提供 PNG，128×128 透明）

// 等比 contain 绘制贴纸；返回是否成功
// 开场动画手指：手绘卡通「指点」手势（奶白填充 + 棕描边），局部原点在掌心，食指朝正上 -y
function drawPointHand(ctx) {
  ctx.save()
  ctx.lineWidth = 2
  ctx.strokeStyle = WARM.brown
  // 食指：竖长圆角条，顶端圆
  ui.fillRR(ctx, -8, -48, 16, 50, 8, '#fff1dc')
  ui.strokeRR(ctx, -8, -48, 16, 50, 8, WARM.brown, 2)
  // 其余三指蜷起（掌心上方三个小圆角，露出上半截）
  ui.fillRR(ctx, -18, -13, 11, 22, 5, '#f6e3c8')
  ui.strokeRR(ctx, -18, -13, 11, 22, 5, WARM.brown, 1.6)
  ui.fillRR(ctx, -6, -15, 11, 22, 5, '#f6e3c8')
  ui.strokeRR(ctx, -6, -15, 11, 22, 5, WARM.brown, 1.6)
  ui.fillRR(ctx, 6, -13, 11, 22, 5, '#f6e3c8')
  ui.strokeRR(ctx, 6, -13, 11, 22, 5, WARM.brown, 1.6)
  // 拇指：掌心左侧斜贴
  ctx.save()
  ctx.translate(-17, 7); ctx.rotate(-0.95)
  ui.fillRR(ctx, -6, -9, 12, 20, 6, '#f6e3c8')
  ui.strokeRR(ctx, -6, -9, 12, 20, 6, WARM.brown, 1.6)
  ctx.restore()
  // 手掌（盖住食指根部，衔接自然）
  ui.fillRR(ctx, -19, 2, 38, 30, 12, '#fff1dc')
  ui.strokeRR(ctx, -19, 2, 38, 30, 12, WARM.brown, 2)
  // 袖口
  ui.fillRR(ctx, -21, 27, 42, 13, 5, '#ff9a4d')
  ui.strokeRR(ctx, -21, 27, 42, 13, 5, WARM.brown, 2)
  ctx.restore()
}

function drawSticker(ctx, key, x, y, w, h) {
  if (skins.sticker(ctx, key, x, y, w, h, getImg(key))) return true
  const im = getImg(key)
  if (!im) return false
  const iw = im.width || im.naturalWidth
  const ih = im.height || im.naturalHeight
  if (!iw || !ih) return false
  const sc = Math.min(w / iw, h / ih)
  const dw = iw * sc, dh = ih * sc
  try { ctx.drawImage(im, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh); return true } catch (e) { return false }
}

// 等比 cover 铺满（唯一夜市背景）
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
// 弹窗同款暖色胖按钮（配色与 ui.drawModal 的 cancel/confirm 完全一致）：
// 次按钮=浅奶油底 + 棕描边；主按钮=暖橙底 + 深橙描边白字。用于购买面板两枚并排按钮，视觉对齐「金币不够啦」弹窗。
function modalBtn(ctx, x, y, w, h, label, primary, size, disabled, palette) {
  const r = Math.min(16, Math.round(h * 0.36))
  // palette 传自定义配色（如分享按钮青绿 SHARE_BTN）；无则走原暖橙/奶油
  const bg = disabled ? '#ded2c2' : (palette ? palette.bg : (primary ? '#ff9a4d' : '#f0dcc0'))
  const edge = disabled ? '#b9a992' : (palette ? palette.edge : (primary ? '#c9601f' : '#c9a67c'))
  const border = disabled ? '#a89780' : (palette ? palette.border : (primary ? '#c9601f' : '#b98a5e'))
  const color = disabled ? '#8a7d6b' : (palette ? palette.color : (primary ? '#fff' : '#7a3f22'))
  ui.fillRR(ctx, x, y + 4, w, h, r, edge)
  ui.fillRR(ctx, x, y, w, h, r, bg)
  ui.strokeRR(ctx, x, y, w, h, r, border, 2)
  ui.text(ctx, label, x + w / 2, y + h / 2 + 1, {
    size: size || 13, weight: 'bold', color: color, align: 'center', baseline: 'middle'
  })
}
function fatTitle(ctx, str, x, y, size, color) {
  ctx.font = 'bold ' + size + 'px sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'
  ctx.lineJoin = 'round'
  ctx.strokeStyle = '#4a2b17'
  ctx.lineWidth = Math.max(5, size * 0.16)
  ctx.strokeText(str, x, y)
  ctx.fillStyle = color || '#ffffff'
  ctx.fillText(str, x, y)
}

// ============ 广告（统一初始化 + 展示） ============
// 微信广告组件须提前创建并注册监听，否则点击时才 new + show 会因组件未挂载而报
// insertImageView:fail parent not found（原生视图层找不到父节点）。故 enter 时 preloadAds()。
let rewardedAd = null
let interstitialAd = null
let adPending = null
let adFailPending = null // 未看完/加载失败的回调：关闭场景里的「广告加载中」遮罩，否则会卡死
let rewardedHooked = false   // 激励视频监听只绑一次，避免重复回调
let interstitialHooked = false

function hasRealAd() { return !!(AD_UNIT_ID && typeof wx !== 'undefined' && wx.createRewardedVideoAd) }
function hasInterstitial() { return !!(INTERSTITIAL_UNIT_ID && typeof wx !== 'undefined' && wx.createInterstitialAd) }

// 提前初始化两个广告实例：组件创建后会自动加载，等玩家点击时已就绪。
// 全程 try/catch + 幂等，开发者工具无广告能力时静默跳过。
function preloadAds() {
  if (typeof wx === 'undefined') return
  // 诊断：真机调试时在控制台打印广告配置，便于核对 ID / 基础库 / 能力是否齐全
  try {
    const info = wx.getSystemInfoSync ? wx.getSystemInfoSync() : {}
    console.log('[广告诊断] 基础库=' + (info.SDKVersion || '?') +
      ', 激励ID=' + AD_UNIT_ID +
      ', createRewardedVideoAd=' + (typeof wx.createRewardedVideoAd) +
      ', hasRealAd=' + hasRealAd())
  } catch (e) { /* 诊断不影响主流程 */ }
  try {
    if (hasRealAd() && !rewardedAd) {
      rewardedAd = wx.createRewardedVideoAd({ adUnitId: AD_UNIT_ID })
      if (!rewardedHooked) {
        rewardedHooked = true
        rewardedAd.onClose(function (res) {
          const cb = adPending, fb = adFailPending
          adPending = null; adFailPending = null
          console.log('[广告诊断] onClose isEnded=' + (res && res.isEnded))
          if (res && res.isEnded) { if (cb) cb() }
          else if (fb) fb() // 中途取消/未看完：走 fail 回调，关掉遮罩恢复操作
          else {
            const G = SM.G
            if (G && G.showText) G.showText('广告未看完，次数未补充')
          }
        })
        rewardedAd.onLoad(function () { console.log('[广告诊断] onLoad 广告已就绪') })
        rewardedAd.onError(function (err) {
          // 常见错误码：1002 无效广告位ID / 1003 广告单元无效 / 1004 无广告内容 / 1005 审核中 / 广告单元与appid不匹配
          console.error('[广告诊断] onError errCode=' + (err && err.errCode) + ' errMsg=' + (err && err.errMsg))
          const fb = adFailPending
          adPending = null; adFailPending = null
          if (fb) fb()
          else {
            const G = SM.G
            if (G && G.showText) G.showText('广告加载失败，稍后再试')
          }
        })
      }
    }
  } catch (e) { console.error('[广告诊断] 创建激励视频异常:', e); rewardedAd = null }
  try {
    if (hasInterstitial() && !interstitialAd) {
      interstitialAd = wx.createInterstitialAd({ adUnitId: INTERSTITIAL_UNIT_ID })
      if (!interstitialHooked) {
        interstitialHooked = true
        interstitialAd.onError(function () { /* 插屏错误静默吞掉，绝不影响游戏 */ })
      }
    }
  } catch (e) { interstitialAd = null }
}

// 看完/中途退出/失败都只回调一次。onSuccess=看完（isEnded）；onFail=未看完或失败。
function requestAdReward(onSuccess, onFail) {
  const G = SM.G
  adPending = onSuccess
  adFailPending = onFail || null
  if (!hasRealAd()) return // 无广告 ID：由场景用 SIM_AD_SECONDS 倒计时驱动，计时结束调用 consumeAdReward()
  try {
    if (!rewardedAd) preloadAds() // 兜底：若 enter 未预热到，此处补一次
    if (!rewardedAd) { adPending = null; if (onFail) onFail(); return }
    // 延迟到下一帧再 show：避免在触摸事件同步栈里操作原生组件引发视图层错误
    const ad = rewardedAd
    setTimeout(function () {
      try {
        if (adPending !== onSuccess) return
        ad.load()
          .then(function () { if (adPending === onSuccess) return ad.show() })
          .catch(function (e1) {
            if (adPending !== onSuccess) return
            console.warn('[广告诊断] load/show 首次失败，重试一次:', e1 && (e1.errMsg || e1))
            return ad.load().then(function () { if (adPending === onSuccess) return ad.show() })
          })
          .catch(function (e2) {
            if (adPending !== onSuccess) return
            console.error('[广告诊断] load/show 两次均失败:', e2 && (e2.errCode || e2.errMsg || e2))
            adPending = null
            if (onFail) onFail(); else if (G && G.showText) G.showText('广告加载失败，稍后再试')
          })
      } catch (e) {
        console.error('[广告诊断] show 同步异常:', e)
        adPending = null
        if (onFail) onFail(); else if (G && G.showText) G.showText('广告加载失败，稍后再试')
      }
    }, 0)
  } catch (e) {
    adPending = null
    if (onFail) onFail(); else if (G && G.showText) G.showText('广告加载失败，稍后再试')
  }
}
function consumeAdReward() {
  const cb = adPending; adPending = null
  if (cb) cb()
}
function cancelAdReward() { adPending = null; adFailPending = null }

// 暂停时展示插屏（无奖励）。实例已在 enter 时预热，这里只 show；失败静默降级。
function showInterstitial() {
  if (!hasInterstitial()) return
  try {
    if (!interstitialAd) preloadAds()
    if (!interstitialAd) return
    const ad = interstitialAd
    // 延迟一帧 show，避开触点同步栈；失败 load→show 重试一次，再失败静默忽略
    setTimeout(function () {
      try {
        ad.show()
          .catch(function () { return ad.load().then(function () { if (adPending === onSuccess) return ad.show() }) })
          .catch(function () { /* 插屏展示失败：静默降级，不影响暂停弹窗 */ })
      } catch (e) { /* 插屏异常一律吞掉 */ }
    }, 0)
  } catch (e) { /* 初始化/展示异常一律吞掉 */ }
}

// ============ 场景 ============
const scene = {
  L: null,
  grid: null,
  gt: 0,
  s: 1, ox: 0, oy: 0,
  AD_UNIT_ID: AD_UNIT_ID, // 暴露激励视频广告位 ID 供冒烟测试断言
  INTERSTITIAL_UNIT_ID: INTERSTITIAL_UNIT_ID, // 暴露插屏广告位 ID 供冒烟测试断言
  COIN_AD_REWARD: COIN_AD_REWARD, // 暴露金币广告奖励供冒烟测试断言
  WARM: WARM, // 暴露暖色板供冒烟测试断言
  LEVEL_TINT: LEVEL_TINT, // 暴露等级专属淡彩底供冒烟测试断言
  BUY_PRICES: BUY_PRICES, // 暴露购买价供冒烟测试断言
  BUY_QTY_MAX: BUY_QTY_MAX, // 暴露单次购买兜底上限供冒烟测试断言
  BUY_LIMIT_PER_RUN: BUY_LIMIT_PER_RUN, // 暴露每局限购供冒烟测试断言
  AD_DROP_GAIN: AD_DROP_GAIN, // 暴露看广告直接送的肠数量供冒烟测试断言
  AD_DROP_CAP: AD_DROP_CAP, // 暴露每级每局广告赠送上限供冒烟测试断言
  SHARE_DROP_GAIN: SHARE_DROP_GAIN, // 暴露分享送肠数量供冒烟测试断言
  SHARE_DROP_CAP: SHARE_DROP_CAP, // 暴露每级每局分享送肠上限供冒烟测试断言
  BUY_MAX_LEVEL: BUY_MAX_LEVEL, // 暴露可购买等级上限供冒烟测试断言
  GRAD_TITLE: GRAD_TITLE, // 暴露顶部称号（含「肠神」）供冒烟测试断言
  PRACTICE_SHAPES: PRACTICE_SHAPES, // 暴露实操形状表供冒烟测试断言
  LEVEL_CFG: LEVEL_CFG, // 暴露两关配置供冒烟测试断言
  level: 2,            // 当前关卡：1=练摊 3×3 / 2=夜市 7×7；enter 时按流程切回第一关
  cfg: LEVEL_CFG[2],   // 当前关卡配置（resetRun 未调用时的兜底）
  practice: null, // 引导第2步实操关状态 { shape:0|1|2, done:[bool,bool,bool] }
  guideDemo: null, // 引导第3步顾客抢肠演示动画状态（纯表现层，不改真实棋盘）
  graduate: false, // 新手关毕业祝贺卡（5步引导走完后停留，点「开始吧」才开局）
  intro: null, // 关卡开场目标登场动画状态 { t, lv }；动画期间冻结游戏，结束才真正开局
  runCounted: false, // 本局是否已计入「累计出摊局数」（中途退出/打烊结算共用，防重复）

  // 统一开关卡入口：每次重新开局都从第一关（3×3）开始，通关后再进第二关（7×7）
  startLevel(n) {
    this.level = n
    this.cfg = LEVEL_CFG[n] || LEVEL_CFG[2]
    this.guideIdx = -1
    this.practice = null
    this.guideDemo = null
    this.graduate = false
    this.modal = null
    this.buyPanel = null
    this.buyDragging = false
    this.adSim = null
    this.intro = null
    cancelAdReward()
    this.buildLayout()
    this.resetRun()
    audio.setBgmScene('grill')
    SM.G.showText(this.cfg.label + '：' + (n === 1 ? '做出 L3 生肠' : '目标 L7 传说肠'))
  },

  // 关卡开场「目标登场」动画：只在真正开局时触发（跳过引导/毕业开始吧/难度加大/再来一局）。
  // 不塞进 startLevel 是为了不打断测试里直接切关的流程；动画期间冻结倒计时/顾客/合成/输入。
  // 每关只播一次：标记持久化在 INTRO_SEEN_KEY，四个调用点都走这里统一的首次判断。
  beginIntro() {
    this.effects = [] // 跨关不留上一局在播的合成特效
    this.endModalPending = null // 跨关清掉待弹标记（beginIntro 清零）
    const lv = this.level
    if (isIntroSeen(lv)) return // 已播过：不设 intro，直接正常开局（不播 flip、不动顾客）
    this.intro = { t: 0, lv: this.cfg.goalLevel, flyPlayed: false }
    this.customer = null
    this.stealAnim = null
    audio.play('flip')
    markIntroSeen(lv) // 只在真的播了之后才记，避免误判导致首次动画被吞
  },

  enter(params) {
    audio.setBgmScene('grill')
    this.gt = 0
    preloadAds() // 提前创建激励视频/插屏实例并注册监听，避免 show 时才 new 引发视图层错误
    this.level = 1 // 每次进入都从第一关开始
    this.cfg = LEVEL_CFG[1]
    this.buildLayout()
    this.resetRun()
    let seen = false
    try { seen = !!wx.getStorageSync(GUIDE_KEY) } catch (e) { seen = false }
    this.guideIdx = seen ? -1 : 0
    this.practice = null // 实操关状态：进第2步时由 startPractice 初始化
    this.graduate = false // 新手毕业卡：仅引导走完后出现
    this.intro = null
    this.adSim = null
    this.modal = null
    this.buyPanel = null
    this.buyDragging = false
    cancelAdReward()
    // 老玩家跳过引导 → 第一关直接开场播目标登场动画；新手走完引导后由毕业卡「开始吧」触发
    if (params && params.endless && store.state.legendWins) {
      this.startLevel(2)
      this.cfg = Object.assign({}, this.cfg, {timeLimit: 0})
      this.endless = true
      this.tonightLeft = 0
      SM.G.showText('无尽夜市 · 挑战单局传说肠纪录')
    } else if (!seen && !store.state.galleryTour) {
      this.guideIdx = -1
      this.beginIntro()
      this.teaching = true
      this.lesson = 1
      this.grid[1][0] = this.grid[1][1] = 1
      this.grid[2][2] = 2
      this.dropCounts[2] = 0
      this.hint = {row:1,col:2,t:Infinity,text:'点亮格放淀粉，三个合成面糊'}
    } else this.beginIntro()
  },

  leave() {
    // 中途退出也算一局（用户拍板）：进过合成场景、没在结算里记过 → 这里补记一次
    this.countRunOnce()
    audio.setBgmScene('home')
    this.adSim = null
    this.modal = null
    this.customer = null // 清顾客气泡
    this.stealAnim = null // 清抢货手动画
    this.effects = [] // 离场清掉在播合成特效
    this.endModalPending = null // 离场清掉待弹标记（leave 清零）
    this.anim = null
    this.graduate = false
    this.intro = null // 清开场动画
    this.buyPanel = null // 清批量购买面板
    this.buyDragging = false
    cancelAdReward()
  },

  // 一局只记一次出摊：中途退出 leave / 打烊结算 showRunResult 共用，靠 runCounted 去重
  countRunOnce() {
    if (this.runCounted) return false
    this.runCounted = true
    store.recordMergeRun()
    return true
  },

  // 并存动画：每次投放/合成产生一个独立特效对象放进 effects，各自计时、各自结算，互不阻塞。
  // this.anim 保留为「最近一个特效」的兼容指针（渲染/护栏/测试沿用），真实队列是 this.effects。
  addEffect(frames, steps, delay, onDone) {
    // 准备帧挂上首个合成步骤：让渲染层在准备阶段把落点/参与格回退显示成「合成前」的旧图标，
    // 避免 grid 已是最终态(L2)导致先冒出结果再播动画（视觉顺序颠倒）。
    if (frames && frames.length && frames[0].prepare && !frames[0].step && steps && steps.length) {
      frames[0].step = steps[0]
    }
    const fx = { frames: frames, idx: 0, t: 0, steps: steps || [], delay: delay || 0, onDone: onDone || null }
    if (!this.effects) this.effects = []
    this.effects.push(fx)
    this.anim = fx
    return fx
  },

  resetRun() {
    this.bursts = []
    this.teaching = false
    this.lesson = 0
    this.endless = false
    this.legends = 0
    const cfg = this.cfg || LEVEL_CFG[2]
    this.grid = logic.createGrid(cfg.side)
    this.selLevel = 1
    currentRun.specialDropCounts = cfg.dropLimits.slice()
    this.dropCounts = currentRun.specialDropCounts
    this.hintLeft = 2
    this.shuffleLeft = 2
    this.undoLeft = 2
    this.swapLeft = 2 // 交换免费 2 次；用完走广告补次，沿用 adUsed.swap（上限 2 次）
    this.swapMode = false // 交换选择态开关（与第一粒坐标分开，否则首粒未选时无法进入）
    this.swapFirst = null // 交换已选第一粒坐标 {row,col}
    this.skipLeft = SKIP_FREE_USES // 免抢次数（免费）；用完走广告补次，沿用 adUsed.skip
    this.adUsed = {}
    this.shareUsed = {} // 各功能本局已用「分享到群」补次次数（每功能上限 SHARE_REWARD_CAP_PER_SKILL）
    this.placedCount = 0
    this.bestLevelThisRun = 1
    this.mergeCount = 0
    this.snapshots = []
    this.hint = null
    this.anim = null
    this.animSteps = []
    this.effects = [] // 并存合成特效队列（落子即时生效，动画各播各的）
    this.endModalPending = null // 待播完动画才弹的关卡/满盘标记（resetRun 清零）
    this.floats = []
    this.shuffleT = 0
    this.stallTipCount = 0
    this.runOver = false
    this.runCounted = false // 新的一局允许重新计一次出摊
    this.reviveLeft = REVIVE_PER_RUN // 本局剩余复活机会（看广告复活：时间到+3分钟 / 满盘清十字）
    this.revivePending = null   // 待复活的失败原因：'time' | 'full'，看广告前先记下，避免广告期状态变化
    this.crossPick = false      // 满盘复活十字选择态
    this.buyPanel = null // 新局不残留购买面板
    this.buyDragging = false
    this.boughtCounts = {} // 本局各等级累计购买数（限购计数，与赠送次数分开；新局清零）
    this.adDropUsed = {} // 本局各等级「看广告送 6 个」已领次数（L2/L3 分开；新局清零）
    // 今晚时间：第一关纯教学无倒计时（0），第二关才按 600s 营业
    this.tonightLeft = cfg.timeLimit
    this.timeWarnPulse = 0        // 节点提醒放大脉冲剩余时长（60/30/10s 触发）
    this.timeWarned = {}          // 各节点已提醒标记，跨过一次后不重复
    this.timeShakeT = 0           // ≤10s 忽大忽小晃动的相位累积
    this.tonightTickSec = null    // 今晚最后10秒逐秒滴答：已播到的整秒（10→9→…→1，每跨一秒响一次）
    this.runCoinsStart = store.state.mergeCoins // 本局开始时金币，用于结算展示本局赚多少
    // 顾客抢货状态
    this.customer = null
    this.customerTimer = cfg.customer ? customerDelay() : Infinity // 第一关不刷顾客，纯教合成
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
    // 顶部按钮左右对称：左侧「返回+帮助」等宽并排总宽54，右侧「喇叭+首页」同样总宽54 → 标题居中不偏
    L.back = { x: 12, y: 28, w: 26, h: 40 }
    L.help = { x: 40, y: 28, w: 26, h: 40 }
    L.bgm = { x: 309, y: 28, w: 26, h: 40 } // 首页左侧：BGM 静音开关（只关背景音乐，不影响音效）
    L.home = { x: 337, y: 28, w: 26, h: 40 }
    // 金币旁「+」：HUD 第四格右端，红底白＋，与 L2/L3 购买角标同款；点击看广告领 50 金币
    L.coinAddR = { x: 322, y: 84, w: 20, h: 20, r: 10, cx: 332, cy: 94 }
    // 常驻「买肠」按钮：HUD 条内「最高L」与时间格之间的空隙（x80..124），时间放大时左边界约130不覆盖此处。
    // 醒目的橙底胖按钮，点开直接进批量购买面板；不遮挡棋盘(194+)与功能键(619+)。
    L.buyHudBtn = { x: 80, y: 81, w: 44, h: 26 }
    L.gradBtn = { x: BW / 2 - 80, y: 378, w: 160, h: 48 } // 毕业卡「开始吧」按钮（紧凑版：紧贴称号下方）
    // 垂直模块统一间距 GAP=6（主理人 2026-12-14 拍板「各模块距离一样」）：HUD 底112 → 选材料118 → 棋盘194 → 顾客栏551 → 时间条591 → 功能键619。
    // HUD(76..112) 与其上标题不动（受微信顶部胶囊安全区约束）；GAP 贯穿其下所有模块，底部留 8px。
    const GAP = 6
    L.gap = GAP
    // 批量购买面板（主理人 2026-12-16 拍板）：306×258，去掉「最多」按钮后进一步收紧；
    // 打开即默认最多数量（仍可用滑块往回调）。内部：标题 → 数量 → 剩余额度 → 滑块 → 购买 → 看广告送6个。
    const PB = { x: 34, y: 176, w: 306, h: 258 }
    L.buyBox = PB
    L.buyClose = { x: PB.x + PB.w - 38, y: PB.y + 8, w: 30, h: 30 }
    // 顶部等级切换 tab（本次改动）：显示当前关全部可购买等级。命中区在 buildLayout 就算好，
    // 避免「未渲染先点击」时失效；单个等级居中，多个从左侧排开且右端给关闭按钮留位。
    const buyLvs = ((this.cfg || LEVEL_CFG[2]).buyLevels) || []
    // TAB_RIGHT 比关闭按钮左边界（PB.x+PB.w-38）再左收 14px，避免 tab 与 × 挨太近（主理人 2026-12-21 反馈）
    const TAB_X = PB.x + 18, TAB_RIGHT = PB.x + PB.w - 52, TAB_GAP = 8, TAB_Y = PB.y + 8, TAB_H = 26
    const TAB_AREA_W = TAB_RIGHT - TAB_X
    const tabW = buyLvs.length > 1 ? Math.min(120, (TAB_AREA_W - TAB_GAP * (buyLvs.length - 1)) / buyLvs.length) : 120
    const tabsW = buyLvs.length * tabW + TAB_GAP * Math.max(0, buyLvs.length - 1)
    const tabX0 = buyLvs.length > 1 ? TAB_X : PB.x + (PB.w - tabsW) / 2
    L.buyTabs = []
    for (let i = 0; i < buyLvs.length; i++) {
      L.buyTabs.push({ lv: buyLvs[i], x: tabX0 + i * (tabW + TAB_GAP), y: TAB_Y, w: tabW, h: TAB_H })
    }
    // 下方内容整体下移给顶部 tab 让位，仍完整落在卡片内（卡片底 y=434，三按钮含阴影到 414）
    L.buyQtyBox = { x: PB.x + 18, y: PB.y + 86, w: PB.w - 36, h: 54 } // 数量大数字显示
    L.buySlider = { x: PB.x + 26, y: PB.y + 162, w: PB.w - 52, h: 12 } // 可拖动滑块轨道
    // 三枚按钮并排（主理人拍板 2026-12-18）：左=购买(浅奶油)、中=看广告得6个(暖橙)、右=分享得3个(青绿)。
    // 分享与看广告平级并列，不再藏进二级弹窗。高 44、间距 6、三等分。
    const PB_BTN_Y = PB.y + 190, PB_BTN_H = 44, PB_BTN_GAP = 6
    const PB_BTN_W = (PB.w - 36 - PB_BTN_GAP * 2) / 3
    L.buyConfirm = { x: PB.x + 18, y: PB_BTN_Y, w: PB_BTN_W, h: PB_BTN_H } // 购买（左，次按钮）
    L.buyAdBtn = { x: PB.x + 18 + (PB_BTN_W + PB_BTN_GAP), y: PB_BTN_Y, w: PB_BTN_W, h: PB_BTN_H } // 看广告得6个（中，暖橙主按钮）
    L.buyShareBtn = { x: PB.x + 18 + (PB_BTN_W + PB_BTN_GAP) * 2, y: PB_BTN_Y, w: PB_BTN_W, h: PB_BTN_H } // 分享得3个（右，青绿）
    // 选材料行：铁律——两关整体都与棋盘/其他模块同宽同中心（x=12,w=351）。
    // 底板拆成左右两个独立框（中间留 8px 间隙）：左边材料区棕边奶油底，右边目标区金色边框；不画箭头。
    // dropPanel 仍保留为整体范围，供新手引导高亮使用。
    const cfg = this.cfg || LEVEL_CFG[2]
    L.dropPanel = { x: 12, y: 118, w: 351, h: 70 }
    const addQty = function (slot) {
      const qcx = slot.x + slot.w - 3, qcy = slot.y + slot.h - 3
      slot.qtyR = { x: qcx - 9, y: qcy - 9, w: 18, h: 18, r: 9, cx: qcx, cy: qcy }
    }
    const addBuy = function (slot, lv) {
      if (cfg.buyEnabled && (cfg.buyLevels || []).indexOf(lv) >= 0) {
        const cx = slot.x + slot.w - 3, cy = slot.y + 3
        slot.buyR = { x: cx - 7, y: cy - 7, w: 14, h: 14, r: 7, cx: cx, cy: cy }
      }
    }
    // 回到最初：一整块白底 + 全部等级卡均匀铺满；目标卡不做特殊底色/边框，只靠右下角 ★ 角标表达
    const slotW = cfg.slotCount === 3 ? 100 : 46
    const slotGap = cfg.slotCount === 3 ? 16 : 4
    const slotsW = cfg.slotCount * slotW + (cfg.slotCount - 1) * slotGap
    const sx = L.dropPanel.x + (L.dropPanel.w - slotsW) / 2
    for (let i = 0; i < cfg.slotCount; i++) {
      const lv = i + 1
      const slot = { x: sx + i * (slotW + slotGap), y: 126, w: slotW, h: 54, isGoal: lv === cfg.goalLevel }
      addBuy(slot, lv)
      addQty(slot)
      L.slots.push(slot)
      if (slot.isGoal) L.goalSlot = slot
    }
    // 棋盘：铁律——两关棋盘都与其他模块同宽同中心（x=12,w=351,y=194,h=351），内边距9。
    // 第一关 4×4（格81/步进84/gap3），第二关 7×7（格45/步进48/gap3）。
    const N = cfg.side
    if (N === 4) {
      L.board = { x: 12, y: 194, w: 351, h: 351 }
      for (let r = 0; r < N; r++) {
        L.cells[r] = []
        for (let c = 0; c < N; c++) L.cells[r][c] = { x: 21 + 84 * c, y: 203 + 84 * r, w: 81, h: 81 }
      }
    } else {
      L.board = { x: 12, y: 194, w: 351, h: 351 }
      for (let r = 0; r < N; r++) {
        L.cells[r] = []
        for (let c = 0; c < N; c++) L.cells[r][c] = { x: 21 + 48 * c, y: 203 + 48 * r, w: 45, h: 45 }
      }
    }
    // 常驻顾客栏：棋盘底545 + GAP6 = 551..585
    L.customerBar = { x: 12, y: 551, w: 351, h: 34 }
    // 「免抢」按钮：顾客栏右端（x=279..357），仅 marked 态显示（点击化解；次数见 skipLeft）
    L.skipBtn = { x: 279, y: 554, w: 78, h: 28 }
    // 时间条行：顾客栏底585 + GAP6 = 591；进度条与暂停按钮中心线对齐（均 602）
    L.timeBar = { x: 12, y: 598, w: 286, h: 8 }      // 中心 602
    L.pauseBtn = { x: 306, y: 591, w: 57, h: 22 }    // 中心 602，与时间条垂直居中
    // 四个辅助键：时间条行底613 + GAP6 = 619..659，底部留 8px 安全区。
    // 四等分铺满与时间条/顾客栏同宽（12..362），按钮宽 80、间距 10；第4格是原重开位，现为「交换」
    for (let i = 0; i < 4; i++) {
      const r = { x: 12 + i * 90, y: 619, w: 80, h: 40 }
      // 次数角标锚点：按钮右上角顶点内缩3px，角标一半压在按钮上一半探出；尺寸渲染时按数字位数自适应
      const cx = r.x + r.w - 3, cy = r.y + 3
      r.badge = { x: cx - 12, y: cy - 12, w: 24, h: 24, r: 12, cx: cx, cy: cy }
      L.funcs.push(r)
    }
    this.L = L
  },

  // 逻辑坐标 → 棋盘格；未命中返回 null。动画期缓冲与正常投放共用同一命中判定，避免两处解析不一致。
  cellAt(lx, ly) {
    for (let r = 0; r < this.grid.length; r++) {
      for (let c = 0; c < this.grid.length; c++) {
        if (ui.hit(this.L.cells[r][c], lx, ly)) return { row: r, col: c }
      }
    }
    return null
  },

  canDrop(lv) {
    return lv >= 1 && lv <= this.cfg.maxLevel && this.dropCounts[lv] > 0
  },

  // 当前仍有次数的可投放等级池（用于满盘判定 / 提示与打乱评分）。
  dropLevels() {
    const arr = []
    for (let lv = 1; lv <= this.cfg.maxLevel; lv++) if (this.canDrop(lv)) arr.push(lv)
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
      mergeCount: this.mergeCount
    })
    if (this.snapshots.length > 24) this.snapshots.shift()
  },

  // ---------- 主循环 ----------
  update(dt) {
    this.gt += dt
    for(let i=this.bursts.length-1;i>=0;i--){
      const burst=this.bursts[i]
      burst.t+=dt/.72
      if(burst.t>=1)this.bursts.splice(i,1)
    }
    // 关卡开场目标登场动画：动画期间冻结一切游戏逻辑，只推进动画本身；结束即真正开局
    if (this.intro) {
      const prevT = this.intro.t
      this.intro.t += dt
      // 飞回段起点播飞行吸入音效（与合成同款 merge.wav），只播一次
      const flyAt = INTRO_SHOW_SEC + INTRO_POINT_SEC
      if (!this.intro.flyPlayed && prevT < flyAt && this.intro.t >= flyAt) {
        this.intro.flyPlayed = true
        audio.play('merge')
      }
      if (this.intro.t >= INTRO_TOTAL_SEC) this.intro = null
      return
    }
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
    // 并存合成动画：每个特效各自推进、播完即移除；结算已在落子瞬间完成，动画播完不再触发结算。
    // 多个投放的动画会同时播放（各播各的），视觉上不再互相覆盖/排队。
    if (this.effects && this.effects.length) {
      for (let i = this.effects.length - 1; i >= 0; i--) {
        const a = this.effects[i]
        // 漩涡先行：delay>0 时只消耗延迟（此间 shuffleT 驱动漩涡渲染），不推进合成帧
        if ((a.delay || 0) > 0) { a.delay = Math.max(0, a.delay - dt); continue }
        a.t += dt
        // while 补齐：一次大 dt 可能跨过多帧（连锁 prepare0.18+step0.38），逐帧推进不漏拍，消除卡顿
        while (a.idx < a.frames.length) {
          const fr = a.frames[a.idx]
          const per = fr && fr.prepare ? ANIM_PREPARE_SEC : ANIM_STEP_SEC
          if (a.t < per) break
          a.t -= per
          a.idx++
          if (a.idx >= a.frames.length) {
            this.effects.splice(i, 1)
            if (a.onDone) a.onDone() // 教学关：推进形状；正式局：动画播完才判定关卡/满盘弹窗
          } else {
            this.onAnimStep(a.frames[a.idx])
          }
        }
      }
      // anim 指针跟随最后一个仍在播的特效；全部播完置 null
      this.anim = this.effects.length ? this.effects[this.effects.length - 1] : null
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
    if (this.cfg.timeLimit > 0 && !this.modal && !this.buyPanel && !this.adSim && this.guideIdx < 0 && !this.graduate && !this.runOver && !this.crossPick && !this.anim && !this.stealAnim) {
      const before = this.tonightLeft
      this.tonightLeft = Math.max(0, this.tonightLeft - dt)
      // 跨过 60/30/10s 节点：触发一次「时间放大」提醒（含音效），每节点每局只提醒一次
      for (let i = 0; i < TIME_WARN_MARKS.length; i++) {
        const mark = TIME_WARN_MARKS[i]
        if (!this.timeWarned[mark] && before > mark && this.tonightLeft <= mark) {
          this.timeWarned[mark] = true
          this.timeWarnPulse = TIME_WARN_PULSE
          audio.play('fever') // 节点提醒音（紧张感），与放大同步
          if (mark === 10) this.tonightTickSec = 10 // 进入最后10秒：启动逐秒滴答（10→9→…）
        }
      }
      // 最后10秒逐秒滴答：每跨一整秒响一声（9→8→…→1），与放大/晃动同步营造紧迫感
      if (this.tonightTickSec != null && this.tonightLeft > 0 && this.tonightLeft <= 10) {
        const tickSec = Math.ceil(this.tonightLeft)
        if (tickSec < this.tonightTickSec) {
          this.tonightTickSec = tickSec
          audio.play('tick')
        }
      }
      if (this.tonightLeft <= 0) this.showRunResult('time')
    }
    // 提醒动画计时：不受弹窗护栏影响，脉冲自然衰减、≤10s 晃动相位持续推进
    if (this.timeWarnPulse > 0) this.timeWarnPulse = Math.max(0, this.timeWarnPulse - dt)
    this.timeShakeT += dt
    // 顾客抢货计时
    this.updateCustomer(dt)
  },

  addFloat(x, y, text, color, size) {
    this.floats.push({ x: x, y: y, text: text, color: color || FLOAT_COLORS.normal, size: size || 15, life: 0.9 })
  },

  // ---------- 顾客抢货（节奏压力；被盯上后给化解窗口） ----------
  // 计时护栏：连锁动画、弹窗、引导、广告倒计时、本局结束期间一律暂停顾客计时。
  updateCustomer(dt) {
    if (!this.cfg.customer) { this.customer = null; return } // 第一关纯教学，不刷顾客
    if (this.runOver) { this.customer = null; return }
    if (this.anim || this.stealAnim || this.modal || this.guideIdx >= 0 || this.graduate || this.adSim) return

    const C = this.customer
    // 等待态：盘上无肠；一旦出现任意肠则「记住这根」开始倒计时，等满则空手离开
    if (C && C.state === 'wait') {
      C.t -= dt
      C.life = Math.max(0, C.t)
      const cells = this.occupiedCells()
      if (cells.length) { this.markOne(cells, C.avatar); return }
      if (C.t <= 0) { // 没等到，空手离开
        this.customer = null
        this.customerTimer = customerDelay()
      }
      return
    }

    // 记住这根（marked）：倒计时内可被化解；超时则真抢
    if (C && C.state === 'marked') {
      // 目标格的肠已被用掉/升级（腾空或合成变级）→ 视为「用掉了」，自动免抢
      if (this.grid[C.row] && this.grid[C.row][C.col] !== C.level) {
        this.resolveMark('merged'); return
      }
      C.t -= dt
      C.maxT = C.maxT || catchDelay()
      // 时钟滴答：每跨过一整秒响一声（如 8→7→6…），与环形倒计时数字同步；兜底 tickSec 兼容旧状态
      const sec = Math.ceil(C.t)
      if (sec > 0 && sec < (C.tickSec == null ? Math.ceil(C.maxT) : C.tickSec)) {
        C.tickSec = sec
        audio.play('tick')
      }
      if (C.t <= 0) { this.stealMarked(); return }
      return
    }

    // 结果气泡（got=被抢 / safe=化解）：只递减展示寿命
    if (C && (C.state === 'got' || C.state === 'safe')) {
      C.life -= dt
      if (C.life <= 0) this.customer = null
      return
    }

    // 无顾客：倒计时到下一位到访
    this.customerTimer -= dt
    if (this.customerTimer > 0) return
    this.triggerCustomer()
  },

  // 顾客到访：棋盘上所有有肠的格子（不限等级）随机盯一根；空盘则等约 4 秒
  triggerCustomer() {
    const cells = this.occupiedCells()
    const avatar = CUSTOMER_AVATARS[(Math.random() * CUSTOMER_AVATARS.length) | 0]
    this.customerShown++
    if (cells.length) {
      this.markOne(cells, avatar)
    } else {
      this.customer = { state: 'wait', avatar: avatar, line: '', life: CUSTOMER_WAIT, t: CUSTOMER_WAIT }
    }
  },

  // 所有等级 == lv 的格子坐标（保留：撤回/测试等仍用）
  cellsOfLevel(lv) {
    const arr = []
    for (let r = 0; r < this.grid.length; r++) {
      for (let c = 0; c < this.grid.length; c++) if (this.grid[r][c] === lv) arr.push({ row: r, col: c })
    }
    return arr
  },

  // 棋盘上所有「有肠」的格子（不限等级，L1~L7 一视同仁）
  occupiedCells() {
    const arr = []
    for (let r = 0; r < this.grid.length; r++) {
      for (let c = 0; c < this.grid.length; c++) {
        if (this.grid[r][c] !== logic.EMPTY) arr.push({ row: r, col: c })
      }
    }
    return arr
  },

  // 按等级加权挑一根：等级越高权重越大（STEAL_WEIGHT），高级肠更容易被顾客盯上。
  // 只有一种等级或单格时自然退化为必然选中该等级，不改变单等级盘面行为。
  pickWeightedCell(cells) {
    let total = 0
    const weights = []
    for (let i = 0; i < cells.length; i++) {
      const lv = this.grid[cells[i].row][cells[i].col]
      const w = STEAL_WEIGHT[lv] || 1
      weights.push(w)
      total += w
    }
    let r = Math.random() * total
    for (let i = 0; i < cells.length; i++) {
      r -= weights[i]
      if (r <= 0) return cells[i]
    }
    return cells[cells.length - 1]
  },

  // 记住这根：从候选格按等级加权挑一根标记，进入倒计时窗口；此阶段不置空棋盘。
  markOne(cells, avatar) {
    const pick = this.pickWeightedCell(cells)
    const maxT = catchDelay()
    this.customer = {
      state: 'marked', level: this.grid[pick.row][pick.col], // level 仅作展示/动画贴纸，不再限制选格
      row: pick.row, col: pick.col,
      avatar: avatar || CUSTOMER_AVATARS[(Math.random() * CUSTOMER_AVATARS.length) | 0],
      line: '他记住你这根了！', life: maxT, t: maxT, maxT: maxT,
      tickSec: Math.ceil(maxT) // 时钟滴答：已播到的整秒；每跨一整秒响一次（见 updateCustomer）
    }
    audio.play('perfect')
    SM.G.showText('他记住你这根了——快用掉它，或点免抢')
  },

  // 化解被盯上的那根（reason: merged / shuffled / skip）。不扣棋盘，顾客空手走。
  resolveMark(reason) {
    const C = this.customer
    if (!C || C.state !== 'marked') return false
    const cell = this.L.cells[C.row] && this.L.cells[C.row][C.col]
    const texts = { merged: '用掉了，他找不着了', shuffled: '打乱了，他找不着了', skip: '拦住了，这根留下' }
    if (cell) this.addFloat(cell.x + cell.w / 2, cell.y + 8, texts[reason] || '没抢走!', FLOAT_COLORS.high, 13)
    this.customer = {
      state: 'safe', level: C.level, avatar: C.avatar,
      line: texts[reason] || '没抢到，走了', life: CUSTOMER_BUBBLE_LIFE
    }
    this.customerTimer = customerDelay()
    SM.G.showText(texts[reason] || '没被抢走')
    audio.play('perfect')
    return true
  },

  // 倒计时结束：真正抢走被标记的格子。
  stealMarked() {
    const C = this.customer
    if (!C || C.state !== 'marked') return
    // 目标格可能已被合成腾空/换级（理论上 updateCustomer 会提前化解）；此处兜底从任意有肠格重找
    let r = C.row, col = C.col, lv = C.level
    if (!this.grid[r] || this.grid[r][col] === logic.EMPTY) {
      const cells = this.occupiedCells()
      if (!cells.length) { this.resolveMark('merged'); return }
      const pick = this.pickWeightedCell(cells)
      r = pick.row; col = pick.col; lv = this.grid[r][col]
    }
    this.stealOne(lv, [{ row: r, col: col }], C.avatar, [r, col])
  },

  // 原子抢货：把指定格置空 + 生成抢货手动画/气泡。清撤回栈避免撤回把已被抢的「变回来」。
  // pickPos 可选 [r,c] 精确指定；否则从 cells 随机挑。
  stealOne(lv, cells, avatar, pickPos) {
    const pick = pickPos ? { row: pickPos[0], col: pickPos[1] }
      : cells[(Math.random() * cells.length) | 0]
    this.grid[pick.row][pick.col] = logic.EMPTY
    this.snapshots = []
    const line = CUSTOMER_LINES[(Math.random() * CUSTOMER_LINES.length) | 0]
    this.customer = {
      state: 'got', level: lv,
      avatar: avatar || CUSTOMER_AVATARS[(Math.random() * CUSTOMER_AVATARS.length) | 0],
      line: line, life: CUSTOMER_BUBBLE_LIFE
    }
    const cell = this.L.cells[pick.row][pick.col]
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
    const id = store.state.mergeFx
    if (id && mergeFx.owned(id)) {
      if(this.bursts.length>=5)this.bursts.shift()
      this.bursts.push({id,x:cell.x+cell.w/2,y:cell.y+cell.h/2,t:-.17})
    }
    this.addFloat(cell.x + cell.w / 2, cell.y - 2, name + '!', step.to >= 5 ? FLOAT_COLORS.high : FLOAT_COLORS.normal, step.to >= 5 ? 17 : 14)
    // 合成主音：飞行吸入 + 果冻落点（连锁叠音已删，用户拍板：没必要）
    audio.play('merge')
  },

  // 连锁中间态预显示：一次投放连升多级时，静态底图已是最终态（后续级参与格被清空）。
  // 当前级还在播时，把「后续各级的参与格」提前画成该级合成前的旧等级（nx.from），
  // 否则轮到那一级 attract 时贴纸才突然冒出 —— 这就是「二级合成先出结果/卡一下」的根因。
  // 返回 [{row,col,lv}]，渲染层据此在底图之上叠加旧级贴纸；最后一级自己播时不再预显示。
  pendingMergeCells(fx) {
    const out = []
    if (!fx || !fx.frames || !fx.steps || !fx.steps.length) return out
    const steps = fx.steps
    const curFr = fx.frames[fx.idx]
    const curStep = curFr && curFr.step
    const curIdx = curStep ? steps.indexOf(curStep) : -1
    if (curIdx < 0) return out
    // 逐帧去重：同一格若被多级用到，只保留最先出现的那一级旧级（避免后级覆盖前级显示）
    const seen = {}
    for (let i = curIdx + 1; i < steps.length; i++) {
      const nx = steps[i]
      for (let k = 0; k < nx.cells.length; k++) {
        const np = nx.cells[k]
        // 落点那格当前级会自己画（吸旧果冻新），不参与预显示
        if (np.row === nx.row && np.col === nx.col) continue
        const key = np.row + ',' + np.col
        if (seen[key]) continue
        seen[key] = true
        out.push({ row: np.row, col: np.col, lv: nx.from })
      }
    }
    return out
  },

  onResolveDone() {
    // 实操关的合成不计金币/纪录/投放数（教学关避免刷金币），只推进形状状态机
    if (this.guideIdx === 1 && this.practice) { this.onPracticeResolved(); return }
    const steps = this.animSteps || []
    if (steps.length > 0) {
      const last = steps[steps.length - 1]
      const cell = this.L.cells[last.row][last.col]
      this.bestLevelThisRun = Math.max(this.bestLevelThisRun, last.to)
      // 出摊判定：今天只要真实合成过一次就算出摊（不必打完一局），并刷新当天最高等级
      store.markMergeDay(last.to)
      // 图鉴点亮：合成出的每个结果等级永久记录（教学关已在上面 return，不会污染）
      for (let k = 0; k < steps.length; k++) {
        if (store.unlockCodex(steps[k].to)) {
          this.addFloat(cell.x + cell.w / 2, cell.y - 18, '新图鉴 L' + steps[k].to + '!', FLOAT_COLORS.coin, 13)
        }
      }
      this.mergeCount += steps.length
      // 合成奖励金币：连锁每一级按结果等级给（顾客抢货 stealOne 不在此处，故不给金币）
      let coinGain = 0
      for (let i = 0; i < steps.length; i++) coinGain += COIN_REWARD[steps[i].to] || 0
      if (coinGain > 0) {
        store.addMergeCoins(coinGain)
        this.addFloat(cell.x + cell.w / 2, cell.y + 30, '+' + coinGain + ' 金币', FLOAT_COLORS.coin, 13)
        SM.G.showText((steps.length > 1 ? '连锁 ×' + steps.length + '  ' : '') + '+' + coinGain + ' 金币')
      }
      // 被标记的肠若参与了本次合成（落点或连通块命中）→ 免抢
      const C = this.customer
      if (C && C.state === 'marked') {
        const used = steps.some(function (s) {
          if (s.row === C.row && s.col === C.col) return true
          return s.cells && s.cells.some(function (p) { return p.row === C.row && p.col === C.col })
        })
        if (used) this.resolveMark('merged')
      }
    }
    // 关卡目标达成：第一关做出 L3 → 大师卡；第二关做出 L7 → 传说肠庆祝窗。
    // 这里只记「待弹」标记，真正弹窗交给动画播完后的 checkEndModals，避免弹窗盖住合成回放。
    if (steps.length) {
      const last = steps[steps.length - 1]
      if (last.to >= this.cfg.goalLevel) {
        this.endModalPending = this.level === 1 ? 'level' : 'game'
        return
      }
    }
    // 满盘判定已抽到 checkEndModals：无合成落子即时判定 / 有合成则等动画播完判定。
    // 空格充足但卡住：低频轻提示，不弹窗（满盘交给 checkEndModals，不在这里重复提示）
    if (logic.countEmpty(this.grid) > 0) {
      const levels = this.dropLevels()
      if (!logic.hasAnyMergeMove(this.grid, levels, this.cfg.maxLevel) && this.stallTipCount < 2) {
        this.stallTipCount++
        SM.G.showText('凑够三个同类就能升级，试试提示')
      }
    }
  },

  // ---------- 投放 ----------
  // 普通投放：校验通过后落子即结算到最终态，再建并存连锁动画（无合成则无需动画）。
  // 动画期其它格子点击直接走本方法、零延迟；每次投放各压一个 effect 各播各的，互不阻塞。
  doDrop(row, col) {
    // 实操关拦截：只有「正确目标格 + L1 + 空格 + 四方向连通可合成」才放行，其余一律恢复局面且零消耗
    const isPractice = this.guideIdx === 1
    if (isPractice && !this.practice) this.startPractice()
    if (isPractice) {
      const tg = PRACTICE_SHAPES[this.practice.shape].target
      const sim = this.grid[row][col] === logic.EMPTY
        ? logic.simulatePlace(this.grid, row, col, 1, this.cfg.maxLevel) : null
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

    // 落子即时生效：grid 已在上面更新到最终态；resolve 逐级收集合成快照仅供「视觉回放」。
    // 结算与动画解耦——投放这一刻就结算金币/图鉴/关卡/满盘，动画只是事后表演，多个投放各播各的互不阻塞。
    const frames = [{ grid: logic.cloneGrid(this.grid), prepare: true }]
    const steps = logic.resolve(this.grid, row, col, this.cfg.maxLevel, (step) => {
      frames.push({ grid: logic.cloneGrid(this.grid), step: step })
    })
    if (isPractice) {
      // 教学实操关：grid 已即时更新，但「推进到下一形状」必须等合成动画播完，
      // 否则用户还没看到合成过程，局面就被 setupPracticeShape 重置了。
      if (steps.length) this.addEffect(frames, steps, 0, () => this.settleSteps(steps))
      else this.settleSteps(steps) // 放行条件本就要求 mergeCnt>0，这里兜底
    } else {
      // 正式局：落子这一刻就结算金币/图鉴，动画只是事后视觉回放；关卡/满盘弹窗等动画播完再判定。
      this.settleSteps(steps)
      if (steps.length) this.addEffect(frames, steps, 0, () => this.checkEndModals(steps))
      else this.checkEndModals(steps) // 无合成落子（如填满棋盘）无动画可等，立即判定
    }
    // 当前等级次数用完，自动切回 L1
    if (lv > 1 && this.dropCounts[lv] <= 0) this.selLevel = 1
  },

  // 即时结算：把原 onResolveDone 的副作用在「落子那一刻」执行（动画只是回放，不再决定结算时机）。
  settleSteps(steps) {
    this.animSteps = steps
    this.onResolveDone()
  },

  // 关卡/满盘弹窗统一出口：等并存特效全部播完才弹，避免盖住合成动画、并发特效重复弹窗。
  // 由每个合成特效的 onDone 回调触发；无合成落子（无动画可等）则在落子瞬间直接调用。
  // 放在投放之后：与 onResolveDone 的「只记账不弹窗」职责分离，弹窗判定集中在此。
  checkEndModals(steps) {
    if (this.lesson === 2) {
      this.openModal({
        title: '赚到第一笔金币！',
        lines: ['三粒淀粉合成了面糊，赚了 1 金币', '再送你 ' + (BUY_PRICES[2]-COIN_REWARD[2]) + ' 金币，凑够 ' + BUY_PRICES[2] + ' 金币买面糊', '以后点食材上的 ＋ 就能补货'],
        buttons: ['花 ' + BUY_PRICES[2] + ' 金币买面糊'],
        handlers: [() => {
          store.addMergeCoins(BUY_PRICES[2]-COIN_REWARD[2])
          this.buyDrop(2, 1)
          this.lesson = 3
          this.hint = {row:3,col:2,t:Infinity,text:'放下面糊，三个合成生肠',below:false}
        }]
      })
      return
    }
    if (this.crossPick) return // 满盘复活十字选格期间不弹任何窗（遮罩会盖住棋盘，玩家点不到格子）
    if (this.effects && this.effects.length) return // 还有特效在播，等最后一个播完再判定
    const pending = this.endModalPending
    this.endModalPending = null
    if (pending === 'level') { this.openLevelClearModal(); return }
    if (pending === 'game') { this.openGameClearModal(); return }
    // 无待弹关卡窗：仅真正满盘才走满盘判定（普通合成播完不弹任何窗）
    if (logic.countEmpty(this.grid) === 0) this.openFullBoardModal()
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
    this.grid = logic.createGrid(this.cfg.side)
    for (let i = 0; i < cfg.cells.length; i++) {
      this.grid[cfg.cells[i][0]][cfg.cells[i][1]] = 1
    }
    this.selLevel = 1 // 项目字段名为 selLevel（投放选中等级）；教学关强制选中 L1
    this.hint = {
      row: cfg.target[0], col: cfg.target[1], t: Infinity,
      below: !!cfg.bubbleBelow, // 竖着排的预置肠在上方，气泡移到下方避免遮挡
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
    this.grid = logic.createGrid(this.cfg.side)
    this.hint = null
    this.snapshots = []
    this.floats = []
    this.selLevel = 1
    this.anim = null
    this.guideIdx = 2
    SM.G.showText('三种形状都做出来啦！')
  },

  // ---------- 金币购买投放物（仅 L2/L3） ----------
  canBuy(lv) { return (this.cfg.buyLevels || []).indexOf(lv) >= 0 },

  // 常驻买肠按钮：挑一个「投放用完且有金币、还能买」的等级优先打开，否则退回第一个可购买等级。
  buyHudLevel() {
    const levels = this.cfg.buyLevels || []
    for (let i = 0; i < levels.length; i++) {
      const lv = levels[i]
      if (this.dropCounts[lv] <= 0 && this.buyLeft(lv) > 0 && store.state.mergeCoins >= BUY_PRICES[lv]) return lv
    }
    return levels.length ? levels[0] : 0
  },

  // 视觉提示：任一可购买等级投放用完、且有金币、且还能买 → 按钮跳动 + 红点角标
  buyHudUrgent() {
    const levels = this.cfg.buyLevels || []
    for (let i = 0; i < levels.length; i++) {
      const lv = levels[i]
      if (this.dropCounts[lv] <= 0 && this.buyLeft(lv) > 0 && store.state.mergeCoins >= BUY_PRICES[lv]) return true
    }
    return false
  },

  // 本关本等级还能买几个（限购只计「买来的」；每局送的 1 个和看广告送的 6 个都不占额度）
  buyLeft(lv) {
    const cap = (BUY_LIMIT_PER_RUN[this.level] || {})[lv]
    if (cap == null) return 0
    const bought = (this.boughtCounts && this.boughtCounts[lv]) || 0
    return Math.max(0, cap - bought)
  },

  // 按等级重算面板数据（打开面板与顶部 tab 切换共用一套「打开即最多」算法，避免两处重复）
  setBuyPanelLevel(lv) {
    const left = this.buyLeft(lv)
    const price = BUY_PRICES[lv]
    const byCoin = Math.floor((store.state.mergeCoins || 0) / price)
    // 打开即默认最多（主理人 2026-12-16 拍板，「最多」按钮已删）：钱够且没买满就一次买完；
    // 钱不够仍给 1，确认时弹金币广告窗。滑块可往下回调。
    const maxQty = Math.max(1, Math.min(byCoin, left, BUY_QTY_MAX))
    this.buyPanel = {
      lv: lv,
      price: price,
      qty: maxQty, // 当前数量 = 可买上限，点开即最多
      buyLeft: left, // 本局剩余可买（显示 + 上限）
      maxAffordable: maxQty
    }
    return this.buyPanel
  },

  // 打开批量购买面板（滑块 + 一键最多），不占用通用弹窗，避免误触棋盘
  openBuyModal(lv) {
    if (!this.canBuy(lv)) return
    const left = this.buyLeft(lv)
    if (left <= 0) {
      SM.G.showText('本局' + logic.LEVELS[lv].name + '买满啦，先合成几根吧～')
      return
    }
    this.setBuyPanelLevel(lv)
    audio.play('flip')
  },

  // 面板顶部等级 tab：切到该等级并重置数量；仅在面板打开时、且是本关可购买等级才生效
  switchBuyTab(lv) {
    const p = this.buyPanel
    if (!p || !this.canBuy(lv) || lv === p.lv) return
    this.setBuyPanelLevel(lv)
    audio.play('flip')
  },

  closeBuyPanel() { this.buyPanel = null },

  // 滑块拖动：按轨道横向比例映射到 1..maxAffordable（至少 1）
  setBuyQtyFromSlider(lx) {
    const p = this.buyPanel
    if (!p) return
    const s = this.L.buySlider
    const ratio = Math.max(0, Math.min(1, (lx - s.x) / s.w))
    const n = Math.round(1 + ratio * Math.max(0, p.maxAffordable - 1))
    p.qty = Math.max(1, Math.min(n, p.maxAffordable, BUY_QTY_MAX))
  },

  handleBuyPanelTouch(lx, ly, isMove) {
    const p = this.buyPanel
    if (!p) return
    const L = this.L
    // 顶部等级 tab 优先级最高（与滑块/关闭命中区不重叠）；拖动时不响应，避免误切
    if (!isMove) {
      const tabs = L.buyTabs || []
      for (let i = 0; i < tabs.length; i++) {
        if (ui.hit(tabs[i], lx, ly)) { this.switchBuyTab(tabs[i].lv); return }
      }
    }
    // 滑块：按下/拖动都按比例更新；不依赖 up 命中，跟手更顺
    const s = L.buySlider
    if (lx >= s.x - 12 && lx <= s.x + s.w + 12 && ly >= s.y - 18 && ly <= s.y + 18) {
      this.setBuyQtyFromSlider(lx)
      return
    }
    if (isMove) return // 其余区域拖动不响应
    // 关闭
    if (ui.hit(L.buyClose, lx, ly)) { this.closeBuyPanel(); return }
    // 「最多」按钮已删：打开面板即默认最多数量，数量只由滑块往下调
    // 确认购买
    if (ui.hit(L.buyConfirm, lx, ly)) {
      const qty = p.qty, lv = p.lv
      this.closeBuyPanel()
      this.buyDrop(lv, qty) // 钱不够会弹金币广告窗（面板先关，广告窗正常覆盖）
      return
    }
    // 三按钮并排：看广告得 6 个（直连，无二级弹窗）/ 分享得 3 个（直连）/ 购买
    if (ui.hit(L.buyAdBtn, lx, ly)) { this.startAdDrop(p.lv); return }
    if (ui.hit(L.buyShareBtn, lx, ly)) { this.shareForDrop(p.lv); return }
    // 点面板外：关闭
    if (!ui.hit(L.buyBox, lx, ly)) this.closeBuyPanel()
  },

  // qty 默认 1；按 单价×数量 一次扣款，不足则整单不买、弹同款金币广告窗。
  // 二次校验本局限购（防止直接调用 buyDrop 绕过面板上限）；超出部分自动砍掉，不额外扣钱。
  buyDrop(lv, qty) {
    if (!this.canBuy(lv)) return
    const left = this.buyLeft(lv)
    if (left <= 0) {
      SM.G.showText('本局' + logic.LEVELS[lv].name + '买满啦～')
      return
    }
    const n = Math.max(1, Math.min(Math.floor(qty || 1), left, BUY_QTY_MAX))
    const cost = BUY_PRICES[lv] * n
    if (!store.spendMergeCoins(cost)) {
      SM.G.showText('金币不够，看段广告或先合成几根肠吧～')
      this.openCoinAdModal() // 钱不够 → 同款金币广告弹窗（每次确认才扣广告次数）
      return
    }
    if (!this.boughtCounts) this.boughtCounts = {}
    this.boughtCounts[lv] = (this.boughtCounts[lv] || 0) + n // 限购计数：只累计买来的
    this.dropCounts[lv] += n
    currentRun.specialDropCounts = this.dropCounts // 同步每局运行态
    this.selLevel = lv // 买完直接选中，方便连续投放
    audio.play('perfect')
    SM.G.showText('买到 ' + n + ' 个' + logic.LEVELS[lv].name + '（L' + lv + '）')
  },

  // ---------- 看广告直接送肠（L2/L3 分开，各 1 次送 6 个） ----------
  canGetAdDrop(lv) {
    return this.canBuy(lv) && ((this.adDropUsed && this.adDropUsed[lv]) || 0) < AD_DROP_CAP
  },

  // 分享送肠：与 shareForCoins 同理「点了就发」，每级每局限 SHARE_DROP_CAP 次。
  shareForDrop(lv) {
    const used = (this.shareUsed && this.shareUsed['drop' + lv]) || 0
    if (used >= SHARE_DROP_CAP) {
      SM.G.showText('本局本级分享送肠已领过啦')
      return
    }
    if (!this.shareUsed) this.shareUsed = {}
    this.shareUsed['drop' + lv] = used + 1
    // 直接进投放次数：赠送不写 boughtCounts，不占每局购买限购额度（与广告赠送一致）
    this.dropCounts[lv] += SHARE_DROP_GAIN
    currentRun.specialDropCounts = this.dropCounts
    this.selLevel = lv // 领完直接选中，方便马上投放
    SM.G.showText('+' + SHARE_DROP_GAIN + ' 个' + logic.LEVELS[lv].name + '，感谢分享！')
    audio.play('perfect')
    try {
      if (typeof wx !== 'undefined' && wx.shareAppMessage) {
        wx.shareAppMessage({
          title: SHARE_TITLE + '｜分享领 ' + SHARE_DROP_GAIN + ' 个肠，来帮我冲传说肠！',
          query: 'from=share_drop&lv=' + lv
        })
      }
    } catch (e) { /* 分享失败不影响已发肠 */ }
  },

  startAdDrop(lv) {
    // 面板直连（看广告按钮直接调本函数，无二级弹窗），在函数入口自兜底上限，防止重复领
    const usedNow = (this.adDropUsed && this.adDropUsed[lv]) || 0
    if (usedNow >= AD_DROP_CAP) {
      SM.G.showText('本局' + logic.LEVELS[lv].name + '广告赠送已领过啦')
      return
    }
    const self = this
    const grant = function () {
      self.adSim = null
      if (!self.adDropUsed) self.adDropUsed = {}
      self.adDropUsed[lv] = (self.adDropUsed[lv] || 0) + 1
      // 直接进投放次数：赠送不写 boughtCounts，所以不占每局购买限购额度
      self.dropCounts[lv] += AD_DROP_GAIN
      currentRun.specialDropCounts = self.dropCounts
      self.selLevel = lv // 领完直接选中，方便马上投放
      SM.G.showText('+' + AD_DROP_GAIN + ' 个' + logic.LEVELS[lv].name + '（赠送，不占购买次数）')
      audio.play('perfect')
    }
    const fail = function () {
      self.adSim = null
      // 真机广告加载失败时给出路：分享也能领 3 个（主理人拍板 2026-12-18）
      const shareLeft = ((SHARE_DROP_CAP - ((self.shareUsed && self.shareUsed['drop' + lv]) || 0)) > 0)
      SM.G.showText(shareLeft ? '广告没看成，试试点「分享 +3」领肠吧' : '广告未看完，赠送的肠没到账')
    }
    requestAdReward(grant, fail)
    this.adSim = { t: hasRealAd() ? -1 : SIM_AD_SECONDS, skill: 'drop' + lv }
  },

  // ---------- 辅助功能 ----------
  doSkill(name) {
    const cfg = SKILLS[name]
    // 点别的辅助键视为退出交换选择态（不扣交换次数）
    if (name !== 'swap' && this.swapMode) { this.swapMode = false; this.swapFirst = null }
    if (this[cfg.key] <= 0) { this.openAdModal(name); return }
    if (name === 'hint') this.doHint()
    else if (name === 'shuffle') this.doShuffle()
    else if (name === 'undo') this.doUndo()
    else if (name === 'swap') this.toggleSwapMode()
    else if (name === 'skip') this.doSkip()
  },

  // 交换第1步：进入/退出「选两粒互换」态。退出不扣次数。
  toggleSwapMode() {
    if (this.swapMode) {
      this.swapMode = false
      this.swapFirst = null
      SM.G.showText('已取消交换')
    } else {
      this.swapMode = true
      this.swapFirst = null
      SM.G.showText('选一粒肠，再选另一粒互换位置')
    }
    audio.play('flip')
  },

  // 交换第2步：棋盘点格回调。只接受已有肠的格；空格拒绝且不扣次数。
  pickSwapCell(row, col) {
    if (!this.swapMode) return
    if (!this.swapFirst) {
      if (this.grid[row][col] === logic.EMPTY) { SM.G.showText(SWAP_EMPTY_TIP); return }
      this.swapFirst = { row: row, col: col }
      SM.G.showText('再选一粒互换；点同一格或「交换」取消')
      audio.play('flip')
      return
    }
    const a = this.swapFirst
    if (a.row === row && a.col === col) {
      this.swapMode = false
      this.swapFirst = null
      SM.G.showText('已取消交换')
      return
    }
    if (this.grid[row][col] === logic.EMPTY) { SM.G.showText(SWAP_EMPTY_TIP); return }
    // 交换前压快照：撤回可完整还原（含选中的投放等级、次数与本局统计）
    this.pushSnapshot()
    const tmp = this.grid[a.row][a.col]
    this.grid[a.row][a.col] = this.grid[row][col]
    this.grid[row][col] = tmp
    this.swapLeft--
    this.swapMode = false
    this.swapFirst = null
    this.hint = null
    this.anim = null
    audio.play('place')
    // 交换成功 = 一次真实换位，若换了之后凑成三连则自动结算（与投放同款 resolve / 动画 / 金币 / 图鉴）
    // 只可能在这两格形成新的连通块，从两处各跑一次；第一处合成可能清掉第二格，故先判非空。
    const frames = [{ grid: logic.cloneGrid(this.grid), prepare: true }]
    const steps = []
    const gridRef = this.grid // 回调为普通函数，闭包捕获棋盘（避免 this 丢失）
    const collect = function (step) { frames.push({ grid: logic.cloneGrid(gridRef), step: step }) }
    const s1 = logic.resolve(this.grid, a.row, a.col, this.cfg.maxLevel, collect)
    for (let i = 0; i < s1.length; i++) steps.push(s1[i])
    if (this.grid[row][col] !== logic.EMPTY) {
      const s2 = logic.resolve(this.grid, row, col, this.cfg.maxLevel, collect)
      for (let i = 0; i < s2.length; i++) steps.push(s2[i])
    }
    // 与投放同款：即时结算 + 并存动画（交换产生的合成也立刻到账，动画各播各的）
    this.settleSteps(steps)
    if (steps.length) this.addEffect(frames, steps, 0, () => this.checkEndModals(steps))
    else this.checkEndModals(steps)
    // 交换/打乱后不再弹落点提示（主理人 2026-12-14 拍板）
  },

  // 免抢：化解被顾客盯上的那根。无「marked」顾客时不浪费次数。
  doSkip() {
    if (!this.customer || this.customer.state !== 'marked') {
      SM.G.showText('现在没有顾客盯着你的肠')
      return
    }
    this.skipLeft--
    this.resolveMark('skip')
  },

  usableHintLevel() {
    return this.canDrop(this.selLevel) ? this.selLevel : 1
  },

  doHint() {
    const h = logic.findHint(this.grid, this.usableHintLevel(), this.cfg.maxLevel)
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
    const s = logic.shuffleGrid(this.grid, this.usableHintLevel(), this.cfg.maxLevel, 40)
    if (!s) { SM.G.showText('棋盘太空，先放几粒再打乱'); return } // 无效不扣次数
    // 打乱不可撤回：清空快照栈，杜绝用「撤回」回到打乱前的局面（主理人拍板）
    this.snapshots = []
    // 保存打乱前布局：漩涡前半段要让棋子从旧位置收拢到中心，不能一上来就显示新位置（主理人 2026-12-14 反馈顺序错）
    this.shuffleFrom = logic.cloneGrid(this.grid)
    this.grid = s
    this.shuffleLeft--
    this.shuffleT = SHUFFLE_DUR
    this.hint = null
    audio.play('flip')
    // 打乱后被打盯上的那根位置已变 → 免抢
    if (this.customer && this.customer.state === 'marked') this.resolveMark('shuffled')

    // 打乱是全盘重排：洗出的三连分布任意，用 resolveAll 全盘消解 + 合成动画，
    // 与投放/交换共用 onResolveDone 结算（金币/图鉴/出摊/连锁统计）。
    // 第一帧为「打乱完成瞬间」，随后每级合成一帧。
    const frames = [{ grid: logic.cloneGrid(this.grid), prepare: true }]
    const steps = []
    const gridRef = this.grid
    const collect = function (step) { frames.push({ grid: logic.cloneGrid(gridRef), step: step }) }
    const merged = logic.resolveAll(this.grid, this.cfg.maxLevel, collect)
    for (let i = 0; i < merged.length; i++) steps.push(merged[i])
    // 即时结算 + 存动画；漩涡先播满 SHUFFLE_DUR，合成动画延迟该时长后接续（delay 期间只转漩涡不推进帧）
    this.settleSteps(steps)
    if (steps.length) this.addEffect(frames, steps, SHUFFLE_DUR, () => this.checkEndModals(steps))
    else this.checkEndModals(steps)
    // 打乱后不再弹落点提示（主理人 2026-12-14 拍板）
  },

  doUndo() {
    if (!this.snapshots.length) {
      // 全局提示框已移除：栈空时用撤回按钮上方的局部飘字提示，不挡棋盘
      const btn = this.L.funcs[SKILL_ORDER.indexOf('undo')]
      this.addFloat(btn.x + btn.w / 2, btn.y - 6, '无可撤回步骤', FLOAT_COLORS.normal, 13)
      return // 栈空不扣次数
    }
    const s = this.snapshots.pop()
    // 连续撤回：只弹出 1 层快照，栈里更早的步骤保留，可继续撤回（次数受 undoLeft 限制）
    this.grid = s.grid
    this.selLevel = s.selLevel
    this.dropCounts = s.dropCounts
    currentRun.specialDropCounts = this.dropCounts // 撤回也同步每局运行态
    this.placedCount = s.placedCount
    this.bestLevelThisRun = s.bestLevelThisRun
    this.mergeCount = s.mergeCount
    this.undoLeft--
    this.hint = null
    this.anim = null
    this.animSteps = []
    this.effects = [] // 撤回回到历史盘面：清掉所有在播合成特效，避免特效盖在旧局面上
    this.floats = []
    audio.play('flip')
    SM.G.showText('已撤回 1 步（还剩 ' + this.undoLeft + ' 次撤回）')
  },

  askBack() {
    const self = this
    // 7×7 空盘是 49 格；旧的 countEmpty === 36 判断永远不成立，一格没放也会误弹确认框。
    if (this.placedCount === 0) {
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
    // 免抢看广告不限次（主理人拍板）：skip 次数用尽也永远能靠广告补，其他 4 技能仍受每局 2 次上限
    if (skill === 'skip') return true
    return (this.adUsed[skill] || 0) < AD_REWARD_CAP_PER_SKILL
  },

  openFullBoardModal() {
    const self = this
    if (this.runOver) return // 已结束本局，不再弹满盘窗
    const levels = this.dropLevels()
    const hasMove = logic.hasAnyMergeMove(this.grid, levels, this.cfg.maxLevel)
    if (hasMove) {
      this.openModal({
        title: '棋盘满了',
        lines: ['还有能合成的地方，用「提示」找一找，', '或「打乱」腾个位置。'],
        buttons: ['提示', '打乱', '结束本局'],
        handlers: [
          function () { self.doSkill('hint') },
          function () { self.doSkill('shuffle') },
          function () { self.showRunResult() }
        ]
      })
    } else {
      // 无解兜底：打乱彻底不可用（次数用尽且广告补次到上限）→ 直接结束本局看纪录，保证不卡死
      if (!this.canStillUse('shuffle')) {
        this.showRunResult()
        return
      }
      this.openModal({
        title: '这局到头啦',
        lines: ['棋盘满了，也凑不出新的组合。', '可以「打乱」再试，或结束本局回主页重开。'],
        buttons: ['打乱', '结束本局'],
        handlers: [
          function () { self.doSkill('shuffle') },
          function () { self.showRunResult() }
        ]
      })
    }
  },

  showRunResult(reason) {
    if (this.runOver) return // 防重复弹结算（时间归零/满盘/手动可能同帧触发）
    this.runOver = true // 标记本局结束，满盘不再重复弹窗
    // 记录完成一局：累计局数 + 当日日历 +1（中途退出已在 leave 记过则跳过，不重复）
    // 复活只是「本局续命」，不重置 runCounted，最终结束仍只记一次出摊。
    this.countRunOnce()
    this.openRunResultModal(reason === 'time' ? 'time' : 'full')
  },

  // 失败结算弹窗：本局还有复活次数时，首位放「看广告复活」。
  // reason='time' → 复活加 3 分钟；'full' → 复活进入十字清除选择态。
  // 第一关通关：做出 L3 → 烤肠大师卡，唯一按钮「难度加大！」进第二关
  openLevelClearModal() {
    try { wx.setStorageSync(GUIDE_KEY, true) } catch (e) {}
    const self = this
    this.runOver = true
    if (this.teaching && !store.state.galleryTour) {
      store.state.galleryTour = 'gallery'
      store.addMergeCoins(50)
      this.openModal({
        title: '恭喜出师！',
        lines: ['你做出了第一根生肠！', '新手奖励 +50 金币，已到账', '去首页图鉴挑一款皮肤吧'],
        buttons: ['去看看图鉴', '直接去夜市'],
        handlers: [
          () => SM.G.go('menu'),
          () => {
            store.state.galleryTour = 'done'
            store.save()
            this.startLevel(2)
            this.beginIntro()
          }
        ]
      })
      audio.play('fever')
      return
    }
    this.openModal({
      title: '烤肠大师！',
      lines: [
        '你现在已经是烤肠大师了！',
        '三个同级相连，升级在最后一格',
        '夜市有顾客抢货，点免抢保护食材'
      ],
      buttons: ['难度加大！'],
      handlers: [function () { self.startLevel(2); self.beginIntro() }]
    })
    audio.play('fever')
  },

  // 第二关通关：L7 传说肠出炉，和第一关呼应形成通关闭环
  openGameClearModal() {
    const state = store.state
    this.snapshots = []
    const first = !state.legendWins
    state.legendWins = (state.legendWins || 0) + 1
    this.legends++
    if (this.endless) {
      state.legendBest = Math.max(state.legendBest || 0, this.legends)
      this.grid.forEach(row => row.forEach((lv,i) => { if (lv === 7) row[i] = 0 }))
      this.snapshots = []
      store.save()
      SM.G.showText('已售出传说肠 · 本局 ' + this.legends + ' 根')
      audio.play('fever')
      return
    }
    if (first) {
      skins.grant(7, 5)
      store.addMergeCoins(100)
    }
    store.save()
    const self = this
    this.openModal({
      title: '传说肠，出炉！',
      lines: [
        'L7 传说肠！整条街都闻到你家的香味',
        first ? '首通 +100 金币 · 获得极光传说肠' : '累计出炉 ' + state.legendWins + ' 根传说肠',
        '首页可检视皮肤、挑战无尽夜市'
      ],
      buttons: ['继续营业', '回首页'],
      handlers: [
        function () { self.modal = null },
        function () { SM.G.go('menu') }
      ]
    })
    audio.play('fever')
  },

  openRunResultModal(reason) {
    const self = this
    const earned = store.state.mergeCoins - (this.runCoinsStart || 0) // 本局赚的金币
    const lines = [
      '本局最高 ' + logic.LEVELS[this.bestLevelThisRun].name,
      '合成 ' + this.mergeCount + ' 次 · 本局赚 ' + earned + ' 金币',
      '累计金币 ' + store.state.mergeCoins + ' · 留着补 L2/L3'
    ]
    const buttons = [], handlers = []
    // 保留既往拍板顺序：0=再来一局、1=回首页；复活机会追加在末尾，避免误点看广告
    buttons.push('再来一局', '回首页')
    handlers.push(
      // 再来一局 = 回到第一关重新开局（主理人拍板：每次重新开局从第一关开始）
      function () { if (self.endless) self.enter({endless:true}); else { self.startLevel(1); self.beginIntro() } },
      function () { SM.G.go('menu') }
    )
    if (this.reviveLeft > 0) {
      lines.push('还有 ' + this.reviveLeft + ' 次看广告复活机会')
      buttons.push('看广告复活')
      handlers.push(function () { self.startReviveAd(reason) })
    }
    this.openModal({
      title: reason === 'time' ? '今晚打烊' : '本局纪录',
      lines: lines,
      buttons: buttons,
      handlers: handlers
    })
  },

  // 看广告复活：走激励视频，看完按失败原因续命；没看完/失败则次数不扣、回到结算窗
  startReviveAd(reason) {
    const self = this
    if (this.reviveLeft <= 0) return
    this.revivePending = reason
    const grant = function () {
      self.adSim = null
      self.reviveLeft--
      self.runOver = false
      self.crossPick = false
      if (reason === 'time') {
        // 时间到：加 3 分钟，并重新武装 60/30/10 提醒（否则复活后不再提醒）
        self.tonightLeft = REVIVE_TIME_BONUS
        self.timeWarned = {}
        self.tonightTickSec = null
        self.timeWarnPulse = 0
        SM.G.showText('复活！今晚再加 3 分钟')
      } else {
        // 满盘：进入十字清除选择态，由玩家点选中心格
        // 先关掉残留的结算窗/满盘窗（含遮罩）并清待弹标记，避免盖在棋盘上导致玩家点不到格子
        self.closeModal()
        self.endModalPending = null
        self.crossPick = true
        SM.G.showText('点选一格，消除它所在的行和列')
      }
      audio.play('fever')
    }
    const fail = function () {
      self.adSim = null
      // 没看完/加载失败：次数不扣，回到结算弹窗
      self.openRunResultModal(reason)
    }
    requestAdReward(grant, fail)
    this.adSim = { t: hasRealAd() ? -1 : SIM_AD_SECONDS, skill: 'revive' }
  },

  // 满盘复活：以选中格为中心消除整行整列（十字，去重 13 格），腾出空间继续
  doCrossRevive(row, col) {
    for (let i = 0; i < this.grid.length; i++) {
      this.grid[row][i] = logic.EMPTY
      this.grid[i][col] = logic.EMPTY
    }
    this.crossPick = false
    this.revivePending = null
    this.snapshots = [] // 复活清除不可撤回
    this.hint = null
    const c = this.L.cells[row][col]
    this.addFloat(c.x + c.w / 2, c.y + 8, '十字清空!', FLOAT_COLORS.chain, 14)
    audio.play('cut')
    SM.G.showText('腾出位置啦，继续出摊～')
  },

  // ---------- 广告补次 / 分享补次 ----------
  openAdModal(name) {
    const self = this
    const adUsed = this.adUsed[name] || 0
    const shareUsed = this.shareUsed[name] || 0
    // 免抢看广告不限次：skip 永远可看广告补次，其他技能仍受每局 2 次上限
    const canAd = name === 'skip' || AD_REWARD_CAP_PER_SKILL < 0 || adUsed < AD_REWARD_CAP_PER_SKILL
    const canShare = shareUsed < SHARE_REWARD_CAP_PER_SKILL
    if (!canAd && !canShare) {
      SM.G.showText('本局「' + SKILLS[name].name + '」补充次数已用完')
      return
    }
    const lines = [
      '「' + SKILLS[name].name + '」本局已用完次数。',
      name === 'skip' ? '看广告不限次，每次 +1 次机会。' : '看广告或分享到群，可再获得 1 次机会。'
    ]
    // 动态拼按钮：广告/分享各自没到上限才显示，「暂不」常驻。
    const buttons = [], handlers = [], buttonColors = []
    if (canAd) {
      buttons.push('看广告 +1')
      handlers.push(function () { self.startAd(name) })
      buttonColors.push(null) // 主操作暖橙（默认）
    }
    if (canShare) {
      buttons.push('分享 +1')
      handlers.push(function () { self.shareForRetry(name) })
      buttonColors.push(SHARE_BTN) // 「分享」青绿，与看广告区分
    }
    buttons.push('暂不')
    handlers.push(function () {}) // 关闭即可（openModal 已 closeModal）
    buttonColors.push(null)
    this.openModal({
      title: '次数用完啦',
      lines: lines,
      buttons: buttons,
      handlers: handlers,
      buttonColors: buttonColors,
      buttonSize: 12, // 三按钮并排，字号收一点确保文案不溢出
      dismissOnOutside: true
    })
  },

  // 分享到群换 1 次：微信无法验证是否真分享（成功回调只代表面板拉起），
  // 采用「点了就发」；每功能每局限 1 次。分享面板带来源 query，朋友点进来可识别。
  shareForRetry(name) {
    const used = this.shareUsed[name] || 0
    if (used >= SHARE_REWARD_CAP_PER_SKILL) {
      SM.G.showText('本局「' + SKILLS[name].name + '」分享补次已用完')
      return
    }
    this.shareUsed[name] = used + 1
    this[SKILLS[name].key]++
    SM.G.showText(SKILLS[name].name + '次数 +1，感谢分享！')
    audio.play('perfect')
    // 免抢是即时救场：分享补次后若仍有顾客盯着，自动用掉这次机会
    if (name === 'skip' && this.customer && this.customer.state === 'marked') this.doSkip()
    // 拉起分享面板（必须在点击调用栈内；不依赖回调判断成功）
    try {
      if (typeof wx !== 'undefined' && wx.shareAppMessage) {
        wx.shareAppMessage({
          title: SHARE_TITLE + '｜来帮我冲传说肠！',
          query: 'from=share_retry&skill=' + name
        })
      }
    } catch (e) { /* 分享失败不影响已发次数 */ }
  },

  startAd(name) {
    const self = this
    const grant = function () {
      self.adSim = null
      // 免抢看广告不限次：skip 不累计广告次数（其余 4 技能照常累计，仍受每局 2 次上限）
      if (name !== 'skip') self.adUsed[name] = (self.adUsed[name] || 0) + 1
      self[SKILLS[name].key]++
      SM.G.showText(SKILLS[name].name + '次数 +1')
      audio.play('perfect')
      // 免抢是"即时救场"：看完广告若仍有顾客盯着，自动用掉这次机会
      if (name === 'skip' && self.customer && self.customer.state === 'marked') self.doSkip()
    }
    const fail = function () {
      self.adSim = null
      SM.G.showText('广告未看完，次数未补充')
    }
    requestAdReward(grant, fail)
    // 无广告 ID：显示模拟倒计时遮罩；有则显示「加载中」遮罩，等 onClose 回调。
    this.adSim = { t: hasRealAd() ? -1 : SIM_AD_SECONDS, skill: name }
  },

  // ---------- 金币广告 / 金币分享：金币旁「+」/ 买肠钱不够共用 ----------
  openCoinAdModal() {
    const self = this
    const used = this.adUsed.coin || 0
    const shared = this.shareUsed.coin || 0
    const canAd = AD_REWARD_CAP_PER_SKILL < 0 || used < AD_REWARD_CAP_PER_SKILL
    const canShare = shared < SHARE_COIN_CAP
    if (!canAd && !canShare) {
      SM.G.showText('本局金币福利已领完，先合成几根肠吧～')
      return
    }
    // 动态拼按钮：广告/分享各自没到上限才显示；「暂不」常驻。分享青绿、广告暖橙。
    const buttons = [], handlers = [], buttonColors = []
    if (canAd) {
      buttons.push('看广告 +' + COIN_AD_REWARD)
      handlers.push(function () { self.startCoinAd() })
      buttonColors.push(null)
    }
    if (canShare) {
      buttons.push('分享 +' + SHARE_COIN_REWARD + ' 金币')
      handlers.push(function () { self.shareForCoins() })
      buttonColors.push(SHARE_BTN)
    }
    buttons.push('暂不')
    handlers.push(function () {})
    buttonColors.push(null)
    this.openModal({
      title: '金币不够啦',
      lines: [
        '看广告领 ' + COIN_AD_REWARD + ' 金币，或分享领 ' + SHARE_COIN_REWARD + ' 金币。',
        '广告本局 ' + AD_REWARD_CAP_PER_SKILL + ' 次（已领 ' + used + '）· 分享每局 ' + SHARE_COIN_CAP + ' 次。'
      ],
      buttons: buttons,
      handlers: handlers,
      buttonColors: buttonColors,
      buttonSize: 12,
      dismissOnOutside: true
    })
  },

  // 分享领金币：与 shareForRetry 同理「点了就发」，每局限 SHARE_COIN_CAP 次。
  shareForCoins() {
    const shared = this.shareUsed.coin || 0
    if (shared >= SHARE_COIN_CAP) {
      SM.G.showText('本局分享金币已领过啦')
      return
    }
    this.shareUsed.coin = shared + 1
    store.addMergeCoins(SHARE_COIN_REWARD)
    SM.G.showText('+' + SHARE_COIN_REWARD + ' 金币，感谢分享！')
    audio.play('perfect')
    try {
      if (typeof wx !== 'undefined' && wx.shareAppMessage) {
        wx.shareAppMessage({
          title: SHARE_TITLE + '｜分享领 ' + SHARE_COIN_REWARD + ' 金币，来帮我冲传说肠！',
          query: 'from=share_coin'
        })
      }
    } catch (e) { /* 分享失败不影响已发金币 */ }
  },

  startCoinAd() {
    const self = this
    const grant = function () {
      self.adSim = null
      self.adUsed.coin = (self.adUsed.coin || 0) + 1
      store.addMergeCoins(COIN_AD_REWARD)
      SM.G.showText('+' + COIN_AD_REWARD + ' 金币')
      audio.play('perfect')
    }
    const fail = function () {
      self.adSim = null
      SM.G.showText('广告未看完，金币没到账')
    }
    requestAdReward(grant, fail)
    // 无广告 ID：模拟倒计时遮罩；有则显示「加载中」，等 onClose 回调
    this.adSim = { t: hasRealAd() ? -1 : SIM_AD_SECONDS, skill: 'coin' }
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
    if (buttons) {
      m.buttons = buttons
      m.buttonSize = cfg.buttonSize || 14
      if (cfg.buttonColors) m.buttonColors = cfg.buttonColors // 逐按钮配色（如「分享」用青绿）
    }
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

  // 暂停：弹窗期间今晚时间与顾客计时由 modal 护栏自动停住；同时展示插屏广告（失败静默降级）
  openPauseModal() {
    showInterstitial()
    this.openModal({
      title: '歇口气',
      lines: ['今晚时间暂停了，烤肠不会凉。', '准备好了就接着出摊～'],
      buttons: ['继续营业'],
      handlers: [function () { SM.G.showText('继续营业') }]
    })
  },

  // ---------- 渲染 ----------
  render(ctx) {
    const G = SM.G
    // ===== 全屏背景层（任务E修复黑边）：用真实屏幕宽高铺满，先于任何 translate/scale =====
    // 任何屏幕比例下都无上下黑边；缺图用暖色渐变兜底铺满（不留黑）
    const sw = G.W || BW, sh = G.H || BH
    if (!drawCover(ctx, getImg(titleBgKey()), 0, 0, sw, sh)) {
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

    // 顶部压暗渐变已删除：四张称号背景顶部本身偏暗，再叠压暗会让胶囊栏下方出现明显黑带。
    // 标题为深色描边胖字体，在背景上可读，无需压暗层。

    this.renderHeader(ctx)
    this.renderHud(ctx)
    this.renderDropBar(ctx)
    this.renderBoard(ctx)
    if(this.bursts.length){
      const b=this.L.board
      ctx.save()
      ctx.beginPath()
      ctx.rect(b.x,b.y,b.w,b.h)
      ctx.clip()
      for(const fx of this.bursts)mergeFx.draw(ctx,fx.id,fx.x,fx.y,fx.t,this.level===1?1:.78)
      ctx.restore()
    }
    // 抢货手动画：棋盘层之上、顾客气泡之下（手抓着棋子飞出）
    if (this.stealAnim) this.renderStealHand(ctx)
    this.renderSkillBar(ctx)

    // 顾客气泡卡片（棋盘内顶部浮层，不遮挡投放栏与功能按钮）
    this.renderCustomer(ctx)

    // 引导第3步演示：顾客抢肠循环动画（棋盘之上、引导卡之下）
    if (this.guideIdx === 2 && this.guideDemo) this.renderGuideDemo(ctx)

    // 棋盘上的落点提示气泡与飘字（在棋盘坐标系内）
    if (!this.intro) this.renderHintAndFloats(ctx)

    // 被盯上的那根：红框 + 环形倒计时（棋盘视觉焦点，置于棋盘所有元素最顶层，
    // 且角标用不透明实底，避免和相邻格框重叠时透出框线看不清）
    this.renderMarkedCell(ctx)

    // 满盘复活十字选择提示条（棋盘上方，明确告诉玩家点一格清整行整列）
    if (this.crossPick) this.renderCrossPickTip(ctx)

    // 引导浮层
    if (this.guideIdx >= 0) this.renderGuide(ctx)

    // 新手毕业祝贺卡（盖住棋盘但保留背景氛围）
    if (this.graduate) this.renderGraduate(ctx)

    // 模态弹窗
    if (this.modal) ui.drawModal(ctx, BW, BH, this.modal.m, this.modal.L)

    // 批量购买面板（数字键盘 + 滑块 + 最多按钮）
    if (this.buyPanel) this.renderBuyPanel(ctx)

    // 关卡开场目标登场动画（盖住游戏 UI，低于广告遮罩）
    if (this.intro) this.renderIntro(ctx)

    // 广告遮罩（最高优先级）
    if (this.adSim) this.renderAdMask(ctx)

    ctx.restore()
  },

  // 关卡开场目标登场动画：全屏暖遮罩 → 目标香肠居中放大 + 旋转 → 手指指向「这是目标」→ 缩回目标卡
  renderIntro(ctx) {
    const I = this.intro
    if (!I) return
    const t = I.t
    const goal = this.L.goalSlot
    // 展示白卡片：缩小后垂直居中于页面，卡内香肠/气泡/手指相对卡片中心定位，飞回终点（目标卡）不动
    const CARD_W = 268, CARD_H = 250
    const cardX = (BW - CARD_W) / 2
    const cardY = (BH - CARD_H) / 2
    const cardCX = BW / 2, cardCY = cardY + CARD_H / 2
    // 终点 = 目标卡里常驻香肠的中心（r.y+1、高38 → 中心 r.y+20），不是卡片中心(r.y+27)，否则落点靠下 7px
    const endX = goal ? goal.x + goal.w / 2 : BW / 2
    const endY = goal ? goal.y + 20 : 140
    const startX = cardCX, startY = cardCY + 34

    ctx.save()
    // 只在最后淡出段渐隐：果冻弹完 → 停留 HOLD 秒 → 才淡出（不再弹到一半就消失）
    const fadeAlpha = t > INTRO_TOTAL_SEC - INTRO_FADE_SEC
      ? Math.max(0, (INTRO_TOTAL_SEC - t) / INTRO_FADE_SEC) : 1
    // 展示背景：白色圆角卡片（不再是全屏黑遮罩）。登场淡入，飞回时卡片淡出、图标飞出归位。
    const cardAlpha = t < INTRO_SHOW_SEC + INTRO_POINT_SEC
      ? Math.min(1, t / (INTRO_SHOW_SEC * 0.6))
      : Math.max(0, 1 - (t - INTRO_SHOW_SEC - INTRO_POINT_SEC) / 0.25)
    if (cardAlpha > 0) {
      ctx.save()
      ctx.globalAlpha = cardAlpha
      // 卡片外的非卡片区域铺一层浅淡黑遮罩，聚焦白色卡片（主理人拍板：浅浅的，不用浓黑全屏遮罩）
      ctx.fillStyle = 'rgba(30,20,12,0.26)'
      ctx.fillRect(0, 0, BW, BH)
      const card = { x: cardX, y: cardY, w: CARD_W, h: CARD_H }
      ui.fillRR(ctx, card.x, card.y, card.w, card.h, 26, 'rgba(255,252,244,0.98)')
      ui.strokeRR(ctx, card.x, card.y, card.w, card.h, 26, WARM.gold, 2.5)
      ctx.restore()
    }

    let x = startX, y = startY, scale = 1, spin = 0, jellySx = 1, jellySy = 1
    if (t < INTRO_SHOW_SEC) {
      // 阶段1：从 0.5 放大到 1.35（带轻微过冲）
      const u = t / INTRO_SHOW_SEC
      scale = 0.5 + 0.85 * (1 - Math.pow(1 - u, 3))
    } else if (t < INTRO_SHOW_SEC + INTRO_POINT_SEC) {
      // 阶段2：稳定大尺寸 + 左右摆动旋转（像举着展示）；一个完整正弦周期，头尾都回正，飞回不跳变
      scale = 1.35
      const pu = (t - INTRO_SHOW_SEC) / INTRO_POINT_SEC
      spin = Math.sin(pu * Math.PI * 2) * 0.24
    } else {
      // 阶段3：正立飞回目标卡（不旋转）→ 落点像果冻一样弹一下（与合成落点同款曲线）
      const flyT = t - INTRO_SHOW_SEC - INTRO_POINT_SEC // 飞回开始后的时间（停留段继续增长，让果冻收敛到静止）
      const flyDur = INTRO_FLY_SEC * 0.62 // 飞行段时长，其后为落点果冻
      if (flyT < flyDur) {
        // 飞行段：位移 + 缩小（不再旋转，主理人拍板飞回不要转；贴纸始终正立）
        // easeOutCubic（1-(1-u)³）：恢复原来的飞回速度，起步快、末段缓，不再越飞越快
        const u = Math.max(0, Math.min(1, flyT / flyDur))
        const e = 1 - Math.pow(1 - u, 3)
        x = startX + (endX - startX) * e
        y = startY + (endY - startY) * e
        scale = 1.35 + (INTRO_LAND_SCALE - 1.35) * e
        spin = 0
      } else {
        // 果冻段：落点固定，纵向拉长/横向挤压反相，阻尼收敛（复用合成常量）
        // ja 允许 >1，让回弹在停留段继续荡到完全静止，不定格在残留挤压态
        x = endX
        y = endY
        scale = INTRO_LAND_SCALE
        spin = 0
        const ja = Math.min(1.6, (flyT - flyDur) / (INTRO_FLY_SEC - flyDur))
        const jw = Math.exp(-JELLY_DECAY * ja) * Math.cos(ja * Math.PI * JELLY_WAVES)
        jellySy = 1 + JELLY_Y_AMP * jw
        jellySx = 1 - JELLY_X_AMP * jw
      }
    }

    // 目标香肠贴纸：以自身中心为轴旋转 + 非等比缩放（落点果冻挤压），末尾随遮罩一起淡出
    const size = 128 * scale
    ctx.save()
    ctx.globalAlpha = fadeAlpha
    ctx.translate(x, y)
    ctx.rotate(spin)
    ctx.scale(jellySx, jellySy)
    if (!drawSticker(ctx, 'lv' + I.lv, -size / 2, -size / 2, size, size)) {
      ui.fillRR(ctx, -size / 2, -size / 2, size, size, 16, logic.LEVELS[I.lv].color)
    }
    ctx.restore()

    // 手绘手指 + 「这是本关目标！」气泡：与白卡共用 cardAlpha，同步淡入、同步淡出
    if (cardAlpha > 0) {
      ctx.save()
      ctx.globalAlpha = cardAlpha
      // 气泡：卡片内上方（气泡底+尖角不遮挡香肠顶部）
      const bw = 176, bh = 46, bx = cardCX - bw / 2, by = cardY + 14
      ui.fillRR(ctx, bx, by, bw, bh, 16, '#fff6e8')
      ui.strokeRR(ctx, bx, by, bw, bh, 16, WARM.gold, 2)
      ui.text(ctx, this.level === 1 ? '本关目标：合成生肠' : '本关目标：传说肠', BW / 2, by + bh / 2, {
        size: 17, weight: 'bold', color: WARM.brownDeep, align: 'center', baseline: 'middle'
      })
      // 气泡下方不再画三角箭头（主理人拍板：V 形箭头不要）
      // 手指：用户提供的手指示 PNG（食指朝右上），从左下指向香肠；轻微上下点动
      const bob = Math.sin(this.gt * 6) * 5
      ctx.save()
      ctx.translate(cardCX - 84 + bob, cardCY + 66)
      ctx.rotate(-0.6)
      if (!drawSticker(ctx, 'pointHand', -34, -34, 68, 68)) drawPointHand(ctx) // PNG 未加载时兜底手绘
      ctx.restore()
      ctx.restore()
    }
    ctx.restore()
  },

  // 批量购买面板：暖奶油大卡 + 数量大数字 + 滑块 + 一键最多 + 数字键盘，风格对齐 fatBtn v2
  renderBuyPanel(ctx) {
    const p = this.buyPanel
    if (!p) return
    const L = this.L
    const B = L.buyBox
    // 遮罩 + 卡片
    ctx.fillStyle = 'rgba(15,10,8,0.5)'
    ctx.fillRect(0, 0, BW, BH)
    ui.fillRR(ctx, B.x, B.y, B.w, B.h, 20, WARM.cream)
    ui.strokeRR(ctx, B.x, B.y, B.w, B.h, 20, WARM.brown, 2)
    // 关闭
    fatBtn(ctx, L.buyClose.x, L.buyClose.y, L.buyClose.w, L.buyClose.h, '#c9b8a6', WARM.brown, '×', 18)
    // 顶部等级切换 tab：选中暖橙底白字、未选中浅奶油底棕字（沿用 modalBtn，不新增素材）
    const tabs = L.buyTabs || []
    for (let i = 0; i < tabs.length; i++) {
      const t = tabs[i]
      modalBtn(ctx, t.x, t.y, t.w, t.h, logic.LEVELS[t.lv].name + ' L' + t.lv,
        t.lv === p.lv, 12, false)
    }
    // 标题 + 副标题（下移给顶部 tab 让位；面板收紧后字号同步缩一档）
    fatTitle(ctx, '购买' + logic.LEVELS[p.lv].name, BW / 2, B.y + 58, 18)
    ui.text(ctx, '单价 ' + p.price + ' 金币 · 金币 ' + (store.state.mergeCoins || 0),
      BW / 2, B.y + 76, { size: 11, color: WARM.brown, align: 'center', baseline: 'middle' })
    // 数量显示框（大字）
    const q = L.buyQtyBox
    ui.fillRR(ctx, q.x, q.y, q.w, q.h, 12, '#fff9ef')
    ui.strokeRR(ctx, q.x, q.y, q.w, q.h, 12, WARM.gold, 2)
    ui.text(ctx, String(p.qty), q.x + q.w / 2 - 14, q.y + q.h / 2, {
      size: 27, weight: 'bold', color: WARM.brownDeep, align: 'center', baseline: 'middle'
    })
    ui.text(ctx, '个', q.x + q.w / 2 + 28, q.y + q.h / 2, {
      size: 13, color: WARM.brown, align: 'center', baseline: 'middle'
    })
    // 本局剩余可买额度（赠送的那颗不占额度；看广告可 +6）
    ui.text(ctx, '本局还可买 ' + p.buyLeft + ' 个', BW / 2, q.y + q.h + 10,
      { size: 11, color: WARM.brown, align: 'center', baseline: 'middle' })
    // 滑块轨道 + 圆形滑块
    const s = L.buySlider
    const denom = Math.max(1, p.maxAffordable - 1)
    const knobRatio = Math.max(0, Math.min(1, (p.qty - 1) / denom))
    const kx = s.x + 6 + knobRatio * (s.w - 12)
    ui.fillRR(ctx, s.x, s.y + 4, s.w, 5, 3, '#e6d2b6')
    ui.fillRR(ctx, s.x, s.y + 4, Math.max(5, knobRatio * s.w), 5, 3, '#d2882b')
    ctx.beginPath()
    ctx.arc(kx, s.y + 6, 11, 0, Math.PI * 2)
    ctx.fillStyle = '#d2882b'
    ctx.fill()
    ctx.lineWidth = 2
    ctx.strokeStyle = WARM.brown
    ctx.stroke()
    // 三枚并排按钮（三等分较窄，文案收紧、字号缩一档）
    const cost = p.qty * p.price
    const afford = store.state.mergeCoins >= cost
    // 左：购买（次按钮浅奶油）
    modalBtn(ctx, L.buyConfirm.x, L.buyConfirm.y, L.buyConfirm.w, L.buyConfirm.h,
      '买 ' + p.qty + ' 个 · ' + cost, false, 11, !afford)
    // 中：看广告得 6 个（暖橙主按钮），本级每局 1 次，领过置灰
    const adUsed = (this.adDropUsed && this.adDropUsed[p.lv]) || 0
    const adFull = adUsed >= AD_DROP_CAP
    modalBtn(ctx, L.buyAdBtn.x, L.buyAdBtn.y, L.buyAdBtn.w, L.buyAdBtn.h,
      adFull ? '广告已领' : '看广告 +' + AD_DROP_GAIN, true, 11, adFull)
    // 右：分享得 3 个（青绿 SHARE_BTN），本级每局 1 次，领过置灰
    const shareUsedN = (this.shareUsed && this.shareUsed['drop' + p.lv]) || 0
    const shareFull = shareUsedN >= SHARE_DROP_CAP
    modalBtn(ctx, L.buyShareBtn.x, L.buyShareBtn.y, L.buyShareBtn.w, L.buyShareBtn.h,
      shareFull ? '分享已领' : '分享 +' + SHARE_DROP_GAIN, true, 11, shareFull, SHARE_BTN)
  },

  renderHeader(ctx) {
    // 顶部信息行上移加高：按钮 28/40；fatTitle 白字+深棕描边，随行高居中
    const b = this.L.back, hp = this.L.help, hm = this.L.home
    fatBtn(ctx, b.x, b.y, b.w, b.h, '#a5673f', WARM.brown, '‹', 22)
    fatBtn(ctx, hp.x, hp.y, hp.w, hp.h, 'rgba(165,103,63,0.9)', WARM.brown, '?', 18)
    fatBtn(ctx, hm.x, hm.y, hm.w, hm.h, 'rgba(165,103,63,0.9)', WARM.brown, '', 12)
    // 首页按钮：奶油色小房子图标，无深色描边
    const hcx = hm.x + hm.w / 2, hcy = hm.y + hm.h / 2
    ctx.save()
    ctx.fillStyle = '#fff3e0'
    ctx.beginPath()
    ctx.moveTo(hcx - 7, hcy - 1)
    ctx.lineTo(hcx, hcy - 7)
    ctx.lineTo(hcx + 7, hcy - 1)
    ctx.closePath()
    ctx.fill()
    ctx.fillRect(hcx - 6, hcy - 1, 12, 8)
    ctx.fillStyle = '#a5673f' // 小门
    ctx.fillRect(hcx - 2, hcy + 2, 4, 5)
    ctx.restore()
    // 首页左侧 BGM 开关：喇叭图标（无深色描边）；静音时压暗并画红斜杠；只静音背景音乐，音效仍保留
    const bg = this.L.bgm
    const muted = audio.isBgmMuted()
    fatBtn(ctx, bg.x, bg.y, bg.w, bg.h,
      muted ? '#7a4a2e' : 'rgba(165,103,63,0.9)', WARM.brown, '', 13)
    const bcx = bg.x + bg.w / 2, bcy = bg.y + bg.h / 2
    ctx.save()
    ctx.fillStyle = '#fff3e0'
    ctx.strokeStyle = '#fff3e0' // 声波也用奶油色，不要黑边
    ctx.lineWidth = 2
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(bcx - 6, bcy - 2)
    ctx.lineTo(bcx - 3, bcy - 2)
    ctx.lineTo(bcx + 1, bcy - 6)
    ctx.lineTo(bcx + 1, bcy + 6)
    ctx.lineTo(bcx - 3, bcy + 2)
    ctx.lineTo(bcx - 6, bcy + 2)
    ctx.closePath()
    ctx.fill()
    if (muted) {
      ctx.strokeStyle = '#ff6a5a'
      ctx.lineWidth = 2.5
      ctx.beginPath()
      ctx.moveTo(bcx - 7, bcy + 7)
      ctx.lineTo(bcx + 7, bcy - 7)
      ctx.stroke()
    } else {
      ctx.beginPath(); ctx.arc(bcx + 1, bcy, 4, -0.8, 0.8); ctx.stroke()
      ctx.beginPath(); ctx.arc(bcx + 1, bcy, 7, -0.8, 0.8); ctx.stroke()
    }
    ctx.restore()
    // 合成页标题：称号小牌在两行游戏名正上方（用户拍板：不要挤在一行），
    // 奶油底 + 金边 + 深棕字，和深色顶部形成对比，看得清也不抢主标题。
    const cx = BW / 2
    const titleName = store.currentTitleName()
    ctx.save()
    ctx.lineJoin = 'round'
    ctx.font = 'bold 10px sans-serif'
    const chipW = Math.ceil(ctx.measureText(titleName).width) + 16
    const chipH = 16, chipY = b.y - 6 // 22..38，居中，不与左右按钮相交
    ui.fillRR(ctx, cx - chipW / 2, chipY, chipW, chipH, chipH / 2, 'rgba(255,243,224,0.96)')
    ui.strokeRR(ctx, cx - chipW / 2, chipY, chipW, chipH, chipH / 2, WARM.gold, 1.4)
    ui.text(ctx, titleName, cx, chipY + chipH / 2, {
      size: 10, weight: 'bold', color: WARM.brownDeep, align: 'center', baseline: 'middle'
    })
    ctx.textAlign = 'center'
    ctx.textBaseline = 'alphabetic'
    // 第一行：小号金字 + 细棕描边
    const lineY = chipY + chipH + 14 // 54
    ctx.font = 'bold 13px sans-serif'
    ctx.strokeStyle = '#4a2b17'; ctx.lineWidth = 3
    ctx.strokeText('重生之我在', cx, lineY)
    ctx.fillStyle = WARM.gold
    ctx.fillText('重生之我在', cx, lineY)
    // 第二行：暖金渐变大字 + 深棕粗描边，主视觉焦点
    const bigY = chipY + chipH + 34 // 74，HUD 76 之前收住
    ctx.font = 'bold 18px sans-serif'
    ctx.lineWidth = 5
    const tg = ctx.createLinearGradient(0, bigY - 18, 0, bigY + 2)
    tg.addColorStop(0, '#fffdf5'); tg.addColorStop(1, '#ffd068')
    ctx.fillStyle = tg
    ctx.strokeText('地摊卖淀粉肠', cx, bigY)
    ctx.fillText('地摊卖淀粉肠', cx, bigY)
    ctx.restore()
  },

  renderHud(ctx) {
    // HUD 条随顶部行上移：原 96..132 → 76..112
    ui.fillRR(ctx, 12, 76, 351, 36, 18, 'rgba(74,43,23,0.82)')
    const cells = [
      '最高 L' + this.bestLevelThisRun,
      this.cfg.timeLimit ? ('今晚 ' + fmtClock(this.tonightLeft == null ? this.cfg.timeLimit : this.tonightLeft)) : this.endless ? '无尽 ×' + this.legends : '练习中',
      '🪙 ' + store.state.mergeCoins
    ]
    for (let i = 0; i < cells.length; i++) {
      if (i === 1) continue // 时间格单独绘制：节点放大提醒 + ≤10s 忽大忽小晃动
      const col = i === 2 ? WARM.gold : WARM.cream
      ui.text(ctx, cells[i], i === 2 ? 316 : 54, 94, {
        size: i === 2 ? 12 : 13, weight: 'bold', color: col,
        align: i === 2 ? 'right' : 'center', baseline: 'middle'
      })
    }
    // 时间格：跨过 60/30/10s 时脉冲放大（TIME_WARN_SCALE→1 衰减），最后 10s 持续忽大忽小晃动
    const leftSec = this.tonightLeft == null ? TIME_LIMIT : this.tonightLeft
    let timeSize = 13
    if (this.timeWarnPulse > 0) {
      timeSize *= 1 + (TIME_WARN_SCALE - 1) * (this.timeWarnPulse / TIME_WARN_PULSE)
    }
    if (leftSec > 0 && leftSec <= 10) {
      timeSize *= 1 + 0.22 * Math.sin(this.timeShakeT * 11)
    }
    ui.text(ctx, cells[1], 195, 94, {
      size: timeSize, weight: 'bold', color: WARM.amber,
      align: 'center', baseline: 'middle'
    })
    // 金币旁「+」：看广告领 50 金币（每局 2 次），与 L2/L3 购买角标同款红底白＋
    const ca = this.L.coinAddR
    ui.fillRR(ctx, ca.x, ca.y, ca.w, ca.h, ca.r, '#e0452f')
    ui.strokeRR(ctx, ca.x, ca.y, ca.w, ca.h, ca.r, 'rgba(74,43,23,0.65)', 1)
    ui.text(ctx, '+', ca.cx, ca.cy + 0.5, {
      size: 13, weight: 'bold', color: '#fff', align: 'center', baseline: 'middle'
    })
    // 常驻「买肠」按钮：醒目的橙底白字胖按钮，点开直接进批量购买面板。
    // 任一可购买等级投放用完且有金币时，绕中心轻微跳动 + 右上角红点角标提示（只改 transform，不动布局）。
    const bb = this.L.buyHudBtn
    const urgent = this.buyHudUrgent()
    const pulse = urgent ? 1 + 0.10 * Math.sin(this.gt * 8) : 1
    const bcx = bb.x + bb.w / 2, bcy = bb.y + bb.h / 2
    ctx.save()
    ctx.translate(bcx, bcy)
    ctx.scale(pulse, pulse)
    ctx.translate(-bcx, -bcy)
    fatBtn(ctx, bb.x, bb.y, bb.w, bb.h, urgent ? '#ff9a3c' : '#e07b32', '#a8501c', '买肠', 12, {
      color: '#fff', border: 'rgba(122,63,34,0.5)'
    })
    if (urgent) {
      ui.fillRR(ctx, bb.x + bb.w - 7, bb.y - 5, 12, 12, 6, '#e0452f')
      ui.text(ctx, '!', bb.x + bb.w - 1, bb.y + 1, {
        size: 10, weight: 'bold', color: '#fff', align: 'center', baseline: 'middle'
      })
    }
    ctx.restore()
    // 时间进度条：第一关无倒计时画满格；第二关随 tonightLeft 递减
    const bar = this.L.timeBar
    const barX = bar.x, barY = bar.y, barW = bar.w, barH = bar.h
    ui.fillRR(ctx, barX, barY, barW, barH, barH / 2, 'rgba(255,243,224,0.75)')
    const tl = this.cfg.timeLimit
    const ratio = tl ? Math.max(0, Math.min(1, (this.tonightLeft == null ? tl : this.tonightLeft) / tl)) : 1
    if (ratio > 0) {
      const grad = ctx.createLinearGradient(barX, 0, barX + barW, 0)
      grad.addColorStop(0, WARM.orange)
      grad.addColorStop(1, WARM.gold)
      ctx.save()
      ui.fillRR(ctx, barX, barY, Math.max(barH, barW * ratio), barH, barH / 2, grad)
      ctx.restore()
    }
    // 暂停按钮：时间条右侧；点开弹窗后由 modal 护栏自动停住时间与顾客
    const pb = this.L.pauseBtn
    fatBtn(ctx, pb.x, pb.y, pb.w, pb.h, 'rgba(165,103,63,0.9)', WARM.brown, '暂停', 13)
  },

  renderDropBar(ctx) {
    // 一整块奶油白底 + 深棕描边；所有等级卡统一普通样式，目标卡只靠右下角 ★ 角标表达（无金边/金底/目标文字）
    const dp = this.L.dropPanel
    ui.fillRR(ctx, dp.x, dp.y, dp.w, dp.h, 12, 'rgba(255,246,232,0.92)')
    ui.strokeRR(ctx, dp.x, dp.y, dp.w, dp.h, 12, 'rgba(122,63,34,0.45)', 1.5)
    for (let i = 0; i < this.cfg.slotCount; i++) {
      const lv = i + 1
      const r = this.L.slots[i]
      const selected = this.selLevel === lv
      const usable = this.canDrop(lv)
      ctx.save()
      if (!usable) ctx.globalAlpha = 0.5
      // 等级专属淡彩底；选中态盖淡黑半透明遮罩
      ui.fillRR(ctx, r.x, r.y, r.w, r.h, 10, LEVEL_TINT[lv])
      ui.strokeRR(ctx, r.x, r.y, r.w, r.h, 10, WARM.cardLine, 1)
      if (selected) ui.fillRR(ctx, r.x, r.y, r.w, r.h, 10, SEL_MASK)
      if (!drawSticker(ctx, 'lv' + lv, r.x + 5, r.y + 1, r.w - 10, 38)) {
        ui.fillRR(ctx, r.x + 12, r.y + 6, r.w - 24, 28, 8, logic.LEVELS[lv].color)
        ui.text(ctx, 'L' + lv, r.x + r.w / 2, r.y + 25, { size: 13, weight: 'bold', color: '#3a2c12', align: 'center', baseline: 'middle' })
      }
      ui.text(ctx, 'L' + lv, r.x + r.w / 2, r.y + 49, { size: 10, weight: 'bold', color: selected ? '#fff6e8' : 'rgba(122,63,34,0.7)', align: 'center', baseline: 'middle' })
      ctx.restore()
      // 右下角数量角标：目标卡金色圆底 + ★（只靠合成获得）；其余 L1 显示 ∞、其它显示本局剩余次数（0 次灰化）
      const q = r.qtyR
      ui.fillRR(ctx, q.x, q.y, q.w, q.h, q.r,
        r.isGoal ? '#c9973a' : (this.dropCounts[lv] === 0 ? '#a89a8a' : '#d2703a'))
      const qty = r.isGoal ? '★' : (this.dropCounts[lv] === Infinity ? '∞' : String(this.dropCounts[lv]))
      ui.text(ctx, qty, q.cx, q.cy + 0.5, { size: 10, weight: 'bold', color: '#fff', align: 'center', baseline: 'middle' })
      // L2/L3 购买＋：和功能按钮次数角标同锚点——红底圆形(r) + 白＋，一半探出格子外
      if (r.buyR) {
        const b = r.buyR
        const left = this.buyLeft(lv) // 本局买满后角标置灰打勾，不再引导点击
        const afford = store.state.mergeCoins >= BUY_PRICES[lv] && left > 0
        ui.fillRR(ctx, b.x, b.y, b.w, b.h, b.r || 4, afford ? '#e0452f' : '#b9a79a')
        ui.text(ctx, left > 0 ? '+' : '✓', b.cx, b.cy + 0.5, {
          size: 11, weight: 'bold', color: '#fff', align: 'center', baseline: 'middle'
        })
      }
    }
  },

  renderBoard(ctx) {
    const L = this.L
    ui.fillRR(ctx, L.board.x, L.board.y, L.board.w, L.board.h, 16, '#fff6e8')
    ui.strokeRR(ctx, L.board.x, L.board.y, L.board.w, L.board.h, 16, '#7a3f22', 2)
    // 落子即时生效：静态底图直接用真实 grid（最终态），不再靠动画快照回放。
    // 合成动画降级为「叠加特效层」——多个投放各播各的、互不阻塞，落子瞬间即可见。
    ctx.save()
    const swirlCx = L.board.x + L.board.w / 2
    const swirlCy = L.board.y + L.board.h / 2
    const TWO_PI = Math.PI * 2
    const swirling = this.shuffleT > 0
    const p = swirling ? Math.min(1, 1 - this.shuffleT / SHUFFLE_DUR) : 0
    const gathering = swirling && p < 0.5

    // ---- 1) 静态底图：每个格子用真实 grid 等级（无漩涡时为最终态，落子即时可见） ----
    for (let r = 0; r < this.grid.length; r++) {
      for (let c = 0; c < this.grid.length; c++) {
        const cell = L.cells[r][c]
        const lv = gathering && this.shuffleFrom ? this.shuffleFrom[r][c] : this.grid[r][c]
        ui.fillRR(ctx, cell.x, cell.y, cell.w, cell.h, 8,
          lv === logic.EMPTY ? '#f6e3c8' : LEVEL_TINT[lv])
        ui.strokeRR(ctx, cell.x, cell.y, cell.w, cell.h, 8, '#b98a5e', 1)
        if (lv === logic.EMPTY) continue
        const dw = cell.w - 4, dh = cell.h - 4
        if (swirling) {
          // 打乱漩涡：前段自转收拢到中心，后段自转散回新格（累计 2 圈归零）
          const cellCx = cell.x + cell.w / 2, cellCy = cell.y + cell.h / 2
          let gx, gy, gs, ang
          if (gathering) {
            const e = 1 - Math.pow(1 - p / 0.5, 3)
            gx = cellCx + (swirlCx - cellCx) * e; gy = cellCy + (swirlCy - cellCy) * e
            gs = 1 - 0.12 * e; ang = TWO_PI * e
          } else {
            const e = 1 - Math.pow(1 - (p - 0.5) / 0.5, 3)
            gx = swirlCx + (cellCx - swirlCx) * e; gy = swirlCy + (cellCy - swirlCy) * e
            gs = 0.88 + 0.12 * e; ang = TWO_PI * (1 + e)
          }
          ctx.save(); ctx.translate(gx, gy); ctx.rotate(ang); ctx.scale(gs, gs)
          drawSticker(ctx, 'lv' + lv, -dw / 2, -dh / 2, dw, dh)
          ctx.restore()
        } else {
          drawSticker(ctx, 'lv' + lv, cell.x + 2, cell.y + 2, dw, dh)
        }
      }
    }

    // ---- 2) 合成特效叠加层：每个 effect 各播各的（吸附飞行 + 落点果冻回弹） ----
    // 兼容两种来源：并存队列 this.effects；测试里直接注入的单特效 this.anim。
    const fxList = []
    if (this.effects && this.effects.length) {
      for (let i = 0; i < this.effects.length; i++) fxList.push(this.effects[i])
    } else if (this.anim && this.anim.frames && this.anim.frames[this.anim.idx]) {
      fxList.push(this.anim) // 测试直接构造 scene.anim 的场景
    }
    // ---- 2a) 连锁中间态预显示：把「后续级参与格」画成该级合成前旧级，消除先出结果/跳变 ----
    // 只在非漩涡期绘制；绘制在特效层之下，当前级吸附/果冻会正确盖住自己的格子。
    if (!swirling) {
      for (let i = 0; i < fxList.length; i++) {
        const fx = fxList[i]
        if ((fx.delay || 0) > 0) continue
        const pend = this.pendingMergeCells(fx)
        for (let k = 0; k < pend.length; k++) {
          const np = pend[k]
          const pc = L.cells[np.row][np.col]
          ui.fillRR(ctx, pc.x, pc.y, pc.w, pc.h, 8, LEVEL_TINT[np.lv])
          drawSticker(ctx, 'lv' + np.lv, pc.x + 2, pc.y + 2, pc.w - 4, pc.h - 4)
        }
      }
    }
    for (let i = 0; i < fxList.length; i++) {
      const fx = fxList[i]
      if ((fx.delay || 0) > 0 || swirling) continue // 漩涡期间不叠加合成特效
      const curFr = fx.frames && fx.frames[fx.idx]
      const step = curFr && curFr.step
      if (!step || !step.cells || step.cells.length < 2) continue
      const per = curFr.prepare ? ANIM_PREPARE_SEC : ANIM_STEP_SEC
      const a = Math.max(0, Math.min(1, fx.t / per))
      const dropCell = L.cells[step.row][step.col]
      const dw = dropCell.w - 4, dh = dropCell.h - 4

      // 准备帧：静止展示「合成前」的三粒旧图标。静态底图 grid 已是最终态(落点=L2、参与格=空)，
      // 这里逐个覆盖回 step.from(L1)，让玩家先看清要合成的三粒，再进入吸附飞行。
      // 这样视觉顺序才是：三粒旧肠 → 吸附飞行 → 果冻出新肠，而不是先冒出新图标再补动画。
      if (curFr.prepare) {
        ui.fillRR(ctx, dropCell.x, dropCell.y, dropCell.w, dropCell.h, 8, LEVEL_TINT[step.from])
        drawSticker(ctx, 'lv' + step.from, dropCell.x + 2, dropCell.y + 2, dw, dh)
        for (let k = 0; k < step.cells.length; k++) {
          const cp = step.cells[k]
          if (cp.row === step.row && cp.col === step.col) continue
          const srcCell = L.cells[cp.row][cp.col]
          ui.fillRR(ctx, srcCell.x, srcCell.y, srcCell.w, srcCell.h, 8, LEVEL_TINT[step.from])
          drawSticker(ctx, 'lv' + step.from, srcCell.x + 2, srcCell.y + 2, srcCell.w - 4, srcCell.h - 4)
        }
        continue
      }

      const attract = a < MERGE_ATTRACT_RATIO
      const jelly = a >= MERGE_ATTRACT_RATIO
      const ja = jelly ? Math.min(1, (a - MERGE_ATTRACT_RATIO) / (1 - MERGE_ATTRACT_RATIO)) : 0
      const jellyWave = jelly ? Math.exp(-JELLY_DECAY * ja) * Math.cos(ja * Math.PI * JELLY_WAVES) : 0
      const jellySy = jelly ? 1 + JELLY_Y_AMP * jellyWave : 1
      const jellySx = jelly ? 1 - JELLY_X_AMP * jellyWave : 1

      // 落点覆盖：先抹成旧级 (吸附) / 新级 (果冻) 的专属底 + 高亮框，再画贴纸
      ui.fillRR(ctx, dropCell.x, dropCell.y, dropCell.w, dropCell.h, 8,
        LEVEL_TINT[attract ? step.from : step.to])
      ui.strokeRR(ctx, dropCell.x, dropCell.y, dropCell.w, dropCell.h, 8, MERGE_HL, 3)
      const cx = dropCell.x + dropCell.w / 2, cy = dropCell.y + dropCell.h / 2
      ctx.save(); ctx.translate(cx, cy)
      if (attract) ctx.scale(1 + 0.10 * (a / MERGE_ATTRACT_RATIO), 1 + 0.10 * (a / MERGE_ATTRACT_RATIO))
      else ctx.scale(jellySx, jellySy)
      drawSticker(ctx, 'lv' + (attract ? step.from : step.to), -dw / 2, -dh / 2, dw, dh)
      ctx.restore()
      // duang 冲击环
      if (jelly && ja < 0.5) {
        const q = ja / 0.5
        ctx.save(); ctx.globalAlpha = 0.8 * (1 - q) * (1 - q)
        ctx.strokeStyle = '#ffd98a'; ctx.lineWidth = 3.5 * (1 - q) + 0.8
        ctx.beginPath(); ctx.arc(cx, cy, dropCell.w * (0.34 + 0.58 * q), 0, TWO_PI); ctx.stroke()
        ctx.restore()
      }
      // 参与格：静态底图已把它们画成最终态(空/或已并入)，这里在吸附段抹掉再画飞行贴纸
      if (attract) {
        for (let k = 0; k < step.cells.length; k++) {
          const cp = step.cells[k]
          if (cp.row === step.row && cp.col === step.col) continue
          const srcCell = L.cells[cp.row][cp.col]
          ui.fillRR(ctx, srcCell.x, srcCell.y, srcCell.w, srcCell.h, 8, '#f6e3c8')
          ui.strokeRR(ctx, srcCell.x, srcCell.y, srcCell.w, srcCell.h, 8, MERGE_HL, 3)
        }
        // 飞行层：参与格加速飞向落点，越飞越小越淡
        const ex = cx, ey = cy
        const q = Math.min(1, a / MERGE_ATTRACT_RATIO)
        const e = q * q, fs = 1 - 0.55 * e
        ctx.save(); ctx.globalAlpha = 1 - 0.9 * e
        for (let k = 0; k < step.cells.length; k++) {
          const cp = step.cells[k]
          if (cp.row === step.row && cp.col === step.col) continue
          const fromCell = L.cells[cp.row][cp.col]
          const sx = fromCell.x + fromCell.w / 2, sy = fromCell.y + fromCell.h / 2
          const fxx = sx + (ex - sx) * e, fyy = sy + (ey - sy) * e
          const fw = (fromCell.w - 4) * fs, fh = (fromCell.h - 4) * fs
          drawSticker(ctx, 'lv' + step.from, fxx - fw / 2, fyy - fh / 2, fw, fh)
        }
        ctx.restore()
      }
    }
    ctx.restore()
    // 交换选择态：第一粒套暖金高亮环（主理人拍板去掉原深棕近黑内框，改暖色收边，不显黑框）
    if (this.swapFirst && !this.anim) {
      const f = L.cells[this.swapFirst.row][this.swapFirst.col]
      ui.strokeRR(ctx, f.x - 3, f.y - 3, f.w + 6, f.h + 6, 11, WARM.amber, 3)
      ui.strokeRR(ctx, f.x - 1, f.y - 1, f.w + 2, f.h + 2, 9, WARM.orange, 1.5)
    }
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

  // ---------- 引导第3步演示：「记住这根」三段机制（纯表现层，绝不改真实棋盘/统计/金币） ----------
  // 进入第3步启动，8.4s 一轮循环：
  //   warn 0~2.8s   红圈锁定 + 顾客栏倒计时 + 免抢按钮（可亲手点一下）
  //   save 2.8~5.6s 绿圈 + 「拦住了」——讲清三条化解路径
  //   steal 5.6s~   超时真抢，复用真实抢货手动画 + 骚话
  // 玩家点任意处仍可跳过；演示按钮只切阶段，不扣真实免抢次数。
  startGuideDemo() {
    const pos = GUIDE_DEMO_CELLS[0]
    this.guideDemo = { t: 0, round: 0, row: pos[0], col: pos[1], lv: 2, phase: 'warn', triedSkip: false,
      tickSec: MARK_CATCH_SECONDS } // 滴答：已播到的视觉秒数（8→…→1，与真实局免抢同款）
  },

  updateGuideDemo(dt) {
    const d = this.guideDemo
    if (!d) return
    d.t += dt
    if (d.t >= GUIDE_DEMO_CYCLE) {
      d.t = 0
      d.triedSkip = false
      d.tickSec = MARK_CATCH_SECONDS // 新一轮重置滴答起点，保证每轮 warn 都响
      d.round = (d.round + 1) % GUIDE_DEMO_CELLS.length
      const pos = GUIDE_DEMO_CELLS[d.round]
      d.row = pos[0]; d.col = pos[1]
      d.lv = 2 // 用 L2 面糊演示「被记住→免抢」（不展示高级肠）
    }
    d.phase = d.t < GUIDE_DEMO_WARN_END ? 'warn'
      : d.t < GUIDE_DEMO_SAVE_END ? 'save' : 'steal'
    // 时钟滴答：warn 阶段按压缩演示的视觉秒数（8→…→1）每跨一整秒响一声，与真实局免抢节奏一致
    if (d.phase === 'warn') {
      const ratio = Math.max(0, 1 - d.t / GUIDE_DEMO_WARN_END)
      const sec = Math.max(1, Math.ceil(MARK_CATCH_SECONDS * ratio))
      if (sec < d.tickSec) { d.tickSec = sec; audio.play('tick') }
    }
  },

  renderGuideDemo(ctx) {
    const d = this.guideDemo
    if (!d) return
    const cell = this.L.cells[d.row][d.col]
    const cx = cell.x + cell.w / 2, cy = cell.y + cell.h / 2
    ctx.save()

    // ---- 棋盘层：三种阶段画面 ----
    if (d.phase === 'warn') {
      const ratio = Math.max(0, 1 - d.t / GUIDE_DEMO_WARN_END) // 用 8→1 秒演示倒计时收缩
      const pulse = 2 + Math.sin(this.gt * 7) * 2
      ui.strokeRR(ctx, cell.x - pulse, cell.y - pulse, cell.w + pulse * 2, cell.h + pulse * 2, 11, GUIDE_RED, 2.5)
      drawSticker(ctx, 'lv' + d.lv, cell.x + 4, cell.y + 4, cell.w - 8, cell.h - 8)
      // 环形倒计时：与真实被盯格同款（不透明奶白底盖住格框），玩家一眼对上号
      const rad = 11, ax = cell.x + cell.w - 2, ay = cell.y + 2
      ctx.beginPath(); ctx.arc(ax, ay, rad + 3, 0, Math.PI * 2)
      ctx.fillStyle = '#fff6e8'; ctx.fill()
      ctx.strokeStyle = '#7a3f22'; ctx.lineWidth = 1.5; ctx.stroke()
      ctx.strokeStyle = 'rgba(122,63,34,0.25)'; ctx.lineWidth = 3
      ctx.beginPath(); ctx.arc(ax, ay, rad, 0, Math.PI * 2); ctx.stroke()
      ctx.strokeStyle = GUIDE_RED
      ctx.beginPath(); ctx.arc(ax, ay, rad, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio); ctx.stroke()
      ui.text(ctx, String(Math.max(1, Math.ceil(MARK_CATCH_SECONDS * ratio))), ax, ay + 1, {
        size: 11, weight: 'bold', color: '#b23a2b', align: 'center', baseline: 'middle'
      })
      ui.text(ctx, '盯上了！', cx, cell.y - 12, {
        size: 12, weight: 'bold', color: GUIDE_RED, align: 'center', baseline: 'middle', maxWidth: this.L.board.w
      })
    } else if (d.phase === 'save') {
      const pulse = 2 + Math.sin(this.gt * 7) * 2
      ui.strokeRR(ctx, cell.x - pulse, cell.y - pulse, cell.w + pulse * 2, cell.h + pulse * 2, 11, '#2f9e57', 3)
      drawSticker(ctx, 'lv' + d.lv, cell.x + 4, cell.y + 4, cell.w - 8, cell.h - 8)
      ui.text(ctx, '✓', cx, cell.y - 12, {
        size: 18, weight: 'bold', color: '#2f9e57', align: 'center', baseline: 'middle'
      })
    } else {
      const t = d.t - GUIDE_DEMO_SAVE_END
      if (t < STEAL_DUR) {
        this.renderStealHand(ctx, {
          fromX: BW + 30, fromY: Math.max(30, cell.y - 70),
          targetR: d.row, targetC: d.col,
          toX: cx, toY: cy, lv: d.lv, t: t
        })
      } else {
        ui.text(ctx, '被抢走啦！', cx, cell.y - 12, {
          size: 13, weight: 'bold', color: GUIDE_RED, align: 'center', baseline: 'middle', maxWidth: this.L.board.w
        })
      }
    }

    // ---- 顾客栏层：演示真实 marked 态的倒计时条与免抢按钮 ----
    // 引导气泡因 area='customer' 落在栏上方，不会盖住这里。
    const bar = this.L.customerBar
    ui.fillRR(ctx, bar.x + 3, bar.y + 2, bar.w - 6, bar.h - 4, 10, '#fff6e8')
    ui.strokeRR(ctx, bar.x + 3, bar.y + 2, bar.w - 6, bar.h - 4, 10, 'rgba(122,63,34,0.55)', 1.5)
    const avatar = CUSTOMER_AVATARS[d.round % CUSTOMER_AVATARS.length]
    ui.text(ctx, avatar, bar.x + 26, bar.y + bar.h / 2, { size: 20, align: 'center', baseline: 'middle' })

    if (d.phase === 'warn') {
      const ratio = Math.max(0, 1 - d.t / GUIDE_DEMO_WARN_END)
      const secs = Math.max(1, Math.ceil(MARK_CATCH_SECONDS * ratio))
      const tx = bar.x + 44, ty = bar.y + 24, tw = 150, th = 6
      ui.text(ctx, '他记住你这根了！', tx, bar.y + 10, {
        size: 12, weight: 'bold', color: '#b23a2b', align: 'left', baseline: 'middle'
      })
      ui.fillRR(ctx, tx, ty, tw, th, 3, 'rgba(122,63,34,0.18)')
      ui.fillRR(ctx, tx, ty, Math.max(2, tw * ratio), th, 3, GUIDE_RED)
      ui.text(ctx, secs + 's', tx + tw + 12, ty + th / 2, {
        size: 12, weight: 'bold', color: '#b23a2b', align: 'center', baseline: 'middle'
      })
      // 和真实局完全同位的免抢按钮 + 指引箭头（纯演示，点击只切到 save）；同步忽大忽小呼吸
      const b = this.L.skipBtn
      const guidePulse = 1 + SKIP_PULSE_SCALE * Math.sin(this.timeShakeT * SKIP_PULSE_SPEED)
      const gbcx = b.x + b.w / 2, gbcy = b.y + b.h / 2
      ctx.save()
      ctx.translate(gbcx, gbcy)
      ctx.scale(guidePulse, guidePulse)
      ctx.translate(-gbcx, -gbcy)
      fatBtn(ctx, b.x, b.y, b.w, b.h, GUIDE_RED, '#7a3f22', '免抢 ×' + SKIP_FREE_USES, 13, { color: '#fff' })
      ctx.restore()
      ui.text(ctx, '点这！', b.x + b.w / 2, b.y - 9, {
        size: 11, weight: 'bold', color: '#c96a1c', align: 'center', baseline: 'middle'
      })
    } else if (d.phase === 'save') {
      ui.text(ctx, d.triedSkip ? '你拦住了！这根留下～' : '拦住了，这根留下～', bar.x + 44, bar.y + bar.h / 2, {
        size: 12, weight: 'bold', color: '#2f7a4a', align: 'left', baseline: 'middle', maxWidth: bar.w - 100
      })
    } else {
      ui.text(ctx, '被抢走啦！' + CUSTOMER_LINES[d.round % CUSTOMER_LINES.length], bar.x + 44, bar.y + bar.h / 2, {
        size: 11, color: '#4a3520', align: 'left', baseline: 'middle', maxWidth: bar.w - 60
      })
    }
    ctx.restore()
  },

  renderHintAndFloats(ctx) {
    // 提示气泡
    if (this.hint) {
      const cell = this.L.cells[this.hint.row][this.hint.col]
      const pulse = 3 + Math.sin(this.gt * 7) * 2
      // 目标格小红框：保留细光晕 + 细红实线（用户只要去掉「棋盘外沿大框」的光晕，这个格子小框要留）
      ui.strokeRR(ctx, cell.x - pulse - 3, cell.y - pulse - 3, cell.w + (pulse + 3) * 2, cell.h + (pulse + 3) * 2, 12, GUIDE_RED_GLOW, 3)
      ui.strokeRR(ctx, cell.x - pulse, cell.y - pulse, cell.w + pulse * 2, cell.h + pulse * 2, 11, GUIDE_RED, 2)
      // 箭头/气泡放上方还是下方：默认上方；首行或形状标记 below 时放下方（竖着排预置肠在上方，避免遮挡）
      const below = this.hint.row === 0 || this.hint.below
      const ax = cell.x + cell.w / 2
      const ay = below ? cell.y + cell.h + 8 : cell.y - 10
      ctx.fillStyle = GUIDE_RED
      ctx.beginPath()
      if (below) { ctx.moveTo(ax - 7, ay); ctx.lineTo(ax + 7, ay); ctx.lineTo(ax, ay + 9) }
      else { ctx.moveTo(ax - 7, ay + 9); ctx.lineTo(ax + 7, ay + 9); ctx.lineTo(ax, ay) }
      ctx.closePath(); ctx.fill()
      // 文案气泡（限宽居中）
      const bw = Math.min(300, BW - 40)
      const bx = (BW - bw) / 2
      const by = below ? cell.y + cell.h + 16 : Math.max(this.L.board.y, cell.y - 44)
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
    const marked = C && C.state === 'marked'
    const textMaxW = bar.w - 58 - (marked ? 92 : 52)

    if (!C) {
      // 无顾客：低存在感提示 + 小灯泡装饰（不刺眼）
      ui.text(ctx, '💡', textX + 8, bar.y + bar.h / 2, { size: 14, align: 'center', baseline: 'middle' })
      ui.text(ctx, this.cfg.customer ? '夜市暂时安静…' : '练习中：安心合成，没有顾客抢货', textX + 24, bar.y + bar.h / 2, {
        size: 12, color: 'rgba(122,63,34,0.55)', align: 'left', baseline: 'middle'
      })
      ctx.restore()
      return
    }

    // 有顾客：结果态末尾 0.6s 淡出（marked 不淡出，倒计时必须始终清晰）
    if (C.state === 'got' || C.state === 'safe') {
      ctx.globalAlpha = Math.max(0, Math.min(1, C.life / 0.6))
    }
    // 头像
    ui.text(ctx, C.avatar, textX + 12, bar.y + bar.h / 2, {
      size: 22, align: 'center', baseline: 'middle'
    })

    if (marked) {
      // 「记住这根」：文案 + 倒计时条（占满中左区），右侧免抢按钮
      const secs = Math.max(0, Math.ceil(C.t))
      ui.text(ctx, '他记住你这根了！', textX + 26, bar.y + 10, {
        size: 12, weight: 'bold', color: '#b23a2b', align: 'left', baseline: 'middle'
      })
      // 进度条右侧留足间距：秒数文字中心须落在免抢按钮(x=279)左边缘之外，避免被按钮挡住
      const trackX = textX + 26, trackY = bar.y + 24, trackW = textMaxW - 46, trackH = 6
      ui.fillRR(ctx, trackX, trackY, trackW, trackH, 3, 'rgba(122,63,34,0.18)')
      const ratio = C.maxT ? Math.max(0, Math.min(1, C.t / C.maxT)) : 0
      ui.fillRR(ctx, trackX, trackY, Math.max(2, trackW * ratio), trackH, 3, '#e0452f')
      ui.text(ctx, secs + 's', trackX + trackW + 12, trackY + trackH / 2, {
        size: 12, weight: 'bold', color: '#b23a2b', align: 'center', baseline: 'middle'
      })
      // 免抢按钮（红色，显示剩余次数；次数用尽仍显示但标注「广告+1」）
      // 忽大忽小：绕按钮中心缩放脉动（SKIP_PULSE_SCALE 幅度），只在 marked 态显示期间呼吸
      const b = this.L.skipBtn
      const sk = this.skipLeft
      const usable = this.canStillUse('skip')
      const skipPulse = 1 + SKIP_PULSE_SCALE * Math.sin(this.timeShakeT * SKIP_PULSE_SPEED)
      const bcx = b.x + b.w / 2, bcy = b.y + b.h / 2
      ctx.save()
      ctx.translate(bcx, bcy)
      ctx.scale(skipPulse, skipPulse)
      ctx.translate(-bcx, -bcy)
      fatBtn(ctx, b.x, b.y, b.w, b.h, usable ? '#e0452f' : '#c9bcb2', '#7a3f22',
        sk > 0 ? ('免抢 ×' + sk) : '免抢+1', 13, {
          color: usable ? '#fff' : '#6b6472'
        })
      ctx.restore()
      ctx.restore()
      return
    }

    // 骚话 / 等待提示（限宽单行，超出省略，保证在 36px 栏内）
    const msg = C.state === 'got' ? C.line : C.state === 'safe' ? C.line
      : '等一根肠上架…'
    let shown = msg
    while (shown.length > 2 && ctx.measureText(shown).width > textMaxW - 34) {
      shown = shown.slice(0, shown.length - 1)
    }
    if (shown !== msg) shown = shown.slice(0, Math.max(1, shown.length - 1)) + '…'
    ui.text(ctx, shown, textX + 28, bar.y + bar.h / 2, {
      size: 12, color: C.state === 'safe' ? '#2f7a4a' : '#4a3520', align: 'left', baseline: 'middle'
    })
    // 等级徽章（栏内右侧）：wait 态无目标不画；其余态显示被盯/被抢那根的实际等级
    if (C.state !== 'wait' && C.level) {
      ui.fillRR(ctx, bar.x + bar.w - 46, bar.y + 8, 38, bar.h - 16, 10, '#d9883f')
      ui.text(ctx, 'L' + C.level, bar.x + bar.w - 27, bar.y + bar.h / 2, {
        size: 12, weight: 'bold', color: '#fff', align: 'center', baseline: 'middle'
      })
    }
    ctx.restore()
  },

  // 被顾客盯上的格子：红色脉冲描边 + 环形倒计时 + 秒数，视觉焦点
  renderMarkedCell(ctx) {
    const C = this.customer
    if (!C || C.state !== 'marked') return
    const cell = this.L.cells[C.row] && this.L.cells[C.row][C.col]
    if (!cell) return
    const cx = cell.x + cell.w / 2, cy = cell.y + cell.h / 2
    const ratio = C.maxT ? Math.max(0, Math.min(1, C.t / C.maxT)) : 0
    const pulse = 1 + Math.sin(this.gt * 8) * 0.06
    ctx.save()
    // 红色脉动方框（不透明，置于顶层，颜色饱满）
    ui.strokeRR(ctx, cell.x - 2, cell.y - 2, cell.w + 4, cell.h + 4, 10, '#e0452f', 3 * pulse)
    // 环形倒计时角标：先铺不透明奶白底圆盖住底下格框线，再画进度弧和秒数，避免重叠糊成一团
    const rad = 11, ax = cell.x + cell.w - 2, ay = cell.y + 2
    ctx.beginPath(); ctx.arc(ax, ay, rad + 3, 0, Math.PI * 2)
    ctx.fillStyle = '#fff6e8'; ctx.fill()
    ctx.strokeStyle = '#7a3f22'; ctx.lineWidth = 1.5; ctx.stroke()
    ctx.strokeStyle = 'rgba(122,63,34,0.25)'
    ctx.lineWidth = 3
    ctx.beginPath(); ctx.arc(ax, ay, rad, 0, Math.PI * 2); ctx.stroke()
    ctx.strokeStyle = '#e0452f'
    ctx.beginPath(); ctx.arc(ax, ay, rad, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio); ctx.stroke()
    ui.text(ctx, String(Math.max(0, Math.ceil(C.t))), ax, ay + 1, {
      size: 11, weight: 'bold', color: '#b23a2b', align: 'center', baseline: 'middle'
    })
    ctx.restore()
  },

  renderSkillBar(ctx) {
    // 顺序：提示 / 打乱 / 撤回 / 交换（第4格沿用原重开位）
    const names = ['提示', '打乱', '撤回', '交换']
    const keys = ['hintLeft', 'shuffleLeft', 'undoLeft', 'swapLeft']
    const skillKeys = SKILL_ORDER
    for (let i = 0; i < 4; i++) {
      const r = this.L.funcs[i]
      const left = this[keys[i]]
      const col = SKILL_COLORS[i]
      const usable = this.canStillUse(skillKeys[i])
      const active = skillKeys[i] === 'swap' && this.swapMode
      const fill = active ? WARM.gold : (left <= 0 && !usable ? '#c9bcb2' : col.fill)
      const dark = active ? WARM.amber : (left <= 0 && !usable ? '#b0a49a' : col.dark)
      // 主文字恢复纯功能名；次数改由右上角独立角标显示（用户截图样式）
      fatBtn(ctx, r.x, r.y, r.w, r.h, fill, dark, active ? '取消' : names[i], 14, {
        color: (left <= 0 && !usable) ? '#6b6472' : (active ? WARM.brownDeep : '#fff')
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
    else if (st.area === 'skills') rect = { x: this.L.funcs[0].x, y: this.L.funcs[0].y, w: 351, h: this.L.funcs[0].h }
    else if (st.area === 'hud') rect = { x: 12, y: 76, w: 351, h: 36 }
    else if (st.area === 'customer') rect = this.L.customerBar // 第3步：圈住顾客栏，气泡落在栏上方不挡演示
    else if (st.area === 'buy') {
      // 第5步：聚焦到唯一可购买卡（第一关=L2）这张卡，红框圈出购买入口，让用户一眼看到在哪买
      const buySlot = (this.L.slots || []).filter(function (s) { return !!s.buyR })[0]
      rect = buySlot || this.L.dropPanel
    }
    // 第2步实操关：气泡显示形状进度；底部不显示提示（避免误导「轻点继续」，也无需解释）
    const isPractice = this.guideIdx === 1 && !!this.practice
    // 第3步：气泡文案跟着演示阶段轮播，玩家停得越久看到的机制越完整
    const demoText = this.guideIdx === 2 && this.guideDemo
      ? (GUIDE_DEMO_TEXTS[this.guideDemo.phase] || st.text) : st.text
    const text = isPractice ? st.text + '（形状 ' + (this.practice.shape + 1) + '/3）' : demoText
    this.guideSkipR = ui.drawGuide(ctx, BW, BH, {
      text: text, rect: rect, idx: this.guideIdx, total: GUIDE_STEPS.length, time: this.gt,
      footText: isPractice ? ''
        : (this.guideIdx === 2 && this.guideDemo && this.guideDemo.phase === 'warn' && !this.guideDemo.triedSkip
          ? '试着点一下「免抢」' : '轻点任意处继续')
    })
  },

  // 新手毕业祝贺卡：全屏暖色卡片（盖住棋盘但保留背景），大师徽章 + 出师标题 + 结束语 + 开始吧按钮。
  renderGraduate(ctx) {
    ctx.save()
    // 柔和遮罩（保留背景氛围）
    ctx.fillStyle = 'rgba(74,43,23,0.58)'
    ctx.fillRect(0, 0, BW, BH)
    // 金色光晕聚焦卡片（贴着卡片中心）
    const glow = ctx.createRadialGradient(BW / 2, 331, 30, BW / 2, 331, 210)
    glow.addColorStop(0, 'rgba(255,217,122,0.45)')
    glow.addColorStop(1, 'rgba(255,217,122,0)')
    ctx.fillStyle = glow
    ctx.fillRect(0, 121, BW, 420)

    // 主卡片：紧凑垂直居中（主理人 2026-12-16 拍板「出师卡太丑太散」）——缩短高度、内容聚拢，不留大片空白
    const cx = 26, cy = 196, cw = BW - 52, ch = 270
    ui.fillRR(ctx, cx, cy, cw, ch, 26, WARM.cream)
    ui.strokeRR(ctx, cx, cy, cw, ch, 26, '#a5673f', 3.5)
    ui.strokeRR(ctx, cx + 6, cy + 6, cw - 12, ch - 12, 20, 'rgba(232,169,58,0.55)', 1.5)
    // 顶部两角星星点缀
    ui.text(ctx, '✦', cx + 30, cy + 36, { size: 20, color: '#e8a93a', align: 'center', baseline: 'middle' })
    ui.text(ctx, '✦', cx + cw - 30, cy + 36, { size: 20, color: '#e8a93a', align: 'center', baseline: 'middle' })

    // 大师徽章：L7 皇冠黄金肠贴纸（缺图则用金色圆底 + 皇冠字形兜底）
    const badgeS = 80, badgeY = cy + 16
    ctx.save()
    // 金色光晕底：真机 shadowBlur 会全屏染色，弃用 shadow 改画半透明金圆底
    ui.fillRR(ctx, BW / 2 - badgeS / 2 - 12, badgeY - 12, badgeS + 24, badgeS + 24, badgeS / 2 + 12, 'rgba(255,201,60,0.35)')
    if (!drawSticker(ctx, 'lv7', BW / 2 - badgeS / 2, badgeY, badgeS, badgeS)) {
      ui.fillRR(ctx, BW / 2 - 40, badgeY, 80, 80, 40, WARM.gold)
      ui.text(ctx, '★', BW / 2, badgeY + 52, { size: 48, weight: 'bold', color: WARM.brownDeep, align: 'center', baseline: 'middle' })
    }
    ctx.restore()

    // 主标题「出师啦！」——白字棕描边（紧凑：徽章下 24px）
    fatTitle(ctx, '出师啦！', BW / 2, badgeY + badgeS + 24, 30)
    // 称号行（含「肠神」，金色突出）——整行单行，不换行（紧凑：主标题下 32px）
    fatTitle(ctx, GRAD_TITLE, BW / 2, badgeY + badgeS + 56, 19, '#ffcf5a')

    // 「开始吧」胖按钮（暖橙 + 深底边）——紧贴称号下方，不再沉底留白
    const b = this.L.gradBtn
    fatBtn(ctx, b.x, b.y, b.w, b.h, '#ff8a3d', '#d96f22', '开始吧', 19)
    ctx.restore()
  },

  // 满盘复活十字选择提示：棋盘中央醒目条 + 半透明压暗，强化「点一格清整行整列」的指引
  renderCrossPickTip(ctx) {
    const L = this.L
    ctx.save()
    ctx.fillStyle = 'rgba(20,12,8,0.42)'
    ctx.fillRect(L.board.x, L.board.y, L.board.w, L.board.h)
    const bw = Math.min(320, L.board.w - 24)
    const bx = L.board.x + (L.board.w - bw) / 2
    const by = L.board.y + L.board.h / 2 - 46
    ui.fillRR(ctx, bx, by, bw, 92, 16, WARM.cream)
    ui.strokeRR(ctx, bx, by, bw, 92, 16, '#e0452f', 3)
    fatTitle(ctx, '复活 · 十字清除', L.board.x + L.board.w / 2, by + 26, 18, '#c0392b')
    ui.text(ctx, '点选任意一格', L.board.x + L.board.w / 2, by + 52, {
      size: 14, weight: 'bold', color: WARM.brown, align: 'center', baseline: 'middle'
    })
    ui.text(ctx, '清除它所在的行与列，腾出位置继续', L.board.x + L.board.w / 2, by + 72, {
      size: 11, color: '#a5673f', align: 'center', baseline: 'middle'
    })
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
    const sk = String(this.adSim.skill || '')
    const adLv = parseInt(sk.slice(4), 10)
    const rewardTip = sk === 'coin' ? '看完即可领 ' + COIN_AD_REWARD + ' 金币'
      : sk.indexOf('drop') === 0 && logic.LEVELS[adLv]
        ? '看完即可得 ' + AD_DROP_GAIN + ' 个' + logic.LEVELS[adLv].name
        : '看完即可获得 1 次机会'
    ui.text(ctx, rewardTip, BW / 2, by + 82, { size: 13, color: '#8a5a2b', align: 'center', baseline: 'middle' })
    ctx.restore()
  },

  // ---------- 输入 ----------
  down(x, y) {
    // 触摸下沉只做记录（点击在 up 判定，避免滑动误触）
    this.press = { x: x, y: y }
    // 购买面板滑块：按下即开始跟手，拖动过程实时更新数量
    if (this.buyPanel) {
      const lx = (x - this.ox) / this.s, ly = (y - this.oy) / this.s
      const s = this.L.buySlider
      this.buyDragging = (lx >= s.x - 12 && lx <= s.x + s.w + 12 && ly >= s.y - 18 && ly <= s.y + 18)
      if (this.buyDragging) this.setBuyQtyFromSlider(lx)
    }
  },

  move(x, y) {
    if (this.buyDragging && this.buyPanel) {
      this.setBuyQtyFromSlider((x - this.ox) / this.s)
    }
  },

  up(x, y) {
    const lx = (x - this.ox) / this.s
    const ly = (y - this.oy) / this.s

    // 0) 关卡开场目标登场动画：期间一切触摸吞掉，防止动画未播完就误投放
    if (this.intro) return

    // 1) 广告遮罩：全部吞掉
    if (this.adSim) return

    // 2) 弹窗：优先于购买面板（面板内点「看广告 +6」会开确认窗，必须能点到）
    if (this.modal) { this.handleModalTouch(lx, ly); return }

    // 3) 购买面板：独占触摸，拖动结束只收尾不重复处理
    if (this.buyPanel) {
      if (this.buyDragging) { this.buyDragging = false; return }
      this.handleBuyPanelTouch(lx, ly, false)
      return
    }

    // 3a) 满盘复活：十字选择态独占触摸，点棋盘任意格以其为中心清除整行整列
    if (this.crossPick) {
      for (let r = 0; r < this.grid.length; r++) {
        for (let c = 0; c < this.grid.length; c++) {
          if (ui.hit(this.L.cells[r][c], lx, ly)) { this.doCrossRevive(r, c); return }
        }
      }
      return
    }

    // 3) 毕业祝贺卡：只响应「开始吧」，其余触摸一律吞掉，防止误投放/误触功能键
    if (this.lesson && ui.hit(this.L.home, lx, ly)) { SM.G.go('menu'); return }
    if (this.lesson) {
      if (this.anim || this.lesson === 2) return
      const row = this.lesson === 1 ? 1 : 3
      if (!ui.hit(this.L.cells[row][2], lx, ly)) { SM.G.showText('点亮起的空格'); return }
      this.lesson = row === 1 ? 2 : 0
      this.doDrop(row, 2)
      return
    }
    if (this.graduate) {
      if (ui.hit(this.L.gradBtn, lx, ly)) {
        this.graduate = false
        try { wx.setStorageSync(GUIDE_KEY, true) } catch (e) { /* 忽略 */ }
        SM.G.showText('出师啦！你的夜市摊开张了')
        this.beginIntro() // 引导结束 → 第一关正式开场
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
          this.grid = logic.createGrid(this.cfg.side)
          this.hint = null
          this.anim = null
          this.animSteps = []
          this.effects = []
          this.floats = []
        }
        try { wx.setStorageSync(GUIDE_KEY, true) } catch (e) { /* 忽略 */ }
        return
      }
      // 第3步演示：允许亲手点一次演示里的「免抢」按钮 → 立刻切到化解成功阶段。
      // 纯表现层：不扣真实 skipLeft、不改顾客状态，只是让新手记住这个救命按钮长在哪。
      if (this.guideIdx === 2 && this.guideDemo && ui.hit(this.L.skipBtn, lx, ly)) {
        this.guideDemo.t = GUIDE_DEMO_WARN_END
        this.guideDemo.phase = 'save'
        this.guideDemo.triedSkip = true
        SM.G.showText('拦住了，这根留下')
        audio.play('perfect')
        return
      }
      if (this.guideIdx === 1) {
        // 实操关：点任意处不推进；只接受棋盘投放（正确性拦截在 doDrop）
        if (!this.practice) this.startPractice()
        if (this.anim || this.shuffleT > 0 || this.stealAnim) return // 沿用现有动画输入锁
        for (let r = 0; r < this.grid.length; r++) {
          for (let c = 0; c < this.grid.length; c++) {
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

    // 4) 合成/打乱/抢货动画期间：落子即时生效（grid 已是最终态，动画只是回放）——
    //    棋盘投放点击直接走 doDrop，不再入队、不再等动画结束，手速快也零延迟、不吞点击。
    //    功能键/按钮/弹窗仍照旧吞掉（避免动画期误触），只有棋盘格点击放行。
    if (this.anim || this.effects && this.effects.length || this.shuffleT > 0 || this.stealAnim) {
      const cell = this.cellAt(lx, ly)
      if (cell && !this.swapMode) { this.doDrop(cell.row, cell.col); return }
      return
    }

    // 5) 暂停按钮（时间条右侧）
    if (ui.hit(this.L.pauseBtn, lx, ly)) { this.openPauseModal(); return }
    // 5b) 金币旁「+」：看广告领 50 金币（每局最多 2 次）
    if (ui.hit(this.L.coinAddR, lx, ly)) { this.openCoinAdModal(); return }
    // 5c) 常驻「买肠」按钮：点开直接进批量购买面板（选择最需要补货的可购买等级）
    if (ui.hit(this.L.buyHudBtn, lx, ly)) {
      const lv = this.buyHudLevel()
      if (lv && this.canBuy(lv)) this.openBuyModal(lv)
      else SM.G.showText('本关不提供买肠')
      return
    }
    // 6) 返回 / 首页 / 帮助（help 供玩家事后重放引导）
    if (ui.hit(this.L.back, lx, ly)) { this.askBack(); return }
    if (ui.hit(this.L.bgm, lx, ly)) { audio.toggleBgmMute(); audio.play('flip'); return }
    if (ui.hit(this.L.home, lx, ly)) { SM.G.go('menu'); return }
    if (ui.hit(this.L.help, lx, ly)) { this.guideIdx = 0; return }

    // 7) 投放栏：先判 L2/L3 红色「+」购买角标，再判整格选中投放（第一关只有 3 张且无购买）
    for (let i = 0; i < this.cfg.slotCount; i++) {
      const slot = this.L.slots[i]
      const lv = i + 1
      if (slot.buyR && ui.hit(slot.buyR, lx, ly)) { this.openBuyModal(lv); return }
    }
    for (let i = 0; i < this.cfg.slotCount; i++) {
      if (ui.hit(this.L.slots[i], lx, ly)) {
        const lv = i + 1
        if (lv === this.cfg.goalLevel && !this.canDrop(lv)) {
          SM.G.showText(logic.LEVELS[lv].name + '只能靠合成获得，不能直接投放')
        } else if (!this.canDrop(lv)) {
          SM.G.showText(logic.LEVELS[lv].name + '本局次数已用完' + (this.cfg.buyEnabled ? '，点右上角＋可购买' : ''))
        } else {
          this.selLevel = lv
          audio.play('flip')
        }
        return
      }
    }
    // 8) 免抢按钮（顾客栏右端，仅 marked 态；次数用尽走广告补次）
    if (this.customer && this.customer.state === 'marked' && ui.hit(this.L.skipBtn, lx, ly)) {
      this.doSkill('skip'); return
    }
    // 9) 功能按钮（与渲染顺序一致：提示 / 打乱 / 撤回 / 交换）
    for (let i = 0; i < 4; i++) {
      if (ui.hit(this.L.funcs[i], lx, ly)) { this.doSkill(SKILL_ORDER[i]); return }
    }
    // 10) 棋盘：交换选择态优先，点两粒肠互换；否则正常投放
    for (let r = 0; r < this.grid.length; r++) {
      for (let c = 0; c < this.grid.length; c++) {
        if (ui.hit(this.L.cells[r][c], lx, ly)) {
          if (this.swapMode) this.pickSwapCell(r, c)
          else this.doDrop(r, c)
          return
        }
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

scene.watchGalleryAd = function (done, fail) {
  if (!hasRealAd()) return fail()
  requestAdReward(done, fail)
}
SM.register('merge', scene)
module.exports = scene
