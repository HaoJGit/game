'use strict'
// 烤肠主玩法场景（新玩法）：
// 时机条：黄色/绿色区随机出现在条上，一条竖线从左扫到右，扫进黄区时点「卖出」
// → 香肠弹起进入子弹时间（水果忍者式切肠）；绿区给 5 秒、黄区 3 秒
// 「爆辣挑战」按钮：主动接挑战单，子弹时间里不切，滑动一次撒一层辣椒，赌顾客扛不扛得住

const SM = require('../scene.js')
const store = require('../store.js')
const ui = require('../ui.js')
const audio = require('../audio.js')

const NIGHT_LEN = 150   // 一晚 150 秒
const BURN_TIME = 6     // 6 秒没点中就烤糊
const ZONE_W = 0.18     // 黄区占时机条宽度比例

// 随机奇葩肠
const SPECIALS = {
  juicy: { name: '爆汁肠', mult: 1.3, place: '爆汁肠！小心烫嘴' },
  twin: { name: '双胞胎肠', mult: 1.5, place: '双胞胎肠，一单顶两口' },
  spin: { name: '旋转肠', mult: 1.2, place: '旋转肠，熟得飞快' },
  jump: { name: '诈尸肠', mult: 1.4, place: '诈尸肠在铁板上蹦！' }
}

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
const MISS_TIPS = ['时机不对！看准竖线', '手快了……', '手慢了！竖线溜走了']

// 备好的存货肠（其余7格的静态展示）
const STOCK_SG = { side: 0, a: 62, b: 62, cuts: 0, toppings: [], special: null }

// ===== 真实素材（烤板照片 + 淀粉肠照片） =====
const GRILL_SLOTS_X = [77, 162, 248, 336, 422, 508, 598, 682]
const GRILL_SLOT_HALF = 34
const GRILL_Y0 = 24
const GRILL_Y1 = 530
const SAUSAGE_CROP = { x: 650, y: 45, w: 230, h: 1500 }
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
  blockPer: 2,
  greenOff: 0.4,  // 模式
  mode: 'grill', // grill | bullet
  bullet: null,  // {type,cuts,layers,timeLeft,totalTime,clock,scale,c,green,lastAct,lastX,lastY,frozenD}
  particles: [],
  resultBanner: null,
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
  viralDone: false,
  bubbleT: 0,
  uid: 1,
  flowBoost: 1,
  weatherShifted: false,
  surgeDone: false,
  faultT: 0,
  faultDone: false,
  L: null,
  press: null,
  modal: null,

  enter() {
    store.loadSave()
    store.checkUnlocks()
    this.customers = []
    this.notices = []
    this.bubbles = []
    this.particles = []
    this.event = null
    this.resultBanner = null
    this.elapsed = 0
    this.spawnTimer = 3
    this.copDone = false
    this.viralDone = false
    this.bubbleT = 0
    this.modal = null
    this.press = null
    this.uid = 1
    this.mode = 'grill'
    this.bullet = null
    this.weatherShifted = false
    this.surgeDone = false
    this.faultT = 0
    this.faultDone = false
    this.replantT = 0
    this.flowBoost = store.state.nextNight.flow || 1
    store.state.nextNight.flow = 1
    this.night = { revenue: 0, cost: 0, fines: 0, served: 0, perfect: 0, bad: 0, bets: 0 }
    const r = Math.random()
    if (r < 0.55) { this.weather = '晴'; this.weatherMult = 1 }
    else if (r < 0.85) { this.weather = '周末'; this.weatherMult = 1.45 }
    else { this.weather = '小雨'; this.weatherMult = 0.65 }
    this.notice('今夜天气：' + this.weather + '，出摊！', 'good')
    this.startGrill()
  },

  leave() {},

  // ================= 上一根新肠 =================
  startGrill() {
    const cost = store.effectiveCost()
    if (store.state.money < cost) {
      this.sg = null
      this.replantT = 2
      this.notice('钱不够进货，先等等…', 'bad')
      return
    }
    store.state.money -= cost
    this.night.cost += cost
    let special = null
    const r = Math.random()
    if (r < 0.05) special = 'juicy'
    else if (r < 0.08) special = 'twin'
    else if (r < 0.12) special = 'spin'
    else if (r < 0.15) special = 'jump'
    this.sg = { id: this.uid++, a: 0, b: 0, side: 0, cuts: 0, toppings: [], special }
    this.cookT = 0
    this.zoneX = Math.random() * (1 - ZONE_W)
    this.lineX = Math.random() * 0.3
    this.blockPer = 1.6 + Math.random() * 0.8
    this.greenOff = 0.15 + Math.random() * 0.6
    if (special) this.notice(SPECIALS[special].place, 'good')
  },

  burnSausage() {
    this.sg = null
    this.night.bad++
    this.replantT = 1.2
    this.notice('烤糊了！赶紧换一根', 'bad')
    audio.play('fail')
  },

  // ================= 时机条：点「卖出」判定竖线位置 =================
  // 返回 0=空 1=黄区 2=绿区
  zoneHit() {
    if (!this.sg) return 0
    const p = this.lineX
    if (p < this.zoneX || p > this.zoneX + ZONE_W) return 0
    const gw = ZONE_W * 0.34
    const gx = this.zoneX + this.greenOff * (ZONE_W - gw)
    return (p >= gx && p <= gx + gw) ? 2 : 1
  },

  onSellTap() {
    if (!this.sg) {
      this.notice('还没烤上肠呢，等一根上炉', 'bad')
      return false
    }
    if (!this.customers.length) {
      this.notice('客人还没到，先别卖！', 'bad')
      return false
    }
    const hit = this.zoneHit()
    if (hit === 0) {
      this.notice(MISS_TIPS[Math.floor(Math.random() * MISS_TIPS.length)], 'bad')
      audio.play('fail')
      return false
    }
    this.enterBullet(hit === 2 ? 5 : 3, hit === 2)
    return true
  },

  // 爆辣挑战入口按钮：主动把当前这单变成挑战单
  onSpiceTap() {
    if (!this.sg) {
      this.notice('还没烤上肠呢，等一根上炉', 'bad')
      return false
    }
    if (!this.customers.length) {
      this.notice('没有客人接单，挑战谁去？', 'bad')
      return false
    }
    const c = this.customers[0]
    if (c.leaving) {
      this.notice('这单客人要走了，换一位', 'bad')
      return false
    }
    c.challenge = true
    this.notice('接下爆辣挑战单！滑动撒辣椒，赌他扛不扛得住', 'good')
    this.enterBullet(3, false)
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
    this.bullet = {
      type: c.challenge ? 'spice' : 'cut',
      timeLeft: sec,
      totalTime: sec,
      green,
      cuts: 0,
      layers: 0,
      clock: 0,
      lastAct: -1,
      lastX: 0,
      lastY: 0,
      scale: 0.4,
      c,
      frozenD: Math.min(130, (this.cookT / BURN_TIME) * 130)
    }
    this.mode = 'bullet'
    this.particles = []
    audio.play('flip')
    vibrate('light')
  },

  updateBullet(dt) {
    const b = this.bullet
    b.clock += dt
    b.timeLeft -= dt
    b.scale += (1 - b.scale) * Math.min(1, dt * 9)
    // 粒子
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i]
      p.life -= dt
      p.x += p.vx * dt
      p.y += p.vy * dt
      p.vy += 320 * dt
      if (p.life <= 0) this.particles.splice(i, 1)
    }
    if (b.timeLeft <= 0) this.finishBullet()
  },

  finishBullet() {
    const b = this.bullet
    if (!b) return
    this.bullet = null
    this.mode = 'grill'
    if (b.type === 'cut') this.deliverCut(b)
    else this.finishSpice(b)
    this.sg = null
    this.startGrill()
  },

  // 切肠交付
  deliverCut(b) {
    const c = b.c
    const sg = this.sg
    let pay = b.cuts * (2 + store.state.seasonings.length * 0.5)
    pay *= store.recipePassiveMult()
    pay *= store.qualityMult()
    if (b.green) pay *= 1.3
    if (sg && sg.special && SPECIALS[sg.special]) pay *= SPECIALS[sg.special].mult
    if (c.flavor) pay *= c.flavor.mult
    pay = Math.max(1, Math.round(pay))

    store.state.money += pay
    this.night.revenue += pay
    this.night.served++
    if (b.cuts >= 10) this.night.perfect++
    c.orderLeft--
    audio.play('cash')
    vibrate('medium')

    let msg = c.def.name + ' +' + pay + ' 元（切了 ' + b.cuts + ' 刀'
    if (b.green) msg += '，绿区加成'
    msg += '）'
    if (sg && sg.special) msg += '〔' + SPECIALS[sg.special].name + '〕'
    this.notice(msg, 'good')
    if (c.flavor) this.notice('〔' + c.flavor.name + '风味〕真香！', 'good')

    const newRecipes = store.checkRecipes()
    if (newRecipes.length) {
      const name = newRecipes[0].name
      setTimeout(() => { SM.G.showText('解锁猎奇配方：' + name) }, 400)
    }
    store.customerUnlocked(store.CUSTOMERS.find(x => x.id === c.def.id))

    if (c.orderLeft <= 0) {
      c.leaving = true
      const uid = c.uid
      setTimeout(() => { this.removeCustomer(uid) }, 500)
    }
  },

  // 爆辣挑战结算
  finishSpice(b) {
    const c = b.c
    const sg = this.sg
    const layers = b.layers
    const power = 1 + Math.floor(Math.random() * 5) // 顾客吃辣能力 1..5

    // 正常交付款
    let pay = store.sausagePrice() * c.def.tip * store.qualityMult()
    if (sg && sg.special && SPECIALS[sg.special]) pay *= SPECIALS[sg.special].mult
    if (c.flavor) pay *= c.flavor.mult
    pay = Math.max(1, Math.round(pay))
    store.state.money += pay
    this.night.revenue += pay
    this.night.served++
    c.orderLeft--
    audio.play('cash')

    if (power >= layers) {
      // 挑战成功：顾客扛住了 → 赔赌注，但名声大噪
      const bet = layers * 10
      store.state.money = Math.max(0, store.state.money - bet)
      this.night.bets += bet
      store.state.challengeWins++
      store.state.nextNight.flow *= 1.6
      if (store.state.unlockedCustomers.indexOf('spiceking') < 0) {
        store.state.unlockedCustomers.push('spiceking')
        setTimeout(() => { SM.G.showText('新客人「辣王」被吸引来了！') }, 900)
      }
      this.resultBanner = { text: '挑战成功！赌注 -' + bet + ' 元', color: '#c22b1d', life: 2.6 }
      this.notice(CHALLENGE_WIN_REACTIONS[Math.floor(Math.random() * CHALLENGE_WIN_REACTIONS.length)], 'good')
      this.notice('围观群众炸了锅：明晚客流大涨！（+' + Math.round((store.state.nextNight.flow - 1) * 100) + '%）', 'good')
      audio.play('fail')
      vibrate('medium')
    } else {
      // 挑战失败：顾客辣翻 → 不扣钱，正常收款
      this.resultBanner = { text: '顾客辣翻了！水水水——正常收款', color: '#2f7a4a', life: 2.6 }
      this.notice(CHALLENGE_LOSE_REACTIONS[Math.floor(Math.random() * CHALLENGE_LOSE_REACTIONS.length)], 'bad')
      this.notice(' +' + pay + ' 元，他还会回来的（笑）', 'good')
      audio.play('cash')
      vibrate('medium')
    }

    const newRecipes = store.checkRecipes()
    if (newRecipes.length) {
      const name = newRecipes[0].name
      setTimeout(() => { SM.G.showText('解锁猎奇配方：' + name) }, 400)
    }
    if (c.orderLeft <= 0) {
      c.leaving = true
      const uid = c.uid
      setTimeout(() => { this.removeCustomer(uid) }, 500)
    }
  },

  // 切割命中
  cutAt(x, y) {
    const b = this.bullet
    if (b.clock - b.lastAct < 0.16) return
    const r = this.bulletRect(SM.G.W, SM.G.H)
    if (!segHitsRect(b.lastX, b.lastY, x, y, r)) {
      b.lastX = x
      b.lastY = y
      return
    }
    b.lastAct = b.clock
    b.cuts++
    // 切屑飞溅
    const mx = (b.lastX + x) / 2
    const my = (b.lastY + y) / 2
    for (let i = 0; i < 7; i++) {
      const ang = Math.random() * Math.PI * 2
      const sp = 90 + Math.random() * 190
      this.particles.push({
        x: mx, y: my,
        vx: Math.cos(ang) * sp,
        vy: Math.sin(ang) * sp - 90,
        life: 0.5 + Math.random() * 0.3,
        color: Math.random() < 0.5 ? '#e8a070' : '#a83418',
        size: 3 + Math.random() * 3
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
    if (b.clock - b.lastAct < 0.22) {
      b.lastX = x
      b.lastY = y
      return
    }
    const dist = Math.hypot(x - b.lastX, y - b.lastY)
    if (dist > 12 && b.layers < 7) {
      b.lastAct = b.clock
      b.layers++
      const r = this.bulletRect(SM.G.W, SM.G.H)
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
      audio.play('season')
      vibrate('light')
    }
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
    // 限时抉择倒计时
    if (this.modal) {
      if (this.modal.m.life != null) {
        this.modal.m.life -= dt
        if (this.modal.m.life <= 0) {
          this.modal = null
          this.copChoice(2)
        }
      }
      return
    }
    // 子弹时间
    if (this.mode === 'bullet') {
      this.updateBullet(dt)
      return
    }

    this.elapsed += dt
    if (this.elapsed >= NIGHT_LEN) {
      this.finishNight(false)
      return
    }

    // 烤制与烤糊
    if (this.sg) {
      this.cookT += dt
      if (this.cookT >= BURN_TIME) this.burnSausage()
    } else if (this.replantT > 0) {
      this.replantT -= dt
      if (this.replantT <= 0) this.startGrill()
    }

    // 时机条推进：竖线从左扫到右（电压不稳时加速）
    if (this.sg) {
      let rate = dt / this.blockPer
      if (this.faultT > 0) rate *= 1.9
      this.lineX += rate
      if (this.lineX > 1) {
        this.lineX = 0
        this.blockPer = 1.6 + Math.random() * 0.8
        // 每次扫完，黄区/绿区重新随机出现
        this.zoneX = Math.random() * (1 - ZONE_W)
        this.greenOff = 0.15 + Math.random() * 0.6
      }
      if (this.faultT > 0) this.faultT -= dt
    }

    // 突发事件：天气突变
    if (!this.weatherShifted && this.elapsed > 70 && Math.random() < 0.004) {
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
    if (!this.surgeDone && this.elapsed > 40 && Math.random() < 0.003) {
      this.surgeDone = true
      for (let k = 0; k < 2; k++) {
        if (this.customers.length < this.maxQueue()) this.spawnCustomer()
      }
      this.notice('排队了！快烤！', 'good')
    }
    // 突发事件：设备故障（竖线加速）
    if (this.faultT <= 0 && !this.faultDone && this.elapsed > 55 && this.elapsed < 115 && Math.random() < 0.0025) {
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
        const base = (4.5 + Math.random() * 2.5) / (store.customerFlowMult() * this.weatherMult * this.flowBoost)
        const boost = this.event && this.event.type === 'viral' ? 0.35 : 1
        this.spawnTimer = base * boost
      }
    }
    const pf = store.pricePatienceFactor()
    for (let i = this.customers.length - 1; i >= 0; i--) {
      const c = this.customers[i]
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

    // 飘字
    for (let i = this.notices.length - 1; i >= 0; i--) {
      this.notices[i].life -= dt
      if (this.notices[i].life <= 0) this.notices.splice(i, 1)
    }
    if (this.resultBanner) {
      this.resultBanner.life -= dt
      if (this.resultBanner.life <= 0) this.resultBanner = null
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
    return 3 + (store.state.upgrades.cart === 1 ? 1 : 0)
  },

  updateEvent(dt) {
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
    if (!this.copDone && p > 0.42 && p < 0.75 && Math.random() < 0.02) {
      this.event = { type: 'cop', remain: 7, mode: null, fined: false }
      audio.play('cop')
      this.openCopModal()
    } else if (!this.viralDone && p > 0.2 && p < 0.6 && Math.random() < 0.015) {
      this.event = { type: 'viral', remain: 12, mode: null, fined: false }
      this.notice('探店网红来了，快烤！', 'good')
    }
  },

  openCopModal() {
    this.modal = {
      m: {
        title: '巡逻队经过附近！',
        lines: ['附近有巡逻经过，怎么处置？（限时抉择）'],
        buttons: ['快速收拾', '暂停接单', '继续烤'],
        buttonColors: ['#8a6a2f', '#2f5a8a', '#a03030'],
        buttonSize: 14,
        life: 6
      }
    }
  },

  copChoice(i) {
    const ev = this.event
    if (!ev || ev.type !== 'cop') return
    if (i === 0) {
      this.event = null
      this.copDone = true
      for (const c of this.customers) {
        c.patience = Math.max(1, c.patience - c.maxPatience * 0.3)
      }
      this.notice('手忙脚乱地收拾摊位，客人等急了', 'bad')
      audio.play('cut')
    } else if (i === 1) {
      ev.mode = 'paused'
      this.notice('暂停接单，先把手头的肠烤完', 'good')
    } else {
      ev.mode = 'active'
      this.notice('继续营业！被抓到要罚款', 'bad')
    }
  },

  removeCustomer(uid) {
    this.customers = this.customers.filter(x => x.uid !== uid)
  },

  spawnCustomer() {
    const pool = store.CUSTOMERS.filter(c => store.state.unlockedCustomers.indexOf(c.id) >= 0)
    if (!pool.length) return
    const weights = pool.map(c => (['blogger', 'boss', 'exself'].indexOf(c.id) >= 0 ? 0.35 : 1))
    const total = weights.reduce((x, y) => x + y, 0)
    let r = Math.random() * total
    let def = pool[0]
    for (let i = 0; i < pool.length; i++) {
      r -= weights[i]
      if (r <= 0) { def = pool[i]; break }
    }
    const order = def.qty[0] + Math.floor(Math.random() * (def.qty[1] - def.qty[0] + 1))
    const viralBoost = this.event && this.event.type === 'viral' ? 2 : 1
    // 爆辣挑战订单
    const challenge = store.state.seasonings.indexOf('辣椒') >= 0 && Math.random() < 0.15
    const flavor = store.pickFlavor(this.weather)
    const patience = def.patience / viralBoost * (challenge ? 1.3 : 1)
    this.customers.push({
      uid: this.uid++,
      def,
      orderLeft: order,
      patience,
      maxPatience: patience,
      leaving: false,
      challenge,
      flavor
    })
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
    if (bonus) store.state.money += bonus
    store.state.nextNight = { flow: 1, payout: 0 }
    store.state.prep = { clean: false, fresh: 0 }

    const profit = this.night.revenue - this.night.cost - this.night.fines - this.night.bets + bonus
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

  // ================= 触摸 =================
  down(x, y) {
    if (this.modal) return
    this.press = { x, y }
    if (this.mode === 'bullet' && this.bullet) {
      this.bullet.lastX = x
      this.bullet.lastY = y
      return
    }
  },

  move(x, y) {
    if (this.modal || this.mode !== 'bullet' || !this.bullet) return
    const b = this.bullet
    if (b.type === 'cut') this.cutAt(x, y)
    else this.sprinkleAt(x, y)
  },

  up(x, y) {
    if (this.modal) {
      const r = ui.modalTouch(this.modal.m, this.modal.L, x, y)
      if (typeof r === 'number') {
        this.modal = null
        this.copChoice(r)
      } else if (r === 'confirm') {
        const cb = this.modal.onConfirm
        this.modal = null
        if (cb) cb()
      } else if (r === 'cancel') {
        this.modal = null
      }
      return
    }
    if (this.mode === 'bullet') return
    const p = this.press
    this.press = null
    if (!p || !this.L) return
    if (Math.abs(x - p.x) > 30 || Math.abs(y - p.y) > 30) return
    if (this.L.sell && ui.hit(this.L.sell, x, y)) { this.onSellTap(); return }
    if (this.L.spice && ui.hit(this.L.spice, x, y)) { this.onSpiceTap(); return }
    if (this.L.close && ui.hit(this.L.close, x, y)) this.confirmClose()
  },

  // ================= 渲染 =================
  render(ctx) {
    const G = SM.G
    const w = G.W, h = G.H

    if (this.mode === 'bullet' && this.bullet) {
      this.renderBullet(ctx, w, h)
      return
    }

    ui.bg(ctx, w, h)
    const L = this.L = {
      sgRects: [], customers: [],
      bar: null, close: null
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

    // ---------- 顾客队列 ----------
    const qy = 62
    const qh = 124
    if (!this.customers.length) {
      ui.text(ctx, '路灯亮了，等客人上前……', w / 2, qy + qh / 2, {
        size: 13, color: '#7a6f86', align: 'center', baseline: 'middle'
      })
    } else {
      const n = this.customers.length
      const gap = 8
      const cw = Math.min((w - pad * 2 - gap * (n - 1)) / n, 140)
      const totalW = cw * n + gap * (n - 1)
      let cx = (w - totalW) / 2
      for (const c of this.customers) {
        const rect = { x: cx, y: qy, w: cw, h: qh }
        L.customers.push({ c, rect })
        ui.fillRR(ctx, rect.x, rect.y, rect.w, rect.h, 12, 'rgba(255,255,255,0.07)')
        ui.strokeRR(ctx, rect.x, rect.y, rect.w, rect.h, 12,
          c.challenge ? 'rgba(255,90,60,0.6)' : 'rgba(255,255,255,0.14)', c.challenge ? 1.5 : 1)
        ctx.save()
        if (c.leaving) ctx.globalAlpha = 0.4
        const ar = 21
        const ax = rect.x + rect.w / 2
        const ay = rect.y + 30
        ctx.save()
        ctx.beginPath()
        ctx.arc(ax, ay, ar, 0, Math.PI * 2)
        ctx.clip()
        ctx.fillStyle = c.def.face
        ctx.fillRect(ax - ar, ay - ar, ar * 2, ar * 2)
        ctx.fillStyle = c.def.hair
        ctx.beginPath()
        ctx.arc(ax, ay - 4, ar, Math.PI, 0)
        ctx.fill()
        ctx.fillStyle = '#1d1512'
        ctx.beginPath()
        ctx.arc(ax - 7, ay + 3, 2.4, 0, Math.PI * 2)
        ctx.arc(ax + 7, ay + 3, 2.4, 0, Math.PI * 2)
        ctx.fill()
        const ratio = c.patience / c.maxPatience
        ctx.strokeStyle = '#8a4a3a'
        ctx.lineWidth = 2
        ctx.beginPath()
        if (ratio < 0.3) ctx.arc(ax, ay + 14, 6, Math.PI * 1.15, Math.PI * 1.85)
        else ctx.arc(ax, ay + 9, 6, Math.PI * 0.15, Math.PI * 0.85)
        ctx.stroke()
        ctx.restore()
        ui.text(ctx, c.def.name, ax, rect.y + 60, {
          size: 11, color: '#efe6f5', align: 'center', baseline: 'middle'
        })
        if (c.flavor) {
          ui.text(ctx, c.flavor.name + '味', ax, rect.y + 76, {
            size: 10, weight: 'bold', color: ui.PAL.amber, align: 'center', baseline: 'middle'
          })
        }
        ui.text(ctx, '×' + c.orderLeft, ax, rect.y + (c.flavor ? 98 : 84), {
          size: 19, weight: 'bold', color: ui.PAL.gold, align: 'center', baseline: 'middle'
        })
        // 爆辣挑战徽章
        if (c.challenge) {
          const bwd = 56
          ui.fillRR(ctx, rect.x + (rect.w - bwd) / 2, rect.y + 4, bwd, 15, 7.5, '#c22b1d')
          ui.text(ctx, '爆辣挑战', rect.x + rect.w / 2, rect.y + 12, {
            size: 9, weight: 'bold', color: '#fff', align: 'center', baseline: 'middle'
          })
        }
        ui.bar(ctx, rect.x + 10, rect.y + rect.h - 16, rect.w - 20, 7, ratio, patienceColor(ratio))
        ctx.restore()
        cx += cw + gap
      }
    }

    // ---------- 飘字 ----------
    let ny = qy + qh + 4
    ctx.save()
    for (const nt of this.notices) {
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

    // ---------- 结果横幅 ----------
    if (this.resultBanner) {
      const rb = this.resultBanner
      const a = Math.min(1, rb.life / 0.5)
      ctx.save()
      ctx.globalAlpha = a
      ui.fillRR(ctx, pad, ny + 2, w - pad * 2, 38, 12, rb.color)
      ui.text(ctx, rb.text, w / 2, ny + 21, {
        size: 15, weight: 'bold', color: '#fff', align: 'center', baseline: 'middle'
      })
      ctx.restore()
      ny += 46
    }

    // ---------- 事件横幅 ----------
    let gy = Math.max(226, ny + 6)
    if (this.event) {
      const bh = 42
      const isCop = this.event.type === 'cop'
      const bg2 = ctx.createLinearGradient(0, gy, w, gy)
      if (isCop) { bg2.addColorStop(0, '#7a1414'); bg2.addColorStop(1, '#b32222') }
      else { bg2.addColorStop(0, '#5b2a8a'); bg2.addColorStop(1, '#8a44c4') }
      ui.fillRR(ctx, pad, gy, w - pad * 2, bh, 12, bg2)
      const shake = Math.sin(G.time * 30) * 1.5
      const label = isCop ? '警笛声——城管来了！' : '探店网红架起了补光灯！'
      ui.text(ctx, label, pad + 14 + shake, gy + bh / 2, {
        size: 14, weight: 'bold', color: '#fff', baseline: 'middle'
      })
      if (isCop) {
        ui.text(ctx, this.event.remain.toFixed(1) + 's', pad + 14 + shake + 168, gy + bh / 2, {
          size: 12, color: 'rgba(255,255,255,0.85)', baseline: 'middle'
        })
        let status = ''
        if (this.event.mode === 'paused') status = '暂停接单中…'
        else if (this.event.mode === 'active') status = this.event.fined ? '已被罚款！' : '风险接单中…'
        if (status) {
          ui.text(ctx, status, w - pad - 14, gy + bh / 2, {
            size: 12, weight: 'bold', color: '#ffd97a', align: 'right', baseline: 'middle'
          })
        }
      }
      gy += bh + 8
    }

    // ---------- 铁板（真实烤板，单槽居中） ----------
    const grillH = Math.max(190, Math.min(300, h * 0.30))
    const gxx = pad
    const gyy = gy
    const gww = w - pad * 2

    ctx.save()
    ui.roundRect(ctx, gxx, gyy, gww, grillH, 14)
    ctx.clip()
    if (assets.grill) {
      // 单根时整盘铺满、第5槽对齐面板中心
      const sx0 = 38
      const sw0 = 692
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
    const ACTIVE_SLOT = 4 // 8格取第5格为操作格（最接近画面正中）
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

    // 其余7格：备好的存货肠（不参与交互）
    const { bw2: sw, bh2: sh } = fitSize()
    for (let i = 0; i < GRILL_SLOTS_X.length; i++) {
      if (i === ACTIVE_SLOT) continue
      const scx = slotCX(i)
      this.drawSausage(ctx, scx - sw / 2, cy0 + (availH - sh) / 2, sw, sh, STOCK_SG, t)
    }

    // 操作格
    const acx = slotCX(ACTIVE_SLOT)
    if (!this.sg) {
      ui.text(ctx, this.replantT > 0 ? '换一根…' : '＋', acx, cy0 + cellH / 2, {
        size: 18, color: 'rgba(255,201,60,0.55)', align: 'center', baseline: 'middle'
      })
    } else {
      const sg = this.sg
      const d = Math.min(130, (this.cookT / BURN_TIME) * 130)
      sg.a = d
      const bw2 = sw
      const bh2 = sh
      const sx2 = acx - bw2 / 2
      const sy2 = cy0 + (availH - bh2) / 2
      L.sgRects.push({ sg, rect: { x: sx2 - 6, y: sy2 - 8, w: bw2 + 12, h: bh2 + 26 } })

      const jy = sg.special === 'jump' ? -Math.abs(Math.sin(t * 3)) * 8 : 0
      if (sg.special === 'spin') {
        ctx.save()
        ctx.translate(sx2 + bw2 / 2, sy2 + bh2 / 2 + jy)
        ctx.rotate(t * 2.2)
        this.drawSausage(ctx, -bw2 / 2, -bh2 / 2, bw2, bh2, sg, t)
        ctx.restore()
      } else {
        this.drawSausage(ctx, sx2, sy2 + jy, bw2, bh2, sg, t)
      }

      ui.bar(ctx, acx - bw2 * 0.5, sy2 + bh2 + 4, bw2, 5, d / 100, underColor(d))

      if (d > 95) {
        for (let k = 0; k < 2; k++) {
          const phase = ((t * 0.7) + k * 0.5) % 1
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
    ui.fillRR(ctx, pad, hy, w - pad * 2, hh2, 12, 'rgba(0,0,0,0.4)')
    ui.strokeRR(ctx, pad, hy, w - pad * 2, hh2, 12, 'rgba(255,201,60,0.3)', 1)
    ui.text(ctx, '时机', pad + 14, hy + hh2 / 2, {
      size: 14, weight: 'bold', color: '#ffd97a', baseline: 'middle'
    })
    const track = { x: pad + 52, y: hy + hh2 / 2 - 9, w: w - pad * 2 - 52 - 74, h: 18 }
    L.bar = track
    ctx.save()
    ui.roundRect(ctx, track.x, track.y, track.w, track.h, 9)
    ctx.clip()
    ui.fillRR(ctx, track.x, track.y, track.w, track.h, 9, 'rgba(255,255,255,0.12)')
    // 黄区（本根随机固定）
    const zw = track.w * ZONE_W
    const zx = track.x + this.zoneX * track.w
    ui.fillRR(ctx, zx, track.y, zw, track.h, 9, 'rgba(255,201,60,0.92)')
    // 绿区（黄区内短段）
    const gw = zw * 0.34
    const gx = zx + this.greenOff * (zw - gw)
    ui.fillRR(ctx, gx, track.y + 3, gw, track.h - 6, 6, '#4caf50')
    ctx.restore()
    ui.strokeRR(ctx, track.x, track.y, track.w, track.h, 9, 'rgba(255,255,255,0.25)', 1)
    // 扫动竖线
    if (this.sg) {
      const lx = track.x + this.lineX * track.w
      const inZone = this.zoneHit() > 0
      ctx.save()
      ctx.strokeStyle = inZone ? '#fff6d0' : '#ffffff'
      ctx.lineWidth = 3
      ctx.shadowColor = inZone ? '#ffd97a' : 'rgba(255,255,255,0.7)'
      ctx.shadowBlur = 6
      ctx.beginPath()
      ctx.moveTo(lx, track.y - 5)
      ctx.lineTo(lx, track.y + track.h + 5)
      ctx.stroke()
      ctx.restore()
      ctx.fillStyle = inZone ? '#ffd97a' : '#ffffff'
      ctx.beginPath()
      ctx.moveTo(lx, track.y - 12)
      ctx.lineTo(lx - 5, track.y - 5)
      ctx.lineTo(lx + 5, track.y - 5)
      ctx.closePath()
      ctx.fill()
    }
    // 糊倒计时
    const remain = this.sg ? Math.max(0, BURN_TIME - this.cookT) : 0
    ui.text(ctx, '糊 ' + remain.toFixed(1) + 's', w - pad - 12, hy + hh2 / 2, {
      size: 13, weight: 'bold', color: remain < 2 ? '#ff5a3c' : '#b7a9c4',
      align: 'right', baseline: 'middle'
    })
    hy += hh2 + 8

    // ---------- 卖出 / 爆辣挑战 按钮 ----------
    const gap = 10
    const spiceW = Math.round((w - pad * 2 - gap) * 0.42)
    const sellW = w - pad * 2 - gap - spiceW
    const hitNow = this.zoneHit()
    L.sell = ui.button(ctx, pad, hy, sellW, 48,
      hitNow === 2 ? '卖出！(绿区)' : hitNow === 1 ? '卖出！(黄区)' : '卖出', {
        bg: hitNow ? '#e0452f' : 'rgba(120,60,50,0.65)',
        border: hitNow ? '#ffd97a' : 'rgba(255,255,255,0.18)',
        color: hitNow ? '#fff' : '#a89bad',
        size: 17, radius: 13
      })
    L.spice = ui.button(ctx, pad + sellW + gap, hy, spiceW, 48, '爆辣挑战', {
      bg: 'rgba(150,26,14,0.85)', border: '#ff7a5c', color: '#ffd9cf', size: 15, radius: 13
    })
    hy += 48 + 8

    // 提示 & 收摊
    ui.text(ctx, '竖线扫进黄区点「卖出」→香肠弹起划刀（绿区时间更长）', w / 2, hy + 8, {
      size: 11, color: ui.PAL.dim, align: 'center', baseline: 'middle'
    })
    L.close = ui.button(ctx, w - 96, h - 54, 82, 36, '收摊', {
      bg: 'rgba(0,0,0,0.55)', border: 'rgba(255,255,255,0.25)', color: '#cfc3da', size: 14, radius: 18
    })

    // ---------- 模态 ----------
    if (this.modal) {
      this.modal.L = ui.modalLayout(w, h, this.modal.m)
      ui.drawModal(ctx, w, h, this.modal.m, this.modal.L)
    }
  },

  // ================= 子弹时间渲染 =================
  renderBullet(ctx, w, h) {
    const b = this.bullet
    this.drawBulletBg(ctx, w, h, b.c)

    // 倒计时
    const timeColor = b.green ? '#7fe0a0' : '#ffd97a'
    ui.text(ctx, b.timeLeft.toFixed(1) + 's', w / 2, h * 0.115, {
      size: 44, weight: 'bold', color: timeColor,
      align: 'center', baseline: 'middle', shadow: '#000', shadowDy: 3
    })

    // 香肠（居中放大）
    const r = this.bulletRect(w, h)
    const cx = w / 2
    const cy = h / 2
    const fake = {
      side: 0, a: b.frozenD, b: 0, cuts: b.type === 'cut' ? b.cuts : 0,
      toppings: [], special: this.sg ? this.sg.special : null
    }
    ctx.save()
    ctx.translate(cx, cy)
    ctx.scale(b.scale, b.scale)
    ctx.translate(-cx, -cy)
    this.drawSausage(ctx, r.x, r.y, r.w, r.h, fake, b.clock)
    // 撒辣：随层数变红
    if (b.type === 'spice' && b.layers > 0) {
      ctx.save()
      ui.roundRect(ctx, r.x, r.y, r.w, r.h, r.w / 2)
      ctx.clip()
      ctx.fillStyle = 'rgba(214,42,20,' + Math.min(0.55, b.layers * 0.09) + ')'
      ctx.fillRect(r.x, r.y, r.w, r.h)
      ctx.restore()
    }
    ctx.restore()

    // 粒子
    for (const p of this.particles) {
      ctx.save()
      ctx.globalAlpha = Math.max(0, Math.min(1, p.life / 0.4))
      ctx.fillStyle = p.color
      ctx.beginPath()
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
    }

    // 计数
    if (b.type === 'cut') {
      ui.text(ctx, b.cuts + ' 刀', w / 2, h * 0.78, {
        size: 52, weight: 'bold', color: '#ffd97a',
        align: 'center', baseline: 'middle', shadow: '#000', shadowDy: 3
      })
      ui.text(ctx, '切得越多越值钱！', w / 2, h * 0.85, {
        size: 15, color: '#ffe9b0', align: 'center', baseline: 'middle'
      })
    } else {
      ui.text(ctx, '辣度 x' + b.layers, w / 2, h * 0.78, {
        size: 48, weight: 'bold', color: b.layers >= 4 ? '#ff5a3c' : '#ff9a7a',
        align: 'center', baseline: 'middle', shadow: '#000', shadowDy: 3
      })
      ui.text(ctx, '滑动撒辣椒！撒几层赌几把', w / 2, h * 0.85, {
        size: 15, color: '#ffd0c0', align: 'center', baseline: 'middle'
      })
    }
  },

  // 崇拜眼神背景 + 冲刺集中线
  drawBulletBg(ctx, w, h, c) {
    const t = SM.G.time
    const cx = w / 2
    const cy = h * 0.44
    // 底色
    ctx.fillStyle = '#1a0d06'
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
    // 崇拜的大脸（星星眼）
    const faceR = Math.min(w * 0.26, 105)
    const fx = cx
    const fy = cy
    ctx.save()
    ctx.beginPath()
    ctx.arc(fx, fy, faceR, 0, Math.PI * 2)
    ctx.clip()
    ctx.fillStyle = c.def.face
    ctx.fillRect(fx - faceR, fy - faceR, faceR * 2, faceR * 2)
    ctx.fillStyle = c.def.hair
    ctx.beginPath()
    ctx.arc(fx, fy - faceR * 0.18, faceR, Math.PI, 0)
    ctx.fill()
    ctx.restore()
    ctx.strokeStyle = 'rgba(255,255,255,0.35)'
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.arc(fx, fy, faceR, 0, Math.PI * 2)
    ctx.stroke()
    // 星星眼
    const eyeY = fy + faceR * 0.05
    this.drawStar(ctx, fx - faceR * 0.36, eyeY, faceR * 0.17, '#fff2b0')
    this.drawStar(ctx, fx + faceR * 0.36, eyeY, faceR * 0.17, '#fff2b0')
    // 嘴：崇拜的大笑
    ctx.strokeStyle = '#7a2a1a'
    ctx.lineWidth = 4
    ctx.beginPath()
    ctx.arc(fx, fy + faceR * 0.3, faceR * 0.3, 0.15 * Math.PI, 0.85 * Math.PI)
    ctx.stroke()
    // 红晕
    ctx.fillStyle = 'rgba(255,120,110,0.4)'
    ctx.beginPath()
    ctx.ellipse(fx - faceR * 0.55, fy + faceR * 0.32, faceR * 0.15, faceR * 0.09, 0, 0, Math.PI * 2)
    ctx.ellipse(fx + faceR * 0.55, fy + faceR * 0.32, faceR * 0.15, faceR * 0.09, 0, 0, Math.PI * 2)
    ctx.fill()
    // 暗角
    const vg = ctx.createRadialGradient(cx, cy, Math.min(w, h) * 0.3, cx, cy, Math.max(w, h) * 0.75)
    vg.addColorStop(0, 'rgba(0,0,0,0)')
    vg.addColorStop(1, 'rgba(0,0,0,0.55)')
    ctx.fillStyle = vg
    ctx.fillRect(0, 0, w, h)
  },

  drawStar(ctx, x, y, r, color) {
    ctx.fillStyle = color
    ctx.beginPath()
    for (let i = 0; i < 8; i++) {
      const ang = (i * 45 - 90) * Math.PI / 180
      const rr = i % 2 === 0 ? r : r * 0.42
      const px = x + Math.cos(ang) * rr
      const py = y + Math.sin(ang) * rr
      if (i === 0) ctx.moveTo(px, py)
      else ctx.lineTo(px, py)
    }
    ctx.closePath()
    ctx.fill()
  },

  // ================= 香肠绘制（真实素材） =================
  drawSausage(ctx, x, y, w, h, sg, t) {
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
        ctx.strokeStyle = 'rgba(70,30,12,0.55)'
        ctx.lineWidth = Math.max(2, w * 0.1)
        for (let k = 0; k < sg.cuts; k++) {
          const yy = y + h * (0.1 + k * (0.8 / Math.max(1, sg.cuts)))
          ctx.beginPath()
          ctx.moveTo(x + w * 0.05, yy)
          ctx.lineTo(x + w * 0.95, yy + h * 0.03)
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

      if (sg.special === 'juicy') {
        for (let k = 0; k < 3; k++) {
          const ph = ((t * 1.2) + k * 0.33) % 1
          ctx.save()
          ctx.globalAlpha = (1 - ph) * 0.85
          ctx.fillStyle = '#ff9a3c'
          ctx.beginPath()
          ctx.arc(x + w * (0.3 + k * 0.2), y + h * 0.92 + ph * 14, Math.max(2, w * 0.1), 0, Math.PI * 2)
          ctx.fill()
          ctx.restore()
        }
      }
      if (sg.special === 'twin') {
        ctx.save()
        ctx.globalAlpha = 0.97
        ctx.drawImage(bucket, x + w * 0.9, y + h * 0.05, w * 0.62, h * 0.93)
        ctx.restore()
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
