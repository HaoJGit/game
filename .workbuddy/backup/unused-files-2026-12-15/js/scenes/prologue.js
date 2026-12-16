'use strict'
// 序章 · 三屏背景介绍（首次启动播放一次）
// 三张 AI 生成的剧情图 + 字幕逐屏推进，轻点继续，可跳过

const SM = require('../scene.js')
const store = require('../store.js')

// 乙 · 只删不加：每屏压到两行，删掉重复讲债与主题宣言，问句挪到屏末。
// 保留两处必要骨架：屏一「网贷翻本 1 万赔光」的欠债因果；屏二「从不加辣的人」为第 6 天埋伏笔。
// 注：开屏不放「钱生钱，才是本事」，这句话只由第一晚老刘当面说出。
const SCREENS = [
  {
    img: 'images/prologue1_new.jpg',
    title: '第 33 条',
    lines: [
      '第 33 条催收：借网贷翻本的 1 万，赔光了。',
      '卷帘门贴了「转让」。'
    ]
  },
  {
    img: 'images/prologue2.jpg',
    title: '风里的烤肠味',
    lines: [
      '天台吹了一夜风。楼下为几块钱吆喝。',
      '从不加辣的人没再来。2010 年的我，在干嘛？'
    ]
  },
  {
    img: 'images/prologue3.jpg',
    title: '2010 · 旧三轮',
    lines: [
      '再睁眼，2010 年。舅公的三轮，半箱肠。',
      '这一回，你打算怎么活？'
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
    // 字幕：按可用宽度自动折行（长句不溢出屏幕；行数变多时向上扩展，不碰底部提示与页码）
    ctx.font = '14px sans-serif'
    ctx.textAlign = 'left'
    ctx.fillStyle = 'rgba(240,234,220,0.95)'
    const textX = Math.round(w * 0.08)
    const maxW = w - textX * 2
    const wrapped = []
    for (const raw of s.lines) {
      let cur = ''
      for (const ch of raw) {
        if (cur && ctx.measureText(cur + ch).width > maxW) {
          wrapped.push(cur)
          cur = ch
        } else {
          cur += ch
        }
      }
      if (cur) wrapped.push(cur)
    }
    const lineH = 26
    const blockH = wrapped.length * lineH
    wrapped.forEach((ln, i) => {
      ctx.fillText(ln, textX, h - 96 - blockH + i * lineH)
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
  ctx.fillText(title, w / 2, 52)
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
  // 不用原生 ctx.roundRect：部分基础库实现签名异常（报 "1 argument required"），统一 arcTo 手绘
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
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
