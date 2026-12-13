'use strict'
// 催款电话场景：阶段还款到期时触发
// 铃声动画 → 催收员台词 → 「砸锅卖铁还款」/「哭穷拖延」
// 还不上（平仓后仍不够）→ 破产重生：清空存档重播序章

const SM = require('../scene.js')
const store = require('../store.js')
const ui = require('../ui.js')
const audio = require('../audio.js')

// 催收员台词池（每类随机取一条主线 + 通用压迫句）
const CALL_LINES = {
  due: [
    '「喂，是我。今天还款日，钱凑够了吗？」',
    '「别装没听见。今天到期的那一期，一分都不能少。」',
    '「老板，今天可是白纸黑字的还款日。」'
  ],
  overdue: [
    '「又是我。宽限的几天到了，这回真的不能再拖了。」',
    '「上次说好宽限几天——今天就是最后期限。」',
    '「利息又滚上去了。再拖，事情就不好谈了。」'
  ],
  deadline: [
    '「最后一次通知。」',
    '「31 天到了。我们按合同办事。」',
    '「别怪我没提醒你，今天是最终期限。」'
  ]
}
const FOLLOW_LINES = [
  '「砸锅卖铁也得把这期还上，听懂了吗？」',
  '「车、摊、冰柜——能变现的都变现。」',
  '「今晚之前，我要看到钱。」'
]

const scene = {
  phase: 'ring',   // ring → talk → act → paid / stall / broke
  lineIdx: 0,
  lines: [],
  t0: 0,
  from: 'menu',
  story: null,     // 还清的期剧情
  dead: false,     // 哭穷第 2 次 → 直接破产
  L: null,

  enter(p) {
    const st = store.debtStatus()
    this.from = (p && p.from) || 'menu'
    this.forced = (p && p.forced) || null  // 'deadline' / 'overdue'：终极催收，没有哭穷选项
    this.phase = 'ring'
    this.lineIdx = 0
    this.story = null
    this.dead = false
    this.t0 = SM.G.time
    this.lines = []
    audio.play('cop')
    audio.setBgmScene('cute')
  },

  update(dt) {
    if (this.phase === 'ring' && SM.G.time - this.t0 > 2.2) this.pickLines()
  },

  // 铃声结束：按情形挑台词，进入通话。心魔高时催收员认得出「快钱的味道」——系统记得你走过捷径
  pickLines() {
    const key = this.forced === 'deadline' ? 'deadline'
      : (store.state.debt.overdue > 0 ? 'overdue' : 'due')
    const pool = CALL_LINES[key].slice()
    const heat = store.state.ledger.heat || 0
    if (heat >= 4) pool.push('「你这钱，来路不正。我们查得出来。」')
    else if (heat >= 2) pool.push('「钱是来得快……下次呢？」')
    this.lines = [pool[Math.floor(Math.random() * pool.length)], FOLLOW_LINES[Math.floor(Math.random() * FOLLOW_LINES.length)]]
    this.phase = 'talk'
  },

  // 立即还款：按来源结算（快钱省息但欠心魔），钱不够先平仓自救
  // 平仓后本来源仍不够：若别的来源够 → 提示换一个；全都还不够 → 破产重生（绝不卡死）
  tryPay(source) {
    const t = store.payDebtCall(source)
    if (t) {
      this.story = t
      this.paySource = source
      this.phase = 'paid'
      audio.play('cash')
      return
    }
    const otherOk = ['sweat', 'hot', 'mix'].some(s => {
      if (s === source) return false
      const o = store.repayOption(s)
      return o && o.ok
    })
    if (otherOk) {
      const opt = store.repayOption(source)
      SM.G.showText((opt && opt.reason) || '这个来源还不够，换一个')
    } else {
      this.goBroke()
    }
  },

  // 哭穷拖延：记一次逾期；第 2 次 → 破产
  tryStall() {
    this.dead = store.stallDebtCall()
    if (this.dead) this.goBroke()
    else {
      this.phase = 'stall'
      audio.play('fail')
    }
  },

  // 破产重生：清空存档，重播序章
  goBroke() {
    this.phase = 'broke'
    audio.play('fail')
  },

  rebirth() {
    store.resetSave()
    // 重生一世不需要再教：烤肠教学与首页/商店/图鉴指引直接标记为已完成
    store.state.tutorialDone = true
    store.state.guides.menu = true
    store.state.guides.shop = true
    store.state.guides.collection = true
    store.state.guides.spice = true
    // guides.exchange 保持 false：老刘的邀请流程要重走（否则交易所永远解锁不了）
    store.state.prologueSeen = false // 重生：重播序章
    store.save()
    SM.G.go('prologue')
  },

  render(ctx) {
    const G = SM.G
    const w = G.W, h = G.H
    // 深黑底 + 微微红光（压迫感）
    ctx.fillStyle = '#0a060c'
    ctx.fillRect(0, 0, w, h)
    const glow = ctx.createRadialGradient(w / 2, h * 0.36, 20, w / 2, h * 0.36, h * 0.5)
    glow.addColorStop(0, 'rgba(160,30,30,0.28)')
    glow.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = glow
    ctx.fillRect(0, 0, w, h)

    const st = store.debtStatus()
    const pad = Math.round(w * 0.06)
    const L = this.L = {}

    // ---------- 阶段一：来电铃声 ----------
    if (this.phase === 'ring') {
      const shake = Math.sin(SM.G.time * 40) * 4
      // 扩散铃圈
      for (let i = 0; i < 3; i++) {
        const t = ((SM.G.time * 1.2 + i * 0.33) % 1)
        ctx.globalAlpha = (1 - t) * 0.5
        ctx.strokeStyle = '#ffd97a'
        ctx.lineWidth = 3
        ctx.beginPath()
        ctx.arc(w / 2, h * 0.36, 60 + t * 90, 0, Math.PI * 2)
        ctx.stroke()
      }
      ctx.globalAlpha = 1
      // 手机（来电中，左右抖动）
      const pw = 92, ph = 160
      const px = w / 2 - pw / 2 + shake
      const py = h * 0.36 - ph / 2
      ui.fillRR(ctx, px, py, pw, ph, 16, '#1c1524')
      ui.strokeRR(ctx, px, py, pw, ph, 16, '#ffd97a', 2.5)
      ui.fillRR(ctx, px + pw / 2 - 14, py + 8, 28, 5, 3, '#0a060c')
      ui.text(ctx, '催收员', w / 2 + shake, py + ph / 2 - 14, {
        size: 18, weight: 'bold', color: '#ffd97a', align: 'center', baseline: 'middle'
      })
      ui.text(ctx, '来电…', w / 2 + shake, py + ph / 2 + 12, {
        size: 13, color: '#c9b8d8', align: 'center', baseline: 'middle'
      })
      ui.text(ctx, '— 轻点接听 —', w / 2, h * 0.62, {
        size: 13, color: ui.PAL.dim, align: 'center', baseline: 'middle'
      })
      return
    }

    // ---------- 通话中 / 选择（talk、act 才显示台词与顶部信息） ----------
    if (this.phase === 'talk' || this.phase === 'act') {
    // 顶部：催收员头像框 + 来电名
    ui.text(ctx, '☠ 催收员', w / 2, 70, {
      size: 20, weight: 'bold', color: '#ff8a5a', align: 'center', baseline: 'middle'
    })
    ui.text(ctx, '第 ' + (store.state.debt.tier + 1) + ' 期 · 应还 ¥' + st.dueAmt, w / 2, 100, {
      size: 14, weight: 'bold', color: '#ffd0c0', align: 'center', baseline: 'middle'
    })
    // 手头现金
    ui.text(ctx, '手头现金 ¥' + store.state.money.toFixed(2), w / 2, 126, {
      size: 13, color: '#c9b8d8', align: 'center', baseline: 'middle'
    })

    // 台词（逐条显示，点按推进）
    const shown = Math.min(this.lineIdx + 1, this.lines.length)
    let ly = h * 0.27
    for (let i = 0; i < shown; i++) {
      const lines = ui.wrapLines(ctx, this.lines[i], w - pad * 2 - 36, 15)
      const bh = 34 + lines.length * 22
      ui.fillRR(ctx, pad + 26, ly, w - pad * 2 - 26, bh, 16, 'rgba(28,18,30,0.95)')
      ui.strokeRR(ctx, pad + 26, ly, w - pad * 2 - 26, bh, 16, 'rgba(255,120,90,0.4)', 1)
      lines.forEach((ln, j) => {
        ui.text(ctx, ln, pad + 44, ly + 20 + j * 22, { size: 15, color: '#ffe3d0' })
      })
      ly += bh + 12
    }

    // ---------- 阶段：台词推进 ----------
    if (this.phase === 'talk') {
      ui.text(ctx, '轻点继续', w / 2, h - 60, {
        size: 12, color: ui.PAL.dim, align: 'center', baseline: 'middle'
      })
      return
    }

    // ---------- 阶段：选择（三来源，主题决策点） ----------
    // 竖排全宽大按钮：一眼看清「够还 / 差多少」，还不上也有明确出路
    if (this.phase === 'act') {
      const bw = w - pad * 2
      const oSweat = store.repayOption('sweat')
      const oHot = store.repayOption('hot')
      const oMix = store.repayOption('mix')
      ui.text(ctx, '这笔钱，从哪头来？', w / 2, 380, {
        size: 14, weight: 'bold', color: ui.PAL.gold, align: 'center', baseline: 'middle'
      })
      const rows = [
        { key: 'sweat', name: '血汗钱', o: oSweat, ok: '#2f7a4a', tint: '#7fd79a' },
        { key: 'hot', name: '快钱', o: oHot, ok: '#a8762b', tint: '#ffcf7a' },
        { key: 'mix', name: '混还', o: oMix, ok: '#6a4a8a', tint: '#c8a6e8' }
      ]
      const bh = 46, gap = 6
      let by = 394
      rows.forEach(r => {
        const o = r.o
        if (!o) return
        const bgc = o.ok ? r.ok : '#2b2533'
        const bdc = o.ok ? r.tint : 'rgba(255,255,255,0.14)'
        ui.fillRR(ctx, pad, by, bw, bh, 12, bgc)
        ui.strokeRR(ctx, pad, by, bw, bh, 12, bdc, o.ok ? 1.6 : 1)
        ui.fillRR(ctx, pad + 10, by + 10, 4, bh - 20, 2, r.tint) // 左侧色条标来源
        ui.text(ctx, r.name + '  ¥' + o.pay, pad + 24, by + bh / 2, {
          size: 15, weight: 'bold', color: o.ok ? '#ffffff' : '#b8aec4', baseline: 'middle'
        })
        let status
        if (o.ok) status = '✓ 够还'
        else if (!o.moneyOk) status = '手头差 ¥' + Math.max(0, Math.ceil(o.pay - store.state.money))
        else status = o.poolName + '不足'
        ui.text(ctx, status, pad + bw - 14, by + bh / 2, {
          size: 12, color: o.ok ? '#ffffff' : '#8f839c', align: 'right', baseline: 'middle'
        })
        const rect = { x: pad, y: by, w: bw, h: bh }
        if (r.key === 'sweat') L.paySweat = rect
        else if (r.key === 'hot') L.payHot = rect
        else L.payMix = rect
        by += bh + gap
      })
      ui.text(ctx, '快钱省息 ¥' + oHot.skipInterest.toFixed(1) + '，但心魔 +1 · 血汗钱付全额但干净', w / 2, 568, {
        size: 11, color: '#c9b8d8', align: 'center', baseline: 'middle'
      })
      ui.text(ctx, '心魔 = 快钱还债留下的心结，攒多了结局走赌徒线', w / 2, 584, {
        size: 10, color: '#9c8aa8', align: 'center', baseline: 'middle'
      })
      const anyOk = (oSweat && oSweat.ok) || (oHot && oHot.ok) || (oMix && oMix.ok)
      if (!anyOk) {
        // 三条路都堵死：给一条明确的出路，绝不把玩家困在催收界面
        L.broke = ui.button(ctx, pad, 598, bw, 42, '凑不齐了 · 认栽重来', {
          bg: '#8f3028', size: 14, radius: 12
        })
      } else if (!this.forced) {
        L.stall = ui.button(ctx, pad, 598, bw, 42, '求宽限几天（利息会涨）', {
          bg: 'rgba(255,255,255,0.08)', border: 'rgba(255,201,60,0.4)', color: ui.PAL.gold, size: 14
        })
      }
      return
    }
    } // talk/act 专属绘制结束

    // ---------- 阶段：还清 ----------
    if (this.phase === 'paid' && this.story) {
      const t = this.story
      let py = h * 0.42
      ui.fillRR(ctx, pad, py, w - pad * 2, 198, 16, 'rgba(16,26,20,0.96)')
      ui.strokeRR(ctx, pad, py, w - pad * 2, 198, 16, 'rgba(127,224,160,0.5)', 1.5)
      ui.text(ctx, t.title, pad + 20, py + 28, { size: 17, weight: 'bold', color: ui.PAL.gold })
      const wls = ui.wrapLines(ctx, t.text, w - pad * 2 - 40, 13).slice(0, 4)
      wls.forEach((ln, i) => {
        ui.text(ctx, ln, pad + 20, py + 58 + i * 20, { size: 13, color: '#d9e8df' })
      })
      ui.text(ctx, '还款成功 · 奖励 +' + t.reward + ' 元', pad + 20, py + 148, {
        size: 12, weight: 'bold', color: ui.PAL.green
      })
      const srcName = t.source === 'hot' ? '快钱' : t.source === 'mix' ? '混着还' : '血汗钱'
      ui.text(ctx, '用' + srcName + '还的' + (t.heatGain > 0 ? ' · 心魔 +' + t.heatGain : ' · 心魔没涨'), w / 2, py + 184, {
        size: 12, color: t.heatGain > 0 ? '#ff9a7a' : '#7fd79a', align: 'center', baseline: 'middle'
      })
      L.back = ui.button(ctx, pad, h - 64, w - pad * 2, 48, '呼——先松一口气', {})
      return
    }

    // ---------- 阶段：哭穷成功（记逾期警告） ----------
    if (this.phase === 'stall') {
      let py = h * 0.46
      ui.fillRR(ctx, pad, py, w - pad * 2, 110, 16, 'rgba(30,20,12,0.96)')
      ui.strokeRR(ctx, pad, py, w - pad * 2, 110, 16, 'rgba(255,160,60,0.5)', 1.5)
      ui.text(ctx, '「再宽限三天。就三天。」', pad + 20, py + 30, { size: 15, weight: 'bold', color: '#ffb04a' })
      ui.text(ctx, '期款已涨到 ¥' + store.debtStatus().dueAmt, pad + 20, py + 58, { size: 13, color: '#ffe3d0' })
      ui.text(ctx, '再拖一次——直接收摊，别怪他们。', pad + 20, py + 84, { size: 13, color: '#ff8a5a' })
      L.back = ui.button(ctx, pad, h - 64, w - pad * 2, 48, '挂断（宽限 3 天）', {})
      return
    }

    // ---------- 阶段：破产重生（独立弹窗卡片） ----------
    if (this.phase === 'broke') {
      const cardW = w - pad * 2
      const cardH = 216
      const cy0 = h / 2 - cardH / 2 - 20
      ctx.save()
      ctx.fillStyle = 'rgba(0,0,0,0.6)'
      ctx.fillRect(0, 0, w, h)
      ui.fillRR(ctx, pad, cy0, cardW, cardH, 16, 'rgba(24,14,20,0.98)')
      ui.strokeRR(ctx, pad, cy0, cardW, cardH, 16, 'rgba(255,90,78,0.55)', 1.5)
      ui.text(ctx, '钱没凑够…', w / 2, cy0 + 34, {
        size: 22, weight: 'bold', color: '#ff5a4e', align: 'center', baseline: 'middle'
      })
      const bl = [
        '这一世，还是败给了钱。',
        '但夜市不骗肯站住的人——',
        '再睁眼，回到 2010 年的那个早晨。'
      ]
      bl.forEach((s, i) => {
        ui.text(ctx, s, w / 2, cy0 + 70 + i * 26, {
          size: 15, color: '#d9cfe4', align: 'center', baseline: 'middle'
        })
      })
      ctx.restore()
      L.rebirth = ui.button(ctx, pad, cy0 + cardH + 16, cardW, 52, '重生 · 重头再来', {
        bg: '#e0452f', size: 17, radius: 14
      })
      return
    }
  },

  down(x, y) {
    this.press = { x, y }
  },

  up(x, y) {
    const L = this.L
    if (!L) return
    const start = this.press
    this.press = null
    if (!start) return
    if (Math.abs(x - start.x) > 30 || Math.abs(y - start.y) > 30) return

    if (this.phase === 'ring') {
      this.pickLines()
      return
    }
    if (this.phase === 'talk') {
      this.lineIdx++
      if (this.lineIdx >= this.lines.length) this.phase = 'act'
      return
    }
    if (this.phase === 'act') {
      if (L.paySweat && ui.hit(L.paySweat, x, y)) this.tryPay('sweat')
      else if (L.payHot && ui.hit(L.payHot, x, y)) this.tryPay('hot')
      else if (L.payMix && ui.hit(L.payMix, x, y)) this.tryPay('mix')
      else if (L.stall && ui.hit(L.stall, x, y)) this.tryStall()
      else if (L.broke && ui.hit(L.broke, x, y)) this.goBroke()
      return
    }
    if (this.phase === 'paid' && L.back && ui.hit(L.back, x, y)) {
      SM.G.go(this.from === 'settle' ? 'settle' : 'menu')
    } else if (this.phase === 'stall' && L.back && ui.hit(L.back, x, y)) {
      SM.G.go('menu')
    } else if (this.phase === 'broke' && L.rebirth && ui.hit(L.rebirth, x, y)) {
      this.rebirth()
    }
  }
}

SM.register('debtcall', scene)
module.exports = scene
