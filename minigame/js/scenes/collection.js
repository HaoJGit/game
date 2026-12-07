'use strict'
// 摊主图鉴场景：顾客 / 剧情 / 配方

const SM = require('../scene.js')
const store = require('../store.js')
const ui = require('../ui.js')

const scene = {
  sc: new ui.Scroller(),
  tab: 'customer',
  L: null,
  press: null,

  enter() {
    this.sc.off = 0
    this.press = null
    this.tab = 'customer'
  },
  update() {},
  leave() {},

  render(ctx) {
    const G = SM.G
    const w = G.W, h = G.H
    ui.bg(ctx, w, h)
    const pad = Math.round(w * 0.06)
    const topInset = 104
    const L = this.L = { btns: {}, tabs: {} }

    // 顶栏
    ctx.fillStyle = 'rgba(10,8,16,0.92)'
    ctx.fillRect(0, 0, w, topInset)
    ctx.strokeStyle = 'rgba(255,201,60,0.3)'
    ctx.beginPath()
    ctx.moveTo(0, 56)
    ctx.lineTo(w, 56)
    ctx.stroke()
    L.btns.back = ui.button(ctx, pad, 11, 74, 34, '← 返回', {
      bg: 'rgba(255,255,255,0.08)', border: 'rgba(255,255,255,0.25)', color: '#cfc3da', size: 13, radius: 17
    })
    ui.text(ctx, '摊 主 图 鉴', w / 2, 28, {
      size: 16, weight: 'bold', color: ui.PAL.gold, align: 'center', baseline: 'middle'
    })

    // 标签页
    const tabs = [
      { id: 'customer', label: '顾客图鉴' },
      { id: 'story', label: '记忆碎片' },
      { id: 'recipe', label: '猎奇配方' }
    ]
    const tGap = 10
    const tw = (w - pad * 2 - tGap * 2) / 3
    tabs.forEach((t, i) => {
      const x = pad + i * (tw + tGap)
      const on = this.tab === t.id
      L.tabs[t.id] = ui.button(ctx, x, 64, tw, 32, t.label, {
        bg: on ? 'rgba(255,201,60,0.18)' : 'rgba(255,255,255,0.07)',
        border: on ? 'rgba(255,201,60,0.6)' : 'rgba(255,255,255,0.12)',
        color: on ? ui.PAL.gold : ui.PAL.gray, size: 13, radius: 16
      })
    })

    // 内容（滚动）
    ctx.save()
    ctx.translate(0, this.sc.off)
    let y = topInset + 18

    if (this.tab === 'customer') {
      const gap = 12
      const cw = (w - pad * 2 - gap) / 2
      const ch = 176
      store.CUSTOMERS.forEach((c, i) => {
        const unlocked = store.state.unlockedCustomers.indexOf(c.id) >= 0
        const col = i % 2
        const row = Math.floor(i / 2)
        const x = pad + col * (cw + gap)
        const yy = y + row * (ch + gap)
        ctx.save()
        if (!unlocked) ctx.globalAlpha = 0.5
        ui.fillRR(ctx, x, yy, cw, ch, 14, 'rgba(255,255,255,0.06)')
        ui.strokeRR(ctx, x, yy, cw, ch, 14, 'rgba(255,255,255,0.13)', 1)
        const ax = x + cw / 2
        const ay = yy + 44
        ctx.beginPath()
        ctx.arc(ax, ay, 26, 0, Math.PI * 2)
        if (unlocked) {
          ctx.save()
          ctx.clip()
          ctx.fillStyle = c.face
          ctx.fillRect(ax - 26, ay - 26, 52, 52)
          ctx.fillStyle = c.hair
          ctx.beginPath()
          ctx.arc(ax, ay - 6, 26, Math.PI, 0)
          ctx.fill()
          ctx.fillStyle = '#1d1512'
          ctx.beginPath()
          ctx.arc(ax - 8, ay + 4, 3, 0, Math.PI * 2)
          ctx.arc(ax + 8, ay + 4, 3, 0, Math.PI * 2)
          ctx.fill()
          ctx.restore()
        } else {
          ctx.fillStyle = '#2c2438'
          ctx.fill()
          ui.text(ctx, '？', ax, ay, {
            size: 24, color: '#6f6578', align: 'center', baseline: 'middle'
          })
        }
        ui.text(ctx, unlocked ? c.name : '？？？', ax, yy + 92, {
          size: 16, weight: 'bold', color: ui.PAL.text, align: 'center'
        })
        const hint = unlocked
          ? '一次点 ' + c.qty[0] + '~' + c.qty[1] + ' 根 · 耐心' + c.patience + 's'
          : c.hint
        const hintLines = ui.wrapLines(ctx, hint, cw - 24, 12)
        hintLines.forEach((ln, k) => {
          ui.text(ctx, ln, ax, yy + 118 + k * 18, {
            size: 12, color: ui.PAL.gray, align: 'center'
          })
        })
        if (unlocked) {
          ui.text(ctx, '小费 ×' + c.tip, ax, yy + ch - 18, {
            size: 13, color: ui.PAL.green, align: 'center'
          })
        }
        ctx.restore()
      })
      y += Math.ceil(store.CUSTOMERS.length / 2) * (ch + gap) + 20
    } else if (this.tab === 'story') {
      for (const st of store.STORIES) {
        const unlocked = store.state.unlockedStories.indexOf(st.id) >= 0
        const body = unlocked ? st.text : '第 ' + st.day + ' 天收摊后解锁（当前第 ' + store.state.day + ' 天）'
        const lines = ui.wrapLines(ctx, body, w - pad * 2 - 40, 13)
        const cardH = 66 + lines.length * 22
        ui.fillRR(ctx, pad, y, w - pad * 2, cardH, 14,
          unlocked ? 'rgba(255,255,255,0.06)' : 'rgba(255,255,255,0.03)')
        ui.strokeRR(ctx, pad, y, w - pad * 2, cardH, 14,
          unlocked ? 'rgba(255,140,200,0.35)' : 'rgba(255,255,255,0.1)', 1)
        ui.text(ctx, unlocked ? st.title : '未解锁', pad + 20, y + 32, {
          size: 16, weight: 'bold', color: unlocked ? ui.PAL.gold : ui.PAL.dim
        })
        lines.forEach((ln, i) => {
          ui.text(ctx, ln, pad + 20, y + 60 + i * 22, {
            size: 13, color: unlocked ? '#d9cfe4' : ui.PAL.dim
          })
        })
        y += cardH + 14
      }
      y += 10
    } else {
      const gap = 12
      const cw = (w - pad * 2 - gap) / 2
      const ch = 168
      store.RECIPES.forEach((r, i) => {
        const unlocked = store.state.unlockedRecipes.indexOf(r.id) >= 0
        const col = i % 2
        const row = Math.floor(i / 2)
        const x = pad + col * (cw + gap)
        const yy = y + row * (ch + gap)
        ctx.save()
        if (!unlocked) ctx.globalAlpha = 0.5
        ui.fillRR(ctx, x, yy, cw, ch, 14, 'rgba(255,255,255,0.06)')
        ui.strokeRR(ctx, x, yy, cw, ch, 14, 'rgba(255,255,255,0.13)', 1)
        const ax = x + cw / 2
        ui.fillRR(ctx, ax - 30, yy + 18, 60, 60, 12, 'rgba(255,201,60,0.12)')
        ui.strokeRR(ctx, ax - 30, yy + 18, 60, 60, 12, 'rgba(255,201,60,0.5)', 1.5)
        ui.text(ctx, unlocked ? '配方' : '？？', ax, yy + 48, {
          size: 16, weight: 'bold', color: ui.PAL.amber, align: 'center', baseline: 'middle'
        })
        ui.text(ctx, unlocked ? r.name : '未知配方', ax, yy + 100, {
          size: 15, weight: 'bold', color: ui.PAL.text, align: 'center'
        })
        const needText = unlocked ? (r.need.length ? r.need.join(' + ') : '什么料都不加') : r.hint
        const lines = ui.wrapLines(ctx, needText, cw - 24, 12)
        lines.forEach((ln, k) => {
          ui.text(ctx, ln, ax, yy + 124 + k * 17, {
            size: 12, color: ui.PAL.gray, align: 'center'
          })
        })
        if (unlocked) {
          ui.text(ctx, '小费 ×' + r.tip, ax, yy + ch - 16, {
            size: 13, color: ui.PAL.green, align: 'center'
          })
        }
        ctx.restore()
      })
      y += Math.ceil(store.RECIPES.length / 2) * (ch + gap) + 20
    }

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
    for (const k in L.tabs) {
      if (ui.hit(L.tabs[k], x, y)) {
        this.tab = k
        this.sc.off = 0
        return
      }
    }
  }
}

SM.register('collection', scene)
module.exports = scene
