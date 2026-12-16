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
    this.guide = !store.state.guides.shop ? { idx: 0 } : null
  },
  update() {},
  leave() {},

  // 首次进入指引
  guideSteps() {
    const self = this
    return [
      {
        text: '装备升级花的是辛苦钱：喷绘招牌让顾客更耐心；仓库扩容装下更多香肠；霓虹灯串提高奇葩肠出现率；秘制腌料让撒料附加费更值钱。',
        rect() {
          return self.L && self.L.guideUp && {
            x: self.L.guideUp.x, y: self.L.guideUp.y + self.sc.off,
            w: self.L.guideUp.w, h: self.L.guideUp.h
          }
        }
      },
      {
        text: '调料摊：解锁的调料越多，撒料附加费越高，每单更值钱；奇葩肠摊：解锁「奇葩肠」后摆摊时随机刷出，撒料收入成倍翻！'
      },
      {
        text: '「爆辣资格」解锁后可接挑战单赢大额奖金；霓虹灯串让奇葩肠更容易出现。买完回首页还债！'
      }
    ]
  },
  finishGuide() {
    this.guide = null
    store.state.guides.shop = true
    store.save()
  },

  render(ctx) {
    const G = SM.G
    const w = G.W, h = G.H
    ui.bg(ctx, w, h)
    const pad = Math.round(w * 0.06)
    const topInset = 58
    const L = this.L = { btns: {} }

    // （固定顶栏移到内容之后绘制：保证黑色底永远盖住滚动的卡片，见 render 末尾）

    // 内容（滚动）
    ctx.save()
    ctx.translate(0, this.sc.off)
    let y = topInset + 24

    // ---- 爆辣挑战资格（一次性100元，置顶展示） ----
    const spiceOK = !!store.state.spiceUnlocked
    const SPICE_COST = 100
    ui.fillRR(ctx, pad, y, w - pad * 2, 76, 12, spiceOK ? 'rgba(210,31,16,0.12)' : 'rgba(210,31,16,0.06)')
    ui.strokeRR(ctx, pad, y, w - pad * 2, 76, 12, spiceOK ? 'rgba(255,201,60,0.5)' : 'rgba(210,31,16,0.5)', 1)
    ui.text(ctx, '爆辣挑战资格', pad + 16, y + 28, { size: 15, weight: 'bold', color: '#ff8a70' })
    ui.text(ctx, spiceOK ? '已解锁：可开启爆辣挑战接单' : '花费 ' + SPICE_COST + ' 元解锁挑战资格', pad + 16, y + 54, {
      size: 12, color: spiceOK ? ui.PAL.green : ui.PAL.gray
    })
    if (spiceOK) {
      ui.text(ctx, '已解锁 ✓', w - pad - 16, y + 38, {
        size: 14, weight: 'bold', color: ui.PAL.green, align: 'right', baseline: 'middle'
      })
    } else {
      const canU = store.state.money >= SPICE_COST
      L.spice_unlock = ui.button(ctx, w - pad - 16 - 96, y + 21, 96, 34, '解锁 ' + SPICE_COST + '元', {
        bg: canU ? '#c22b1d' : '#4a4055',
        color: canU ? '#fff' : '#9d92a8', size: 13, radius: 17
      })
    }
    y += 76 + 22

    ui.text(ctx, '装 备 升 级', pad, y, { size: 16, weight: 'bold', color: ui.PAL.gold })
    y += 18
    L.guideUp = { x: pad, y, w: w - pad * 2, h: 132 } // 首张升级卡位置（指引用）

    // 装备按首档价格从低到高排序
    const upList = [...store.UPGRADES].sort((a, b) => a.costs[1] - b.costs[1])
    for (const u of upList) {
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
    ui.text(ctx, '每多一种调料 · 撒料附加 +0.1/次', pad + 86, y, {
      size: 10, color: '#9db8d8', baseline: 'middle'
    })
    y += 16

    const sGap = 12
    const cols = 3
    const cw = (w - pad * 2 - sGap * (cols - 1)) / cols
    const ch = 158
    // 调料按价格从低到高排序
    const seaList = [...store.SEASONINGS].sort((a, b) => a.cost - b.cost)
    for (let i = 0; i < seaList.length; i++) {
      const s = seaList[i]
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
      const by = yy + 24
      const sgr = ctx.createLinearGradient(bx, 0, bx + bw3, 0)
      sgr.addColorStop(0, s.color)
      sgr.addColorStop(0.5, lighten(s.color, 0.25))
      sgr.addColorStop(1, s.color)
      ui.fillRR(ctx, bx, by, bw3, bh3, 8, sgr)
      ui.fillRR(ctx, bx + bw3 / 2 - 7, by - 11, 14, 13, 4, '#eeeeee')
      ui.text(ctx, s.name || s.id, x + cw / 2, by + bh3 + 20, {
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

    // ---- 奇葩肠摊（购买后才可能随机刷出，效果在撒料时显示） ----
    ui.text(ctx, '奇 葩 肠 摊', pad, y, { size: 16, weight: 'bold', color: ui.PAL.gold })
    y += 18
    const spGap = 12
    const spCols = 3
    const spCW = (w - pad * 2 - spGap * (spCols - 1)) / spCols
    const spCH = 92
    const spItems = Object.keys(store.SPECIALS)
      .sort((a, b) => store.SPECIALS[a].price - store.SPECIALS[b].price)
      .map(k => ({
      id: k, name: store.SPECIALS[k].name, mult: store.SPECIALS[k].mult,
      price: store.SPECIALS[k].price, border: 'rgba(127,224,160,0.6)'
    }))
    for (let i = 0; i < spItems.length; i++) {
      const it = spItems[i]
      const col = i % spCols
      const row = Math.floor(i / spCols)
      const x = pad + col * (spCW + spGap)
      const yy = y + row * (spCH + spGap)
      const owned = (store.state.specials || []).indexOf(it.id) >= 0
      ui.fillRR(ctx, x, yy, spCW, spCH, 12, owned ? 'rgba(127,224,160,0.08)' : 'rgba(255,255,255,0.06)')
      ui.strokeRR(ctx, x, yy, spCW, spCH, 12, owned ? it.border : 'rgba(255,255,255,0.13)', 1)
      ui.text(ctx, it.name, x + spCW / 2, yy + 26, {
        size: 14, weight: 'bold', color: owned ? ui.PAL.green : ui.PAL.text, align: 'center', baseline: 'middle'
      })
      ui.text(ctx, '收入 ×' + it.mult, x + spCW / 2, yy + 50, {
        size: 12, color: '#e8b96a', align: 'center', baseline: 'middle'
      })
      if (owned) {
        ui.text(ctx, '已备', x + spCW / 2, yy + 74, {
          size: 12, color: ui.PAL.green, align: 'center', baseline: 'middle'
        })
      } else {
        ui.text(ctx, it.price + ' 元', x + spCW / 2, yy + 74, {
          size: 13, weight: 'bold', color: store.state.money >= it.price ? ui.PAL.amber : '#ff7a6a',
          align: 'center', baseline: 'middle'
        })
        L['sp_' + it.id] = { x, y: yy, w: spCW, h: spCH }
      }
    }
    y += Math.ceil(spItems.length / spCols) * (spCH + spGap) + 10

    y += 12

    ctx.restore()
    this.sc.setMax(y, h)

    // 固定顶栏（内容之后再画：黑色底永远压住滚动内容）
    ctx.fillStyle = '#0a0810' // 纯黑顶栏，不与内容重叠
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

    // 首次进入指引（最上层）
    if (this.guide) {
      const steps = this.guideSteps()
      const st = steps[this.guide.idx]
      this.L.guideSkip = ui.drawGuide(ctx, w, h, {
        text: st.text, rect: st.rect ? st.rect() : null, idx: this.guide.idx, total: steps.length, time: G.time
      })
    }
  },

  down(x, y) {
    this.sc.down(y)
    this.press = { x, y }
  },
  move(x, y) {
    if (this.guide) return
    this.sc.move(y)
  },
  up(x, y) {
    // 首次进入指引：接管点击
    if (this.guide) {
      const scrolled = this.sc.moved
      this.sc.up()
      if (!scrolled) {
        const start = this.press
        this.press = null
        if (start && Math.abs(x - start.x) <= 30 && Math.abs(y - start.y) <= 30) {
          const L = this.L
          const steps = this.guideSteps()
          if (L && L.guideSkip && ui.hit(L.guideSkip, x, y)) {
            this.finishGuide()
          } else {
            this.guide.idx++
            if (this.guide.idx >= steps.length) this.finishGuide()
          }
        }
      }
      return
    }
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
    for (const sid of Object.keys(store.SPECIALS)) {
      const b = L['sp_' + sid]
      if (b && ui.hit(b, x, cy)) {
        if (store.buySpecial(sid)) SM.G.showText('解锁奇葩肠：' + store.SPECIALS[sid].name)
        else SM.G.showText('钱不够或已拥有')
        return
      }
    }
    // 爆辣挑战资格（一次性100元）
    if (L.spice_unlock && ui.hit(L.spice_unlock, x, cy)) {
      if (store.state.money < 100) SM.G.showText('钱不够解锁资格')
      else {
        store.state.money -= 100
        store.state.spiceUnlocked = true
        store.save()
        SM.G.showText('爆辣挑战资格已解锁！摆摊时可开启挑战')
      }
      return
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
