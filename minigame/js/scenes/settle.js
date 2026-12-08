'use strict'
// 收摊结算场景

const SM = require('../scene.js')
const store = require('../store.js')
const ui = require('../ui.js')

const scene = {
  sc: new ui.Scroller(),
  L: null,
  press: null,

  enter() {
    this.sc.off = 0
    this.press = null
  },
  update() {},
  leave() {},

  render(ctx) {
    const G = SM.G
    const w = G.W, h = G.H
    ui.bg(ctx, w, h)

    const n = store.state.lastNight || {
      day: 1, weather: '晴', served: 0, revenue: 0, cost: 0, fines: 0,
      perfect: 0, bad: 0, profit: 0, newCustomers: []
    }
    const pad = Math.round(w * 0.06)
    const L = this.L = { btns: {} }

    // 灯光
    ui.lamp(ctx, w / 2, 30, 12)

    ctx.save()
    ctx.translate(0, this.sc.off)

    let y = 70
    ui.text(ctx, '— 收摊 —', w / 2, y, {
      size: 24, weight: 'bold', color: ui.PAL.amber, align: 'center'
    })
    y += 30
    ui.text(ctx, '第' + n.day + '晚 · ' + n.weather + (n.partial ? ' · 提前收摊' : ''), w / 2, y, {
      size: 13, color: ui.PAL.gray, align: 'center'
    })
    y += 26

    // 结算卡
    const rows = [
      ['卖出', n.served + ' 根', ui.PAL.text],
      ['其中脆皮完美', n.perfect + ' 根', ui.PAL.green],
      ['流水', '+' + fmt(n.revenue) + ' 元', ui.PAL.text],
      ['进货成本', '-' + fmt(n.cost) + ' 元', '#ff7a6a'],
      ['罚款', '-' + fmt(n.fines) + ' 元', '#ff7a6a']
    ]
    if (n.bad > 0) rows.push(['差评', n.bad + ' 个', '#ff7a6a'])
    if (n.bets > 0) rows.push(['爆辣赌注', '-' + fmt(n.bets) + ' 元', '#ff7a6a'])
    if (n.bonus > 0) rows.push(['意外之财', '+' + fmt(n.bonus) + ' 元', ui.PAL.green])
    if (n.goal) rows.push(['今晚目标', n.goal.done ? '达成！奖金 +' + n.goal.bonus + ' 元' : '未达成 · ' + n.goal.text,
      n.goal.done ? ui.PAL.green : '#ff7a6a'])
    const cardH = 76 + 34 * rows.length + 66
    ui.fillRR(ctx, pad, y, w - pad * 2, cardH, 16, 'rgba(20,16,28,0.88)')
    ui.strokeRR(ctx, pad, y, w - pad * 2, cardH, 16, 'rgba(255,201,60,0.35)', 1)

    let ry = y + 34
    for (const r of rows) {
      ui.text(ctx, r[0], pad + 22, ry, { size: 14, color: ui.PAL.sub })
      ui.text(ctx, r[1], w - pad - 22, ry, {
        size: 14, weight: 'bold', color: r[2], align: 'right'
      })
      ctx.strokeStyle = 'rgba(255,255,255,0.08)'
      ctx.setLineDash([4, 4])
      ctx.beginPath()
      ctx.moveTo(pad + 18, ry + 14)
      ctx.lineTo(w - pad - 18, ry + 14)
      ctx.stroke()
      ctx.setLineDash([])
      ry += 34
    }

    // 净利
    ry += 6
    ui.text(ctx, '净利', pad + 22, ry, { size: 16, weight: 'bold', color: ui.PAL.sub })
    ui.text(ctx, (n.profit >= 0 ? '+' : '') + fmt(n.profit) + ' 元', w - pad - 22, ry, {
      size: 26, weight: 'bold', color: n.profit >= 0 ? ui.PAL.green : '#ff7a6a', align: 'right'
    })

    // 评级
    let stars = 3
    if (n.served > 0) {
      const ratio = n.perfect / Math.max(1, n.served)
      stars = ratio > 0.5 ? 5 : ratio > 0.25 ? 4 : 3
    }
    if (n.bad > 2) stars = Math.max(1, stars - 2)
    else if (n.bad > 0) stars = Math.max(1, stars - 1)
    const ratingTexts = [
      '肠都凉了，明天加油', '客人皱着眉走了', '街坊凑合买单',
      '火候到位，老客点头', '脆皮咔嚓，排队了！', '整条街都在传你的肠'
    ]
    let starStr = ''
    for (let i = 0; i < 5; i++) starStr += i < stars ? '★' : '☆'
    ui.text(ctx, starStr, w / 2, ry + 40, {
      size: 28, color: ui.PAL.amber, align: 'center'
    })
    ui.text(ctx, ratingTexts[stars - 1], w / 2, ry + 68, {
      size: 14, color: ui.PAL.gold, align: 'center'
    })
    y += cardH + 14

    ui.text(ctx, '余额 ' + fmt(store.state.money) + ' 元 · 第 ' + store.state.day + ' 天',
      w / 2, y + 8, { size: 13, color: ui.PAL.gray, align: 'center' })
    y += 30

    // 还债进度提示（主线）
    const debtLeft = store.DEBT_TOTAL - store.state.debt.paid
    if (debtLeft > 0) {
      const nt = store.DEBT_TIERS[store.state.debt.tier]
      ui.text(ctx, '债务还剩 ¥' + Math.round(debtLeft) + (nt ? ' · 下期要还 ¥' + nt.amount : ''),
        w / 2, y + 6, { size: 13, color: '#ff9a8a', align: 'center' })
    } else {
      ui.text(ctx, '债务已还清 · 真结局达成', w / 2, y + 6, {
        size: 13, weight: 'bold', color: ui.PAL.green, align: 'center'
      })
    }
    y += 28

    // 剧情碎片
    if (n.newStory) {
      const st = store.STORIES.find(x => x.id === n.newStory)
      if (st) {
        const lines = ui.wrapLines(ctx, st.text, w - pad * 2 - 44, 14)
        const sh = 76 + lines.length * 24
        const sg = ctx.createLinearGradient(0, y, 0, y + sh)
        sg.addColorStop(0, 'rgba(60,34,60,0.95)')
        sg.addColorStop(1, 'rgba(24,18,34,0.95)')
        ui.fillRR(ctx, pad, y, w - pad * 2, sh, 16, sg)
        ui.strokeRR(ctx, pad, y, w - pad * 2, sh, 16, 'rgba(255,140,200,0.4)', 1)
        ui.text(ctx, '前世记忆碎片 · 已解锁', pad + 22, y + 30, { size: 12, color: '#ff9ad0' })
        ui.text(ctx, st.title, pad + 22, y + 56, { size: 17, weight: 'bold', color: ui.PAL.gold })
        lines.forEach((ln, i) => {
          ui.text(ctx, ln, pad + 22, y + 84 + i * 24, { size: 14, color: '#d9cfe4' })
        })
        y += sh + 16
      }
    }

    // 新顾客
    if (n.newCustomers && n.newCustomers.length) {
      ui.text(ctx, '新客人来到了摊前', pad, y + 12, { size: 14, weight: 'bold', color: ui.PAL.green })
      y += 30
      let cx = pad
      for (const cid of n.newCustomers) {
        const c = store.CUSTOMERS.find(x => x.id === cid)
        const label = c ? c.name : cid
        const cw = label.length * 14 + 34
        if (cx + cw > w - pad) { cx = pad; y += 38 }
        ui.fillRR(ctx, cx, y, cw, 30, 15, 'rgba(127,224,160,0.15)')
        ui.strokeRR(ctx, cx, y, cw, 30, 15, 'rgba(127,224,160,0.5)', 1)
        ui.text(ctx, label, cx + cw / 2, y + 16, {
          size: 13, color: ui.PAL.green, align: 'center', baseline: 'middle'
        })
        cx += cw + 10
      }
      y += 50
    }

    // 按钮
    const bw = w - pad * 2
    L.btns.next = ui.button(ctx, pad, y, bw, 54, '接着摆下一晚', {
      bg: '#e0452f', size: 18, radius: 14
    })
    y += 54 + 16
    const hw = (bw - 14) / 2
    L.btns.shop = ui.button(ctx, pad, y, hw, 46, '摊位升级', {
      bg: 'rgba(255,255,255,0.08)', border: 'rgba(255,201,60,0.4)', color: ui.PAL.gold, size: 15
    })
    L.btns.collection = ui.button(ctx, pad + hw + 14, y, hw, 46, '摊主图鉴', {
      bg: 'rgba(255,255,255,0.08)', border: 'rgba(255,201,60,0.4)', color: ui.PAL.gold, size: 15
    })
    y += 46 + 14
    L.btns.menu = ui.button(ctx, w / 2 - 70, y, 140, 34, '回菜单', {
      bg: 'rgba(0,0,0,0)', color: ui.PAL.dim, size: 14, weight: 'normal'
    })
    y += 34 + 50

    ctx.restore()
    this.sc.setMax(y, h)
  },

  down(x, y) {
    this.sc.down(y)
    this.press = { x, y }
  },
  move(x, y) {
    this.sc.move(y)
  },
  up(x, y) {
    const scrolled = this.sc.moved
    this.sc.up()
    if (scrolled) return
    const start = this.press
    this.press = null
    if (!start || !this.L) return
    if (Math.abs(x - start.x) > 30 || Math.abs(y - start.y) > 30) return

    const cy = y - this.sc.off
    const L = this.L
    if (ui.hit(L.btns.next, x, cy)) {
      // 每轮经营后有概率触发重生人生事件（选择剧情）
      if (store.state.nights >= 1 && Math.random() < 0.55) SM.G.go('event', { next: 'game' })
      else SM.G.go('game')
    }
    else if (ui.hit(L.btns.shop, x, cy)) SM.G.go('shop')
    else if (ui.hit(L.btns.collection, x, cy)) SM.G.go('collection')
    else if (ui.hit(L.btns.menu, x, cy)) SM.G.go('menu')
  }
}

function fmt(n) {
  return (Math.round(n * 10) / 10).toString()
}

SM.register('settle', scene)
module.exports = scene
