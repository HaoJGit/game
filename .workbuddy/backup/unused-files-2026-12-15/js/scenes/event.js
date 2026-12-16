'use strict'
// 重生人生事件场景：选择驱动的轻剧情

const SM = require('../scene.js')
const store = require('../store.js')
const ui = require('../ui.js')

const scene = {
  next: 'game',
  ev: null,
  phase: 'choose', // choose | result
  chosen: null,
  L: null,
  press: null,

  enter(params) {
    this.next = (params && params.next) || 'game'
    this.ev = store.pickEvent()
    this.phase = 'choose'
    this.chosen = null
    this.press = null
  },
  leave() {},
  update() {},

  render(ctx) {
    const G = SM.G
    const w = G.W, h = G.H
    ui.bg(ctx, w, h)
    ui.lamp(ctx, w - 46, 46, 13)
    const pad = Math.round(w * 0.06)
    const L = this.L = { btns: [] }
    const ev = this.ev
    if (!ev) return

    let y = Math.max(70, h * 0.13)
    ui.text(ctx, '— 今夜奇遇 —', w / 2, y, {
      size: 22, weight: 'bold', color: '#ff9ad0', align: 'center'
    })
    y += 26
    ui.text(ctx, '重生人生事件 · 选择会带来结果', w / 2, y, {
      size: 12, color: ui.PAL.gray, align: 'center'
    })
    y += 36

    const cardW = w - pad * 2

    if (this.phase === 'choose') {
      // 事件卡片
      const lines = ui.wrapLines(ctx, ev.body, cardW - 44, 14)
      const cardH = 76 + lines.length * 24
      const sg = ctx.createLinearGradient(0, y, 0, y + cardH)
      sg.addColorStop(0, 'rgba(46,30,58,0.96)')
      sg.addColorStop(1, 'rgba(24,18,34,0.96)')
      ui.fillRR(ctx, pad, y, cardW, cardH, 16, sg)
      ui.strokeRR(ctx, pad, y, cardW, cardH, 16, 'rgba(255,154,208,0.4)', 1)
      ui.text(ctx, ev.title, pad + 22, y + 36, {
        size: 17, weight: 'bold', color: ui.PAL.gold
      })
      lines.forEach((ln, i) => {
        ui.text(ctx, ln, pad + 22, y + 66 + i * 24, { size: 14, color: '#d9cfe4' })
      })
      y += cardH + 26

      // 选项按钮
      ev.choices.forEach((ch, i) => {
        const bh = 52
        const isPrimary = i === 0
        L.btns.push(ui.button(ctx, pad, y, cardW, bh, ch.label, {
          bg: isPrimary ? '#e0452f' : 'rgba(255,255,255,0.08)',
          border: isPrimary ? null : 'rgba(255,201,60,0.35)',
          color: isPrimary ? '#fff' : ui.PAL.gold,
          size: 15, radius: 12
        }))
        y += bh + 14
      })
    } else {
      // 结果展示
      const lines = ui.wrapLines(ctx, this.chosen.result, cardW - 44, 14)
      const cardH = 76 + lines.length * 24
      const sg = ctx.createLinearGradient(0, y, 0, y + cardH)
      sg.addColorStop(0, 'rgba(38,44,58,0.96)')
      sg.addColorStop(1, 'rgba(20,22,32,0.96)')
      ui.fillRR(ctx, pad, y, cardW, cardH, 16, sg)
      ui.strokeRR(ctx, pad, y, cardW, cardH, 16, 'rgba(127,224,160,0.4)', 1)
      ui.text(ctx, ev.title, pad + 22, y + 36, {
        size: 17, weight: 'bold', color: ui.PAL.green
      })
      lines.forEach((ln, i) => {
        ui.text(ctx, ln, pad + 22, y + 66 + i * 24, { size: 14, color: '#d9cfe4' })
      })
      y += cardH + 30

      L.btns.push(ui.button(ctx, pad, y, cardW, 54, '知道了，继续摆摊', {
        bg: '#e0452f', size: 17, radius: 14
      }))
    }
  },

  down(x, y) {
    this.press = { x, y }
  },
  move() {},
  up(x, y) {
    const p = this.press
    this.press = null
    if (!p || !this.L) return
    if (Math.abs(x - p.x) > 30 || Math.abs(y - p.y) > 30) return

    for (let i = 0; i < this.L.btns.length; i++) {
      const b = this.L.btns[i]
      if (ui.hit(b, x, y)) {
        if (this.phase === 'choose') {
          const ch = this.ev.choices[i]
          store.applyEventEffect(ch.effect)
          this.chosen = ch
          this.phase = 'result'
          try { wx.vibrateShort({ type: 'medium' }) } catch (e) { /* 忽略 */ }
        } else {
          SM.G.go(this.next)
        }
        return
      }
    }
  }
}

SM.register('event', scene)
module.exports = scene
