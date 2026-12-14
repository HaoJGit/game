'use strict'
// 主菜单场景：夜市招牌标题 + 进度入口

const SM = require('../scene.js')
const store = require('../store.js')
const ui = require('../ui.js')
const bg = require('../bg.js')
const audio = require('../audio.js')

// 胖按钮 v2：立体底边 + 描边清晰 + 白字无阴影（看得清为先）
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

// 羊了个羊风标题：白字 + 深棕粗描边
function fatTitle(ctx, text, x, y, size) {
  ctx.font = 'bold ' + size + 'px sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'
  ctx.lineJoin = 'round'
  ctx.strokeStyle = '#4a2b17'
  ctx.lineWidth = Math.max(5, size * 0.16)
  ctx.strokeText(text, x, y)
  ctx.fillStyle = '#ffffff'
  ctx.fillText(text, x, y)
}

const scene = {
  sc: new ui.Scroller(),
  L: null,      // 布局矩形（每帧更新）
  press: null,  // 按下记录
  modal: null,  // {m, L, onConfirm}

  enter() {
    audio.setBgmScene('home') // 回首页切首页 BGM
    store.checkUnlocks()
    store.checkStories()
    store.save()
    this.sc.off = 0
    this.modal = null
    // 阶段还款到期（或已逾期）：进首页先接催款电话
    if (store.shouldDebtCall() && store.state.debt.callDay !== store.state.day) {
      store.state.debt.callDay = store.state.day
      store.save()
      SM.G.go('debtcall', { from: 'menu' })
      return
    }
    // 游戏目的指引：教学完成后首次回首页时触发（老玩家也补一次）
    this.guide = (store.state.tutorialDone && !store.state.guides.menu) ? { idx: 0 } : null
  },

  // 主线目的指引步骤：rect 返回内容坐标（渲染时换算成屏幕坐标）
  guideSteps() {
    const self = this
    return [
      {
        text: '这就是主线：前世翻本欠下的 1 万网贷。赚到的钱在这张卡里还——每还清一期解锁一段剧情。还债时可选血汗钱、快钱或混着还，钱来得快心魔就重，结局会走摊主线、平衡线还是赌徒线，看你自己的选择。',
        rect() { return self.L && self.L.debtCard }
      },
      {
        text: '钱不够还，就点「开始营业」多摆几晚；顺手去摊位升级、买调料，每晚能挣更多。熬到还债日，催收电话会打来——躲不掉的。',
        rect() { return self.L && self.L.btns.start }
      }
    ]
  },

  finishGuide() {
    this.guide = null
    store.state.guides.menu = true
    store.save()
  },

  update(dt) {
    if (this.sc.dragging) { /* 滚动由 move 驱动 */ }
  },

  render(ctx) {
    const G = SM.G
    const w = G.W, h = G.H
    if (!bg.cover(ctx, 'home', w, h)) ui.bg(ctx, w, h)
    // 顶部压暗保证标题可读
    const shade = ctx.createLinearGradient(0, 0, 0, h * 0.45)
    shade.addColorStop(0, 'rgba(20,8,4,0.55)')
    shade.addColorStop(1, 'rgba(20,8,4,0)')
    ctx.fillStyle = shade
    ctx.fillRect(0, 0, w, h * 0.45)
    ui.lamp(ctx, w - 46, 46, 13)

    const L = this.L = { btns: {} }
    const pad = Math.round(w * 0.06)

    // 内容区（带滚动）
    const scrollOff = this.sc.off
    ctx.save()
    ctx.translate(0, scrollOff)

    let y = 150
    // 标题字号自适应：保证「在地摊卖淀粉肠」7个字完整显示（白字粗描边）
    const tSize = Math.min(Math.round(w * 0.15), Math.floor((w - pad * 2) / 7))
    fatTitle(ctx, '重生之我', w / 2, y, tSize)
    y += Math.round(tSize * 1.18)
    fatTitle(ctx, '在地摊卖淀粉肠', w / 2, y, tSize)

    // 醒目天数徽章：第 X 天；有债时右侧并列「还款倒计时」徽章（闪烁提醒，一眼看到还差几天）
    y += 16
    const stTop = store.debtStatus()
    const showDebtBadge = stTop.total > 0 && stTop.nextDue
    const dayW = showDebtBadge ? 148 : Math.min(240, w - pad * 2)
    const dayH = 56
    const debtW = showDebtBadge ? Math.max(120, w - pad * 2 - dayW - 10) : 0
    const badgeRowW = dayW + (showDebtBadge ? debtW + 10 : 0)
    const badgeX = (w - badgeRowW) / 2
    ui.fillRR(ctx, badgeX, y, dayW, dayH, 28, 'rgba(224,86,58,0.95)')
    ui.strokeRR(ctx, badgeX, y, dayW, dayH, 28, '#fff3dc', 3)
    ui.text(ctx, '第 ' + store.state.day + ' 天', badgeX + dayW / 2, y + dayH / 2 + 1, {
      size: showDebtBadge ? 21 : 26, weight: 'bold', color: '#fff', align: 'center', baseline: 'middle'
    })
    if (showDebtBadge) {
      const urgent = stTop.daysLeft <= 1
      const flash = urgent && Math.sin(SM.G.time * 8) > 0
      const bx = badgeX + dayW + 10
      ui.fillRR(ctx, bx, y, debtW, dayH, 28, urgent ? (flash ? '#c8261e' : '#e0452f') : '#c8681e')
      ui.strokeRR(ctx, bx, y, debtW, dayH, 28, flash ? '#ffffff' : '#ffd97a', 2.5)
      ui.text(ctx, stTop.daysLeft === 0 ? '今天到期！' : '还款日剩 ' + stTop.daysLeft + ' 天', bx + debtW / 2, y + 14, {
        size: 12, weight: 'bold', color: 'rgba(255,244,222,0.85)', align: 'center', baseline: 'middle'
      })
      ui.text(ctx, '¥' + stTop.dueAmt, bx + debtW / 2, y + 38, {
        size: 20, weight: 'bold', color: '#fff', align: 'center', baseline: 'middle'
      })
    }
    y += dayH + 10
    // 余额一行（半透明深底保证可读，不抢戏）
    ui.fillRR(ctx, pad, y, w - pad * 2, 32, 16, 'rgba(15,10,18,0.6)')
    ui.text(ctx, '余额 ¥' + store.state.money.toFixed(2) + ' · 累计卖出 ' + store.state.totalServed + ' 根', w / 2, y + 17, {
      size: 14, weight: 'bold', color: '#fff8e8', align: 'center', baseline: 'middle'
    })
    y += 32 + 14

    // ---------- 前世债务（主线目标卡，紧凑版） ----------
    const debt = store.state.debt
    const st = store.debtStatus()
    const tierNow = store.DEBT_TIERS[debt.tier]
    const debtH = 120
    L.debtCard = { x: pad, y, w: w - pad * 2, h: debtH }
    ui.fillRR(ctx, pad, y, w - pad * 2, debtH, 16, '#fff2f0')
    ui.strokeRR(ctx, pad, y, w - pad * 2, debtH, 16,
      st.total > 0 ? '#f0a8a0' : '#a8d8b8', 2.5)
    ui.text(ctx, '前世债务 · 1 万', pad + 14, y + 20, { size: 14, weight: 'bold', color: '#e05656' })
    ui.text(ctx, st.total > 0 ? '第 ' + store.state.day + ' / 31 天' : '已还清 · 真结局达成',
      w - pad - 14, y + 20, { size: 12, weight: 'bold', color: '#c8863a', align: 'right', baseline: 'middle' })
    // 6 张白纸：每还一期烧掉一张（灰烬）；当前期带火苗
    for (let i = 0; i < store.DEBT_TIERS.length; i++) {
      const px = pad + 16 + i * 24
      const py = y + 32
      const burned = i < debt.tier
      if (burned) {
        ctx.fillStyle = 'rgba(120,110,100,0.5)'
        ctx.beginPath()
        ctx.moveTo(px, py + 16)
        ctx.lineTo(px + 2, py + 4); ctx.lineTo(px + 8, py + 10)
        ctx.lineTo(px + 14, py + 2); ctx.lineTo(px + 16, py + 16)
        ctx.closePath(); ctx.fill()
      } else {
        ctx.fillStyle = i === debt.tier ? '#ffffff' : 'rgba(255,255,255,0.92)'
        ctx.fillRect(px + 1, py, 14, 17)
        ctx.strokeStyle = '#c9a86a'
        ctx.lineWidth = 1
        ctx.strokeRect(px + 1, py, 14, 17)
        ctx.fillStyle = 'rgba(140,105,60,0.5)'
        for (let l = 0; l < 3; l++) ctx.fillRect(px + 3, py + 4 + l * 4, 10, 1)
        if (i === debt.tier && st.total > 0) {
          ctx.fillStyle = Math.sin(SM.G.time * 7) > 0 ? '#ff8a4a' : '#ffb04a'
          ctx.beginPath()
          ctx.moveTo(px + 1, py)
          ctx.lineTo(px + 6, py - 7); ctx.lineTo(px + 10, py)
          ctx.closePath(); ctx.fill()
        }
      }
    }
    // （还款倒计时已移到顶部「第 X 天」旁的醒目徽章，此处不再重复显示）
    // 进度条（本金）
    ui.bar(ctx, pad + 14, y + 56, w - pad * 2 - 28, 8,
      debt.paid / store.DEBT_TOTAL, '#ff8a5a', 'rgba(120,90,70,0.15)')
    ui.text(ctx, '欠款总额 ¥' + st.total + (debt.accrued > 0 ? '（含利息 ¥' + Math.round(debt.accrued) + '）' : ''), pad + 14, y + 74, {
      size: 10, color: '#8a7358', baseline: 'middle'
    })
    if (st.total > 0 && tierNow) {
      ui.text(ctx, '利息 0.5%/天 · 早还早解脱', w - pad - 14, y + 74, {
        size: 10, color: 'rgba(208,96,80,0.85)', align: 'right', baseline: 'middle'
      })
    }
    if (st.total > 0 && tierNow) {
      const canPay = store.state.money >= st.dueAmt
      L.btns.pay = fatBtn(ctx, pad + 14, y + 84, w - pad * 2 - 28, 28,
        canPay ? '#ff8a3d' : '#c9bcb2', canPay ? '#d96f22' : '#b0a49a',
        '立即还款 ¥' + st.dueAmt + ' · 过一关看一段剧情', 12)
    } else {
      ui.text(ctx, '无债一身轻 · 这一世，你站住了', w / 2, y + 98, {
        size: 12, weight: 'bold', color: ui.PAL.green, align: 'center', baseline: 'middle'
      })
    }
    y += debtH + 14

    // 菜单按钮（羊了个羊风：多彩胖按钮 + 白描边）
    const bw = w - pad * 2
    const hw = (bw - 14) / 2
    // 拒绝过老刘（declined）：交易所入口暂时关闭，下次收摊会再被勾引
    if (store.marketUnlocked() && !store.state.market.declined) {
      L.btns.start = fatBtn(ctx, pad, y, hw, 50, '#ff8a3d', '#d96f22', '开始营业', 17)
      L.btns.exchange = fatBtn(ctx, pad + hw + 14, y, hw, 50, '#8c6cff', '#6f52d6', '暗盘交易所', 15)
    } else {
      L.btns.start = fatBtn(ctx, pad, y, bw, 50, '#ff8a3d', '#d96f22', '开始营业', 18)
    }
    y += 50 + 12
    L.btns.shop = fatBtn(ctx, pad, y, hw, 44, '#40c4b5', '#2ea395', '摊位升级', 15)
    L.btns.collection = fatBtn(ctx, pad + hw + 14, y, hw, 44, '#5fa8ee', '#4a8ed0', '摊主图鉴', 15)
    y += 44 + 12
    // 下一天（不出摊直接跳到新的一天，始终可用；日切后回首页，还款到期会由催款电话接管）
    L.btns.nextday = fatBtn(ctx, pad, y, bw, 34, '#c9c2d8', '#aca4bd', '不出摊 · 直接下一天', 13, { color: '#4a4458' })
    y += 34 + 10

    ctx.restore()

    // 设置滚动范围（y 即内容总高）
    this.sc.setMax(y, h)

    // ---------- 还款警报横幅（固定层，醒目大提示：≤3 天或已逾期） ----------
    const dst = store.debtStatus()
    if (dst.total > 0 && store.marketUnlocked() && (dst.overdue > 0 || (dst.daysLeft != null && dst.daysLeft <= 3))) {
      const urgent2 = dst.overdue > 0 || dst.daysLeft === 0
      const pulse = Math.sin(SM.G.time * 5) > 0
      const bh = 36
      const bx = pad
      const byB = 50
      ui.fillRR(ctx, bx, byB, bw, bh, 18, urgent2 ? (pulse ? '#e0392e' : '#c83228') : '#ff8a3d')
      ui.strokeRR(ctx, bx, byB, bw, bh, 18, '#ffffff', 2.5)
      const warn = dst.overdue > 0
        ? '已逾期 ×' + dst.overdue + '！期款已涨到 ¥' + dst.dueAmt
        : (dst.daysLeft === 0 ? '今晨就是还款日！快去暗盘还 ¥' + dst.dueAmt : '还款倒计时 ' + dst.daysLeft + ' 天 · 需还 ¥' + dst.dueAmt)
      ui.text(ctx, warn, w / 2, byB + bh / 2 + 1, {
        size: 13, weight: 'bold', color: '#fff', align: 'center', baseline: 'middle'
      })
    }

    // 重置存档：固定在左上角，任何滚动状态下都在原位
    L.btns.reset = ui.button(ctx, pad, 12, 92, 30, '重置存档', {
      bg: 'rgba(0,0,0,0.45)', color: '#a89bad', size: 12, weight: 'normal', radius: 15
    })

    // 模态
    if (this.modal) {
      this.modal.L = ui.modalLayout(w, h, this.modal.m)
      ui.drawModal(ctx, w, h, this.modal.m, this.modal.L)
    }

    // 主线目的指引（最上层）
    if (this.guide) {
      const steps = this.guideSteps()
      const st = steps[this.guide.idx]
      const r = st.rect ? st.rect() : null
      const rect = r ? { x: r.x, y: r.y + this.sc.off, w: r.w, h: r.h } : null
      this.L.guideSkip = ui.drawGuide(ctx, w, h, {
        text: st.text, rect, idx: this.guide.idx, total: steps.length, time: G.time
      })
    }
  },

  down(x, y) {
    if (this.modal) return
    this.sc.down(y)
    this.press = { x, y }
  },

  // 还债：三选一（血汗钱 / 快钱 / 混还）——这是「站住还是走捷径」的真正的决策点
  onPayDebt() {
    const G = SM.G
    const tier = store.DEBT_TIERS[store.state.debt.tier]
    if (!tier) return
    const L = store.state.ledger
    const srcs = ['sweat', 'hot', 'mix']
    const opts = srcs.map(s => store.repayOption(s)).filter(Boolean)
    if (opts.length !== srcs.length) return
    const full = store.repayOption('sweat')
    const hotOpt = store.repayOption('hot')
    const lines = [
      '第 ' + (store.state.debt.tier + 1) + ' 期 · 应还 ¥' + full.pay + '（手头 ¥' + store.state.money.toFixed(0) + '）',
      '摆摊累计 ¥' + Math.floor(L.sweat) + ' · 暗盘累计 ¥' + Math.floor(L.hot) + ' · 心魔 ' + L.heat,
      '心魔 = 快钱还债留下的心结，攒多了：',
      '催收变冷、他不再来、结局走赌徒线。',
      '血汗钱：付全额利息，心魔不变',
      '快钱：省息 ¥' + hotOpt.skipInterest.toFixed(1) + '，心魔 +1',
      '混还：半息，心魔 +0.5'
    ]
    this.modal = {
      m: {
        title: '用什么钱还？',
        lines,
        lineColors: [null, null, '#c9a0dc', '#c9a0dc', '#9fb8a8', '#ffd97a', '#c9a0dc'],
        buttons: opts.map(o => o.label),
        buttonColors: ['#2f7a4a', '#a8762b', '#6a4a8a'],
        buttonSize: 12
      },
      onButton: (i) => {
        const pick = opts[i]
        const t = store.payDebtTier(srcs[i])
        if (!t) { G.showText(pick.reason || '还不上'); return }
        G.showText(t.title + ' · 奖励 +' + t.reward + ' 元' +
          (t.heatGain > 0 ? ' · ' + (t.heatGain >= 1 ? '心魔 +1（快钱的心结又深了）' : '心魔 +0.5（心结又深了一点）') : ' · 心魔没涨（这钱挣得干净）'))
        // 弹出该期剧情（快钱还时台词按心魔分档）
        let storyText = t.text
        if (t.heatGain > 0) {
          storyText += store.state.ledger.heat >= 4
            ? '\n催收员在电话那头笑了一声：你这钱，来路不正。'
            : '\n你听见自己心里有个声音：下次还来得更快的。'
        }
        const lines2 = ui.wrapLines(G.ctx, storyText, G.W * 0.86 - 48, 14).slice(0, 6)
        this.modal = {
          m: {
            title: t.title,
            lines: lines2.concat(['', '还清奖励 +' + t.reward + ' 元']),
            buttons: ['挺好的'],
            buttonColors: ['#2f7a4a'],
            buttonSize: 15
          },
          onButton() {}
        }
      }
    }
  },

  move(x, y) {
    if (this.modal) return
    this.sc.move(y)
  },

  up(x, y) {
    const G = SM.G
    // 模态（confirm/cancel 双按钮 + buttons 数组多按钮两种都支持）
    if (this.modal) {
      const r = ui.modalTouch(this.modal.m, this.modal.L, x, y)
      if (r === 'confirm') {
        const cb = this.modal.onConfirm
        this.modal = null
        if (cb) cb()
      } else if (r === 'cancel') {
        this.modal = null
      } else if (typeof r === 'number') {
        const cb = this.modal.onButton
        this.modal = null
        if (cb) cb(r)
      } else if (this.modal.m.dismissOnOutside !== false && ui.modalOutside(this.modal.L, x, y)) {
        // 点弹窗外关闭（首页弹窗都是可跳过的说明/选择，没有限时压力）
        this.modal = null
      }
      return
    }

    const scrolled = this.sc.moved
    this.sc.up()
    if (scrolled) return

    const start = this.press
    this.press = null
    if (!start) return
    if (Math.abs(x - start.x) > 30 || Math.abs(y - start.y) > 30) return

    const L = this.L
    if (!L) return
    const cy = y - this.sc.off // 按钮在内容坐标系，需换算

    // 主线目的指引：接管一切点击
    if (this.guide) {
      const steps = this.guideSteps()
      if (L.guideSkip && ui.hit(L.guideSkip, x, y)) {
        this.finishGuide()
        return
      }
      this.guide.idx++
      if (this.guide.idx >= steps.length) this.finishGuide()
      return
    }

    if (ui.hit(L.btns.start, x, cy)) {
      G.go('game')
    } else if (L.btns.exchange && ui.hit(L.btns.exchange, x, cy)) {
      G.go('exchange')
    } else if (L.btns.nextday && ui.hit(L.btns.nextday, x, cy)) {
      // 不出摊直接下一天：日切后回首页（该干嘛干嘛；还款到期由催款电话接管）
      const res = store.skipStallDay()
      store.checkUnlocks()
      store.checkStories()
      store.save()
      if (res.reset) {
        // 死线/逾期×2：催收的终极电话，还不上就破产重生
        G.go('debtcall', { from: 'menu', forced: res.reason })
      } else {
        if (res.repaid) G.showText('清晨已还清 ' + res.repaid.title + ' · 奖励 +' + res.repaid.reward + ' 元')
        if (res.overdue) G.showText('还款日没凑够钱！期款涨到 ¥' + store.debtStatus().dueAmt + '，宽限 3 天')
        G.go('menu')
      }
    } else if (L.btns.pay && ui.hit(L.btns.pay, x, cy)) {
      this.onPayDebt()
    } else if (ui.hit(L.btns.shop, x, cy)) {
      G.go('shop')
    } else if (ui.hit(L.btns.collection, x, cy)) {
      G.go('collection')
    } else if (ui.hit(L.btns.reset, x, y)) { // 左上角固定按钮，屏幕坐标
      this.modal = {
        m: {
          title: '重置存档',
          lines: ['确定清空所有进度，重新开始摆摊吗？'],
          confirmLabel: '重置',
          confirmColor: '#d92b1f',
          cancelLabel: '取消'
        },
        onConfirm() {
          store.resetSave()
          store.checkUnlocks()
          G.showText('已重新开始')
        }
      }
    }
  }
}

// 注入全局上下文引用：SceneManager.setEnv(G)（入口调用）

SM.register('menu', scene)
module.exports = scene
