'use strict'
// 序章 · 三屏背景介绍（首次启动播放一次）
// 三张 AI 生成的剧情图 + 字幕逐屏推进，轻点继续，可跳过

const SM = require('../scene.js')
const store = require('../store.js')

const SCREENS = [
  {
    img: 'images/prologue1.jpg',
    title: '爆仓之夜 · 2024',
    lines: [
      '2024 年 12 月，螺纹钢，爆仓。',
      '1 万本金，外加借来的钱，一夜归零。',
      '手机上，是第三十三条催收短信。'
    ]
  },
  {
    img: 'images/prologue2.jpg',
    title: '天台 · 风',
    lines: [
      '债主堵上门的那天，你在天台上吹了一晚的风。',
      '风里全是烤肠味——楼下夜市，人人都在为了几块钱吆喝。',
      '你忽然想：2010 年的我，在干嘛？'
    ]
  },
  {
    img: 'images/prologue3.jpg',
    title: '重生 · 2010',
    lines: [
      '再睁眼，是 2010 年的出租屋。',
      '门口停着舅公淘汰的旧三轮，车斗里有半箱没卖完的淀粉肠。',
      '这一世不玩什么行情——就支起摊子，踏踏实实卖淀粉肠。',
      '这一世，把欠下去的，一根肠一根肠地还回来。'
    ]
  }
]

const scene = {
  idx: 0,
  imgs: null,
  t0: 0,

  enter() {
    this.idx = 0
    this.t0 = SM.G.time
    if (!this.imgs) {
      this.imgs = SCREENS.map(s => {
        const im = wx.createImage()
        im.src = s.img
        return im
      })
    }
  },
  update() {},
  leave() {},

  render(ctx) {
    const G = SM.G
    const w = G.W, h = G.H
    const s = SCREENS[this.idx]
    const img = this.imgs && this.imgs[this.idx]

    // 全屏底图（cover 拉伸，比例基本一致）
    ctx.fillStyle = '#000'
    ctx.fillRect(0, 0, w, h)
    if (img && img.width > 0) {
      try { ctx.drawImage(img, 0, 0, w, h) } catch (e) { /* 加载中先画黑底 */ }
    }

    // 底部渐暗遮罩，保证字幕可读
    const gr = ctx.createLinearGradient(0, h * 0.45, 0, h)
    gr.addColorStop(0, 'rgba(0,0,0,0)')
    gr.addColorStop(1, 'rgba(0,0,0,0.88)')
    ctx.fillStyle = gr
    ctx.fillRect(0, h * 0.45, w, h * 0.55)
    // 顶部渐变（标题区）
    const gt = ctx.createLinearGradient(0, 0, 0, h * 0.3)
    gt.addColorStop(0, 'rgba(0,0,0,0.75)')
    gt.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = gt
    ctx.fillRect(0, 0, w, h * 0.3)

    // 标题
    ui_textTitle(ctx, w, s.title)
    // 字幕
    const lineH = 26
    const blockH = s.lines.length * lineH
    s.lines.forEach((ln, i) => {
      ctx.font = '14px sans-serif'
      ctx.textAlign = 'left'
      ctx.fillStyle = 'rgba(240,234,220,0.95)'
      ctx.shadowColor = '#000'
      ctx.shadowBlur = 6
      ctx.fillText(ln, Math.round(w * 0.08), h - 96 - blockH + i * lineH)
      ctx.shadowBlur = 0
    })

    // 轻点继续（呼吸）
    const a = 0.45 + 0.35 * Math.sin(G.time * 3)
    ctx.globalAlpha = a
    ctx.font = '12px sans-serif'
    ctx.textAlign = 'center'
    ctx.fillStyle = '#ffd97a'
    ctx.fillText('—— 轻点任意处继续 ——', w / 2, h - 34)
    ctx.globalAlpha = 1

    // 页码点
    for (let i = 0; i < SCREENS.length; i++) {
      ctx.fillStyle = i === this.idx ? '#ffd97a' : 'rgba(255,255,255,0.25)'
      ctx.beginPath()
      ctx.arc(w / 2 - 14 + i * 14, h - 16, 3.5, 0, Math.PI * 2)
      ctx.fill()
    }

    // 跳过
    this.L = { btns: {} }
    this.L.btns.skip = ui_button(ctx, w - 74, 16, 58, 28, '跳过')
  },

  down(x, y) { this.press = { x, y } },
  move() {},
  up(x, y) {
    if (this.L && ui_hit(this.L.btns.skip, x, y)) {
      this.finish()
      return
    }
    // 轻点任意处：进入下一屏
    this.idx++
    if (this.idx >= SCREENS.length) this.finish()
  },

  finish() {
    store.state.prologueSeen = true
    store.save()
    // 序章看完直接开业：第一晚边玩边教学，晚上再被老刘勾引进暗盘
    SM.G.go('game')
  }
}

// 本地小工具（避免依赖 ui.js 的导出差异）
function ui_textTitle(ctx, w, title) {
  ctx.font = 'bold 20px sans-serif'
  ctx.textAlign = 'center'
  ctx.fillStyle = '#ffd97a'
  ctx.shadowColor = '#000'
  ctx.shadowBlur = 8
  ctx.fillText(title, w / 2, 52)
  ctx.shadowBlur = 0
  ctx.strokeStyle = 'rgba(255,217,122,0.4)'
  ctx.beginPath()
  ctx.moveTo(w / 2 - 60, 66)
  ctx.lineTo(w / 2 + 60, 66)
  ctx.stroke()
}

function ui_button(ctx, x, y, w, h, label) {
  const r = 8
  ctx.fillStyle = 'rgba(0,0,0,0.45)'
  ctx.strokeStyle = 'rgba(255,255,255,0.3)'
  ctx.beginPath()
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, r)
  else ctx.rect(x, y, w, h)
  ctx.fill()
  ctx.stroke()
  ctx.font = '12px sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = 'rgba(240,234,220,0.85)'
  ctx.fillText(label, x + w / 2, y + h / 2)
  ctx.textBaseline = 'alphabetic'
  return { x, y, w, h }
}

function ui_hit(r, x, y) {
  return r && x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h
}

SM.register('prologue', scene)
module.exports = scene
