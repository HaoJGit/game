'use strict'
// 烤肠主玩法场景（新玩法）：
// 时机条：黄色/绿色区随机出现在条上，一条竖线从左扫到右，扫进黄区时点「卖出」
// → 香肠弹起进入子弹时间（划过随机撒调料）；黄/绿区统一给 2.5 秒，正中绿心额外 ×1.6 收益
// 「爆辣挑战」开关：开启后来 辣/特辣/爆辣 三挡挑战单，子弹时间里滑动一次撒一层辣椒，撒盖过顾客能力就赢奖金

const SM = require('../scene.js')
const store = require('../store.js')
const ui = require('../ui.js')
const audio = require('../audio.js')
const bg = require('../bg.js')

const NIGHT_LEN = 45   // 一晚 45 秒（时间流速双倍，短平快）；客流同步加密保收入
// 烤糊宽限 / 时机黄区宽度：随摊位升级变化（store）
function burnT() { return store.burnGrace() }
function zoneW() { return store.zoneWidth() }

// 奇葩肠：商店购买解锁（store.SPECIALS），效果只在撒料子弹时间出现，烤具上不显示
const SPECIALS = store.SPECIALS

// 爆辣挑战三挡位：起步层数递增（辣20 / 特辣30 / 爆辣40），撒够起步层数辣翻他，超过越多赚越多
// time=撒辣子弹时间（辣5s / 特辣7s / 爆辣10s）；base=起步层数；prize=基础奖金（也是输掉时的赌注）
const SPICE_TIERS = [
  { name: '辣', base: 20, prize: 15, betMult: 1, flow: 1.2, color: '#ff9a3c', time: 5 },
  { name: '特辣', base: 30, prize: 40, betMult: 2, flow: 1.5, color: '#ff5a3c', time: 7 },
  { name: '爆辣', base: 40, prize: 120, betMult: 3, flow: 1.9, color: '#d21f10', time: 10 }
]

// 撒料时顾客的抽象猎奇骚话
const CUT_TAUNTS = [
  '孜然撒出了抽象的弧线',
  '这辣椒面是用梦想磨的吧',
  '味精不要钱吗你抖了三下',
  '沙拉酱被你挤成了毕加索',
  '撒料的手法像在跳大神',
  '番茄酱在肠上画了心电图',
  '这芥末量是想谋杀我吗',
  '你撒个盐像在下暴风雪',
  '老板你的调料瓶是不是漏了',
  '糖放这么多，甜品摊吧',
  '胡椒粉形成了小型蘑菇云',
  '我的肠快被你埋了',
  '一勺下去，调料自由了',
  '这是撒料还是给肠化妆',
  '味精的用量看得我肉疼',
  '你上辈子是调料厂的吧'
]

// 撒料时随机出现的调料：只从已购买的调料里随机
function ownedSprinkles() {
  return store.SEASONINGS
    .filter(s => store.state.seasonings.indexOf(s.id) >= 0)
    .map(s => ({ name: s.name || s.id, color: s.color, kind: s.kind || 'powder' }))
}

// 撒辣椒时的骚话
const SPICE_TAUNTS = [
  '太辣了！给我留条命',
  '多加辣！往死里放',
  '再来亿点点，别停',
  '我命由辣不由天',
  '不够辣，老板手别抖',
  '让辣椒再飞一会儿',
  '这才叫灵魂注入',
  '辣王不需要水',
  '喷火模式预热中',
  '辣度不要停！',
  '辣是对我胃口的侮辱',
  '加辣加到天荒地老'
]

// 挑战成功（顾客扛住，你赔钱）反应
const CHALLENGE_WIN_REACTIONS = [
  '脸涨得通红，汗如雨下，但拇指举得笔直',
  '嘶哈嘶哈……眼睛都亮了：老板，再来一根！',
  '吃完还咂嘴：就这？'
]
// 挑战失败（顾客辣翻，正常收钱）反应
const CHALLENGE_LOSE_REACTIONS = [
  '当场表演喷火',
  '满地找水，把隔壁摊的茶都喝了',
  '眼泪鼻涕齐飞，还在嘴硬：不辣！'
]

// 重生小剧场：卖出/撒料时随机飘出的背景故事（12% 概率）
const STORY_LINES = [
  '这根肠 3 块钱——前世的你瞧不上，现在它是你全部的本钱',
  '铁板不会问你有没有创业经验',
  '1 万负债 = 三千多根肠。今天又啃下来一小口',
  '不追风口的日子里，连辣椒都是香的',
  '催收电话终于停了——因为你把手机关了（认真脸）',
  '今天的目标：把昨天的自己烤熟',
  '前世你在写 BP、在敬酒；这一世，铁板只认火候',
  '风口没追上，铁板追上了',
  '舅公说得对：夜市不骗肯站住的人',
  '再卖三千多根，1 万就清了。加油，老板'
]

// 新手引导步骤：target=要高亮的区域，wait=通过条件（next=点任意处继续 / zone=真踩区 / cuts=子弹时间结束自动过）
const TUT_STEPS = [
  { text: '欢迎回到 2010！前世你为了翻本借了网贷 1 万，赔了个精光。这一世，一根一根肠，把欠下的还回去。先学会摆摊！', wait: 'next' },
  { text: '客人在最上面排队，头像下面的血条是耐心，掉光就走人。把肠卖给他们才能挣钱！', target: 'queue', wait: 'next' },
  { text: '白色竖线来回扫：等它滑进黄色区，按左下角的「撒 料」键。踩空不扣钱、白线会重扫，放心练。踩中绿区更值钱——正中间那点还有额外加成！', target: 'sell', wait: 'zone' },
  { text: '撒料时间（练习，不限时）！手指在烤肠上来回划，每划一次多加一点钱；用过的调料种类越多，每划一下加得越多。撒够了点「下一步」交给客人。', target: 'sausage', wait: 'cuts' },
  { text: '卖肠挣的是血汗钱。回首页看「前世债务」卡还债——每还清一期解锁一段剧情。急用快钱也能还，但会欠下心魔，结局也会变。', wait: 'next' },
  { text: '学会啦！今晚客人就交给你了。记住：站住，还是走捷径——你自己选。', wait: 'next' }
]
const MISS_TIPS = ['时机不对！看准竖线', '手快了……', '手慢了！竖线溜走了']

// 暂停故事池：烤肠与暗盘的拉扯、老刘的勾诱（每次暂停随机一条）
const PAUSE_STORIES = [
  ['老刘晃着过来递了根烟：', '"兄弟，一晚上烤肠能挣几个钱？', '后屋暗盘一晚顶你半个月——', '明早这摊，你就可以不摆了。"'],
  ['烤架上的油花噼啪作响，', '手机里那条暗盘曲线', '还在一跳一跳地冲你招手。', '快钱最勾人，慢钱最养人。'],
  ['你盯着时机条出神，', '心里想的全是昨夜大豆的绿线。', '烤肠是烟火，行情是漩涡，', '两边都在喊你的名字。'],
  ['老刘压低声音：', '"今晚行情骚得很，收了摊来后屋，', '座给你留好了——', '别让一炉肠绑住了手脚。"'],
  ['油烟熏得你眯起眼，', '可你总觉得那串数字比烤肠还香。', '老刘笑了："想通了？', '随时来，暗盘不关门。"'],
  ['一炉肠，一条K线。', '一个挣的是辛苦钱，', '一个赌的是心跳。', '你搓了搓手，重新站回这夜里。']
]

// 顾客骚话池：每隔几秒随机一位在场顾客冒一句（头顶气泡）
const CHAT_LINES = [
  '老板，多撒点辣椒！', '这肠烤得真香~', '快点啊我赶时间！',
  '闻着味儿就来了', '老板手速可以啊', '上次那根糊了，这次注意点',
  '这摊比暗盘靠谱多了', '老刘说你们家肠有内幕？', '再来一根我刚发工资',
  '夜市就属你家最香'
]

// 砍价博弈剧情池（25% 概率触发）：'剧情|原价成交|让1元好评|不卖了'，50 条不重样
const HAGGLES = [
  '打工人盯着价签：3 块？能不能算我夜班辛苦费打个折|行吧行吧，谁让这肠是真的香|太讲义气了！明天带同事全来|不卖拉倒，我吃泡面去',
  '大学生翻遍全身口袋：穷学生兜里就三块五…|行吧，就当你请我|哥哥人真好！我要发朋友圈夸你|哼，隔壁摊都比你会做生意',
  '代驾小哥：兄弟，代驾一晚才挣多少，行个方便呗|好嘞！开车的就吃你家的|义气！以后我带整个代驾群来|行行行，我饿着肚子开车去',
  '广场舞阿姨：隔壁摊 2 块 5 你卖 3？|你这话我爱听，钱立马给你|哎呦老板真会做人|不卖就不卖，我去广场说你坏话',
  '深夜醉汉：老…老板，给兄弟抹个零头呗|抹不抹都香！干了！|好兄弟！你是我亲哥|不卖我就坐地上哭了啊',
  '程序员：从供需关系看，这定价不合理|好吧，数据不会骗人|你值得一个五星好评 commit|那我只能写篇帖子喷你了',
  '探店网红：打个折，我给你带十波流量|不用折！这价值！开拍！|老板你会火的，先谢谢你了|行，那我去拍对面那家了',
  '嘴馋小孩：叔叔，我攒了好久的零花钱…|不砍价！卖你！|叔叔最好了！|小孩子不许讲价，回家',
  '前世的自己：这钱…挣得踏实吗|踏实。每一块都是铁板上挣的|你知道吗，我上辈子就想摆这摊|…行，是我输了',
  '夜市霸主：这条街的规矩，见我得让利|规矩是死的，肠是香的|有魄力！摊子我罩了|…有点意思，你等着',
  '这肠能刷脸支付吗…那能不能抹个零|刷不了脸，现金全款！|爽快！下次还来|不刷脸是吧，那我走了',
  '老板，一毛钱抹掉也是情分|一毛也是情，收你整数！|大度！给你竖大拇指|行，一毛钱难倒英雄汉',
  '我跟你讲，别家都送饮料的|我不送饮料，但肠最好吃|嗯…那加根肠算送的呗|那你去找送饮料的吧',
  '学生党没钱，半价考虑一下？|半价没有，加量有！|加量！老板懂我|那学生党去啃馒头了',
  '这都能涨价？外面肉都贵成啥样了|淀粉肠没涨，良心没涨|良心老板，值得宣传|行吧，我胃可等不了',
  '买二送一吗？不送我不买|不买也送你个好心情|哈哈行，再来一根|好，那少卖你一根',
  '老板你这秤准不准啊|秤不准，味道准！|哈哈哈成交成交|不信拉倒！',
  '能不能分期付款买根肠|分期那得卖你一百根|哈哈不行就全款吧|分期都出来了，醉了',
  '快迟到了，快点给我便宜点|着急可以，价格不行|行行行，给你钱|那你慢点找钱吧',
  '这颜色的肠新鲜吗|新鲜！刚烤的最佳赏味期|听着靠谱，买了|那我看看别家',
  '我昨天吃你家的，今天还想吃，给个老客价|老客价：吃得更香|记住我了！常客无疑|伤心了，老客都不认',
  '拿三根，批发价算呗|三根也叫批发？卖你！|成交！爽快人|三根都舍不得，抠',
  '老板娘知道你私降房价吗|她就怕我卖贵没人来|老板娘肯定贤惠|那我去告状咯',
  '看在我帮你吆喝这么久的份上|行！吆喝费给你抵了|那我嗓门再大点！|那我白吆喝了啊',
  '这肠要是不好吃能退吗|不好吃你当面骂我|这态度，必须买|不敢买，万一真难吃',
  '零钱不够了，差你五毛|五毛记账上，下回补|记账！诚信摊主|五毛都不让，黑心',
  '老板，摸一下能便宜吗|摸了更馋，全款！|哈哈你这人真逗|不摸了不摸了，买还不行吗',
  '夜市都收摊价了你这还原价|我这叫坚守品质价|品质哥，respect|那我找收摊价的去',
  '以后天天来，给个会员价呗|会员价：天天香|办卡！冲这个服务|会员都办不了，差评',
  '我这人砍价从来没输过|那今天输给一根肠吧|输得心服口服|第一次砍价失败，气',
  '辣椒别放太多…那便宜点吧|不辣的价，辣的量|成交！你人还怪好的|不辣还贵，不值',
  '这签子是竹子的吧，环保，打折|环保不打折，好吃不打折|哈哈你这逻辑我服|那我给环保组织写信',
  '师傅，你这手艺跟谁学的，给个徒弟价|自学成才，天才价|哈哈天才说得对|天才也得吃饭啊',
  '来根肠，钱先赊着，明天还|赊账明天不还，夜市见|肯定还！你看我像赖账的吗|不赊也行，我蹭闻两口',
  '这根烤得有点糊边了啊|糊边是风味，焦香！|内行！买定了|糊了还想卖原价？',
  '老板你看我像不像好人，像的话便宜点|看你像饿人，快吃|哈哈被你看穿了|那我饿着走了',
  '一次买十根，能否给个友情价|十根？你是开分店的吧|对！给我们宿舍带的|宿舍等你，快卖我',
  '糖醋味的能做吗…不能的话便宜点|做不了，但甜味靠想象|想象力无价，买了|那我去有糖醋的摊',
  '我帮你打扫摊位，抵一块钱行不|扫地抵五毛，肠加量|成交成交|行吧，我还是扫码吧',
  '你这价签是不是印错了|没印错，是良心价|良心无价，那买贵点|良心这么贵，吃不起',
  '昨晚吃你家肠，梦见自己也摆摊了|好梦！梦见价也没打折|哈哈这老板有意思|做梦都砍价，服了',
  '帮我带一份，跑腿费抵折扣|跑腿费我收，折扣没有|倒贴还要花钱？哈哈买|那我自己去拿',
  '老板，今天这肠特别直，能便宜吗|直是品质，弯的是别人家|懂了，直肠无价|那弯的那家便宜还量大',
  '听说你是重生来的，创业不易，支持你！原价吧|谢谢支持，肠管够|这故事我今晚讲给别人听|那我不支持了',
  '钱在另一个裤兜，等我掏掏…有了！|掏出来的都是缘分|哈哈这理由充分，必须买|行，我再掏五分钟',
  '第一口免费尝尝？尝完我肯定买|尝一口，香到你全款|果然！原价拿走|尝都不让尝，小气',
  '加个微信吧，拉个粉丝群，以后优惠|优惠没有，群里有骚话|骚话群！加了加了|没优惠谁加啊',
  '三块一根，两块八行不行|两块九，不能再让|成！你是砍价鬼才|行吧，两毛钱我也认了',
  '这价格，加上味道，加上服务，值！不用砍|好嘞！懂行的客人|一口下去值回票价|早说嘛，害我排半天',
  '替我对象买的，他说不好吃就怪你|怪我可以，打折不行|那我拍照留证，哈哈|那我对象亲自来砍'
].map(s => { const p = s.split('|'); return { line: p[0], a: p[1], b: p[2], r: p[3] } })

// 备好的存货肠（其余7格的静态展示）
const STOCK_SG = { side: 0, a: 62, b: 62, cuts: 0, toppings: [], special: null }

// ===== 真实素材（烤板照片 + 淀粉肠照片） =====
const GRILL_SLOTS_X = [77, 162, 248, 336, 422, 508, 598, 682]
const GRILL_SLOT_HALF = 34
const GRILL_Y0 = 17   // grill.png 源裁剪（560x398 新图，按 768 宽旧图等比换算）
const GRILL_Y1 = 386
const SAUSAGE_CROP = { x: 135, y: 9, w: 48, h: 312 }  // sausage.png 源裁剪（320x320 新图，按 1536 旧图等比换算）
const SAUSAGE_ASPECT = SAUSAGE_CROP.w / SAUSAGE_CROP.h // ≈0.153

const assets = { grill: null, tinted: [] }

function tintOf(d) {
  if (d <= 25) return ['#ffd9d0', 0.08]
  if (d <= 60) { const t = (d - 25) / 35; return ['#ffb057', 0.10 + t * 0.25] }
  if (d <= 100) { const t = (d - 60) / 40; return ['#c25f14', 0.35 + t * 0.30] }
  const t = Math.min(1, (d - 100) / 25)
  return ['#231006', 0.60 + t * 0.35]
}

function loadAssets() {
  try {
    const gi = wx.createImage()
    gi.onload = function () { assets.grill = gi }
    gi.src = 'img/grill.png'
    const si = wx.createImage()
    si.onload = function () { prepareSausage(si) }
    si.src = 'img/sausage.png'
  } catch (e) {
    console.warn('素材加载失败，回退手绘', e)
  }
}

function prepareSausage(img) {
  try {
    const iw = img.width || img.naturalWidth
    const ih = img.height || img.naturalHeight
    const base = wx.createCanvas()
    base.width = iw
    base.height = ih
    const g = base.getContext('2d')
    g.drawImage(img, 0, 0, iw, ih)
    const im = g.getImageData(0, 0, iw, ih)
    const data = im.data
    for (let i = 0; i < data.length; i += 4) {
      if (data[i] > 234 && data[i + 1] > 234 && data[i + 2] > 234) data[i + 3] = 0
    }
    g.putImageData(im, 0, 0)
    const WV = 84
    const HV = Math.round(WV / SAUSAGE_ASPECT)
    for (let k = 0; k <= 20; k++) {
      const c = wx.createCanvas()
      c.width = WV
      c.height = HV
      const cg = c.getContext('2d')
      cg.drawImage(base, SAUSAGE_CROP.x, SAUSAGE_CROP.y, SAUSAGE_CROP.w, SAUSAGE_CROP.h, 0, 0, WV, HV)
      const tn = tintOf(k * 6.5)
      cg.globalCompositeOperation = 'source-atop'
      cg.globalAlpha = tn[1]
      cg.fillStyle = tn[0]
      cg.fillRect(0, 0, WV, HV)
      assets.tinted.push(c)
    }
  } catch (e) {
    console.warn('香肠素材处理失败，回退手绘', e)
    assets.tinted = []
  }
}

loadAssets()

function underColor(d) {
  if (d > 100) return '#ff3b1f'
  if (d > 60) return ui.PAL.amber
  return ui.PAL.green
}

function patienceColor(ratio) {
  if (ratio > 0.6) return ui.PAL.green
  if (ratio > 0.3) return ui.PAL.amber
  return '#ff5a3c'
}

function vibrate(type) {
  try { wx.vibrateShort({ type: type || 'light' }) } catch (e) { /* 忽略 */ }
}

function colorOf(d) {
  const stops = [
    [0, [233, 163, 163]],
    [30, [232, 165, 139]],
    [60, [232, 148, 74]],
    [90, [201, 111, 58]],
    [105, [122, 68, 35]],
    [130, [61, 36, 21]]
  ]
  let lo = stops[0], hi = stops[stops.length - 1]
  for (let i = 0; i < stops.length - 1; i++) {
    if (d >= stops[i][0] && d <= stops[i + 1][0]) { lo = stops[i]; hi = stops[i + 1]; break }
  }
  const t = hi[0] === lo[0] ? 0 : (d - lo[0]) / (hi[0] - lo[0])
  const c = lo[1].map((v, i) => Math.round(v + (hi[1][i] - v) * Math.max(0, Math.min(1, t))))
  return 'rgb(' + c[0] + ',' + c[1] + ',' + c[2] + ')'
}

function fmt(n) {
  return (Math.round(n * 10) / 10).toString()
}

function lighten(hex, amt) {
  const c = hex.replace('#', '')
  const num = parseInt(c.length === 3 ? c.split('').map(x => x + x).join('') : c, 16)
  let r = (num >> 16) & 255
  let g = (num >> 8) & 255
  let b = num & 255
  r = Math.min(255, Math.round(r + 255 * amt))
  g = Math.min(255, Math.round(g + 255 * amt))
  b = Math.min(255, Math.round(b + 255 * amt))
  return 'rgb(' + r + ',' + g + ',' + b + ')'
}

// 线段与矩形相交（切割判定）
function inRect(x, y, r) {
  return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h
}
function segSeg(x1, y1, x2, y2, x3, y3, x4, y4) {
  const d = (x2 - x1) * (y4 - y3) - (y2 - y1) * (x4 - x3)
  if (Math.abs(d) < 1e-9) return false
  const t = ((x3 - x1) * (y4 - y3) - (y3 - y1) * (x4 - x3)) / d
  const u = ((x3 - x1) * (y2 - y1) - (y3 - y1) * (x2 - x1)) / d
  return t >= 0 && t <= 1 && u >= 0 && u <= 1
}
function segHitsRect(x1, y1, x2, y2, r) {
  if (inRect(x1, y1, r) || inRect(x2, y2, r)) return true
  const x3 = r.x, y3 = r.y, x4 = r.x + r.w, y4 = r.y + r.h
  return segSeg(x1, y1, x2, y2, x3, y3, x4, y3) ||
    segSeg(x1, y1, x2, y2, x4, y3, x4, y4) ||
    segSeg(x1, y1, x2, y2, x4, y4, x3, y4) ||
    segSeg(x1, y1, x2, y2, x3, y4, x3, y3)
}

const scene = {
  // 烤制状态（单根）
  sg: null,
  cookT: 0,
  replantT: 0,
  // 时机条（黄区随机固定 + 竖线扫动）
  zoneX: 0.4,
  lineX: 0,
  blockPer: 1.2,
  greenOff: 0.4,  // 模式
  mode: 'grill', // grill | bullet
  paused: false, // 整夜暂停：时间/烤制/顾客/弹窗倒计时全部冻结
  pauseModal: null, // 暂停故事弹窗 {m, L, onButton}
  sausGuide: null,  // 补货按钮首次指引 {idx}
  bullet: null,  // {type,cuts,layers,timeLeft,totalTime,clock,scale,c,green,lastAct,lastX,lastY,frozenD}
  particles: [],
  resultBanner: null,
  topBanner: null,   // 顶部横幅：出现随机XX肠
  // 经营
  customers: [],
  notices: [],
  bubbles: [],
  event: null,
  weather: '晴',
  weatherMult: 1,
  night: { revenue: 0, cost: 0, fines: 0, served: 0, perfect: 0, bad: 0, bets: 0 },
  elapsed: 0,
  spawnTimer: 3,
  copDone: false,
  copCount: 0,  // 本晚城管已来次数（最多3次）
  copCd: 0,     // 城管冷却（秒）：一次结束后要等一会才再来
  viralDone: false,
  bubbleT: 0,
  uid: 1,
  flowBoost: 1,
  spiceOn: false, // 爆辣挑战开关
  haggleChance: 0.25, // 砍价博弈触发概率（冒烟测试置 0）
  activeSlot: 4,  // 操作格（每次上炉在8格里随机）
  greenStreak: 0, // 连续绿区次数（满10触发狂暴）
  taunt: null,    // 子弹时间骚话气泡 {text, life}
  critFx: null,   // 绿心暴击动画 {life}
  batchDone: 0,   // 本批已消耗的根数（一批8根）
  batchOrder: [], // 本批8根的槽位顺序（洗牌）
  weatherShifted: false,
  surgeDone: false,
  faultT: 0,
  faultDone: false,
  tut: { on: false, step: 0 },  // 新手引导
  goal: null,                   // 今晚小目标
  L: null,
  press: null,
  modal: null,
  buyModal: null, // 补货弹窗 {n, maxN, cost, L}

  enter() {
    audio.setBgmScene('grill') // 烤肠营业界面切烤肠 BGM
    store.loadSave()
    store.checkUnlocks()
    this.customers = []
    this.notices = []
    this.bubbles = []
    this.particles = []
    this.event = null
    this.resultBanner = null
    this.topBanner = null
    this.elapsed = 0
    this.spawnTimer = 3
    this.copDone = false
    this.copCount = 0
    this.copCd = 0
    this.viralDone = false
    this.bubbleT = 0
    this.modal = null
    this.buyModal = null
    this.press = null
    this.uid = 1
    this.mode = 'grill'
    this.paused = false
    this.pauseModal = null
    this.sausGuide = null
    this.chatT = 4
    this.bullet = null
    this.weatherShifted = false
    this.surgeDone = false
    this.faultT = 0
    this.faultDone = false
    this.replantT = 0
    // 暗盘行情 → 今晚联动效应（淀粉成本/辣椒加成/客流/城管/小费）
    const mfx = store.state.market && store.state.market.effects
    this.mfx = mfx || { costMult: 1, chiliBonus: 0, spicePrizeMult: 1, flowMult: 1, tipHalf: false, copMult: 1, notes: [] }
    this.flowBoost = (store.state.nextNight.flow || 1) * (this.mfx.flowMult || 1)
    for (const note of this.mfx.notes || []) this.notice(note, 'info')
    // 还款日前夜提醒：今晚多赚点，明晨要还钱
    const dst = store.debtStatus()
    if (dst.total > 0 && dst.daysLeft === 1) {
      this.notice('明早要还第 ' + (store.state.debt.tier + 1) + ' 期 ¥' + dst.dueAmt + '，今晚多赚点！', 'warn')
    }
    store.state.nextNight.flow = 1
    this.spiceOn = false
    this.haggleChance = 0.25
    this.greenStreak = 0
    this.exSeenTonight = false // 「他」每晚最多现身一次
    this.taunt = null
    this.critFx = null
    this.tut = { on: false, step: 0 }
    this.night = { revenue: 0, cost: 0, fines: 0, served: 0, perfect: 0, bad: 0, bets: 0 }
    const r = Math.random()
    if (r < 0.55) { this.weather = '晴'; this.weatherMult = 1 }
    else if (r < 0.85) { this.weather = '周末'; this.weatherMult = 1.45 }
    else { this.weather = '小雨'; this.weatherMult = 0.65 }
    this.goal = store.nightGoal(store.state.day)
    this.notice('今夜天气：' + this.weather + ' · 目标：' + this.goal.text, 'good')
    this.startGrill()
    // 顾客一开场就到，避免点空
    this.spawnCustomer()
    // 首次进入：新手引导（时间暂停，真实操作教学）
    if (!store.state.tutorialDone) this.startTutorial()
  },

  leave() {
    audio.sizzleOff() // 离开营业页必须停掉滋滋声
  },

  // ================= 新手引导（时间暂停，真实操作教学） =================
  startTutorial() {
    this.tut = { on: true, step: 0 }
    this.haggleChance = 0 // 教学期间不触发砍价弹窗
    this.notice('老板娘：跟我学摆摊！', 'good')
  },

  // 教学期间的主循环：只跑时机条扫描 + 子弹时间 + 特效衰减，不推时间/不刷客/不来事件
  tutUpdate(dt) {
    // 时机条继续扫（练习手感）
    if (this.batchActive()) {
      const rate = dt / this.blockPer
      this.lineX += rate
      if (this.lineX > 1) {
        this.lineX = 0
        this.blockPer = 1.5 + Math.random() * 0.5
        this.zoneX = 0.25 + Math.random() * Math.max(0.01, 1 - zoneW() - 0.25)
        this.greenOff = 0.5
      }
    }
    // 子弹时间照常
    if (this.mode === 'bullet') this.updateBullet(dt)
    // 飘字 / 横幅 / 暴击动画 / 粒子衰减
    for (let i = this.notices.length - 1; i >= 0; i--) {
      this.notices[i].life -= dt
      if (this.notices[i].life <= 0) this.notices.splice(i, 1)
    }
    if (this.resultBanner) {
      this.resultBanner.life -= dt
      if (this.resultBanner.life <= 0) this.resultBanner = null
    }
    if (this.critFx) {
      this.critFx.life -= dt
      if (this.critFx.life <= 0) this.critFx = null
    }
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i]
      p.life -= dt
      p.x += p.vx * dt
      p.y += p.vy * dt
      if (p.kind !== 'text') p.vy += 320 * dt
      if (p.life <= 0) this.particles.splice(i, 1)
    }
  },

  tutNext() {
    if (this.tut.step >= TUT_STEPS.length - 1) { this.tutFinish(); return }
    this.tut.step++
    audio.play('flip')
    vibrate('light')
  },

  tutFinish() {
    this.tut.on = false
    store.state.tutorialDone = true
    store.save()
    this.notice('路灯亮了，正式开张！', 'good')
  },

  tutStep() {
    return TUT_STEPS[this.tut.step] || TUT_STEPS[0]
  },

  // 引导遮罩：暗幕 + 目标高亮圈 + 指向箭头 + 文字气泡 + 跳过按钮
  drawTut(ctx, w, h, L) {
    const G = SM.G
    const st = this.tutStep()
    ctx.save()
    ctx.fillStyle = 'rgba(5,4,10,0.1)'
    ctx.fillRect(0, 0, w, h)

    // 目标高亮圈
    let tr = null
    if (st.target === 'queue') tr = { x: 10, y: 62, w: w - 20, h: 124 }
    else if (st.target === 'top') tr = { x: 10, y: 12, w: w - 20, h: 52 }
    else if (st.target === 'sell' && L && L.sell) {
      // 黄框把「时机条 + 撒料键」整组框住：看的和按的是一套动作
      const b2 = L.bar, s2 = L.sell
      tr = b2 && b2.y < s2.y ? { x: 10, y: b2.y - 6, w: w - 20, h: s2.y + s2.h - b2.y + 12 } : s2
    }
    else if (st.target === 'sausage') {
      const r = this.bulletRect(w, h)
      tr = { x: r.x - 14, y: r.y - 14, w: r.w + 28, h: r.h + 28 }
    }
    if (tr) {
      const pulse = 3 + Math.sin(G.time * 6) * 2
      ctx.shadowColor = 'rgba(255,201,60,0.9)'
      ctx.shadowBlur = 16
      ui.strokeRR(ctx, tr.x - pulse, tr.y - pulse, tr.w + pulse * 2, tr.h + pulse * 2, 16, '#ffd97a', 3)
      ctx.shadowBlur = 0
    }

    // 气泡
    const pad = 14
    const bw = w - pad * 2
    const tutCuts = st.wait === 'cuts' // 教学撒料步：气泡贴底压缩，上方留给烤肠和计数字
    const tSize2 = tutCuts ? 13 : 14
    const lineH = tutCuts ? 20 : 22
    const lines = ui.wrapLines(ctx, st.text, bw - 28, tSize2)
    const bh = tutCuts ? 18 + lines.length * lineH + 52 : 46 + lines.length * lineH + 26
    let by
    if (st.target === 'queue' && tr) by = Math.min(tr.y + tr.h + 28, h - 40 - bh) // 气泡贴在队列黄框正下方，箭头夹在中间
    else if (st.target === 'sell' && tr) by = Math.max(8, tr.y - 40 - bh) // 贴在时机条上方，不再悬浮挡烤肠
    else if (tutCuts) by = h - bh - 12 // 贴底
    else by = h * 0.40
    const bx = pad
    ui.fillRR(ctx, bx, by, bw, bh, 14, 'rgba(28,23,38,0.96)')
    ui.strokeRR(ctx, bx, by, bw, bh, 14, 'rgba(255,201,60,0.75)', 1.5)
    lines.forEach((ln, i) => {
      ui.text(ctx, ln, bx + 14, by + 14 + i * lineH, { size: tSize2, color: '#efe6f5' })
    })
    // 跳过按钮：撒料步固定到屏幕右上（避开气泡），其余步骤在气泡底行右侧
    const skipW = 86
    const skipR = tutCuts
      ? { x: w - pad - skipW - 8, y: 62, w: skipW, h: 26 }
      : { x: bx + bw - skipW - 12, y: by + bh - 30, w: skipW, h: 24 }
    if (L) L.tutSkip = skipR
    ui.button(ctx, skipR.x, skipR.y, skipR.w, skipR.h, '跳过引导', {
      bg: 'rgba(255,255,255,0.08)', border: 'rgba(255,255,255,0.25)', color: ui.PAL.dim, size: 12, weight: 'normal', radius: 12
    })
    if (tutCuts) {
      // 「下一步」按钮：气泡内底部居中，独占一行（点它交付结账、进下一步）
      const nb = { x: bx + bw / 2 - 75, y: by + bh - 44, w: 150, h: 34 }
      if (L) L.tutNextBtn = nb
      ui.button(ctx, nb.x, nb.y, nb.w, nb.h, '下一步 ▶', {
        bg: '#ffd97a', border: '#fff3cf', color: '#3a2c12', size: 15, weight: 'bold', radius: 14
      })
      // 步数（气泡上方小字，不挤气泡内部）
      ui.text(ctx, '引导 ' + (this.tut.step + 1) + '/' + TUT_STEPS.length, bx + 14, by - 12, {
        size: 11, color: '#c9b8d8', baseline: 'middle'
      })
    } else {
      // 步数 + 提示语（底行）
      const footY = by + bh - 18
      ui.text(ctx, '引导 ' + (this.tut.step + 1) + '/' + TUT_STEPS.length, bx + 14, footY, {
        size: 11, color: ui.PAL.dim, baseline: 'middle'
      })
      const hint = st.wait === 'next' ? '轻点任意处继续' : '等白线进黄区，按「撒料」！'
      ui.text(ctx, hint, bx + bw / 2 - 8, footY, {
        size: 12, weight: 'bold', color: ui.PAL.gold, align: 'center', baseline: 'middle'
      })
    }

    // 指向箭头（紧贴目标黄框：目标在气泡下方→箭头悬在框上方；反之在框下方）
    if (tr) {
      const below = tr.y + tr.h / 2 > by + bh
      const ay0 = below ? tr.y - 26 : tr.y + tr.h + 12
      const bob = Math.sin(G.time * 8) * 3
      const ay = ay0 + bob
      const cx = Math.max(30, Math.min(w - 30, tr.x + tr.w / 2))
      ctx.fillStyle = '#ffd97a'
      ctx.beginPath()
      if (below) {
        ctx.moveTo(cx - 10, ay)
        ctx.lineTo(cx + 10, ay)
        ctx.lineTo(cx, ay + 14)
      } else {
        ctx.moveTo(cx - 10, ay + 14)
        ctx.lineTo(cx + 10, ay + 14)
        ctx.lineTo(cx, ay)
      }
      ctx.closePath()
      ctx.fill()
    }
    ctx.restore()
  },

  // ================= 香肠库存上炉（库存由玩家购买，1元/根；最多8根一批） =================
  startGrill() {
    const cost = store.effectiveCost()
    this.batchDone = 0
    const stock = store.state.sausageStock || 0
    if (stock <= 0) {
      this.batchOrder = []
      this.sg = null
      this.replantT = 0
      // 没库存且也买不起一根 → 这一世又破产了，重启人生
      if (store.state.money < cost) {
        if (!this.modal) {
          this.modal = {
            m: {
              title: '这 一 世 又 破 产 了！',
              lines: ['香肠卖光了，兜里也空了…', '没关系，重生一次不容易——', '重启人生，从头再来！'],
              buttons: ['重启人生'],
              buttonColors: ['#c22b1d'],
              buttonSize: 15
            },
            onButton: () => {
              store.resetSave()
              SM.switch('menu')
            }
          }
          audio.play('fail')
          vibrate('heavy')
        }
        return
      }
      this.notice('香肠没库存了！点下方「补货」买肠', 'bad')
      return
    }
    // 从库存取最多8根上一批（买肠时已扣钱，这里只做成本流水统计）
    const n = Math.min(8, stock)
    store.state.sausageStock -= n
    this.night.cost += cost * n
    const order = [0, 1, 2, 3, 4, 5, 6, 7]
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1))
      const tmp = order[i]; order[i] = order[j]; order[j] = tmp
    }
    this.batchOrder = order.slice(0, n)
    this.activateSausage(true)
  },

  // 补货弹窗：加减数量买肠（显示成本价与仓库容量）
  openBuyModal() {
    const cost = store.effectiveCost()
    const room = store.stockCap() - (store.state.sausageStock || 0)
    const afford = Math.floor((store.state.money + 1e-9) / cost)
    const maxN = Math.min(room, afford)
    if (maxN < 1) {
      this.notice(room <= 0 ? '仓库满了！去商店升级「仓库扩容」' : '余额不够买肠了…', 'bad')
      return
    }
    this.buyModal = { n: Math.min(10, maxN), maxN, cost, L: null }
    audio.play('flip')
  },

  // 确认购买：扣款入库，空炉时自动上炉
  applyBuy() {
    const bm = this.buyModal
    if (!bm) return
    const got = store.buySausages(bm.n)
    if (got > 0) {
      this.night.cost += got * bm.cost
      audio.play('place')
      vibrate('light')
      this.notice('补货 +' + got + ' 根（库存 ' + store.state.sausageStock + '/' + store.stockCap() + '）', 'good')
      if (!this.sg && !this.replantT && !this.batchActive()) this.startGrill()
    }
    this.buyModal = null
  },

  // 补货弹窗点击：加减数量 / 购买 / 取消
  buyModalTouch(x, y) {
    const bm = this.buyModal
    const L = bm.L
    if (!L) return
    const clampN = n => Math.max(1, Math.min(bm.maxN, n))
    if (ui.hit(L.m10, x, y)) { bm.n = clampN(bm.n - 10); audio.play('flip') }
    else if (ui.hit(L.m1, x, y)) { bm.n = clampN(bm.n - 1); audio.play('flip') }
    else if (ui.hit(L.p1, x, y)) { bm.n = clampN(bm.n + 1); audio.play('flip') }
    else if (ui.hit(L.p10, x, y)) { bm.n = clampN(bm.n + 10); audio.play('flip') }
    else if (ui.hit(L.ok, x, y)) this.applyBuy()
    else if (ui.hit(L.no, x, y)) this.buyModal = null
  },

  // 补货弹窗渲染
  drawBuyModal(ctx, w, h) {
    const bm = this.buyModal
    const pw = Math.min(330, w - 36)
    const px = (w - pw) / 2
    const py = h * 0.27
    const ph = 218
    ctx.save()
    ctx.fillStyle = 'rgba(0,0,0,0.6)'
    ctx.fillRect(0, 0, w, h)
    ui.fillRR(ctx, px, py, pw, ph, 16, 'rgba(24,16,34,0.97)')
    ui.strokeRR(ctx, px, py, pw, ph, 16, 'rgba(255,201,60,0.5)', 2)
    ui.text(ctx, '补 货', w / 2, py + 26, {
      size: 17, weight: 'bold', color: ui.PAL.gold, align: 'center', baseline: 'middle'
    })
    ui.text(ctx, '成本价 ¥' + fmt(bm.cost) + '/根 · 仓库 ' + (store.state.sausageStock || 0) + '/' + store.stockCap(), w / 2, py + 50, {
      size: 12, color: ui.PAL.sub, align: 'center', baseline: 'middle'
    })
    ui.text(ctx, bm.n + ' 根', w / 2, py + 84, {
      size: 30, weight: 'bold', color: '#ffe9a8', align: 'center', baseline: 'middle'
    })
    ui.text(ctx, '余额 ¥' + fmt(store.state.money) + ' · 最多可买 ' + bm.maxN + ' 根', w / 2, py + 108, {
      size: 11, color: ui.PAL.dim, align: 'center', baseline: 'middle'
    })
    const bw4 = (pw - 40 - 30) / 4
    const byy = py + 124
    const labels = ['-10', '-1', '+1', '+10']
    const keys = ['m10', 'm1', 'p1', 'p10']
    const L = bm.L = {}
    labels.forEach((lb, i) => {
      const bx2 = px + 20 + i * (bw4 + 10)
      L[keys[i]] = { x: bx2, y: byy, w: bw4, h: 34 }
      ui.button(ctx, bx2, byy, bw4, 34, lb, {
        bg: 'rgba(255,255,255,0.12)', border: 'rgba(255,255,255,0.3)', color: '#efe6f5', size: 14, radius: 10
      })
    })
    L.ok = ui.button(ctx, px + 20, byy + 44, pw - 40 - 84, 36, '购买 ' + bm.n + ' 根 · ¥' + fmt(bm.n * bm.cost), {
      bg: '#2f7a4a', color: '#fff', size: 14, radius: 12
    })
    L.no = ui.button(ctx, px + pw - 20 - 74, byy + 44, 74, 36, '取消', {
      bg: 'rgba(255,255,255,0.1)', border: 'rgba(255,255,255,0.3)', color: '#cfc3da', size: 13, radius: 12
    })
    ctx.restore()
  },

  // 上下一根（first=本批第一根：竖线也重新起跑）
  activateSausage(first) {
    if (this.batchDone >= this.batchOrder.length) {
      this.startGrill() // 本批用尽（钱不够时 startGrill 会空炉等待）
      return
    }
    let special = null
    const ownedSp = (store.state.specials || []).filter(s => s !== 'plain')
    if (ownedSp.length && Math.random() < store.specialSpawnRate()) {
      special = ownedSp[Math.floor(Math.random() * ownedSp.length)]
    }
    this.sg = { id: this.uid++, a: 0, b: 0, side: 0, cuts: 0, toppings: [], special }
    this.cookT = 0
    // 槽位按本批顺序走，卖完的格子空出来
    this.activeSlot = this.batchOrder.length > 0
      ? this.batchOrder[Math.min(this.batchDone, this.batchOrder.length - 1)]
      : Math.floor(Math.random() * GRILL_SLOTS_X.length)
    // 时机的前 1/4 不出区（太早反应不过来）
    this.zoneX = 0.25 + Math.random() * Math.max(0.01, 1 - zoneW() - 0.25)
    this.greenOff = 0.5 // 绿区居中在黄区里
    if (first) {
      this.lineX = 0 // 从左到右重新来
      this.blockPer = 2.8 + Math.random() * 1.2 // 扫慢一点，来得及反应
    }
    if (special) this.notice(SPECIALS[special].place, 'good')
  },

  // 卖出一根：批次内自动续下一根（整批卖完才停滑动）
  advanceAfterSale() {
    this.sg = null
    this.replantT = 0
    this.batchDone++
    this.lineX = 0 // 撒完料竖线从左重新扫
    if (this.batchDone >= this.batchOrder.length) {
      this.notice('本批' + this.batchOrder.length + '根卖完！新一批自动上炉', 'good')
      this.startGrill()
      return
    }
    this.activateSausage(false)
  },

  // 批次是否还在进行（滑动条只在整批卖完后停）
  batchActive() {
    return this.batchOrder.length > 0 && this.batchDone < this.batchOrder.length
  },

  burnSausage() {
    this.sg = null
    this.night.bad++
    this.batchDone++
    audio.play('fail')
    if (this.batchDone >= this.batchOrder.length) {
      this.replantT = 0
      this.notice('本批' + this.batchOrder.length + '根造完了…新一批自动上炉', 'bad')
      this.startGrill()
      return
    }
    this.replantT = 1.2
    this.notice('烤糊了！换下一根', 'bad')
  },

  // ================= 时机条：点「卖出」判定竖线位置 =================
  // 返回 0=空 1=黄区 2=绿区
  zoneHit() {
    if (!this.sg) return 0
    const p = this.lineX
    if (p < this.zoneX || p > this.zoneX + zoneW()) return 0
    const gw = zoneW() * 0.5
    const gx = this.zoneX + this.greenOff * (zoneW() - gw)
    return (p >= gx && p <= gx + gw) ? 2 : 1
  },

  // 是否正中绿心（绿区中心 ±20%）→ 暴击动画
  greenCenterHit() {
    if (!this.sg) return false
    const p = this.lineX
    const zw = zoneW()
    if (p < this.zoneX || p > this.zoneX + zw) return false
    const gw = zw * 0.5
    const gx = this.zoneX + this.greenOff * (zw - gw)
    if (p < gx || p > gx + gw) return false
    return Math.abs(p - (gx + gw / 2)) <= gw * 0.2
  },

  // 子弹时间骚话气泡
  say(text) {
    this.taunt = { text, life: 1.8 }
  },

  onSellTap() {
    if (!this.sg) {
      // 空炉：有库存直接补上炉，没库存提示去买
      if ((store.state.sausageStock || 0) > 0) this.startGrill()
      else this.notice('香肠没库存了！点下方「补货」买肠', 'bad')
      return false
    }
    if (!this.customers.length) {
      this.notice('客人还没到，先别卖！', 'bad')
      return false
    }
    // 挑战者必须先弹窗接受，不能按普通单卖给他
    if (this.customers[0].challenge && !this.customers[0].challengeAccepted) {
      this.notice('先接下挑战，才能开烤！', 'bad')
      return false
    }
    const hit = this.zoneHit()
    if (hit === 2) {
      // 绿区：振动 + 2.5秒（教学期给10秒体验）
      // 修复诊断 P0-3：黄/绿时间统一为 2.5s，档位差异纯靠绿心倍率（见 deliverCut）
      this.greenStreak++
      this.enterBullet(this.tut.on ? 10 : 2.5, true)
      if (this.tut.on && this.tutStep().wait === 'zone') this.tutNext()
      vibrate('medium')
      // 正中绿心：烤肠上弹出「暴击！」动画，并把绿心标记写进本单子弹时间（deliverCut 结算读它）
      if (this.bullet && this.greenCenterHit()) {
        this.bullet.center = true
        this.critFx = { life: 0.9 }
        audio.play('crit')
        vibrate('heavy')
      }
      if (this.greenStreak >= 10) {
        // 狂暴模式：连续10次绿区 → 10秒
        this.greenStreak = 0
        this.bullet.timeLeft = 10
        this.bullet.totalTime = 10
        this.bullet.fury = true
        this.resultBanner = { text: '狂暴模式！连续10次绿区！10 秒撒料', color: '#c22b1d', life: 2.4 }
        this.notice('狂暴模式启动！这单给 10 秒！', 'good')
        audio.play('fever')
        vibrate('heavy')
      }
    } else if (hit === 1) {
      // 黄区：2.5秒（教学期给10秒体验），与绿区同长
      this.greenStreak = 0
      this.enterBullet(this.tut.on ? 10 : 2.5, false)
      if (this.tut.on && this.tutStep().wait === 'zone') this.tutNext()
    } else {
      // 空点：这根肠不交付、不扣钱、不消耗订单，白线重新扫
      // （修复诊断 P0-2：旧版倒扣 1 元 + 订单-1，导致最优解是「别按，等下一轮」）
      this.greenStreak = 0
      if (this.tut.on) {
        this.notice('没踩准！等白线滑进黄/绿区再按', 'bad')
        return true
      }
      this.missDeliver()
    }
    return true
  },

  // 空点卖出：肠留在炉上，不扣钱、不消耗订单、不续批次，白线从左侧重扫
  // 差评只由顾客耐心归零产生（updateCustomers），不再由踩空直接惩罚
  missDeliver() {
    const sg = this.sg
    this.greenStreak = 0
    this.lineX = 0 // 白线重新扫，玩家可再按一次
    audio.play('fail')
    vibrate('light')
    this.notice(MISS_TIPS[Math.floor(Math.random() * MISS_TIPS.length)] + '，这根没卖出去，再等一次', 'bad')
    if (sg && sg.special) this.notice(SPECIALS[sg.special].name + '还在炉上…', 'bad')
  },

  // 爆辣挑战开关：开启后来「辣 / 特辣 / 爆辣」挑战单
  onSpiceTap() {
    if (!store.state.spiceUnlocked) {
      this.notice('爆辣挑战资格未解锁：去商店花 100 元解锁', 'bad')
      audio.play('fail')
      return false
    }
    if (store.state.seasonings.indexOf('辣椒') < 0) {
      this.notice('还没进货辣椒粉，先去摊位升级买调料', 'bad')
      return false
    }
    this.spiceOn = !this.spiceOn
    if (this.spiceOn) {
      this.notice('爆辣挑战已开启！顾客会来挑战：辣 / 特辣 / 爆辣', 'good')
      // 首次开启：弹玩法引导
      if (!store.state.guides.spice) {
        store.state.guides.spice = true
        store.save()
        this.modal = {
          m: {
            title: '爆辣挑战 · 怎么玩',
            lines: [
              '开启后，夜市会来「辣 / 特辣 / 爆辣」',
              '三挡挑战单（辣最弱、爆辣最猛）。',
              '',
              '1. 挑战单弹出时选「接受挑战」',
              '2. 时机条照常踩黄/绿区开烤',
              '3. 撒料子弹时间里在肠上划动——',
              '   每划一次加一层辣椒',
              '4. 撒够起步层数（辣20/特辣30/爆辣40）',
              '   → 辣翻他，拿奖金！超的层数越多赚越多',
              '5. 撒不够 → 顾客扛住，你赔赌注',
              '   （辣15 / 特辣40 / 爆辣120 元）',
              '',
              '手头的普通单照常卖，随时可关'
            ],
            confirmLabel: '知道了，来者不拒', confirmColor: '#ffd97a', confirmText: '#3a2c12', cancelLabel: '先关掉，回头再玩'
          },
          onConfirm: () => { /* 保持开启 */ },
          onCancel: () => { this.spiceOn = false; this.notice('已关闭爆辣挑战，想玩再开', 'good') }
        }
      }
    } else {
      this.notice('爆辣挑战已关闭，不再来新挑战单（手头的照常）', 'good')
    }
    audio.play('season')
    return true
  },

  // ================= 子弹时间 =================
  enterBullet(sec, green) {
    if (!this.customers.length) {
      this.notice('客人还没到，先别切！', 'bad')
      return
    }
    if (!this.sg) return
    const c = this.customers[0]
    const bt = sec + store.bulletBonus() // 提价策略升级：子弹时间更长
    const tIdx = c.tier != null ? c.tier : SPICE_TIERS.length - 1
    this.bullet = {
      type: c.challenge ? 'spice' : 'cut',
      tier: tIdx,
      combo: 0,        // 连击：连续命中不清零
      defendBase: SPICE_TIERS[tIdx].base, // 挑战拉锯条：他的耐辣层数
      pushPos: 0,      // 拉锯条推进动画位置 0..1
      timeLeft: bt,
      totalTime: bt,
      green,
      center: false, // 正中绿心：由 onSellTap 命中后置 true，deliverCut 据此给绿心倍率
      grade: green ? 2 : 1, // 判定档位：黄区=成功1，绿区=完美2（特效按档分级）
      fury: false,
      cuts: 0,
      seasons: [],  // 撒过的调料名（落在肠身上）
      layers: 0,
      sausageUsed: false, // 接受挑战时已提前用掉一根
      sgSpecial: this.sg ? this.sg.special : null, // 用掉那根的特殊肠加成
      clock: 0,
      lastAct: -1,
      lastX: 0,
      lastY: 0,
      scale: 0.4,
      c,
      trail: [],     // 刀光拖尾 {x,y,t}
      flash: null,   // 命中斩击闪光 {x,y,ax,ay,t}
      frozenD: Math.min(130, (this.cookT / burnT()) * 130)
    }
    this.mode = 'bullet'
    this.particles = []
    // 开口骚话
    const taunts = c.challenge ? SPICE_TAUNTS : CUT_TAUNTS
    this.say(taunts[Math.floor(Math.random() * taunts.length)])
    // 重生小剧场：偶尔飘一句背景故事
    if (Math.random() < 0.12) {
      this.notice(STORY_LINES[Math.floor(Math.random() * STORY_LINES.length)], 'good')
    }
    // 奇葩肠横幅：进入撒料时才弹「出现 XX肠！！！」（不在摆摊时抢镜）
    if (!c.challenge && this.sg && this.sg.special) {
      this.topBanner = { text: '出现 ' + SPECIALS[this.sg.special].name + '！！！', color: SPECIALS[this.sg.special].color, life: 2.2 }
    }
    audio.play('flip')
    vibrate('light')
  },

  updateBullet(dt) {
    const b = this.bullet
    b.clock += dt
    // 教学撒料步：不限时（倒计时冻结），玩家点「下一步」才结束
    if (!(this.tut.on && this.tutStep().wait === 'cuts')) b.timeLeft -= dt
    b.scale += (1 - b.scale) * Math.min(1, dt * 9)
    // 拉锯条推进动画：撒一层往右缓动一格
    if (b.type === 'spice' && b.defendBase) {
      const target = Math.min(1, b.layers / b.defendBase)
      b.pushPos += (target - b.pushPos) * Math.min(1, dt * 9)
    }
    // 粒子
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i]
      p.life -= dt
      p.x += p.vx * dt
      p.y += p.vy * dt
      if (p.kind === 'text') {
        // 飘字：只上浮，不受重力
        p.vy *= Math.max(0, 1 - dt * 2)
      } else {
        p.vy += 320 * dt
      }
      if (p.rot != null) p.rot += p.vr * dt
      if (p.life <= 0) this.particles.splice(i, 1)
    }
    // 受击晃动 / 位移回弹衰减（肠的运动感）
    if (b.shake > 0) b.shake = Math.max(0, b.shake - dt * 4)
    if (b.kickX) {
      b.kickX *= Math.max(0, 1 - dt * 8)
      if (Math.abs(b.kickX) < 0.3) b.kickX = 0
    }
    if (b.kickY) {
      b.kickY *= Math.max(0, 1 - dt * 8)
      if (Math.abs(b.kickY) < 0.3) b.kickY = 0
    }
    // 刀光拖尾衰减
    if (b.trail) {
      while (b.trail.length && b.clock - b.trail[0].t > 0.22) b.trail.shift()
    }
    // 骚话气泡衰减
    if (this.taunt) {
      this.taunt.life -= dt
      if (this.taunt.life <= 0) this.taunt = null
    }
    // 绿心暴击动画衰减
    if (this.critFx) {
      this.critFx.life -= dt
      if (this.critFx.life <= 0) this.critFx = null
    }
    if (b.timeLeft <= 0) this.finishBullet()
  },

  finishBullet() {
    const b = this.bullet
    if (!b) return
    this.bullet = null
    this.mode = 'grill'
    this.topBanner = null // 撒料结束清横幅，不残留到摆摊
    if (b.type === 'cut') this.deliverCut(b)
    else if (b.type === 'spice') this.finishSpice(b)
    else this.finishAllin(b) // 一锅出：finishAllin 内已自动上新一批
    if (b.type === 'allin') return
    // 接受挑战时已提前用掉一根并续上，这里不再计
    if (!(b.type === 'spice' && b.sausageUsed)) this.advanceAfterSale()
    // 教学撒料步：子弹时间结束自动进入下一步
    if (this.tut.on && this.tutStep().wait === 'cuts') this.tutNext()
  },

  // 撒料交付：基础卖价原样（3/4/5 元不被放大）+ 撒料次数附加（加成只放大附加部分）
  deliverCut(b) {
    const c = b.c
    const sg = this.sg
    const base = store.sausagePrice()
    // 每撒一次加 0.1 × 本单撒过的调料种类数（一种调料每次+0.1，两种+0.2……）
    const kinds = Math.max(1, new Set(b.seasons || []).size)
    let bonus = b.cuts * 0.1 * kinds
    // 辣椒行情联动：辣椒大涨的晚上，撒辣椒每刀 +0.05
    if (this.mfx && this.mfx.chiliBonus) {
      bonus += this.mfx.chiliBonus * (b.seasons || []).filter(nm => nm === '辣椒粉').length
    }
    bonus *= store.qualityMult()
    bonus *= store.marinadeMult() // 秘制腌料：撒料附加费加成
    if (b.green) bonus *= 1.3
    // 正中绿心：最精细操作的真实收益（此前只放特效不给钱，见诊断 P0-1）
    const centerMult = 1.6 // [PLACEHOLDER] 命中率约 20% 时净收入 +8%，需用 20 局模拟复核曲线
    if (b.center) bonus *= centerMult
    if (sg && sg.special && SPECIALS[sg.special]) bonus *= SPECIALS[sg.special].mult
    const cm = (b.combo || 0) >= 10 ? 3 : (b.combo || 0) >= 5 ? 2 : 1 // 连击：×5 双倍、×10 三倍
    bonus *= cm
    const pay = Math.round((base + bonus) * 10) / 10

    // 25% 概率触发砍价博弈（钱由弹窗结算，其余状态照常推进）
    if (Math.random() < (this.haggleChance != null ? this.haggleChance : 0.25)) {
      this.openHaggle(c, pay)
    } else {
      store.state.money += pay
      store.creditSweat(pay) // 血汗钱：卖肠成交
      this.night.revenue += pay
      audio.play('cash')
      vibrate('medium')
      let m1 = c.def.name + ' +' + pay + ' 元（基础 ' + base + ' + 撒料附加 ' + bonus.toFixed(1)
      if (b.green) m1 += '，绿区加成'
      if (b.center) m1 += '，绿心×' + centerMult
      if (cm > 1) m1 += '，COMBO×' + cm
      m1 += '）'
      if (sg && sg.special) m1 += '〔' + SPECIALS[sg.special].name + '〕'
      this.notice(m1, 'good')
    }
    this.night.served++
    if (b.cuts >= 10) { this.night.perfect++; audio.play('perfect') }
    c.orderLeft--
    if (c.def.id === 'exself') store.markStoryFlag('exServed') // 服务过「他」→ 碎片五由行为解锁

    // 重生小剧场：偶尔飘一句背景故事
    if (Math.random() < 0.12) {
      this.notice(STORY_LINES[Math.floor(Math.random() * STORY_LINES.length)], 'good')
    }

    store.customerUnlocked(store.CUSTOMERS.find(x => x.id === c.def.id))

    if (c.orderLeft <= 0) {
      c.leaving = true
      const uid = c.uid
      setTimeout(() => { this.removeCustomer(uid) }, 500)
    }
  },

  // 砍价博弈：25% 概率随机剧情，1.5 秒内三选一，超时自动按原价成交
  openHaggle(c, pay) {
    let g = HAGGLES[Math.floor(Math.random() * HAGGLES.length)]
    const isHe = c && c.def && c.def.id === 'exself'
    const heatNow = store.state.ledger.heat || 0
    // 「他」的问句随心魔分三档：0–1 平静、2–3 质问、heat≥4 根本不来（由 spawnCustomer 拦截）
    // g 是 {line,a,b,r} 对象（HAGGLES 已 map），必须整对象替换，不能用字符串覆盖
    if (isHe) {
      if (heatNow >= 2) {
        const [line, a, b, r] = '他盯着你手里的钱：又是快钱还的？|行吧，钱到就行|下次自己挣的，才香|（他把找零推了回来）'.split('|')
        g = { line, a, b, r }
      } else {
        const [line, a, b, r] = '他：这钱…挣得踏实吗|踏实。每一块都是铁板上挣的|你知道吗，我上辈子就想摆这摊|…行，是我输了'.split('|')
        g = { line, a, b, r }
      }
    }
    const gName = c && c.def ? c.def.name : '顾客'
    this._haggleIsHe = isHe
    this.modal = {
      m: {
        title: gName + ' 要砍价！',
        lines: [g.line, '（5 秒内决定，超时按原价卖）'],
        buttons: ['原价 ' + pay + ' 元', '让 1 元', '不卖了'],
        buttonColors: ['#2f7a4a', '#b8860b', '#a03030'],
        buttonSize: 13,
        life: 5
      },
      onButton: (i) => { this.haggleChoice(i, g, pay) },
      onTimeout: () => { this.hagglePay(pay, null) }
    }
    audio.play('cop')
    vibrate('medium')
  },

  hagglePay(pay, extraMsg) {
    store.state.money += pay
    store.creditSweat(pay) // 血汗钱：砍价成交
    this.night.revenue += pay
    if (this._haggleIsHe) store.markStoryFlag('exServed') // 砍价成交也算服务过「他」
    audio.play('cash')
    vibrate('medium')
    this.notice('成交 +' + pay + ' 元' + (extraMsg ? '（' + extraMsg + '）' : ''), 'good')
  },

  haggleChoice(i, g, pay) {
    if (i === 0) this.hagglePay(pay, null)
    else if (i === 1) this.hagglePay(Math.max(0.1, Math.round((pay - 1) * 10) / 10), '让 1 元换好评：' + g.b)
    else this.notice('不卖了！' + g.r, 'bad')
  },

  // 爆辣挑战结算：起步10层，撒够辣翻他（超过越多赚越多）；没到10层顾客扛住赔赌注
  finishSpice(b) {
    const c = b.c
    const layers = b.layers
    const tier = SPICE_TIERS[b.tier != null ? b.tier : SPICE_TIERS.length - 1]

    // 正常交付款（行情崩的晚上小费减半）
    let pay = store.sausagePrice() * c.def.tip * store.qualityMult()
    if (this.mfx && this.mfx.tipHalf) pay *= 0.5
    if (b.sgSpecial && SPECIALS[b.sgSpecial]) pay *= SPECIALS[b.sgSpecial].mult
    pay = Math.max(1, Math.round(pay))
    store.state.money += pay
    store.creditSweat(pay) // 血汗钱：爆辣挑战货款
    this.night.revenue += pay
    this.night.served++
    c.orderLeft--
    audio.play('cash')

    if (layers < tier.base) {
      // 没撒够起步层数：顾客扛住了 → 赔赌注，但名声大噪
      const bet = tier.prize
      store.state.money = Math.max(0, store.state.money - bet)
      this.night.bets += bet
      store.state.challengeWins++
      store.state.nextNight.flow *= tier.flow
      if (store.state.unlockedCustomers.indexOf('spiceking') < 0) {
        store.state.unlockedCustomers.push('spiceking')
        setTimeout(() => { SM.G.showText('新客人「辣王」被吸引来了！') }, 900)
      }
      this.resultBanner = { text: '【' + tier.name + '】才撒' + layers + '层，顾客扛住了！赌注 -' + bet + ' 元', color: '#c22b1d', life: 2.6 }
      this.notice(CHALLENGE_WIN_REACTIONS[Math.floor(Math.random() * CHALLENGE_WIN_REACTIONS.length)], 'good')
      this.notice('围观群众炸了锅：明晚客流大涨！（+' + Math.round((store.state.nextNight.flow - 1) * 100) + '%）', 'good')
      audio.play('fail')
      vibrate('medium')
    } else {
      // 撒够起步层数：辣翻他 → 基础奖金 + 超出部分每层加钱（辣椒行情 ×1.2）
      const extra = layers - tier.base
      const prize = Math.round((tier.prize + extra * 10 * tier.betMult) * (this.mfx ? (this.mfx.spicePrizeMult || 1) : 1) * 10) / 10
      store.state.money += prize
      store.creditSweat(prize) // 血汗钱：爆辣奖金
      this.night.revenue += prize
      this.resultBanner = { text: '【' + tier.name + '】撒了 ' + layers + ' 层辣翻他！奖金 +' + prize + ' 元', color: '#2f7a4a', life: 2.6 }
      this.notice(CHALLENGE_LOSE_REACTIONS[Math.floor(Math.random() * CHALLENGE_LOSE_REACTIONS.length)], 'bad')
      this.notice(' +' + pay + ' 元货款 + ' + prize + ' 元挑战奖金（超' + extra + '层），他还会回来的（笑）', 'good')
      audio.play('cash')
      vibrate('medium')
    }

    if (c.orderLeft <= 0) {
      c.leaving = true
      const uid = c.uid
      setTimeout(() => { this.removeCustomer(uid) }, 500)
    }
  },

  // 撒料命中（划过随机撒调料：调料名飘字 + 对应颜色颗粒飞溅 + 落在肠身上）
  cutAt(x, y) {
    const b = this.bullet
    if (b.type === 'allin') return this.allinAt(x, y)
    // 刀光拖尾始终跟随手指
    if (b.trail) {
      b.trail.push({ x, y, t: b.clock })
      if (b.trail.length > 34) b.trail.shift()
    }
    if (b.clock - b.lastAct < 0.16) {
      b.lastX = x
      b.lastY = y
      return
    }
    const r = this.bulletRect(SM.G.W, SM.G.H)
    r.h = r.h * 0.75 // 只认肠身75%：签子上划过不撒料
    if (!segHitsRect(b.lastX, b.lastY, x, y, r)) {
      b.combo = 0 // 划空断连击
      b.lastX = x
      b.lastY = y
      return
    }
    b.lastAct = b.clock
    b.cuts++
    b.combo = (b.combo || 0) + 1
    const pool = ownedSprinkles()
    const sp = pool[Math.floor(Math.random() * pool.length)]
    if (b.seasons) b.seasons.push(sp.name)
    const mx = (b.lastX + x) / 2
    const my = (b.lastY + y) / 2
    const swipeAng = Math.atan2(y - b.lastY, x - b.lastX)
    // 斩击闪光（沿滑动方向的白色刀痕）
    b.flash = { x: mx, y: my, ang: swipeAng, t: b.clock }
    // 受击运动感：反向弹开 + 晃动
    b.shake = 1
    b.kickX = -Math.cos(swipeAng) * 12
    b.kickY = -Math.sin(swipeAng) * 12
    // 撒料飘字：随机调料名（调料色）
    this.particles.push({
      kind: 'text',
      text: sp.name,
      color: sp.color,
      x: mx + (Math.random() - 0.5) * 30,
      y: my - 16,
      vx: 0, vy: -70,
      life: 0.9
    })
    // 撒一次钱多一毛：加价飘字（0.1 × 本单撒过的种类数，和 deliverCut 结算一致）
    const kindsNow = Math.max(1, new Set(b.seasons || []).size)
    this.particles.push({
      kind: 'text',
      text: '+' + (Math.round(0.1 * kindsNow * 10) / 10) + '元',
      color: '#ffd97a',
      x: mx + 40,
      y: my - 2,
      vx: 0, vy: -70,
      life: 0.9
    })
    // 每 3 次一句骚话
    if (b.cuts > 1 && (b.cuts - 1) % 3 === 0) {
      this.say(CUT_TAUNTS[Math.floor(Math.random() * CUT_TAUNTS.length)])
    }
    // 主料粒子：大小不均的调料碎屑，沿金色光弧一路散落（近大远小、旋转下落）
    const arcPts = b.trail.slice(-6)
    for (let i = 0; i < 14; i++) {
      const pt = arcPts.length ? arcPts[Math.floor(Math.random() * arcPts.length)] : { x: mx, y: my }
      const big = Math.random() < 0.32
      this.particles.push({
        x: pt.x + (Math.random() - 0.5) * 14,
        y: pt.y + (Math.random() - 0.5) * 14,
        vx: (Math.random() - 0.5) * 150,
        vy: (Math.random() - 0.5) * 150 - 70,
        life: 0.45 + Math.random() * 0.4,
        color: Math.random() < 0.16 ? '#ffd97a' : sp.color,
        size: big ? 2.8 + Math.random() * 2.2 : 0.8 + Math.random() * 1.4,
        rot: Math.random() * Math.PI * 2,
        vr: (Math.random() - 0.5) * 14
      })
    }
    // 汁水飞溅
    for (let i = 0; i < 8; i++) {
      const ang = Math.random() * Math.PI * 2
      const sp3 = 90 + Math.random() * 200
      this.particles.push({
        x: mx, y: my,
        vx: Math.cos(ang) * sp3,
        vy: Math.sin(ang) * sp3 - 90,
        life: 0.4 + Math.random() * 0.3,
        color: Math.random() < 0.5 ? '#ffb057' : '#e8a070',
        size: 2 + Math.random() * 2.5
      })
    }
    audio.play('cut')
    vibrate('light')
    b.lastX = x
    b.lastY = y
  },

  // 撒辣椒
  sprinkleAt(x, y) {
    const b = this.bullet
    // 金色光弧始终跟随手指
    if (b.trail) {
      b.trail.push({ x, y, t: b.clock })
      if (b.trail.length > 34) b.trail.shift()
    }
    if (b.clock - b.lastAct < 0.16) {
      b.lastX = x
      b.lastY = y
      return
    }
    // 与撒调料判定一致：线段划过肠身（75%）即计一层，慢划小划都灵敏
    const r = this.bulletRect(SM.G.W, SM.G.H)
    r.h = r.h * 0.75 // 只认肠身75%：签子上划过不撒辣
    if (!segHitsRect(b.lastX, b.lastY, x, y, r)) {
      b.lastX = x
      b.lastY = y
      return
    }
    b.lastAct = b.clock
    b.layers++
    // 每层一句骚话
    this.say(SPICE_TAUNTS[Math.floor(Math.random() * SPICE_TAUNTS.length)])
    for (let i = 0; i < 6; i++) {
      this.particles.push({
        x: r.x + Math.random() * r.w,
        y: r.y - 6,
        vx: (Math.random() - 0.5) * 70,
        vy: 70 + Math.random() * 90,
        life: 0.6 + Math.random() * 0.3,
        color: Math.random() < 0.7 ? '#e0392b' : '#ff7a3c',
        size: 3 + Math.random() * 2
      })
    }
    // 指尖沿光弧倾倒的辣椒颗粒（大小不均、旋转下落）
    for (let i = 0; i < 6; i++) {
      const big = Math.random() < 0.3
      this.particles.push({
        x: x + (Math.random() - 0.5) * 16,
        y: y + (Math.random() - 0.5) * 16,
        vx: (Math.random() - 0.5) * 140,
        vy: (Math.random() - 0.5) * 140 - 40,
        life: 0.45 + Math.random() * 0.35,
        color: Math.random() < 0.7 ? '#e0392b' : '#ff7a3c',
        size: big ? 2.8 + Math.random() * 2 : 0.8 + Math.random() * 1.4,
        rot: Math.random() * Math.PI * 2,
        vr: (Math.random() - 0.5) * 14
      })
    }
    audio.play('season')
    vibrate('light')
    b.lastX = x
    b.lastY = y
  },

  bulletRect(w, h) {
    const bh = Math.min(h * 0.5, 400)
    const bw = bh * SAUSAGE_ASPECT
    return { x: w / 2 - bw / 2, y: h / 2 - bh / 2, w: bw, h: bh }
  },

  // ================= 主逻辑 =================
  update(dt) {
    // 暂停中：整个夜晚冻结（不推时间、不烤制、不刷客、滋滋声停）
    if (this.paused) {
      audio.sizzleOff()
      return
    }
    // 滋滋冒油循环：烤肠在火上且非教学时开启
    if (this.sg && !this.tut.on) audio.sizzleOn()
    else audio.sizzleOff()
    // 补货弹窗：暂停夜晚
    if (this.buyModal) return
    // 补货指引期间：夜市同样冻结（城管等事件、烤糊、时间全部暂停）
    if (this.sausGuide) {
      audio.sizzleOff()
      return
    }
    // 限时抉择倒计时
    if (this.modal) {
      if (this.modal.m.life != null) {
        this.modal.m.life -= dt
        if (this.modal.m.life <= 0) {
          const t = this.modal.onTimeout
          this.modal = null
          if (t) t()
          else this.copChoice(this.batchOrder.length > 0 ? 2 : 1) // 城管超时默认：有肠一锅出，没肠收摊
        }
      }
      return
    }
    // 子弹时间
    if (this.mode === 'bullet') {
      // 教学期间：子弹时间由教学循环驱动（时间暂停，不推夜晚进度）
      if (this.tut.on) { this.tutUpdate(dt); return }
      this.updateBullet(dt)
      return
    }

    // 新手引导：时间暂停，只跑教学循环
    if (this.tut.on) {
      this.tutUpdate(dt)
      return
    }

    this.elapsed += dt
    if (this.elapsed >= NIGHT_LEN) {
      this.finishNight(false)
      return
    }

    // 挑战单必须弹窗接受：到来时弹窗被占用会漏弹，这里每帧补弹
    if (!this.modal && this.mode === 'grill') {
      for (const c of this.customers) {
        if (c.challenge && !c.challengeAsked && !c.leaving) {
          c.challengeAsked = true
          this.openChallengeModal(c)
          break
        }
      }
    }

    // 烤制与烤糊
    if (this.sg) {
      this.cookT += dt
      if (this.cookT >= burnT()) this.burnSausage()
    } else if (this.replantT > 0) {
      this.replantT -= dt
      if (this.replantT <= 0) this.activateSausage(false) // 批次内换下一根
    }

    // 时机条推进：竖线从左扫到右（批次进行中就一直滑，8根卖完才停）
    if (this.batchActive()) {
      let rate = dt / this.blockPer
      if (this.faultT > 0) rate *= 1.9
      this.lineX += rate
      if (this.lineX > 1) {
        this.lineX = 0
        this.blockPer = 1.5 + Math.random() * 0.5
        // 每次扫完，黄/绿区重新随机（前 1/4 不出区，太早反应不过来）
        this.zoneX = 0.25 + Math.random() * Math.max(0.01, 1 - zoneW() - 0.25)
        this.greenOff = 0.5 // 绿区居中在黄区里
      }
      if (this.faultT > 0) this.faultT -= dt
    }
    // 绿心暴击动画衰减
    if (this.critFx) {
      this.critFx.life -= dt
      if (this.critFx.life <= 0) this.critFx = null
    }

    // 突发事件：天气突变
    if (!this.weatherShifted && this.elapsed > 28 && Math.random() < 0.006) {
      this.weatherShifted = true
      if (this.weather === '晴') {
        this.weather = '小雨'
        this.weatherMult = 0.7
        this.notice('突然下雨了，客流受影响', 'bad')
      } else if (this.weather === '小雨') {
        this.weather = '晴'
        this.weatherMult = 1
        this.notice('雨停了！赶紧招呼客人', 'good')
      }
    }
    // 突发事件：突然排队
    if (!this.surgeDone && this.elapsed > 25 && Math.random() < 0.0045) {
      this.surgeDone = true
      for (let k = 0; k < 2; k++) {
        if (this.customers.length < this.maxQueue()) this.spawnCustomer()
      }
      this.notice('排队了！快烤！', 'good')
    }
    // 突发事件：设备故障（竖线加速）
    if (this.faultT <= 0 && !this.faultDone && this.elapsed > 18 && this.elapsed < 43 && Math.random() < 0.0038) {
      this.faultT = 4
      this.faultDone = true
      this.notice('电压不稳，时机条乱窜！', 'bad')
      audio.play('fail')
    }

    this.updateEvent(dt)

    // 顾客
    const ev = this.event
    const spawnBlocked = ev && ev.type === 'cop' && ev.mode !== 'active'
    if (!spawnBlocked) {
      this.spawnTimer -= dt
      if (this.spawnTimer <= 0 && this.customers.length < this.maxQueue()) {
        this.spawnCustomer()
        const base = (2.6 + Math.random() * 1.4) / (this.weatherMult * this.flowBoost)
        const boost = this.event && this.event.type === 'viral' ? 0.35 : 1
        this.spawnTimer = base * boost
      }
    }
    const pf = store.patienceMult()
    for (let i = this.customers.length - 1; i >= 0; i--) {
      const c = this.customers[i]
      // 骚话气泡 / 入场闪光衰减
      if (c.speech) {
        c.speech.life -= dt
        if (c.speech.life <= 0) c.speech = null
      }
      if (c.pop > 0) c.pop -= dt
      if (c.leaving) continue
      c.patience -= dt * pf
      if (c.patience <= 0) {
        c.leaving = true
        this.night.bad++
        this.notice(c.def.name + '等不及走了…差评', 'bad')
        audio.play('fail')
        const uid = c.uid
        setTimeout(() => { this.removeCustomer(uid) }, 600)
      }
    }
    // 顾客骚话：每隔几秒随机一位在场顾客冒一句（每人气泡独立，不再清空其他说话者）
    this.chatT -= dt
    if (this.chatT <= 0) {
      this.chatT = 5 + Math.random() * 4
      const actives = this.customers.filter(c => !c.leaving && c.orderLeft > 0 && !c.speech)
      if (actives.length) {
        const c = actives[Math.floor(Math.random() * actives.length)]
        c.speech = { text: CHAT_LINES[Math.floor(Math.random() * CHAT_LINES.length)], life: 2.4 }
      }
    }
    // 补货首次指引：第一次「烤盘没肠 + 仓库 0」没货可卖时弹出（教学期间不弹）
    if (!this.sausGuide && !store.state.guides.gameReplenish && store.state.tutorialDone &&
        (store.state.sausageStock || 0) === 0 && !this.sg && !this.batchActive() &&
        !this.modal && !this.buyModal) {
      this.sausGuide = { idx: 0 }
    }

    // 飘字
    for (let i = this.notices.length - 1; i >= 0; i--) {
      this.notices[i].life -= dt
      if (this.notices[i].life <= 0) this.notices.splice(i, 1)
    }
    if (this.resultBanner) {
      this.resultBanner.life -= dt
      if (this.resultBanner.life <= 0) this.resultBanner = null
    }
    if (this.topBanner) {
      this.topBanner.life -= dt
      if (this.topBanner.life <= 0) this.topBanner = null
    }

    // 油花
    this.bubbleT -= dt
    if (this.bubbleT <= 0) {
      this.bubbleT = 0.42
      if (this.heatActive() && this.sg) {
        this.bubbles.push({ id: this.uid++, x: 8 + Math.random() * 84, y: 12 + Math.random() * 60, life: 0.9 })
      }
    }
    for (let i = this.bubbles.length - 1; i >= 0; i--) {
      this.bubbles[i].life -= dt
      if (this.bubbles[i].life <= 0) this.bubbles.splice(i, 1)
    }
    // 粒子（grill 模式残留粒子）
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i]
      p.life -= dt
      p.x += p.vx * dt
      p.y += p.vy * dt
      p.vy += 320 * dt
      if (p.life <= 0) this.particles.splice(i, 1)
    }
  },

  heatActive() {
    return this.sg && this.cookT > 0.4
  },

  maxQueue() {
    return 5 + (store.state.upgrades.cart === 1 ? 1 : 0)
  },

  updateEvent(dt) {
    if (this.copCd > 0) this.copCd -= dt // 城管冷却：上一次结束后等一会
    if (this.event) {
      this.event.remain -= dt
      if (this.event.type === 'cop') {
        if (this.event.mode === 'active' && !this.event.fined && this.event.remain <= 4.5) {
          this.event.fined = true
          store.state.money = Math.max(0, store.state.money - 50)
          this.night.fines += 50
          this.notice('被逮了个正着，罚款 50 元！', 'bad')
          audio.play('fail')
        }
      }
      if (this.event.remain <= 0) {
        const t = this.event.type
        this.event = null
        if (t === 'cop') this.copDone = true
        if (t === 'viral') {
          this.viralDone = true
          this.notice('网红发帖了，明晚客流更旺！', 'good')
        }
      }
      return
    }
    const p = this.elapsed / NIGHT_LEN
    if (this.copCount < 3 && this.copCd <= 0 && p > 0.2 && p < 0.88 && Math.random() < 0.04 * (this.mfx ? (this.mfx.copMult || 1) : 1)) {
      this.copCount++
      this.copCd = 30 + Math.random() * 25 // 30~55秒冷却，不能连着来
      this.event = { type: 'cop', remain: 7, mode: null, fined: false }
      audio.play('cop')
      this.openCopModal()
    } else if (!this.viralDone && p > 0.2 && p < 0.6 && Math.random() < 0.015) {
      this.event = { type: 'viral', remain: 12, mode: null, fined: false }
      this.notice('探店网红来了，快烤！', 'good')
    }
  },

  // 挑战单到来：直接弹出「是否接受」
  openChallengeModal(c) {
    if (!c || !c.challenge) return
    const tier = SPICE_TIERS[c.tier != null ? c.tier : SPICE_TIERS.length - 1]
    this.modal = {
      m: {
        title: '爆辣挑战！',
        lines: [
          c.def.name + ' 摆下擂台：【' + tier.name + '】',
          '起步 ' + tier.base + ' 层辣椒，超过越多赚越多，',
          '接吗？（要用掉烤具上一根肠）'
        ],
        buttons: ['接受挑战', '算了'],
        buttonColors: ['#d21f10', '#4a4055'],
        buttonSize: 15
      },
      onButton: (i) => {
        if (i === 0) this.acceptChallenge(c.uid)
        else this.rejectChallenge(c.uid)
      }
    }
  },

  // 接受：直接开打撒辣，并用掉烤具上一根肠（-1）
  acceptChallenge(uid) {
    let idx = -1
    for (let i = 0; i < this.customers.length; i++) {
      if (this.customers[i].uid === uid && this.customers[i].challenge) { idx = i; break }
    }
    if (idx < 0) return
    const c = this.customers[idx]
    c.challengeAccepted = true
    // 挑战者站到队首
    if (idx > 0) {
      this.customers.splice(idx, 1)
      this.customers.unshift(c)
    }
    // 没肠先上一根
    if (!this.sg) {
      if (this.batchActive()) this.activateSausage(false)
      else this.startGrill()
      if (!this.sg) {
        this.notice('钱不够进肠，接不了挑战', 'bad')
        this.rejectChallenge(uid)
        return
      }
    }
    const tier = SPICE_TIERS[c.tier != null ? c.tier : SPICE_TIERS.length - 1]
    this.greenStreak = 0
    this.enterBullet(tier.time, false)
    if (!this.bullet) return
    // 用掉烤具上一根肠（-1），批次还有就直接续上
    this.sg = null
    this.replantT = 0
    this.batchDone++
    if (this.batchDone < this.batchOrder.length) {
      this.activateSausage(false)
    } else {
      this.notice('本批' + this.batchOrder.length + '根用完了！新一批自动上炉', 'good')
      this.startGrill()
    }
    this.bullet.sausageUsed = true
  },

  // 拒绝：挑战者收摊走人
  rejectChallenge(uid) {
    const c = this.customers.find(x => x.uid === uid) || this.customers[0]
    if (!c) return
    c.leaving = true
    const u = c.uid
    setTimeout(() => { this.removeCustomer(u) }, 400)
    this.notice(c.def.name + ' 收起辣椒走了', 'bad')
  },

  openCopModal() {
    // 没肠（没钱进货）时只能跑路或收摊，一锅出无意义
    const hasStock = this.batchOrder.length > 0
    // 三种操作都写清代价：城管是惩罚不是福利，让玩家看得见再选
    const lines = hasStock
      ? ['老周把秤摆正：别跑，占道少半米我不为难你（6 秒内选）：',
         '跑路：罚 30 元，今晚接着卖',
         '收摊：提前收工，少赚后半夜',
         '一锅出：慌乱甩卖，这批收入减半']
      : ['烤具上没肠了 · 老周催你表态（6 秒内选）：',
         '跑路：罚 30 元，今晚接着卖',
         '收摊：提前收工，少赚后半夜']
    this.modal = {
      m: {
        title: '巡逻队经过附近！',
        lines,
        lineSize: 12,
        lineColors: hasStock
          ? ['#e8d9c0', '#ff9a8a', '#9fc4e8', '#ffd08a']
          : ['#e8d9c0', '#ff9a8a', '#9fc4e8'],
        vertical: true, // 竖排按钮：每个占满宽度，长文案不溢出
        buttons: hasStock ? ['跑路 · 罚30元', '收摊 · 提前结算', '一锅出 · 收入减半'] : ['跑路 · 罚30元', '收摊 · 提前结算'],
        buttonColors: hasStock ? ['#a03030', '#2f5a8a', '#b8860b'] : ['#a03030', '#2f5a8a'],
        buttonSize: 14,
        life: 6
      },
      onButton: (i) => { this.copChoice(i) }
    }
  },

  copChoice(i) {
    const ev = this.event
    if (!ev || ev.type !== 'cop') return
    if (i === 2 && this.batchOrder.length <= 0) i = 1 // 没肠时一锅出按收摊处理
    if (i === 0) {
      // 跑路：扣30块钱，换个地方继续卖（今晚不结束）
      this.event = null
      this.copDone = true
      const fine = 30
      store.state.money = Math.max(0, store.state.money - fine)
      this.night.fines += fine
      this.notice('扔下摊子跑路！换个路口接着卖，损失 ' + fine + ' 元', 'bad')
      audio.play('fail')
      vibrate('medium')
    } else if (i === 1) {
      // 收摊：主动收摊，按当前流水结算
      this.event = null
      this.copDone = true
      this.notice('赶紧收摊回家', 'good')
      this.finishNight(true)
    } else {
      // 一锅出：剩余所有肠并排进撒料界面一起撒，撒完继续营业
      this.event = null
      this.copDone = true
      this.startAllin()
    }
  },

  // ================= 一锅出：剩余的肠全部拿出来一起撒 =================
  startAllin() {
    if (!this.sg && this.batchActive()) this.activateSausage(false)
    const n = Math.max(1, this.batchOrder.length - this.batchDone)
    const w = SM.G.W, h = SM.G.H
    // 并排布局：一排横放，肠之间留缝，绝不叠加
    const rects = []
    const availW = Math.min(w * 0.88, 340)
    const gap = n > 1 ? 6 : 0
    const bwN = Math.min(64, (availW - gap * (n - 1)) / n)
    const bhN = bwN / SAUSAGE_ASPECT
    const totalW = bwN * n + gap * (n - 1)
    const x0 = w / 2 - totalW / 2
    const y0 = h / 2 - bhN / 2
    for (let i = 0; i < n; i++) {
      rects.push({ x: x0 + i * (bwN + gap), y: y0, w: bwN, h: bhN })
    }
    this.bullet = {
      type: 'allin', timeLeft: 10, totalTime: 10,
      green: false, fury: false, cuts: 0,
      grade: 1,
      rects, multiSeasons: rects.map(() => []),
      sgSpecial: null,
      clock: 0, lastAct: -1, lastX: 0, lastY: 0,
      scale: 0.5, c: null, trail: [], shake: 0,
      frozenD: Math.min(130, (this.cookT / burnT()) * 130)
    }
    this.mode = 'bullet'
    this.particles = []
    this.say('城管来了！赶紧一锅全撒出去！')
    audio.play('flip')
    vibrate('medium')
    // 剩余批次全部拿到撒料界面
    this.sg = null
    this.replantT = 0
    this.batchDone = this.batchOrder.length
    this.notice('一锅出！剩余 ' + n + ' 根一起撒（慌乱甩卖，收入减半）', 'bad')
  },

  // 一锅出划动：划过哪根撒哪根，一次横穿多根则同时撒
  allinAt(x, y) {
    const b = this.bullet
    b.trail.push({ x, y, t: b.clock })
    while (b.trail.length > 32) b.trail.shift()
    if (b.clock - b.lastAct < 0.14) {
      b.lastX = x
      b.lastY = y
      return
    }
    const hits = []
    for (let i = 0; i < b.rects.length; i++) {
      const rr = b.rects[i]
      // 只认肠身75%：签子上划过不撒料
      if (segHitsRect(b.lastX, b.lastY, x, y, { x: rr.x, y: rr.y, w: rr.w, h: rr.h * 0.75 })) hits.push(i)
    }
    if (hits.length) b.combo = (b.combo || 0) + 1
    else b.combo = 0
    const prevX = b.lastX
    const prevY = b.lastY
    b.lastX = x
    b.lastY = y
    if (!hits.length) return
    b.lastAct = b.clock
    for (const i of hits) {
      b.cuts++
      // 与单根撒料同规则：只从已解锁调料里随机
      const pool = ownedSprinkles()
      const sp = pool[Math.floor(Math.random() * pool.length)]
      b.multiSeasons[i].push(sp.name)
      this.lastSprinkle = sp.name // 飞溅粒子颜色跟随当前调料
      // 每根各算各的种类数：这一刀的附加 = 0.1 × 该根撒过的种类数（腌料升级加成）
      const kindsI = Math.max(1, new Set(b.multiSeasons[i]).size)
      b.seasonBonus = (b.seasonBonus || 0) + 0.1 * kindsI * store.marinadeMult()
        + (this.mfx && this.mfx.chiliBonus && sp.name === '辣椒粉' ? this.mfx.chiliBonus : 0)
    }
    // 每根命中的肠都弹 +0.1 飘字（kind:text，和单根撒料同款渲染）
    for (const i of hits) {
      const rr = b.rects[i]
      this.particles.push({
        kind: 'text',
        text: '+0.1',
        color: '#ffd97a',
        x: rr.x + rr.w / 2,
        y: rr.y + 20,
        vx: 0,
        vy: -70,
        life: 0.9
      })
    }
    // 受击运动感：反向弹开 + 晃动 + 斩击闪光（对齐单根切撒）
    const swipeAng = Math.atan2(y - prevY, x - prevX)
    b.flash = { x, y, ang: swipeAng, t: b.clock }
    b.shake = 1
    b.kickX = -Math.cos(swipeAng) * 12
    b.kickY = -Math.sin(swipeAng) * 12
    this.fxBurst(x, y, this.lastSprinkle)
    if (b.grade >= 2) this.fxBurst(x + 5, y - 7, this.lastSprinkle) // 完美：粒子加倍迸发
    if (b.cuts > 1 && (b.cuts - 1) % 3 === 0) {
      this.say(CUT_TAUNTS[Math.floor(Math.random() * CUT_TAUNTS.length)])
    }
    audio.play('cut')
    // 震动反馈：一锅出每次划中都有明显震动，划过多根更重
    vibrate(hits.length >= 2 ? 'heavy' : 'medium')
  },

  // 调料飞溅迸发（一锅出命中点的小水花：8~10 颗彩色液滴向四周溅开）
  fxBurst(x, y, color) {
    for (let i = 0; i < 9; i++) {
      const ang = Math.random() * Math.PI * 2
      const sp = 80 + Math.random() * 160
      this.particles.push({
        x: x + (Math.random() - 0.5) * 10,
        y: y + (Math.random() - 0.5) * 10,
        vx: Math.cos(ang) * sp,
        vy: Math.sin(ang) * sp - 60,
        life: 0.35 + Math.random() * 0.3,
        color: color || '#ffd97a',
        size: 1 + Math.random() * 2
      })
    }
  },

  // 一锅出结算：每根 = 基础卖价 + 本根撒料次数 × 0.1 × 本根撒过的调料种类数（与单根同规则）
  finishAllin(b) {
    const n = b.rects ? b.rects.length : 0
    let bonus = 0
    for (let i = 0; i < n; i++) {
      const seasI = (b.multiSeasons && b.multiSeasons[i]) || []
      const kindsI = Math.max(1, new Set(seasI).size)
      const cutsI = seasI.length
      bonus += cutsI * 0.1 * kindsI
    }
    const base = n * store.sausagePrice()
    // 一锅出是「城管来了慌乱甩卖」：收入减半，不让躲避检查反而变成赚钱捷径
    // （原来全额收入 + 不消耗订单 = 玩家盼城管来，属设计漏洞）
    const fullPay = Math.round((base + bonus) * 10) / 10
    const pay = Math.round(fullPay * 0.5 * 10) / 10
    const lost = Math.round((fullPay - pay) * 10) / 10
    store.state.money += pay
    store.creditSweat(pay) // 血汗钱：一锅出（减半后实收）
    this.night.revenue += pay
    this.night.fines += lost // 甩卖损失计入「代价」口径，结算页可见
    this.night.served += n
    audio.play('cash')
    vibrate('medium')
    this.notice('慌乱甩卖 ' + n + ' 根：本可卖 ' + fullPay + ' 元，半价只收 ' + pay + ' 元（亏 ' + lost + '）', 'bad')
    this.resultBanner = { text: '一锅出！半价甩卖 ' + n + ' 根 +' + pay + ' 元（少赚 ' + lost + '）', color: '#c26a1d', life: 2.6 }
    this.startGrill()
  },

  removeCustomer(uid) {
    this.customers = this.customers.filter(x => x.uid !== uid)
  },

  spawnCustomer() {
    // 「他」按节点现身：第 6 天首现，之后只在还款日（10/16/21/25/28/31）来；heat≥4 不肯再来
    // 每晚限一次，由 exSeenTonight 控制（startGrill 里重置）
    const heatNow = store.state.ledger.heat || 0
    const day = store.state.day
    const exDays = [6, 10, 16, 21, 25, 28, 31]
    const exDue = exDays.indexOf(day) >= 0
    const exAllowed = exDue && heatNow < 4 && !this.exSeenTonight &&
      store.state.unlockedCustomers.indexOf('exself') >= 0
    if (exAllowed) {
      const def = store.CUSTOMERS.find(x => x.id === 'exself')
      this.exSeenTonight = true
      this.spawnWith(def, '他来了 —— 旧夹克，两根，不加辣。')
      return
    }
    const pool = store.CUSTOMERS.filter(c =>
      store.state.unlockedCustomers.indexOf(c.id) >= 0 && c.id !== 'exself')
    if (!pool.length) return
    const weights = pool.map(c => (['blogger', 'boss'].indexOf(c.id) >= 0 ? 0.35 : 1))
    const total = weights.reduce((x, y) => x + y, 0)
    let r = Math.random() * total
    let def = pool[0]
    for (let i = 0; i < pool.length; i++) {
      r -= weights[i]
      if (r <= 0) { def = pool[i]; break }
    }
    this.spawnWith(def)
  },

  // 生成一位顾客（「他」的定点入场复用此法，附加一句专属气泡）
  spawnWith(def, tip) {
    const order = def.qty[0] + Math.floor(Math.random() * (def.qty[1] - def.qty[0] + 1))
    const viralBoost = this.event && this.event.type === 'viral' ? 2 : 1
    // 爆辣挑战订单：开关开启时才有顾客来挑战，并随机分配挡位
    let challenge = false
    let tier = null
    if (this.spiceOn && store.state.seasonings.indexOf('辣椒') >= 0 &&
        this.batchOrder.length > 0 && Math.random() < 0.5) {
      challenge = true
      tier = Math.floor(Math.random() * SPICE_TIERS.length)
    }
    const patience = def.patience / viralBoost * (challenge ? 1.3 : 1)
    const cust = {
      uid: this.uid++,
      def,
      orderLeft: order,
      patience,
      maxPatience: patience,
      leaving: false,
      challenge,
      tier
    }
    this.customers.push(cust)
    // 进场骚话气泡 + 入场闪光（气泡画在自己卡片下方，不抢占其他顾客的气泡位）
    cust.speech = { text: tip || ('来 ' + order + ' 根！'), life: tip ? 3.2 : 2.6 }
    cust.pop = 1
    if (tip) {
      this.notice(tip, 'good')
      store.markStoryFlag('exAppeared')
    }
    // 挑战单到来：弹出是否接受（弹窗被占用时由 update 每帧补弹）
    if (challenge) {
      cust.challengeAsked = false
      if (!this.modal) {
        cust.challengeAsked = true
        this.openChallengeModal(cust)
      }
    }
  },

  // ================= 结算 =================
  confirmClose() {
    this.modal = {
      m: {
        title: '收摊？',
        lines: ['现在收摊会按当前流水结算，进入下一天。'],
        confirmLabel: '收摊',
        confirmColor: '#d92b1f',
        cancelLabel: '继续烤'
      },
      onConfirm: () => { this.finishNight(true) }
    }
  },

  finishNight(partial) {
    const beforeStories = store.state.unlockedStories.slice()
    const beforeCustomers = store.state.unlockedCustomers.slice()

    store.checkUnlocks()
    store.checkStories()
    store.save()

    const newStory = store.state.unlockedStories.find(id => beforeStories.indexOf(id) < 0) || null
    const newCustomers = store.state.unlockedCustomers.filter(id => beforeCustomers.indexOf(id) < 0)

    // 人生事件进账 + 每夜状态重置
    const bonus = store.state.nextNight.payout || 0
    if (bonus) {
      store.state.money += bonus
      store.creditSweat(bonus) // 人生事件进账算正经来路，避免有钱却三选项都达标的死结
    }
    store.state.nextNight = { flow: 1, payout: 0 }

    // 基础净利：不含目标奖金。目标判定必须用基础值，否则奖金会自己喂自己达成条件。
    const baseProfit = this.night.revenue - this.night.cost - this.night.fines - this.night.bets + bonus

    // 今晚小目标：达成发奖金（修复诊断 P0-5：奖金先计入流水口径，净利=余额变化）
    let goalDone = false
    let goalBonus = 0
    if (this.goal) {
      goalDone = this.goal.type === 'served'
        ? this.night.served >= this.goal.n
        : this.goal.type === 'perfect'
          ? this.night.perfect >= this.goal.n
          : baseProfit >= this.goal.n
      if (goalDone) {
        goalBonus = this.goal.bonus
        store.state.money += goalBonus
        store.creditSweat(goalBonus) // 血汗钱：目标奖金
      }
    }
    this.night.goalBonus = goalBonus
    const profit = baseProfit + goalBonus

    store.state.nights++
    store.state.totalServed += this.night.served
    store.state.totalRevenue += this.night.revenue
    store.state.totalProfit += profit
    store.state.badReviews += this.night.bad
    store.state.day++
    store.state.lastNight = {
      day: store.state.day - 1,
      weather: this.weather,
      partial,
      revenue: this.night.revenue,
      cost: this.night.cost,
      fines: this.night.fines,
      bets: this.night.bets,
      served: this.night.served,
      perfect: this.night.perfect,
      bad: this.night.bad,
      profit,
      bonus,
      goalBonus,
      goal: this.goal ? { ...this.goal, done: goalDone } : null,
      newStory,
      newCustomers
    }
    store.save()
    SM.G.go('settle')
  },

  notice(text, type) {
    this.notices.push({ text, type: type || 'good', life: 1.6 })
    if (this.notices.length > 3) this.notices.shift()
  },

  // 暂停 / 继续：暂停时弹出故事弹窗（烤肠与暗盘的拉扯、老刘的勾诱），整夜冻结
  togglePause() {
    if (this.paused) { this.paused = false; return }
    this.paused = true
    audio.sizzleOff()
    const story = PAUSE_STORIES[Math.floor(Math.random() * PAUSE_STORIES.length)]
    this.pauseModal = {
      m: {
        title: '夜色正浓 · 烤架与暗盘之间',
        lines: story,
        buttons: ['回去继续烤'],
        buttonColors: ['#e0452f'],
        buttonSize: 15
      },
      onButton: () => { this.paused = false }
    }
  },

  // 补货按钮首次指引（烤盘空 + 仓库 0 时触发）
  sausGuideSteps() {
    const self = this
    return [
      {
        text: '烤盘空了，仓库也是 0——今晚要停摆啦！点「补货」花 1 元/根进货，库存上限随仓库升级变大。',
        rect() { return self.L && self.L.buySaus }
      }
    ]
  },
  finishSausGuide() {
    this.sausGuide = null
    store.state.guides.gameReplenish = true
    store.save()
  },

  // ================= 触摸 =================
  down(x, y) {
    if (this.modal || this.buyModal) return
    this.press = { x, y }
    if (this.mode === 'bullet' && this.bullet) {
      this.bullet.lastX = x
      this.bullet.lastY = y
      return
    }
  },

  move(x, y) {
    if (this.modal || this.buyModal || this.mode !== 'bullet' || !this.bullet) return
    const b = this.bullet
    if (b.type === 'spice') this.sprinkleAt(x, y)
    else this.cutAt(x, y) // cut / allin（一锅出）都走划动撒料
  },

  up(x, y) {
    // 补货弹窗优先
    if (this.buyModal) {
      this.buyModalTouch(x, y)
      return
    }
    if (this.modal) {
      const r = ui.modalTouch(this.modal.m, this.modal.L, x, y)
      if (typeof r === 'number') {
        const cb = this.modal.onButton
        this.modal = null
        if (cb) cb(r)
      } else if (r === 'confirm') {
        const cb = this.modal.onConfirm
        this.modal = null
        if (cb) cb()
      } else if (r === 'cancel') {
        this.modal = null
      }
      return
    }
    // 暂停故事弹窗（优先于教学引导；点「回去继续烤」恢复）
    if (this.pauseModal) {
      const r = ui.modalTouch(this.pauseModal.m, this.pauseModal.L, x, y)
      if (typeof r === 'number') {
        const cb = this.pauseModal.onButton
        this.pauseModal = null
        if (cb) cb(r)
      }
      return
    }
    // 补货首次指引：接管点击（跳过按钮除外，任意点击推进）
    if (this.sausGuide) {
      if (this.L && this.L.sausGuideSkip && ui.hit(this.L.sausGuideSkip, x, y)) {
        this.finishSausGuide()
        return
      }
      this.sausGuide.idx++
      if (this.sausGuide.idx >= this.sausGuideSteps().length) this.finishSausGuide()
      this.press = null
      return
    }
    // 暂停/继续切换（顶部按钮：烤制画面内随时可点）
    if (this.mode === 'grill' && this.L && this.L.pause && ui.hit(this.L.pause, x, y)) {
      this.togglePause()
      return
    }
    // 新手引导：接管点击（跳过 / 继续文字步 / 教学步只放行目标操作）
    if (this.tut.on) {
      const st = this.tutStep()
      // 跳过按钮任何步骤（含划动撒料）都可点，必须在 bullet 拦截之前判
      if (this.L && this.L.tutSkip && ui.hit(this.L.tutSkip, x, y)) { this.tutFinish(); return }
      // 教学撒料步的「下一步」：结束子弹时间、交付结账（finishBullet 内自动进下一步）
      if (st.wait === 'cuts' && this.mode === 'bullet' && this.L && this.L.tutNextBtn && ui.hit(this.L.tutNextBtn, x, y)) {
        this.finishBullet()
        return
      }
      if (this.mode === 'bullet') return // 划动撒料交给 move
      if (st.wait === 'next') { this.tutNext(); return }
      if (st.wait === 'zone') {
        if (this.L && this.L.sell && ui.hit(this.L.sell, x, y)) this.onSellTap()
        else this.notice('等白线滑进黄/绿区，按左下角「撒 料」键！', 'bad')
        return
      }
      return
    }
    if (this.mode === 'bullet') return
    const p = this.press
    this.press = null
    if (!p || !this.L) return
    if (Math.abs(x - p.x) > 30 || Math.abs(y - p.y) > 30) return
    if (this.L.buySaus && ui.hit(this.L.buySaus, x, y)) { this.openBuyModal(); return }
    if (this.L.sell && ui.hit(this.L.sell, x, y)) { this.onSellTap(); return }
    if (this.L.spice && ui.hit(this.L.spice, x, y)) { this.onSpiceTap(); return }
    if (this.L.close && ui.hit(this.L.close, x, y)) this.confirmClose()
  },

  // 顶部横幅：夸张大字体（摆摊与撒料两个渲染分支共用）
  drawTopBanner(ctx, w, cy) {
    if (!this.topBanner) return
    const tbn = this.topBanner
    const life = tbn.life
    const ta = Math.min(1, life / 0.4)
    const pop = 1 + Math.max(0, life - 1.9) * 1.4 // 出现瞬间 1.4 倍砸下来
    const wob = Math.sin(life * 16) * 0.05
    // 字号自适应：按最长文本和弹出放大预缩，保证不超出视图
    const tSize = Math.max(16, Math.min(34, Math.floor((w - 56) / Math.max(1, tbn.text.length) / 1.35)))
    ctx.save()
    ctx.globalAlpha = ta
    ctx.translate(w / 2, cy)
    ctx.rotate(wob)
    ctx.scale(pop, pop)
    ui.setFont(ctx, tSize, 'bold')
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.lineJoin = 'round'
    // 黑色粗描边（漫画砸字感）
    ctx.lineWidth = Math.max(5, tSize * 0.26)
    ctx.strokeStyle = 'rgba(8,4,2,0.92)'
    ctx.strokeText(tbn.text, 0, 0)
    // 彩色辉光 + 金黄渐变填充
    ctx.shadowColor = tbn.color || '#ffd97a'
    ctx.shadowBlur = 18
    const g = ctx.createLinearGradient(0, -tSize * 0.6, 0, tSize * 0.6)
    g.addColorStop(0, '#fffbe8')
    g.addColorStop(0.45, '#ffe27a')
    g.addColorStop(1, tbn.color || '#ff9a3c')
    ctx.fillStyle = g
    ctx.fillText(tbn.text, 0, 0)
    ctx.shadowBlur = 0
    ctx.restore()
  },

  // ================= 渲染 =================
  render(ctx) {
    const G = SM.G
    const w = G.W, h = G.H

    if (this.mode === 'bullet' && this.bullet) {
      this.renderBullet(ctx, w, h)
      return
    }

    // 摆摊背景图：桌面边缘对齐，返回烤具应放的 y（-1=图未就绪）
    const tableY = bg.stall(ctx, w, h)
    if (tableY < 0) ui.bg(ctx, w, h)
    const L = this.L = {
      sgRects: [], customers: [],
      bar: null, close: null, sell: null, load: null, spice: null, buySaus: null
    }
    const pad = 10

    // ---------- HUD ----------
    ui.text(ctx, '第' + store.state.day + '晚 · ' + this.weather, pad, 22, { size: 12, color: '#b7a9c4' })
    const tb = { x: pad, y: 30, w: w * 0.46, h: 24 }
    ui.fillRR(ctx, tb.x, tb.y, tb.w, tb.h, 12, 'rgba(255,255,255,0.1)')
    const prog = Math.min(1, this.elapsed / NIGHT_LEN)
    const tg = ctx.createLinearGradient(tb.x, 0, tb.x + tb.w, 0)
    tg.addColorStop(0, ui.PAL.amber)
    tg.addColorStop(1, '#ff5a3c')
    ui.fillRR(ctx, tb.x, tb.y, Math.max(12, tb.w * prog), tb.h, 12, tg)
    const startMin = 18 * 60
    const m = startMin + Math.floor(prog * 8 * 60)
    const hh = Math.floor(m / 60) % 24
    const mm = m % 60
    const clock = (hh < 10 ? '0' : '') + hh + ':' + (mm < 10 ? '0' : '') + mm
    ui.text(ctx, clock, tb.x + tb.w / 2, tb.y + tb.h / 2 + 1, {
      size: 13, weight: 'bold', color: '#fff', align: 'center', baseline: 'middle'
    })
    ui.text(ctx, '¥' + fmt(store.state.money), w - pad, 26, {
      size: 24, weight: 'bold', color: ui.PAL.green, align: 'right', baseline: 'middle'
    })
    ui.text(ctx, '流水 ¥' + fmt(this.night.revenue), w - pad, 48, {
      size: 11, color: '#b7a9c4', align: 'right', baseline: 'middle'
    })
    // 香肠库存数（余额旁边）：没库存变红提醒，补货按钮在底部收摊旁边
    const stockN = store.state.sausageStock || 0
    ui.text(ctx, '肠×' + stockN + '/' + store.stockCap(), w - pad - 100, 26, {
      size: 13, weight: 'bold', color: stockN > 0 ? '#e8b96a' : '#ff6a5a',
      align: 'right', baseline: 'middle'
    })
    // （暂停按钮移到时机条行右端：顶部居中会被手机刘海/胶囊遮挡，见下方 L.pause）

    // ---------- 顾客队列 ----------
    // 信息泳道（375×667 基准，彼此不重叠）：
    //   顾客卡片 58–154 · 每顾客独立气泡 156–188 · 事件横幅 190–226 · 飘字 230+
    // 气泡宽度严格锁在本卡片内（相邻卡片间隔 8px）→ 多顾客同时说话也不横向互压；
    // 气泡最多两行、底边 ≤188 → 不与 190 起的事件横幅纵向重叠。
    const qy = 58
    const qh = 96
    if (!this.customers.length) {
      ui.text(ctx, '路灯亮了，等客人上前……', w / 2, qy + qh / 2, {
        size: 13, color: '#7a6f86', align: 'center', baseline: 'middle'
      })
    } else {
      const gap = 8
      const maxN = this.maxQueue()
      const cw = Math.min((w - pad * 2 - gap * (maxN - 1)) / maxN, 140)
      const totalW = cw * maxN + gap * (maxN - 1)
      const x0 = (w - totalW) / 2 // 固定整排位置：人数增减时已有卡片不移位
      this.customers.forEach((c, idx) => {
        const rect = { x: x0 + idx * (cw + gap), y: qy, w: cw, h: qh }
        L.customers.push({ c, rect })
        const ratio = c.patience / c.maxPatience
        // 新客入场金色闪光（一眼看到新客人来了）
        if (c.pop > 0) {
          ctx.save()
          ctx.globalAlpha = Math.min(1, c.pop)
          ui.strokeRR(ctx, rect.x - 4, rect.y - 4, rect.w + 8, rect.h + 8, 12, '#ffd97a', 3)
          ctx.restore()
        }
        // 卡片：更亮的暖底 + 金描边；耐心告急红框闪烁；挑战单金底
        const urgentC = ratio < 0.3 && !c.leaving
        ui.fillRR(ctx, rect.x, rect.y, rect.w, rect.h, 12,
          c.challenge ? 'rgba(210,31,16,0.22)' : 'rgba(255,244,214,0.14)')
        ui.strokeRR(ctx, rect.x, rect.y, rect.w, rect.h, 12,
          c.challenge ? '#ffd97a'
            : urgentC ? (Math.sin(SM.G.time * 9) > 0 ? '#ff6a5a' : 'rgba(255,106,90,0.4)')
            : 'rgba(255,215,120,0.5)', 1.5)
        ctx.save()
        if (c.leaving) ctx.globalAlpha = 0.4
        const ar = 18
        const ax = rect.x + rect.w / 2
        const ay = rect.y + 24
        ui.drawFace(ctx, c.def, ax, ay, ar, { skipMouth: true })
        ctx.save()
        ctx.strokeStyle = '#8a4a3a'
        ctx.lineWidth = 2
        ctx.lineCap = 'round'
        ctx.beginPath()
        if (ratio < 0.3) ctx.arc(ax, ay + 12, 5, Math.PI * 1.15, Math.PI * 1.85)
        else ctx.arc(ax, ay + 8, 5, Math.PI * 0.15, Math.PI * 0.85)
        ctx.stroke()
        ctx.restore()
        ui.text(ctx, c.def.name, ax, rect.y + 50, {
          size: 11, color: '#efe6f5', align: 'center', baseline: 'middle'
        })
        ui.text(ctx, '×' + c.orderLeft, ax, rect.y + 74, {
          size: 17, weight: 'bold', color: ui.PAL.gold, align: 'center', baseline: 'middle'
        })
        ui.bar(ctx, rect.x + 8, rect.y + rect.h - 11, rect.w - 16, 6, ratio, patienceColor(ratio))
        ctx.restore()

        // 每顾客独立气泡：宽度锁在本卡片内，最多两行，尾巴指向本人
        if (c.speech && !c.leaving) {
          const raw = String(c.speech.text || '')
          const size = 11
          const maxChars = Math.max(4, Math.floor((rect.w - 14) / size))
          const lines = []
          for (let i = 0; i < raw.length && lines.length < 2; i += maxChars) lines.push(raw.slice(i, i + maxChars))
          if (lines.length === 2 && raw.length > maxChars * 2) lines[1] = lines[1].slice(0, maxChars - 1) + '…'
          const bwi = Math.max(...lines.map(l => l.length)) * size + 14
          const bhi = lines.length * 13 + 6
          const bx = rect.x + rect.w / 2
          const by = rect.y + rect.h + 2
          const ta = Math.min(1, c.speech.life / 0.4)
          ctx.save()
          ctx.globalAlpha = ta
          ui.fillRR(ctx, bx - bwi / 2, by, bwi, bhi, 8, 'rgba(255,251,240,0.96)')
          ctx.fillStyle = 'rgba(255,251,240,0.96)'
          ctx.beginPath()
          ctx.moveTo(bx - 4, by)
          ctx.lineTo(bx + 4, by)
          ctx.lineTo(bx, by - 6)
          ctx.closePath()
          ctx.fill()
          lines.forEach((ln, i) => {
            ui.text(ctx, ln, bx, by + bhi / 2 - (lines.length - 1) * 6.5 + i * 13, {
              size, weight: 'bold', color: '#3a2a1a', align: 'center', baseline: 'middle'
            })
          })
          ctx.restore()
        }
      })
    }

    // ---------- 事件横幅（固定悬浮区，不挤动烤具/时机条） ----------
    // 烤具落在背景图的桌面上（tableY 由背景图算出；无背景图时退回 226）
    // 位置只由背景图决定，飘字/横幅/事件都不再影响它 —— 布局恒定不跳动
    const grillH = Math.max(190, Math.min(300, h * 0.30))
    const gyCap = h - 54 - 150 - grillH
    const gyBase = tableY > 0 ? tableY : 226
    const gy = Math.min(Math.max(gyBase, 190), Math.max(gyBase, gyCap))
    if (this.event) {
      const bh = 36
      // 事件横幅独占 190–226 泳道（原 192 起，正好压在顾客气泡上）
      const ey2 = 190
      const isCop = this.event.type === 'cop'
      const bg2 = ctx.createLinearGradient(0, ey2, w, ey2)
      if (isCop) { bg2.addColorStop(0, 'rgba(122,20,20,0.92)'); bg2.addColorStop(1, 'rgba(179,34,34,0.92)') }
      else { bg2.addColorStop(0, 'rgba(91,42,138,0.92)'); bg2.addColorStop(1, 'rgba(138,68,196,0.92)') }
      ui.fillRR(ctx, pad, ey2, w - pad * 2, bh, 12, bg2)
      const shake = Math.sin(G.time * 30) * 1.5
      const label = isCop ? '警笛声——城管来了！' : '探店网红架起了补光灯！'
      ui.text(ctx, label, pad + 14 + shake, ey2 + bh / 2, {
        size: 14, weight: 'bold', color: '#fff', baseline: 'middle'
      })
      if (isCop) {
        ui.text(ctx, this.event.remain.toFixed(1) + 's', pad + 14 + shake + 168, ey2 + bh / 2, {
          size: 12, color: 'rgba(255,255,255,0.85)', baseline: 'middle'
        })
        let status = ''
        if (this.event.mode === 'paused') status = '暂停接单中…'
        else if (this.event.mode === 'active') status = this.event.fined ? '已被罚款！' : '风险接单中…'
        if (status) {
          ui.text(ctx, status, w - pad - 14, ey2 + bh / 2, {
            size: 12, weight: 'bold', color: '#ffd97a', align: 'right', baseline: 'middle'
          })
        }
      }
    }

    // ---------- 飘字（固定从 y=230 起，位于事件横幅下方独立泳道） ----------
    ctx.save()
    let ny = 230
    // 最多画 3 条：飘字再多也只会在下方堆叠，盖住烤板/结果横幅
    for (const nt of this.notices.slice(0, 3)) {
      const a = Math.min(1, nt.life / 0.5)
      ctx.globalAlpha = a
      ui.text(ctx, nt.text, w / 2, ny, {
        size: 13, weight: 'bold',
        color: nt.type === 'bad' ? '#ff7a6a' : ui.PAL.green,
        align: 'center', baseline: 'middle'
      })
      ny += 20
    }
    ctx.restore()

    // ---------- 结果横幅（固定 y=308） ----------
    if (this.resultBanner) {
      const rb = this.resultBanner
      const a = Math.min(1, rb.life / 0.5)
      ctx.save()
      ctx.globalAlpha = a
      ui.fillRR(ctx, pad, 308, w - pad * 2, 38, 12, rb.color)
      ui.text(ctx, rb.text, w / 2, 327, {
        size: 15, weight: 'bold', color: '#fff', align: 'center', baseline: 'middle'
      })
      ctx.restore()
    }

    // 摆摊模式不画「出现XX肠」大字：它只在子弹时间出现（renderBullet 里画），
    // 此前残留绘制落在 y=64 正好压顾客卡片，已移除。

    // ---------- 铁板（真实烤板，单槽居中） ----------
    const gxx = pad
    const gyy = gy
    const gww = w - pad * 2
    ctx.save()
    ui.roundRect(ctx, gxx, gyy, gww, grillH, 14)
    ctx.clip()
    if (assets.grill) {
      // 单根时整盘铺满、第5槽对齐面板中心（560 宽新图，按旧 768 图等比换算：38/692 → 28/505）
      const sx0 = 28
      const sw0 = 505
      ctx.drawImage(assets.grill, sx0, GRILL_Y0, sw0, GRILL_Y1 - GRILL_Y0, gxx, gyy, gww, grillH)
    } else {
      ctx.fillStyle = '#221c18'
      ctx.fillRect(gxx, gyy, gww, grillH)
    }
    const hg = ctx.createLinearGradient(0, gyy, 0, gyy + grillH * 0.4)
    hg.addColorStop(0, 'rgba(255,140,60,0.10)')
    hg.addColorStop(1, 'rgba(255,140,60,0)')
    ctx.fillStyle = hg
    ctx.fillRect(gxx, gyy, gww, grillH * 0.4)
    ctx.restore()
    ui.strokeRR(ctx, gxx, gyy, gww, grillH, 14, '#0d0b0a', 2)

    const ip = 8
    const innerW = gww - ip * 2
    const innerH = grillH - ip * 2
    const cellH = innerH
    const cy0 = gyy + ip
    const t = G.time
    const availH = cellH - 16
    const slotCX = i => gxx + ((GRILL_SLOTS_X[i] - 38) / 692) * gww

    // 尺寸：竖着放，宽度受格宽限制
    const fitSize = () => {
      let bh2 = availH * 0.97
      let bw2 = bh2 * SAUSAGE_ASPECT
      const maxW = (GRILL_SLOT_HALF * 2 / 692) * gww * 0.92
      if (bw2 > maxW) { bw2 = maxW; bh2 = bw2 / SAUSAGE_ASPECT }
      return { bw2, bh2 }
    }

    // 操作格：每次上炉在8格里随机一根
    const activeSet = [this.activeSlot >= 0 && this.activeSlot < GRILL_SLOTS_X.length ? this.activeSlot : 4]
    const { bw2: sw, bh2: sh } = fitSize()
    for (let i = 0; i < GRILL_SLOTS_X.length; i++) {
      if (activeSet.indexOf(i) >= 0) continue
      const bi = this.batchOrder.indexOf(i)
      if (bi < 0 || bi <= this.batchDone) continue // 不在本批 / 已卖出：空格
      const scx = slotCX(i)
      this.drawSausage(ctx, scx - sw / 2, cy0 + (availH - sh) / 2, sw, sh, STOCK_SG, t)
    }

    // 操作格
    if (!this.sg) {
      for (const si of activeSet) {
        ui.text(ctx, this.replantT > 0 ? '换一根…' : '＋', slotCX(si), cy0 + cellH / 2, {
          size: 18, color: 'rgba(255,201,60,0.55)', align: 'center', baseline: 'middle'
        })
      }
    } else {
      const sg = this.sg
      const d = Math.min(130, (this.cookT / burnT()) * 130)
      sg.a = d
      const bw2 = sw
      const bh2 = sh
      for (const si of activeSet) {
        const acx = slotCX(si)
        const sx2 = acx - bw2 / 2
        const sy2 = cy0 + (availH - bh2) / 2
        if (si === 4) L.sgRects.push({ sg, rect: { x: sx2 - 6, y: sy2 - 8, w: bw2 + 12, h: bh2 + 26 } })

        // 烤具上不显示特殊效果（效果在撒料子弹时间出现）
        this.drawSausage(ctx, sx2, sy2, bw2, bh2, sg, t)

        if (si === 4) ui.bar(ctx, acx - bw2 * 0.5, sy2 + bh2 + 4, bw2, 5, d / 100, underColor(d))

        if (d > 95) {
          for (let k = 0; k < 2; k++) {
            const phase = ((t * 0.7) + k * 0.5 + si * 0.13) % 1
            const px = sx2 + bw2 * (k === 0 ? 0.35 : 0.65)
            const py = sy2 - 4 - phase * 18
            ctx.save()
            ctx.globalAlpha = (1 - phase) * 0.35
            ctx.fillStyle = '#cfcfcf'
            ctx.beginPath()
            ctx.arc(px, py, 5 + phase * 7, 0, Math.PI * 2)
            ctx.fill()
            ctx.restore()
          }
        }
      }
    }

    // 油花
    for (const b of this.bubbles) {
      const bx = gxx + ip + (b.x / 100) * innerW
      const by = gyy + grillH - ip - (b.y / 100) * innerH
      const a = Math.max(0, b.life / 0.9)
      ctx.save()
      ctx.globalAlpha = a
      ctx.fillStyle = '#ffdc82'
      ctx.beginPath()
      ctx.arc(bx, by, 3 + (1 - a) * 3, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
    }

    // ---------- 时机条（黄区固定随机 + 竖线扫动） ----------
    let hy = gyy + grillH + 10
    const hh2 = 46
    // 时机、撒料独占整行；爆辣挑战 + 收摊放下方一行
    const rowW = w - pad * 2
    // 行容器：深色玻璃质感（半透明，透出背景）
    const rowGrad = ctx.createLinearGradient(0, hy, 0, hy + hh2)
    rowGrad.addColorStop(0, 'rgba(34,27,21,0.55)')
    rowGrad.addColorStop(1, 'rgba(10,8,6,0.42)')
    ui.fillRR(ctx, pad, hy, rowW, hh2, 12, rowGrad)
    ui.strokeRR(ctx, pad, hy, rowW, hh2, 12, 'rgba(255,201,60,0.32)', 1)
    // 「时机」徽章
    ui.fillRR(ctx, pad + 6, hy + 8, 44, hh2 - 16, 8, 'rgba(0,0,0,0.55)')
    ui.strokeRR(ctx, pad + 6, hy + 8, 44, hh2 - 16, 8, 'rgba(255,201,60,0.45)', 1)
    ui.text(ctx, '时机', pad + 28, hy + hh2 / 2, {
      size: 13, weight: 'bold', color: '#ffd97a', align: 'center', baseline: 'middle'
    })
    // 轨道：深蓝霓虹胶囊管 + 两端蓝白双箭头（纯代码绘制）
    const rightW = 136 // 右侧预留：糊倒计时 + 暂停按钮
    const track = { x: pad + 56, y: hy + hh2 / 2 - 6, w: rowW - 56 - rightW, h: 12 }
    L.bar = track
    // 黄区 / 绿区几何（绿区居中在黄区里）
    const zw = track.w * zoneW()
    const zx = track.x + this.zoneX * track.w
    const gw = zw * 0.5
    const gx = zx + this.greenOff * (zw - gw)
    const gcx = gx + gw / 2
    const gcy = track.y + track.h / 2
    const tr = track.h / 2
    // ---- 轨道本体：深蓝渐变胶囊 + 霓虹蓝发光描边 ----
    ctx.save()
    ctx.shadowColor = 'rgba(80,150,255,0.75)'
    ctx.shadowBlur = 7
    const bgGrad = ctx.createLinearGradient(0, track.y, 0, track.y + track.h)
    bgGrad.addColorStop(0, '#1d3163')
    bgGrad.addColorStop(0.45, '#0c1633')
    bgGrad.addColorStop(0.55, '#0a1228')
    bgGrad.addColorStop(1, '#16264f')
    ui.fillRR(ctx, track.x, track.y, track.w, track.h, tr, bgGrad)
    ctx.restore()
    ui.strokeRR(ctx, track.x, track.y, track.w, track.h, tr, 'rgba(150,205,255,0.9)', 1.6)
    // 轨道中部微光带
    ctx.save()
    ui.roundRect(ctx, track.x, track.y, track.w, track.h, tr)
    ctx.clip()
    ctx.fillStyle = 'rgba(120,180,255,0.16)'
    ctx.fillRect(track.x, track.y + track.h * 0.34, track.w, 2)
    ctx.restore()
    // 两端蓝白双箭头（霓虹发光）
    const drawChev = (ax, dir) => {
      ctx.save()
      ctx.strokeStyle = '#d8ecff'
      ctx.lineWidth = 2.5
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      ctx.shadowColor = 'rgba(90,160,255,0.95)'
      ctx.shadowBlur = 6
      for (let k = 0; k < 2; k++) {
        const bx = ax + dir * k * 6
        ctx.beginPath()
        ctx.moveTo(bx + dir * 5, track.y + 3)
        ctx.lineTo(bx - dir * 1, gcy)
        ctx.lineTo(bx + dir * 5, track.y + track.h - 3)
        ctx.stroke()
      }
      ctx.restore()
    }
    drawChev(track.x + 12, -1)              // 左端 «
    drawChev(track.x + track.w - 12, 1)     // 右端 »
    // ---- 黄区：金色发光胶囊（两端橙、中间亮黄，光晕溢出） ----
    ctx.save()
    ctx.shadowColor = 'rgba(255,170,30,0.9)'
    ctx.shadowBlur = 10
    const yg = ctx.createLinearGradient(zx, 0, zx + zw, 0)
    yg.addColorStop(0, '#ff8c00')
    yg.addColorStop(0.18, '#ffb52e')
    yg.addColorStop(0.5, '#ffe97a')
    yg.addColorStop(0.82, '#ffb52e')
    yg.addColorStop(1, '#ff8c00')
    ui.fillRR(ctx, zx, track.y - 2, zw, track.h + 4, (track.h + 4) / 2, yg)
    ctx.restore()
    ui.fillRR(ctx, zx + 5, track.y - 1, zw - 10, 3, 1.5, 'rgba(255,255,230,0.65)') // 顶部高光
    // ---- 绿区：绿色发光胶囊（比黄区高一截）+ 中心星芒 ----
    const gh = track.h + 4
    const gyz = track.y - 2
    ctx.save()
    ctx.shadowColor = 'rgba(70,255,110,0.95)'
    ctx.shadowBlur = 14
    const ggr = ctx.createLinearGradient(gx, 0, gx + gw, 0)
    ggr.addColorStop(0, '#1fae35')
    ggr.addColorStop(0.2, '#4fe05a')
    ggr.addColorStop(0.5, '#c8ff9a')
    ggr.addColorStop(0.8, '#4fe05a')
    ggr.addColorStop(1, '#1fae35')
    ui.fillRR(ctx, gx, gyz, gw, gh, gh / 2, ggr)
    ctx.restore()
    ui.fillRR(ctx, gx + 4, gyz + 2, gw - 8, 3, 1.5, 'rgba(240,255,240,0.7)') // 顶部高光
    // 中心星芒：白核 + 竖横光线（呼吸脉动）
    ctx.save()
    ctx.globalAlpha = 0.75 + Math.sin(G.time * 6) * 0.25
    ctx.globalCompositeOperation = 'lighter'
    const core = ctx.createRadialGradient(gcx, gcy, 1, gcx, gcy, gh * 0.55)
    core.addColorStop(0, 'rgba(255,255,255,0.95)')
    core.addColorStop(0.35, 'rgba(220,255,220,0.45)')
    core.addColorStop(1, 'rgba(200,255,210,0)')
    ctx.fillStyle = core
    ctx.fillRect(gcx - gh * 0.55, gyz - 4, gh * 1.1, gh + 8)
    // 竖向光柱（中间亮、两端渐隐，略微溢出绿区）
    const vRay = ctx.createLinearGradient(0, gyz - 6, 0, gyz + gh + 6)
    vRay.addColorStop(0, 'rgba(255,255,255,0)')
    vRay.addColorStop(0.5, 'rgba(255,255,255,0.95)')
    vRay.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = vRay
    ctx.fillRect(gcx - 1.5, gyz - 6, 3, gh + 12)
    // 横向光线
    const hRay = ctx.createLinearGradient(gcx - gw * 0.5, 0, gcx + gw * 0.5, 0)
    hRay.addColorStop(0, 'rgba(255,255,255,0)')
    hRay.addColorStop(0.5, 'rgba(255,255,255,0.9)')
    hRay.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = hRay
    ctx.fillRect(gcx - gw * 0.5, gcy - 1.5, gw, 3)
    ctx.restore()
    // 圆润胶囊滑块（半透明白 + 发光）
    if (this.batchActive() || this.sg) {
      // 圆润胶囊滑块（半透明白 + 发光，不再是方的）
      const kx = track.x + this.lineX * track.w
      const inZone = this.zoneHit() > 0
      const ly0 = track.y - 2
      const pillH = track.h + 4
      ctx.save()
      ctx.globalAlpha = 0.85
      ctx.shadowColor = inZone ? 'rgba(255,233,168,0.95)' : 'rgba(255,255,255,0.85)'
      ctx.shadowBlur = inZone ? 14 : 7
      ui.fillRR(ctx, kx - 2, ly0, 4, pillH, 2, '#ffffff')
      ctx.restore()
      // 顶部圆头把手
      ctx.save()
      ctx.globalAlpha = 0.95
      ctx.shadowColor = inZone ? 'rgba(255,215,120,0.9)' : 'rgba(255,255,255,0.8)'
      ctx.shadowBlur = 8
      ctx.fillStyle = '#ffffff'
      ctx.beginPath()
      ctx.arc(kx, ly0, 3.5, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
    }
    // 糊倒计时（暂停按钮左侧）
    const remain = this.sg ? Math.max(0, burnT() - this.cookT) : 0
    ui.text(ctx, '糊 ' + remain.toFixed(1) + 's', pad + rowW - 62, hy + hh2 / 2, {
      size: 13, weight: 'bold', color: remain < 2 ? '#ff5a3c' : '#b7a9c4',
      align: 'right', baseline: 'middle'
    })
    // 暂停按钮（时机条行右端：不被刘海/胶囊遮挡，随时可点）
    L.pause = ui.button(ctx, pad + rowW - 58, hy + 7, 54, hh2 - 14, this.paused ? '继续 ▶' : '暂停', {
      bg: this.paused ? '#e0452f' : 'rgba(0,0,0,0.55)',
      border: 'rgba(255,215,120,0.55)', color: '#ffe9a8', size: 13, radius: 10
    })
    hy += hh2 + 8

    // ---------- 撒料按钮（左下格，与收摊同排 2×2 对齐） ----------
    const sellW = rowW
    L.sell = ui.button(ctx, pad, hy, sellW, 48, '撒 料', {
      bg: '#e0452f', border: '#ffd97a', color: '#fff', size: 17, radius: 13
    })
    // 呼吸金边：提示一直可点
    ctx.save()
    ctx.globalAlpha = 0.35 + Math.sin(G.time * 5) * 0.25
    ui.strokeRR(ctx, pad, hy, sellW, 48, 13, '#ffd97a', 2)
    ctx.restore()

    hy += 48 + 8

    // 第三行：爆辣挑战（左）+ 收摊（中）+ 补货（右）
    const spiceOn = this.spiceOn
    const w1 = Math.round(rowW * 0.4)
    const w23 = Math.round((rowW - w1 - 16) / 2)
    const spiceX = pad
    const spiceY = hy
    const spiceH = 40
    L.spice = { x: spiceX, y: spiceY, w: w1, h: spiceH }
    ui.fillRR(ctx, spiceX, spiceY, w1, spiceH, 13, 'rgba(210,31,16,0.95)')
    ui.strokeRR(ctx, spiceX, spiceY, w1, spiceH, 13,
      spiceOn ? '#ffd97a' : 'rgba(255,255,255,0.3)', 1)
    const spiceColor = '#ffe9c9'
    ;['爆', '辣', '挑', '战'].forEach((ch, i) => {
      ui.text(ctx, ch, spiceX + 16 + i * 20, spiceY + spiceH / 2, {
        size: 14, weight: 'bold', color: spiceColor, align: 'center', baseline: 'middle'
      })
    })
    ui.text(ctx, spiceOn ? '开' : '关', spiceX + w1 - 24, spiceY + spiceH / 2, {
      size: 14, weight: 'bold', color: spiceOn ? '#ffd97a' : '#ffd0c0',
      align: 'center', baseline: 'middle'
    })
    if (spiceOn) {
      // 开启时呼吸光晕
      const a = 0.35 + Math.sin(G.time * 5) * 0.25
      ctx.save()
      ctx.globalAlpha = a
      ui.strokeRR(ctx, spiceX, spiceY, w1, spiceH, 13, '#ffd97a', 2)
      ctx.restore()
    }
    // 收摊：第三行中格
    L.close = ui.button(ctx, spiceX + w1 + 8, spiceY, w23, spiceH, '收摊', {
      bg: 'rgba(0,0,0,0.55)', border: 'rgba(255,255,255,0.25)', color: '#cfc3da', size: 15, radius: 13
    })
    // 补货：第三行右格（点开弹窗输入数量买肠）
    const stockNow = store.state.sausageStock || 0
    L.buySaus = ui.button(ctx, spiceX + w1 + w23 + 16, spiceY, w23, spiceH,
      '补货 ' + stockNow + '/' + store.stockCap(), {
      bg: stockNow > 0 ? 'rgba(20,46,30,0.85)' : 'rgba(194,43,29,0.9)',
      border: 'rgba(255,201,60,0.45)', color: '#ffe9a8', size: 13, radius: 13
    })
    hy += spiceH + 8

    // 提示（连续绿区显示狂暴进度；引导期/平时顺带展示今晚目标）
    const streak = this.greenStreak > 0 ? '狂暴 ' + this.greenStreak + '/10 · ' : ''
    const goalTxt = this.goal && this.greenStreak === 0 ? '目标：' + this.goal.text + ' · 奖金¥' + this.goal.bonus + ' · ' : ''
    ui.text(ctx, streak + goalTxt + '看准时机点「撒料」，下面开关联爆辣挑战', w / 2, hy + 8, {
      size: 11, color: this.greenStreak > 0 ? '#ffd97a' : ui.PAL.dim,
      align: 'center', baseline: 'middle'
    })

    // ---------- 暂停遮罩（半透明压暗，重画暂停按钮保证可点） ----------
    if (this.paused) {
      ctx.fillStyle = 'rgba(4,2,8,0.45)'
      ctx.fillRect(0, 0, w, h)
      ui.text(ctx, '已暂停 · 夜市时间冻结', w / 2, h / 2 - 18, {
        size: 20, weight: 'bold', color: '#ffd97a', align: 'center', baseline: 'middle'
      })
      ui.text(ctx, '顾客 / 烤制 / 倒计时全部暂停', w / 2, h / 2 + 6, {
        size: 13, color: '#efe6f5', align: 'center', baseline: 'middle'
      })
      // 继续按钮（屏幕中央大按钮，不被刘海遮挡）
      L.pause = ui.button(ctx, w / 2 - 75, h / 2 + 30, 150, 46, '继续 ▶', {
        bg: '#e0452f', border: '#ffd97a', color: '#fff', size: 17, radius: 23
      })
    }

    // ---------- 模态 ----------
    if (this.modal) {
      this.modal.L = ui.modalLayout(w, h, this.modal.m)
      ui.drawModal(ctx, w, h, this.modal.m, this.modal.L)
    }

    // ---------- 新手引导（最上层） ----------
    if (this.tut.on) this.drawTut(ctx, w, h, L)
    // 补货弹窗（最上层）
    if (this.buyModal) this.drawBuyModal(ctx, w, h)
    // 暂停故事弹窗（真正的最顶层，盖过教学遮罩）
    if (this.paused && this.pauseModal) {
      this.pauseModal.L = ui.modalLayout(w, h, this.pauseModal.m)
      ui.drawModal(ctx, w, h, this.pauseModal.m, this.pauseModal.L)
    }
    // 补货首次指引（最上层，暂停时不显示）
    if (this.sausGuide && !this.paused) {
      const steps = this.sausGuideSteps()
      const stp = steps[this.sausGuide.idx]
      this.L.sausGuideSkip = ui.drawGuide(ctx, w, h, {
        text: stp.text, rect: stp.rect ? stp.rect() : null,
        idx: this.sausGuide.idx, total: steps.length, time: G.time
      })
    }
  },

  // ================= 子弹时间渲染 =================
  renderBullet(ctx, w, h) {
    const G = SM.G
    const b = this.bullet
    this.drawBulletBg(ctx, w, h)
    this.drawTopBanner(ctx, w, h * 0.30) // 撒料模式也画「出现 XX肠」大字

    // 倒计时（狂暴模式变红 + 标签）
    if (b.fury) {
      ui.text(ctx, '狂 暴 模 式', w / 2, h * 0.052, {
        size: 22, weight: 'bold', color: '#ff5a3c',
        align: 'center', baseline: 'middle'
      })
    }
    const timeColor = b.fury ? '#ff7a5c' : b.green ? '#7fe0a0' : '#ffd97a'
    // 教学撒料步不限时：显示「练习中」代替秒数
    const tutCuts = this.tut.on && this.tutStep().wait === 'cuts'
    ui.text(ctx, tutCuts ? '练 习 中' : b.timeLeft.toFixed(1) + 's', w / 2, h * 0.115, {
      size: tutCuts ? 30 : 44, weight: 'bold', color: timeColor,
      align: 'center', baseline: 'middle'
    })

    // 顾客骚话气泡
    if (this.taunt) {
      const ta = Math.min(1, this.taunt.life / 0.3)
      const tw = Math.min(w - 60, this.taunt.text.length * 15 + 36)
      ctx.save()
      ctx.globalAlpha = ta
      ui.fillRR(ctx, (w - tw) / 2, h * 0.175, tw, 34, 17, 'rgba(8,6,12,0.78)')
      ui.strokeRR(ctx, (w - tw) / 2, h * 0.175, tw, 34, 17, 'rgba(255,201,60,0.4)', 1)
      ui.text(ctx, this.taunt.text, w / 2, h * 0.175 + 17, {
        size: 14, weight: 'bold', color: '#ffe9c9',
        align: 'center', baseline: 'middle'
      })
      ctx.restore()
    }

    // 香肠（居中放大，带浮动/摆动/受击晃动的运动感；不画划痕）
    // 一锅出：多根并排（rects），普通模式单根
    const rects = b.rects || [this.bulletRect(w, h)]
    const cx = w / 2
    const cy = h / 2
    const fake = {
      side: 0, a: b.frozenD, b: 0, cuts: 0,
      toppings: [], special: b.type === 'allin' ? null : (b.sgSpecial || null)
    }
    const shake = b.shake || 0
    const isJump = fake.special === 'jump'
    const isSpin = fake.special === 'spin'
    const bob = Math.sin(b.clock * 2.6) * 5 + (isJump ? -Math.abs(Math.sin(b.clock * (b.grade >= 2 ? 10 : 7))) * (b.grade >= 2 ? 17 : b.grade >= 1 ? 14 : 12) : 0)
    const sway = Math.sin(b.clock * 1.7) * 0.06 + (isSpin ? Math.sin(b.clock * (b.grade >= 2 ? 8 : b.grade >= 1 ? 6.2 : 5)) * (b.grade >= 2 ? 0.78 : b.grade >= 1 ? 0.68 : 0.6) : 0)
    ctx.save()
    ctx.translate(
      cx + (b.kickX || 0) + (shake > 0 ? Math.sin(b.clock * 55) * 4 * shake : 0),
      cy + bob + (b.kickY || 0)
    )
    ctx.rotate(sway + (shake > 0 ? Math.sin(b.clock * 60) * 0.12 * shake : 0))
    ctx.scale(b.scale, b.scale)
    ctx.translate(-cx, -cy)
    // 多根并排循环（一锅出），普通模式 rects 只有 1 根
    for (let ri = 0; ri < rects.length; ri++) {
    const r = rects[ri]
    this.drawSausage(ctx, r.x, r.y, r.w, r.h, fake, b.clock, true, b.grade || 0)
    // 撒料效果：随机调料落在肠身上（粉=颗粒 / 酱=小长条）
    const seas = (b.type === 'allin' && b.multiSeasons) ? b.multiSeasons[ri] : b.seasons
    if ((b.type === 'cut' || b.type === 'allin') && seas && seas.length) {
      ctx.save()
      const bodyH2 = r.h * 0.75 // 肠身（下部16%是签子）
      ui.roundRect(ctx, r.x, r.y, r.w, bodyH2, r.w * 0.45)
      ctx.clip()
      const srand2 = (i) => {
        const v = Math.sin(i * 127.1 + 311.7) * 43758.5453
        return v - Math.floor(v)
      }
      const n = Math.min(seas.length, 40)
      for (let k = 0; k < n; k++) {
        const nm = seas[seas.length - n + k] // 画最近撒的
        const sinfo = store.SEASONINGS.find(z => (z.name || z.id) === nm) || store.SEASONINGS[0]
        if ((b.grade || 0) >= 2) { ctx.shadowColor = sinfo.color; ctx.shadowBlur = 6 } // 完美：颗粒带光
        const s0 = k * 91 + 17
        const px = r.x + srand2(s0) * r.w
        const py = r.y + srand2(s0 + 53) * bodyH2
        const pr = 1.5 + srand2(s0 + 89) * 2.3
        ctx.globalAlpha = 0.92
        ctx.fillStyle = sinfo.color
        ctx.beginPath()
        if (sinfo.kind === 'sauce') {
          ctx.ellipse(px, py, pr * 1.9, pr * 0.85, srand2(s0 + 7) * 3, 0, Math.PI * 2)
        } else {
          ctx.arc(px, py, pr, 0, Math.PI * 2)
        }
        ctx.fill()
      }
      ctx.restore()
    }
    // 撒辣：辣椒只覆盖肠身（签子不沾辣）——红晕 + 颗粒，越叠越辣
    if (b.type === 'spice' && b.layers > 0) {
      ctx.save()
      const bodyH = r.h * 0.75 // 肠身（下部16%是签子，不沾辣）
      ui.roundRect(ctx, r.x, r.y, r.w, bodyH, r.w * 0.45)
      ctx.clip()
      // 红晕
      ctx.fillStyle = 'rgba(214,42,20,' + Math.min(0.45, b.layers * 0.06) + ')'
      ctx.fillRect(r.x, r.y, r.w, bodyH)
      // 辣椒颗粒（确定性伪随机，层越多越密）
      const srand = (i) => {
        const v = Math.sin(i * 127.1 + 311.7) * 43758.5453
        return v - Math.floor(v)
      }
      const drawN = Math.min(b.layers, 20) // 层数无限，视觉最多画最近20层
      for (let k = b.layers - drawN; k < b.layers; k++) {
        for (let i = 0; i < 26; i++) {
          const s0 = k * 97 + i
          const px = r.x + srand(s0) * r.w
          const py = r.y + srand(s0 + 53) * bodyH
          const pr = 1.4 + srand(s0 + 89) * 2.4
          ctx.fillStyle = (s0 % 3 === 0) ? 'rgba(255,110,70,0.9)' : 'rgba(198,26,14,0.9)'
          ctx.beginPath()
          ctx.arc(px, py, pr, 0, Math.PI * 2)
          ctx.fill()
        }
      }
      ctx.restore()
    }
    } // 多根循环结束
    ctx.restore()

    // 绿心暴击动画：切在绿色正中 → 烤肠上弹出「暴击！」
    if (this.critFx) {
      const cf = this.critFx
      const pr = Math.max(0, Math.min(1, 1 - cf.life / 0.9))
      const al = cf.life < 0.3 ? cf.life / 0.3 : 1
      ctx.save()
      ctx.globalAlpha = al
      ctx.translate(cx, h / 2 - rects[0].h * 0.38 - pr * 40)
      const csc = 0.6 + pr * 0.8
      ctx.scale(csc, csc)
      ctx.shadowColor = 'rgba(255,60,30,0.95)'
      ctx.shadowBlur = 18
      ui.text(ctx, '暴击！', 0, 0, {
        size: 40, weight: 'bold', color: '#ffe98a',
        align: 'center', baseline: 'middle'
      })
      ctx.shadowBlur = 0
      // 冲击环
      ctx.strokeStyle = 'rgba(255,200,90,' + ((1 - pr) * 0.85).toFixed(3) + ')'
      ctx.lineWidth = 3
      ctx.beginPath()
      ctx.arc(0, 0, 30 + pr * 60, 0, Math.PI * 2)
      ctx.stroke()
      ctx.restore()
    }

    // 金色光弧（撒料轨迹：外层金光 + 内芯亮线）
    if (b.trail && b.trail.length > 1) {
      ctx.save()
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      ctx.shadowColor = 'rgba(255,190,70,0.95)'
      ctx.shadowBlur = 10
      for (let i = 1; i < b.trail.length; i++) {
        const p0 = b.trail[i - 1]
        const p1 = b.trail[i]
        const age = (b.clock - p1.t) / 0.22
        const a = Math.max(0, 1 - age)
        // 外层金弧（粗、透）
        ctx.globalAlpha = a * 0.5
        ctx.strokeStyle = '#ffb52e'
        ctx.lineWidth = 3 + a * 9
        ctx.beginPath()
        ctx.moveTo(p0.x, p0.y)
        ctx.lineTo(p1.x, p1.y)
        ctx.stroke()
        // 内芯亮金线（细、亮）
        ctx.globalAlpha = a * 0.95
        ctx.strokeStyle = '#fff3c4'
        ctx.lineWidth = 1.5 + a * 3
        ctx.beginPath()
        ctx.moveTo(p0.x, p0.y)
        ctx.lineTo(p1.x, p1.y)
        ctx.stroke()
      }
      ctx.restore()
    }
    // 指尖调料瓶：顺着轨迹向前倾倒
    if (b.trail.length) {
      const tip = b.trail[b.trail.length - 1]
      const prev = b.trail[Math.max(0, b.trail.length - 4)]
      const tang = Math.atan2(tip.y - prev.y, tip.x - prev.x)
      ctx.save()
      ctx.translate(tip.x, tip.y)
      ctx.rotate(tang + Math.PI / 2)
      ctx.globalAlpha = 0.9
      ui.fillRR(ctx, -5, -22, 10, 17, 3, '#9a6a35')   // 瓶身
      ui.fillRR(ctx, -3, -26, 6, 6, 2, '#ffd97a')     // 瓶口
      ctx.fillStyle = 'rgba(255,255,255,0.35)'
      ctx.fillRect(-3, -20, 2.5, 12)                  // 瓶身高光
      ctx.restore()
    }
    // 斩击闪光：命中瞬间沿刀向炸开的白色刀痕
    if (b.flash && b.clock - b.flash.t < 0.18) {
      const fa = 1 - (b.clock - b.flash.t) / 0.18
      ctx.save()
      ctx.translate(b.flash.x, b.flash.y)
      ctx.rotate(b.flash.ang)
      ctx.globalAlpha = fa
      ctx.strokeStyle = '#fffbe8'
      ctx.lineCap = 'round'
      ctx.shadowColor = '#ffd97a'
      ctx.shadowBlur = 14
      ctx.lineWidth = 2 + fa * 8
      const len = 70 + (1 - fa) * 50
      ctx.beginPath()
      ctx.moveTo(-len / 2, 0)
      ctx.lineTo(len / 2, 0)
      ctx.stroke()
      // 十字星芒
      ctx.lineWidth = 1.5 + fa * 3
      ctx.beginPath()
      ctx.moveTo(-len * 0.3, 0); ctx.lineTo(len * 0.3, 0)
      ctx.moveTo(0, -len * 0.22); ctx.lineTo(0, len * 0.22)
      ctx.stroke()
      ctx.restore()
    }

    // 粒子（+0.1 飘字 / 圆点 / 立体肠块）
    for (const p of this.particles) {
      ctx.save()
      ctx.globalAlpha = Math.max(0, Math.min(1, p.life / 0.4))
      if (p.kind === 'text') {
        // +0.1 飘字：弹出放大 → 上浮淡出
        const s = 1 + Math.max(0, p.life - 0.75) * 1.6
        ctx.translate(p.x, p.y)
        ctx.scale(s, s)
        ui.setFont(ctx, 30, 'bold')
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.lineWidth = 5
        ctx.lineJoin = 'round'
        ctx.strokeStyle = 'rgba(50,18,4,0.9)'
        ctx.strokeText(p.text, 0, 0)
        ctx.fillStyle = p.color || '#ffd97a'
        ctx.fillText(p.text, 0, 0)
      } else {
        ctx.fillStyle = p.color
        if (p.size >= 2.6) {
          // 大颗粒碎屑：旋转的小方块（近处大颗粒）
          ctx.save()
          ctx.translate(p.x, p.y)
          ctx.rotate(p.rot || 0)
          ctx.fillRect(-p.size, -p.size * 0.6, p.size * 2, p.size * 1.2)
          ctx.restore()
        } else {
          // 细碎粉尘：小圆点（远处细粉）
          ctx.beginPath()
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2)
          ctx.fill()
        }
      }
      ctx.restore()
    }

    // 计数
    if (b.type === 'allin') {
      const earnedA = (b.seasonBonus || 0).toFixed(1)
      ui.text(ctx, '一锅出 · ' + b.rects.length + ' 根 · ' + b.cuts + ' 次', w / 2, h * 0.74, {
        size: 24, weight: 'bold', color: '#ffd97a',
        align: 'center', baseline: 'middle'
      })
      ui.text(ctx, '撒料附加 +' + earnedA + ' 元 · 划过去就撒上', w / 2, h * 0.78, {
        size: 16, weight: 'bold', color: '#f5e6b8',
        align: 'center', baseline: 'middle'
      })
    } else if (b.type === 'cut') {
      const kinds = Math.max(1, new Set(b.seasons || []).size)
      const earned = (b.cuts * 0.1 * kinds).toFixed(1)
      // 教学撒料步：底部被引导气泡占住，计数字移到烤肠上方小字显示，规则行省掉（气泡里已讲）
      const tutCuts = this.tut.on && this.tutStep().wait === 'cuts'
      // COMBO 连击显示：连击 5 起亮出，金色闪烁
      if ((b.combo || 0) >= 5 && !tutCuts) {
        ctx.save()
        ctx.globalAlpha = 0.7 + 0.3 * Math.sin(G.time * 10)
        ui.text(ctx, 'COMBO ×' + b.combo, w / 2, h * 0.715, {
          size: 28, weight: 'bold', color: '#ffb020',
          align: 'center', baseline: 'middle'
        })
        ctx.restore()
      }
      // 计数字保持底部原位（教学时气泡贴底，只轻微上移让位）
      ui.text(ctx, b.cuts + ' 次  +' + earned + ' 元', w / 2, tutCuts ? h * 0.74 : h * 0.78, {
        size: 46, weight: 'bold', color: '#ffd97a',
        align: 'center', baseline: 'middle'
      })
      if (!tutCuts) {
        ui.text(ctx, '基础 ' + store.sausagePrice() + ' 元 + 每撒一次 +' + (0.1 * kinds).toFixed(1) + ' 元（' + kinds + ' 种调料）', w / 2, h * 0.85, {
          size: 15, color: '#ffe9b0', align: 'center', baseline: 'middle'
        })
      }
    } else {
      const tier = SPICE_TIERS[b.tier != null ? b.tier : SPICE_TIERS.length - 1]
      // 拉锯条：条贴在烤肠正下方，标签在条下方两侧，大数字与说明依次下移（互不重叠）
      const barX = 34
      const barY = h * 0.765
      const barW = w - 68
      const barH = 13
      ui.fillRR(ctx, barX, barY, barW, barH, barH / 2, 'rgba(70,110,150,0.55)')
      const pw = Math.max(barH, barW * (b.pushPos || 0))
      const pg = ctx.createLinearGradient(barX, 0, barX + pw, 0)
      pg.addColorStop(0, '#ff9a3c')
      pg.addColorStop(1, '#d21f10')
      ui.fillRR(ctx, barX, barY, pw, barH, barH / 2, pg)
      // 前锋白光竖线
      ctx.fillStyle = 'rgba(255,255,255,0.9)'
      ctx.fillRect(barX + pw - 2, barY - 2, 4, barH + 4)
      // 打满耐辣线：金边呼吸爆闪（不提前结束，继续撒赚奖励层）
      if (b.layers >= b.defendBase) {
        ctx.save()
        ctx.globalAlpha = 0.55 + 0.45 * Math.sin(G.time * 12)
        ui.strokeRR(ctx, barX - 3, barY - 3, barW + 6, barH + 6, (barH + 6) / 2, '#ffd97a', 2.5)
        ctx.restore()
      }
      ui.text(ctx, '你的辣度 ' + b.layers, barX + 4, barY + barH + 12, {
        size: 12, weight: 'bold', color: '#ff9a7a', baseline: 'middle'
      })
      ui.text(ctx, '他的耐辣 ' + tier.base + ' 层', barX + barW - 4, barY + barH + 12, {
        size: 12, weight: 'bold', color: '#9fc3e8', align: 'right', baseline: 'middle'
      })
      ui.text(ctx, '【' + tier.name + '】辣度 x' + b.layers, w / 2, h * 0.835, {
        size: 44, weight: 'bold', color: b.layers >= tier.base ? '#ff5a3c' : '#ff9a7a',
        align: 'center', baseline: 'middle'
      })
      const extra = Math.max(0, b.layers - tier.base)
      ui.text(ctx, '滑动撒辣椒！撒够 ' + tier.base + ' 层赢挑战' + (extra > 0 ? '，已超' + extra + '层，每层 +' + (10 * tier.betMult) + '元' : '，每多1层多赚钱'), w / 2, h * 0.9, {
        size: 14, color: '#ffd0c0', align: 'center', baseline: 'middle'
      })
    }

    // ---------- 新手引导（最上层，撒料步；传 L 存跳过按钮命中区） ----------
    if (this.tut.on) this.drawTut(ctx, w, h, this.L)
  },

  // 冲刺集中线背景 + 冲刺速度线
  drawBulletBg(ctx, w, h) {
    const t = SM.G.time
    const cx = w / 2
    const cy = h * 0.44
    // 底色：优先用切肠背景图（围观人群+冲刺速度线）
    if (!bg.cover(ctx, 'cut', w, h)) {
      ctx.fillStyle = '#1a0d06'
      ctx.fillRect(0, 0, w, h)
    }
    // 压暗一层，突出香肠
    ctx.fillStyle = 'rgba(10,5,3,0.35)'
    ctx.fillRect(0, 0, w, h)
    // 放射集中线（日漫冲刺感）
    ctx.save()
    ctx.translate(cx, cy)
    ctx.rotate(t * 0.12)
    const maxR = Math.hypot(w, h)
    for (let i = 0; i < 24; i++) {
      const a0 = (i * 15) * Math.PI / 180
      const a1 = a0 + (7 + (i % 3) * 2) * Math.PI / 180
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,90,40,0.16)' : 'rgba(255,190,70,0.10)'
      ctx.beginPath()
      ctx.moveTo(0, 0)
      ctx.lineTo(Math.cos(a0) * maxR, Math.sin(a0) * maxR)
      ctx.lineTo(Math.cos(a1) * maxR, Math.sin(a1) * maxR)
      ctx.closePath()
      ctx.fill()
    }
    ctx.restore()
    // 冲刺速度短线
    for (let i = 0; i < 10; i++) {
      const ph = (t * 2.2 + i * 0.37) % 1
      const ang = (i / 10) * Math.PI * 2 + t * 0.4
      const r0 = 130 + ph * 260
      ctx.save()
      ctx.globalAlpha = (1 - ph) * 0.7
      ctx.strokeStyle = '#fff'
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.moveTo(cx + Math.cos(ang) * r0, cy + Math.sin(ang) * r0)
      ctx.lineTo(cx + Math.cos(ang) * (r0 + 46), cy + Math.sin(ang) * (r0 + 46))
      ctx.stroke()
      ctx.restore()
    }
    // 暗角
    const vg = ctx.createRadialGradient(cx, cy, Math.min(w, h) * 0.3, cx, cy, Math.max(w, h) * 0.75)
    vg.addColorStop(0, 'rgba(0,0,0,0)')
    vg.addColorStop(1, 'rgba(0,0,0,0.55)')
    ctx.fillStyle = vg
    ctx.fillRect(0, 0, w, h)
  },

  // ================= 香肠绘制（真实素材） =================
  // inBullet=撒料子弹时间里才画奇葩肠效果（烤具上不显示）
  drawSausage(ctx, x, y, w, h, sg, t, inBullet, grade) {
    grade = grade || 0 // 0=烤制/常驻 1=判定成功 2=完美
    const top = sg.side === 0 ? sg.a : sg.b

    if (assets.tinted.length) {
      const idx = Math.max(0, Math.min(assets.tinted.length - 1, Math.round(top / 6.5)))
      const bucket = assets.tinted[idx]
      ctx.save()
      if (sg.side === 1) {
        ctx.translate(x + w / 2, y + h / 2)
        ctx.scale(-1, 1)
        ctx.drawImage(bucket, -w / 2, -h / 2, w, h)
      } else {
        ctx.drawImage(bucket, x, y, w, h)
      }
      ctx.restore()

      if (sg.cuts > 0) {
        ctx.save()
        ctx.beginPath()
        ctx.rect(x, y, w, h)
        ctx.clip()
        for (let k = 0; k < sg.cuts; k++) {
          const yy = y + h * (0.1 + k * (0.8 / Math.max(1, sg.cuts)))
          const lw = Math.max(2, w * 0.12)
          // 切口凹陷阴影
          ctx.strokeStyle = 'rgba(60,24,10,0.7)'
          ctx.lineWidth = lw
          ctx.beginPath()
          ctx.moveTo(x + w * 0.05, yy)
          ctx.lineTo(x + w * 0.95, yy + h * 0.03)
          ctx.stroke()
          // 切面果肉（浅色，立体感）
          ctx.strokeStyle = 'rgba(255,214,160,0.9)'
          ctx.lineWidth = Math.max(1, lw * 0.45)
          ctx.beginPath()
          ctx.moveTo(x + w * 0.07, yy + lw * 0.5)
          ctx.lineTo(x + w * 0.93, yy + h * 0.03 + lw * 0.5)
          ctx.stroke()
          // 上缘高光
          ctx.strokeStyle = 'rgba(255,255,255,0.35)'
          ctx.lineWidth = Math.max(1, lw * 0.25)
          ctx.beginPath()
          ctx.moveTo(x + w * 0.07, yy - lw * 0.45)
          ctx.lineTo(x + w * 0.93, yy + h * 0.03 - lw * 0.45)
          ctx.stroke()
        }
        ctx.restore()
      }

      for (let k = 0; k < sg.toppings.length; k++) {
        const s = store.SEASONINGS.find(z => z.id === sg.toppings[k])
        if (!s) continue
        ctx.fillStyle = s.color
        const dy = y + h * (0.24 + k * 0.15)
        ctx.beginPath()
        ctx.arc(x + w * 0.38, dy, Math.max(2, w * 0.11), 0, Math.PI * 2)
        ctx.fill()
        ctx.beginPath()
        ctx.arc(x + w * 0.66, dy + h * 0.02, Math.max(1.5, w * 0.08), 0, Math.PI * 2)
        ctx.fill()
      }

      if (inBullet && sg.special === 'juicy') {
        // 爆汁肠：常驻油光；成功=水珠滑落；完美=多处迸溅+鼓胀回弹
        ctx.save()
        ui.roundRect(ctx, x, y, w, h * 0.75, w * 0.45)
        ctx.clip()
        ctx.globalAlpha = 0.25 + Math.sin(t * 6) * 0.15 + (grade >= 2 ? 0.18 : grade >= 1 ? 0.08 : 0)
        ctx.fillStyle = '#ffcf7a'
        ctx.fillRect(x, y, w, h)
        if (grade >= 2) {
          ctx.globalAlpha = 0.16 + Math.abs(Math.sin(t * 5)) * 0.18
          ctx.fillStyle = '#fff3d0'
          ctx.fillRect(x, y + h * (0.3 + Math.sin(t * 5) * 0.05), w, h * 0.3)
        }
        ctx.restore()
        const jN = grade >= 2 ? 9 : grade >= 1 ? 6 : 3
        for (let k = 0; k < jN; k++) {
          const ph = ((t * 1.6) + k * 0.17) % 1
          ctx.save()
          ctx.globalAlpha = (1 - ph) * 0.95
          ctx.fillStyle = k % 2 ? '#ff9a3c' : '#ffd23c'
          ctx.beginPath()
          ctx.arc(
            x + w * (0.15 + (k % 3) * 0.35) + Math.sin(t * 4 + k) * 3,
            y + h * 0.76 + ph * 14,
            Math.max(3, w * (0.12 + (k % 2) * 0.06)),
            0, Math.PI * 2
          )
          ctx.fill()
          ctx.restore()
        }
      }
      if (inBullet && sg.special === 'twin') {
        // 双胞胎肠：第二根完全并排（留缝不重叠）
        const x2 = x + w * 1.15
        const y2 = y + h * 0.05
        const w2 = w * 0.62
        const h2 = h * 0.93
        ctx.save()
        ctx.globalAlpha = 0.97
        ctx.drawImage(bucket, x2, y2, w2, h2)
        ctx.restore()
        if (grade >= 1) {
          // 成功：两根交替闪烁（相位相反，只闪肠身不闪签子）
          ctx.save()
          ctx.globalAlpha = 0.16 + Math.sin(t * 8) * 0.14
          ctx.fillStyle = '#ffe9a0'
          ui.roundRect(ctx, x, y, w, h * 0.84, w * 0.45)
          ctx.fill()
          ctx.restore()
          ctx.save()
          ctx.globalAlpha = 0.16 + Math.sin(t * 8 + Math.PI) * 0.14
          ctx.fillStyle = '#ffe9a0'
          ui.roundRect(ctx, x2, y2, w2, h2 * 0.84, w2 * 0.45)
          ctx.fill()
          ctx.restore()
        }
        if (grade >= 2) {
          // 完美：两肠之间连接柔光带（铺满缝隙）
          ctx.save()
          ctx.globalCompositeOperation = 'lighter'
          const tgl = ctx.createLinearGradient(x + w * 0.5, 0, x2 + w2 * 0.4, 0)
          tgl.addColorStop(0, 'rgba(255,220,140,0.25)')
          tgl.addColorStop(0.5, 'rgba(255,220,140,0.65)')
          tgl.addColorStop(1, 'rgba(255,220,140,0.25)')
          ctx.fillStyle = tgl
          ctx.fillRect(x + w * 0.5, y + h * 0.3, (x2 + w2 * 0.4) - (x + w * 0.5), h * 0.4)
          ctx.restore()
        }
      }
      if (inBullet && sg.special === 'cheese') {
        // 爆芝肠：常驻黄油质感；成功=芝士渗出；完美=漫开+暖黄油光
        if (grade >= 2) {
          ctx.save()
          ui.roundRect(ctx, x, y, w, h * 0.75, w * 0.45)
          ctx.clip()
          ctx.globalAlpha = 0.2 + Math.sin(t * 4) * 0.1
          ctx.fillStyle = '#ffe08a'
          ctx.fillRect(x, y, w, h)
          ctx.restore()
        }
        const cN = grade >= 2 ? 5 : grade >= 1 ? 3 : 2
        for (let k = 0; k < cN; k++) {
          const yy = y + h * (0.28 + k * 0.2)
          const swing = Math.sin(t * 3 + k * 2) * w * 0.32
          ctx.strokeStyle = 'rgba(255,216,88,0.95)'
          ctx.lineWidth = Math.max(2, w * 0.09)
          ctx.lineCap = 'round'
          ctx.beginPath()
          ctx.moveTo(x + w * 0.5, yy)
          ctx.lineTo(x + w * 0.5 + swing * 0.6, yy + h * 0.07)
          ctx.lineTo(x + w * 0.5 + swing * 1.5, yy + h * 0.15)
          ctx.stroke()
        }
      }
      if (inBullet && sg.special === 'spark') {
        // 电光肠：整肠蓝白电光频闪 + 粗电弧乱窜
        ctx.save()
        ui.roundRect(ctx, x, y, w, h * 0.75, w * 0.45)
        ctx.clip()
        ctx.globalCompositeOperation = 'lighter'
        ctx.globalAlpha = 0.18 + Math.abs(Math.sin(t * 12)) * 0.3
        ctx.fillStyle = '#7fd4ff'
        ctx.fillRect(x, y, w, h)
        ctx.restore()
        ctx.save()
        ctx.strokeStyle = '#d6f4ff'
        ctx.lineWidth = grade >= 2 ? 3.2 : 2.6
        ctx.lineCap = 'round'
        ctx.shadowColor = 'rgba(80,180,255,1)'
        ctx.shadowBlur = grade >= 2 ? 16 : 12
        for (let k = 0; k < 6; k++) {
          if (grade < 1 && ((t * 8) + k * 0.17) % 1 > 0.7) continue
          const yy = y + h * (0.08 + k * 0.13)
          ctx.beginPath()
          ctx.moveTo(x + w * 0.1, yy)
          ctx.lineTo(x + w * 0.32, yy - 5)
          ctx.lineTo(x + w * 0.5, yy + 5)
          ctx.lineTo(x + w * 0.7, yy - 4)
          ctx.lineTo(x + w * 0.9, yy)
          ctx.stroke()
          if (grade >= 2) {
            // 完美：分叉闪电 + 闪光爆点
            ctx.beginPath()
            ctx.moveTo(x + w * 0.5, yy + 5)
            ctx.lineTo(x + w * 0.6, yy + 13)
            ctx.stroke()
          }
        }
        if (grade >= 2) {
          const bp = (t * 3) % 1
          ctx.globalAlpha = Math.sin(bp * Math.PI)
          ctx.fillStyle = '#ffffff'
          ctx.beginPath()
          ctx.arc(x + w * 0.5, y + h * 0.5, 3 + bp * 8, 0, Math.PI * 2)
          ctx.fill()
        }
        ctx.restore()
      }
      if (inBullet && sg.special === 'stink') {
        // 臭香肠：常驻暗沉；成功=根部灰绿烟；完美=浓烟朦胧包肠
        if (grade >= 2) {
          ctx.save()
          ctx.globalAlpha = 0.16 + Math.sin(t * 2.5) * 0.08
          ctx.fillStyle = '#5a7a2a'
          ctx.beginPath()
          ctx.ellipse(x + w / 2, y + h * 0.42, w * 1.5, h * 0.42, 0, 0, Math.PI * 2)
          ctx.fill()
          ctx.restore()
        }
        const sN = grade >= 2 ? 9 : grade >= 1 ? 6 : 4
        for (let k = 0; k < sN; k++) {
          const ph = ((t * 0.7) + k * 0.14) % 1
          ctx.save()
          ctx.globalAlpha = (1 - ph) * 0.7
          ctx.fillStyle = '#7dc832'
          ctx.beginPath()
          ctx.arc(x + w * (0.28 + (k % 3) * 0.22) + Math.sin(t * 2 + k) * 3, y + h * (0.82 - ph * 0.78), 2 + (k % 3), 0, Math.PI * 2)
          ctx.fill()
          ctx.restore()
        }
      }
      if (inBullet && sg.special === 'rainbow') {
        // 彩虹肠：常驻渐变流动；成功=加速循环；完美=快速轮换+彩色柔光
        if (grade >= 2) {
          ctx.save()
          ctx.globalCompositeOperation = 'lighter'
          ctx.globalAlpha = 0.3
          ctx.strokeStyle = '#ff8ad8'
          ctx.lineWidth = 5
          ctx.shadowColor = '#ff8ad8'
          ctx.shadowBlur = 14
          ui.strokeRR(ctx, x - 2, y - 2, w + 4, h + 4, w * 0.45, '#ff8ad8', 5)
          ctx.restore()
        }
        ctx.save()
        ui.roundRect(ctx, x, y, w, h * 0.75, w * 0.45)
        ctx.clip()
        const rbCols = ['#ff5a5a', '#ffb52e', '#ffe95a', '#5ae07a', '#5aa8ff']
        ctx.globalAlpha = 0.5
        const rSpd = grade >= 2 ? 0.55 : grade >= 1 ? 0.38 : 0.25
        for (let k = 0; k < 5; k++) {
          ctx.fillStyle = rbCols[k]
          const yy = y + (((k / 5) + t * rSpd) % 1) * h
          ctx.fillRect(x, yy - h * 0.06, w, h * 0.13)
        }
        ctx.restore()
      }
      if (inBullet && sg.special === 'ghost') {
        // 幽灵肠：常驻半通透；成功=透明度升高；完美=近乎透明+轮廓白光
        ctx.save()
        ui.roundRect(ctx, x, y, w, h * 0.75, w * 0.45)
        ctx.clip()
        const gAl = grade >= 2 ? 0.58 + Math.sin(t * 4) * 0.2 : grade >= 1 ? 0.4 + Math.sin(t * 4) * 0.16 : 0.28 + Math.sin(t * 4) * 0.13
        ctx.globalAlpha = gAl
        ctx.fillStyle = '#eaf4ff'
        ctx.fillRect(x, y, w, h)
        ctx.restore()
        if (grade >= 2) {
          // 完美：保留轮廓白光
          ctx.save()
          ctx.globalAlpha = 0.75
          ctx.strokeStyle = '#ffffff'
          ctx.lineWidth = 2
          ctx.shadowColor = 'rgba(255,255,255,0.9)'
          ctx.shadowBlur = 10
          ui.strokeRR(ctx, x, y, w, h * 0.75, w * 0.45, '#ffffff', 2)
          ctx.restore()
        }
        const gyy2 = y - 14 + Math.sin(t * 3) * 4
        ctx.save()
        ctx.globalAlpha = 0.88
        ctx.fillStyle = '#f2f7ff'
        ctx.beginPath()
        ctx.arc(x + w / 2, gyy2, 8, Math.PI, 0)
        ctx.lineTo(x + w / 2 + 8, gyy2 + 10)
        ctx.lineTo(x + w / 2 + 4, gyy2 + 7)
        ctx.lineTo(x + w / 2, gyy2 + 10)
        ctx.lineTo(x + w / 2 - 4, gyy2 + 7)
        ctx.lineTo(x + w / 2 - 8, gyy2 + 10)
        ctx.closePath()
        ctx.fill()
        ctx.fillStyle = '#2a2a3a'
        ctx.beginPath()
        ctx.arc(x + w / 2 - 3, gyy2 - 1, 1.6, 0, Math.PI * 2)
        ctx.arc(x + w / 2 + 3, gyy2 - 1, 1.6, 0, Math.PI * 2)
        ctx.fill()
        ctx.restore()
      }
      if (inBullet && sg.special === 'spike') {
        // 刺猬肠：常驻藏细刺；成功=尖刺立起；完美=全弹出+刺尖高光
        const spLen = grade >= 2 ? 10 : grade >= 1 ? 7 : 4
        ctx.fillStyle = '#c96a2f'
        for (let k = 0; k < 6; k++) {
          const yy = y + h * (0.12 + k * 0.14)
          ctx.beginPath()
          ctx.moveTo(x + 1, yy)
          ctx.lineTo(x - spLen, yy - 4)
          ctx.lineTo(x - spLen, yy + 4)
          ctx.closePath()
          ctx.fill()
          ctx.beginPath()
          ctx.moveTo(x + w - 1, yy)
          ctx.lineTo(x + w + spLen, yy - 4)
          ctx.lineTo(x + w + spLen, yy + 4)
          ctx.closePath()
          ctx.fill()
          if (grade >= 2) {
            // 完美：刺尖小亮斑
            ctx.fillStyle = '#fff2cc'
            ctx.beginPath()
            ctx.arc(x - spLen, yy, 1.6, 0, Math.PI * 2)
            ctx.arc(x + w + spLen, yy, 1.6, 0, Math.PI * 2)
            ctx.fill()
            ctx.fillStyle = '#c96a2f'
          }
        }
      }
      if (inBullet && sg.special === 'gold') {
        // 金条肠：双层金边爆闪 + 八芒大星 + 金色火星上飘
        ctx.save()
        ctx.shadowColor = 'rgba(255,206,74,1)'
        ctx.shadowBlur = 16
        ui.strokeRR(ctx, x, y, w, h, w * 0.45, '#ffef9e', 3.5)
        ctx.shadowBlur = 0
        ui.strokeRR(ctx, x, y, w, h, w * 0.45, '#e8a011', 1.5)
        ctx.restore()
        for (let k = 0; k < (grade >= 2 ? 12 : 8); k++) {
          const ph = ((t * 2.2) + k * 0.13) % 1
          ctx.save()
          ctx.globalAlpha = Math.sin(ph * Math.PI)
          ctx.strokeStyle = '#fff8d8'
          ctx.lineWidth = 2
          const px = x + w * (0.15 + ((k * 37) % 8) / 8 * 0.7)
          const py = y + h * (0.08 + ((k * 53) % 9) / 9 * 0.75)
          const s = 4 + ph * 9
          ctx.beginPath()
          ctx.moveTo(px - s, py)
          ctx.lineTo(px + s, py)
          ctx.moveTo(px, py - s)
          ctx.lineTo(px, py + s)
          ctx.moveTo(px - s * 0.5, py - s * 0.5)
          ctx.lineTo(px + s * 0.5, py + s * 0.5)
          ctx.moveTo(px + s * 0.5, py - s * 0.5)
          ctx.lineTo(px - s * 0.5, py + s * 0.5)
          ctx.stroke()
          ctx.restore()
        }
        if (grade >= 2) {
          // 完美：爆发金色星芒光环
          const rph = (t * 1.6) % 1
          ctx.save()
          ctx.globalAlpha = (1 - rph) * 0.85
          ctx.strokeStyle = '#ffe27a'
          ctx.lineWidth = 3
          ctx.shadowColor = 'rgba(255,210,90,1)'
          ctx.shadowBlur = 14
          ctx.beginPath()
          ctx.ellipse(x + w / 2, y + h / 2, w * (0.7 + rph * 1.2), h * (0.18 + rph * 0.35), 0, 0, Math.PI * 2)
          ctx.stroke()
          ctx.restore()
        }
        for (let k = 0; k < 5; k++) {
          const ph = ((t * 0.9) + k * 0.2) % 1
          ctx.save()
          ctx.globalAlpha = (1 - ph) * 0.9
          ctx.fillStyle = '#ffd97a'
          ctx.beginPath()
          ctx.arc(x + w * (0.2 + (k % 3) * 0.3) + Math.sin(t * 3 + k) * 4, y + h * (0.75 - ph * 0.8), 2.2, 0, Math.PI * 2)
          ctx.fill()
          ctx.restore()
        }
      }
      if (inBullet && sg.special === 'lava') {
        // 岩浆肠：橙红岩浆光边 + 龟裂露浆 + 冒泡爆开，完美档从顶部喷火
        ctx.save()
        ctx.shadowColor = 'rgba(255,90,30,0.95)'
        ctx.shadowBlur = 14
        ui.strokeRR(ctx, x, y, w, h, w * 0.45, '#ff7a3c', 3)
        ctx.shadowBlur = 0
        ui.strokeRR(ctx, x, y, w, h, w * 0.45, '#a82310', 1.5)
        ctx.restore()
        ctx.save()
        ui.roundRect(ctx, x, y, w, h * 0.84, w * 0.45)
        ctx.clip()
        // 龟裂纹：暗色焦壳裂缝里透出岩浆
        for (let k = 0; k < 4; k++) {
          const cx0 = x + w * (0.2 + (k % 2) * 0.42)
          const cy0 = y + h * (0.12 + k * 0.16)
          ctx.strokeStyle = 'rgba(60,14,6,0.85)'
          ctx.lineWidth = 2
          ctx.beginPath()
          ctx.moveTo(cx0, cy0)
          ctx.lineTo(cx0 + w * 0.22, cy0 + h * 0.05)
          ctx.lineTo(cx0 + w * 0.1, cy0 + h * 0.12)
          ctx.stroke()
        }
        // 冒泡：岩浆泡上浮到顶「啪」地溅开
        for (let k = 0; k < (grade >= 2 ? 8 : 5); k++) {
          const ph = ((t * 0.8) + k * 0.17) % 1
          const px = x + w * (0.22 + ((k * 41) % 7) / 7 * 0.56) + Math.sin(t * 4 + k) * 2
          const py = y + h * 0.8 - ph * h * 0.66
          const pr = 1.6 + ((k * 29) % 3) * 0.9
          if (ph < 0.85) {
            ctx.globalAlpha = 0.9
            ctx.fillStyle = '#ffb347'
            ctx.beginPath()
            ctx.arc(px, py, pr + ph * 1.5, 0, Math.PI * 2)
            ctx.fill()
            ctx.fillStyle = '#ff5a1f'
            ctx.beginPath()
            ctx.arc(px, py, pr * 0.5, 0, Math.PI * 2)
            ctx.fill()
          } else {
            const pa = (ph - 0.85) / 0.15
            ctx.globalAlpha = (1 - pa) * 0.9
            ctx.strokeStyle = '#ffcf6a'
            ctx.lineWidth = 1.5
            const s = 2 + pa * 5
            ctx.beginPath()
            ctx.moveTo(px - s, py); ctx.lineTo(px + s, py)
            ctx.moveTo(px, py - s); ctx.lineTo(px, py + s)
            ctx.stroke()
          }
        }
        ctx.restore()
        if (grade >= 2) {
          // 完美档：顶部火苗向上喷涌
          for (let k = 0; k < 6; k++) {
            const ph = ((t * 1.4) + k * 0.16) % 1
            ctx.save()
            ctx.globalAlpha = (1 - ph) * 0.9
            ctx.fillStyle = k % 2 ? '#ff7a3c' : '#ffd34d'
            ctx.beginPath()
            ctx.ellipse(x + w * (0.3 + (k % 3) * 0.2), y + h * 0.15 - ph * 26, 3 + ph * 5, 6 + ph * 9, 0, 0, Math.PI * 2)
            ctx.fill()
            ctx.restore()
          }
        }
      }
      return
    }

    // 手绘回退（竖版）
    const color = colorOf(top)
    ui.fillRR(ctx, x + w / 2 - 3, y + h - 18, 6, 26, 3, '#c9a066')
    ui.fillRR(ctx, x, y, w, h, w / 2, color)
    ctx.save()
    ui.roundRect(ctx, x, y, w, h, w / 2)
    ctx.clip()
    const lg = ctx.createLinearGradient(0, y, 0, y + h)
    lg.addColorStop(0, 'rgba(255,255,255,0.35)')
    lg.addColorStop(0.5, 'rgba(255,255,255,0.05)')
    lg.addColorStop(1, 'rgba(0,0,0,0.30)')
    ctx.fillStyle = lg
    ctx.fillRect(x, y, w, h)
    ctx.strokeStyle = 'rgba(80,40,20,0.65)'
    ctx.lineWidth = 3
    for (let k = 0; k < sg.cuts; k++) {
      const yyp = y + h * (0.2 + k * 0.25)
      ctx.beginPath()
      ctx.moveTo(x - 2, yyp - 3)
      ctx.lineTo(x + w + 2, yyp + 3)
      ctx.stroke()
    }
    ctx.restore()
    ctx.fillStyle = 'rgba(255,255,255,0.5)'
    ctx.beginPath()
    ctx.ellipse(x + w * 0.5, y + h * 0.24, w * 0.2, h * 0.07, 0, 0, Math.PI * 2)
    ctx.fill()
  }
}

SM.register('game', scene)
module.exports = scene
