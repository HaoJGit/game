'use strict'
// 摊位升级场景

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
    const pad = Math.round(w * 0.06)
    const topInset = 58
    const L = this.L = { btns: {} }

    // 固定顶栏
    ctx.fillStyle = 'rgba(10,8,16,0.92)'
    ctx.fillRect(0, 0, w, topInset)
    ctx.strokeStyle = 'rgba(255,201,60,0.3)'
    ctx.beginPath()
    ctx.moveTo(0, topInset)
    ctx.lineTo(w, topInset)
    ctx.stroke()
    L.btns.back = ui.button(ctx, pad, 12, 74, 34, '← 返回', {
      bg: 'rgba(255,255,255,0.08)', border: 'rgba(255,255,255,0.25)', color: '#cfc3da', size: 13, radius: 17
    })
    ui.text(ctx, '摊位余额 ¥' + fmt(store.state.money), w - pad, 29, {
      size: 17, weight: 'bold', color: ui.PAL.green, align: 'right', baseline: 'middle'
    })

    // 内容（滚动）
    ctx.save()
    ctx.translate(0, this.sc.off)
    let y = topInset + 24

    ui.text(ctx, '装 备 升 级', pad, y, { size: 16, weight: 'bold', color: ui.PAL.gold })
    y += 18

    for (const u of store.UPGRADES) {
      const lv = store.state.upgrades[u.id]
      const cost = store.upgradeCost(u.id)
      const cardH = 132
      ui.fillRR(ctx, pad, y, w - pad * 2, cardH, 14, 'rgba(255,255,255,0.06)')
      ui.strokeRR(ctx, pad, y, w - pad * 2, cardH, 14, 'rgba(255,255,255,0.13)', 1)
      ui.text(ctx, u.name, pad + 18, y + 30, { size: 17, weight: 'bold', color: ui.PAL.text })
      ui.text(ctx, 'Lv.' + lv, w - pad - 18, y + 30, {
        size: 14, weight: 'bold', color: ui.PAL.amber, align: 'right'
      })
      ui.text(ctx, u.desc[lv], pad + 18, y + 58, { size: 14, color: ui.PAL.sub })
      if (lv < u.desc.length - 1) {
        ui.text(ctx, '下一级：' + u.desc[lv + 1], pad + 18, y + 82, { size: 12, color: '#7fa8c9' })
      }
      if (cost === null) {
        ui.text(ctx, '已满级', pad + 18, y + 112, { size: 14, color: ui.PAL.dim })
      } else {
        ui.text(ctx, cost + ' 元', pad + 18, y + 112, {
          size: 15, weight: 'bold', color: store.state.money >= cost ? ui.PAL.green : '#ff7a6a'
        })
        const bw2 = 86
        const canBuy = store.state.money >= cost
        L['buy_' + u.id] = ui.button(ctx, w - pad - 18 - bw2, y + 92, bw2, 34, canBuy ? '购买' : '钱不够', {
          bg: canBuy ? '#e0452f' : '#4a4055',
          color: canBuy ? '#fff' : '#9d92a8', size: 14, radius: 17
        })
      }
      y += cardH + 14
    }

    y += 12
    ui.text(ctx, '调 料 摊', pad, y, { size: 16, weight: 'bold', color: ui.PAL.gold })
    y += 16

    const sGap = 12
    const cols = 3
    const cw = (w - pad * 2 - sGap * (cols - 1)) / cols
    const ch = 130
    for (let i = 0; i < store.SEASONINGS.length; i++) {
      const s = store.SEASONINGS[i]
      const col = i % cols
      const row = Math.floor(i / cols)
      const x = pad + col * (cw + sGap)
      const yy = y + row * (ch + sGap)
      const owned = store.state.seasonings.indexOf(s.id) >= 0
      ui.fillRR(ctx, x, yy, cw, ch, 12, owned ? 'rgba(127,224,160,0.08)' : 'rgba(255,255,255,0.06)')
      ui.strokeRR(ctx, x, yy, cw, ch, 12, owned ? 'rgba(127,224,160,0.6)' : 'rgba(255,255,255,0.13)', 1)
      const bw3 = 34
      const bh3 = 52
      const bx = x + (cw - bw3) / 2
      const by = yy + 26
      const sgr = ctx.createLinearGradient(bx, 0, bx + bw3, 0)
      sgr.addColorStop(0, s.color)
      sgr.addColorStop(0.5, lighten(s.color, 0.25))
      sgr.addColorStop(1, s.color)
      ui.fillRR(ctx, bx, by, bw3, bh3, 8, sgr)
      ui.fillRR(ctx, bx + bw3 / 2 - 7, by - 11, 14, 13, 4, '#eeeeee')
      ui.text(ctx, s.id, x + cw / 2, by + bh3 + 22, {
        size: 13, color: ui.PAL.text, align: 'center', baseline: 'middle'
      })
      if (owned) {
        ui.text(ctx, '已备', x + cw / 2, yy + ch - 16, {
          size: 12, color: ui.PAL.green, align: 'center', baseline: 'middle'
        })
      } else {
        ui.text(ctx, s.cost + ' 元', x + cw / 2, yy + ch - 16, {
          size: 12, color: ui.PAL.amber, align: 'center', baseline: 'middle'
        })
        L['sea_' + s.id] = { x, y: yy, w: cw, h: ch }
      }
      y // noop
    }
    y += Math.ceil(store.SEASONINGS.length / cols) * (ch + sGap) + 10

    // ---- 今晚准备（品质加成） ----
    ui.text(ctx, '今 晚 准 备', pad, y, { size: 16, weight: 'bold', color: ui.PAL.gold })
    y += 16
    const pGap = 12
    const pw = (w - pad * 2 - pGap) / 2
    const pH = 108
    // 清洁设备
    ui.fillRR(ctx, pad, y, pw, pH, 12, store.state.prep.clean ? 'rgba(127,224,160,0.1)' : 'rgba(255,255,255,0.06)')
    ui.strokeRR(ctx, pad, y, pw, pH, 12, store.state.prep.clean ? 'rgba(127,224,160,0.6)' : 'rgba(255,255,255,0.13)', 1)
    ui.text(ctx, '清洁设备', pad + 14, y + 26, { size: 15, weight: 'bold', color: ui.PAL.text })
    ui.text(ctx, '免费 · 本晚品质 +5%', pad + 14, y + 50, { size: 11, color: ui.PAL.gray })
    L.prep_clean = ui.button(ctx, pad + 14, y + 64, pw - 28, 32, store.state.prep.clean ? '已清洁 ✓' : '打扫摊位', {
      bg: store.state.prep.clean ? '#2f6b46' : '#3a3348',
      color: store.state.prep.clean ? '#a8f0c4' : '#fff', size: 13, radius: 16
    })
    // 新鲜进货
    const fx = pad + pw + pGap
    ui.fillRR(ctx, fx, y, pw, pH, 12, 'rgba(255,255,255,0.06)')
    ui.strokeRR(ctx, fx, y, pw, pH, 12, 'rgba(255,255,255,0.13)', 1)
    ui.text(ctx, '新鲜食材', fx + 14, y + 26, { size: 15, weight: 'bold', color: ui.PAL.text })
    ui.text(ctx, '30元/次 · 每次 +10%（最多2次）', fx + 14, y + 50, { size: 11, color: ui.PAL.gray })
    const fresh = store.state.prep.fresh
    L.prep_fresh = ui.button(ctx, fx + 14, y + 64, pw - 28, 32,
      fresh >= 2 ? '已进货 x2 ✓' : '进货 (' + fresh + '/2)', {
        bg: fresh >= 2 ? '#2f6b46' : (store.state.money >= 30 ? '#3a3348' : '#4a4055'),
        color: fresh >= 2 ? '#a8f0c4' : '#fff', size: 13, radius: 16
      })
    y += pH + 10
    const qm = Math.round((store.qualityMult() - 1) * 100)
    ui.text(ctx, '本晚品质加成 +' + qm + '%' + (store.state.fridge ? '（含旧冰柜）' : ''), pad, y + 6, {
      size: 12, color: qm > 0 ? ui.PAL.green : ui.PAL.dim
    })
    y += 30

    // ---- 黑暗料理研发室 ----
    ui.text(ctx, '黑 暗 料 理 研 发 室', pad, y, { size: 16, weight: 'bold', color: '#ff9ad0' })
    y += 16
    for (const rp of store.RESEARCH) {
      const owned = store.hasResearch(rp.id)
      const rh = 92
      ui.fillRR(ctx, pad, y, w - pad * 2, rh, 12, owned ? 'rgba(255,154,208,0.1)' : 'rgba(255,255,255,0.06)')
      ui.strokeRR(ctx, pad, y, w - pad * 2, rh, 12, owned ? 'rgba(255,154,208,0.55)' : 'rgba(255,255,255,0.13)', 1)
      ui.text(ctx, rp.name, pad + 16, y + 28, { size: 15, weight: 'bold', color: owned ? '#ff9ad0' : ui.PAL.text })
      const dLines = ui.wrapLines(ctx, rp.desc + '（风味订单 ×' + rp.mult + '）', w - pad * 2 - 150, 11)
      dLines.forEach((ln, k) => {
        ui.text(ctx, ln, pad + 16, y + 50 + k * 16, { size: 11, color: ui.PAL.gray })
      })
      if (owned) {
        ui.text(ctx, '已研发', w - pad - 16, y + rh / 2, {
          size: 14, weight: 'bold', color: ui.PAL.green, align: 'right', baseline: 'middle'
        })
      } else {
        const bw3 = 96
        const canBuy = store.state.money >= rp.cost
        L['res_' + rp.id] = ui.button(ctx, w - pad - 16 - bw3, y + rh / 2 - 17, bw3, 34,
          '研发 ' + rp.cost + '元', {
            bg: canBuy ? '#8a2f6b' : '#4a4055',
            color: canBuy ? '#fff' : '#9d92a8', size: 13, radius: 17
          })
      }
      y += rh + 12
    }
    // 隐藏配方占位
    const hasHidden = store.hasResearch('jiuzhuan')
    ui.fillRR(ctx, pad, y, w - pad * 2, 56, 12, 'rgba(255,255,255,0.04)')
    ui.strokeRR(ctx, pad, y, w - pad * 2, 56, 12, 'rgba(255,201,60,0.3)', 1)
    ui.text(ctx, hasHidden ? '★ 九转大肠肠（隐藏配方已解锁）' : '隐藏配方：？？？', pad + 16, y + 34, {
      size: 14, weight: 'bold', color: hasHidden ? ui.PAL.amber : ui.PAL.dim
    })
    y += 56 + 10

    // 提示
    const tip = '提示：竖线扫进黄色区时点「卖出」，香肠弹起进入子弹时间疯狂划刀，刀数越多赚得越多（绿区时间更长）！想赌一把就点「爆辣挑战」——撒少了被顾客挑战成功要赔钱，撒多了他认输正常买单。'
    const tipLines = ui.wrapLines(ctx, tip, w - pad * 2 - 28, 12)
    const tipH = tipLines.length * 20 + 26
    ui.fillRR(ctx, pad, y, w - pad * 2, tipH, 8, 'rgba(255,255,255,0.04)')
    ctx.fillStyle = '#5b4a70'
    ctx.fillRect(pad, y, 3, tipH)
    tipLines.forEach((ln, i) => {
      ui.text(ctx, ln, pad + 16, y + 22 + i * 20, { size: 12, color: ui.PAL.dim })
    })
    y += tipH + 40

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

    const L = this.L
    if (ui.hit(L.btns.back, x, y)) { SM.G.go('menu'); return }

    const cy = y - this.sc.off
    for (const u of store.UPGRADES) {
      const b = L['buy_' + u.id]
      if (b && ui.hit(b, x, cy)) {
        if (store.buyUpgrade(u.id)) SM.G.showText(u.name + ' 升级成功！')
        else SM.G.showText('钱还不够，多烤几晚')
        return
      }
    }
    for (const s of store.SEASONINGS) {
      const b = L['sea_' + s.id]
      if (b && ui.hit(b, x, cy)) {
        if (store.buySeasoning(s.id)) SM.G.showText('解锁调料：' + s.id)
        else SM.G.showText('钱不够或已拥有')
        return
      }
    }
    // 今晚准备
    if (L.prep_clean && ui.hit(L.prep_clean, x, cy)) {
      if (store.state.prep.clean) SM.G.showText('今晚已经打扫过了')
      else {
        store.state.prep.clean = true
        store.save()
        SM.G.showText('设备清洁完成，品质 +5%')
      }
      return
    }
    if (L.prep_fresh && ui.hit(L.prep_fresh, x, cy)) {
      if (store.state.prep.fresh >= 2) SM.G.showText('今晚的新鲜食材已备足')
      else if (store.state.money < 30) SM.G.showText('钱不够进货')
      else {
        store.state.money -= 30
        store.state.prep.fresh++
        store.save()
        SM.G.showText('新鲜食材入库，品质 +' + (store.state.prep.fresh * 10) + '%')
      }
      return
    }
    // 黑暗料理研发
    for (const rp of store.RESEARCH) {
      const b = L['res_' + rp.id]
      if (b && ui.hit(b, x, cy)) {
        const r = store.doResearch(rp.id)
        if (r === 'ok') SM.G.showText('研发成功：' + rp.name + '！')
        else if (r === 'hidden') SM.G.showText('？？隐藏配方「九转大肠肠」问世！！')
        else if (r === 'fail') SM.G.showText('研发失败…材料钱打水漂了')
        else if (r === 'nomoney') SM.G.showText('钱不够研发')
        return
      }
    }
  }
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

SM.register('shop', scene)
module.exports = scene
