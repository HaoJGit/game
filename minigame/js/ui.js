'use strict'
// Canvas UI 工具库：圆角矩形、文字、按钮、滚动、模态框

const FONT = '-apple-system, "PingFang SC", "Microsoft YaHei", sans-serif'

const PAL = {
  bgTop: '#07060d',
  bgMid: '#171220',
  bgBot: '#241a12',
  gold: '#ffd97a',
  amber: '#ffc93c',
  red: '#d92b1f',
  green: '#7fe0a0',
  gray: '#9d92a8',
  text: '#efe6f5',
  sub: '#c9bdd4',
  dim: '#8a7f95'
}

function roundRect(ctx, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

function fillRR(ctx, x, y, w, h, r, fill) {
  roundRect(ctx, x, y, w, h, r)
  ctx.fillStyle = fill
  ctx.fill()
}

function strokeRR(ctx, x, y, w, h, r, stroke, lw) {
  roundRect(ctx, x, y, w, h, r)
  ctx.strokeStyle = stroke
  ctx.lineWidth = lw || 1
  ctx.stroke()
}

function setFont(ctx, size, weight) {
  ctx.font = (weight || 'normal') + ' ' + size + 'px ' + FONT
}

// 单行文字
function text(ctx, str, x, y, opt) {
  opt = opt || {}
  setFont(ctx, opt.size || 14, opt.weight)
  ctx.fillStyle = opt.color || PAL.text
  ctx.textAlign = opt.align || 'left'
  ctx.textBaseline = opt.baseline || 'alphabetic'
  if (opt.shadow) {
    ctx.save()
    ctx.fillStyle = opt.shadow
    ctx.fillText(str, x + (opt.shadowDx || 2), y + (opt.shadowDy || 2), opt.maxWidth)
    ctx.fillStyle = opt.color || PAL.text
  }
  ctx.fillText(str, x, y, opt.maxWidth)
  if (opt.shadow) ctx.restore()
}

// 中文按字符换行
function wrapLines(ctx, str, maxWidth, size, weight) {
  setFont(ctx, size || 14, weight)
  const lines = []
  let line = ''
  for (let i = 0; i < str.length; i++) {
    const ch = str[i]
    if (ch === '\n') { lines.push(line); line = ''; continue }
    const test = line + ch
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line)
      line = ch
    } else {
      line = test
    }
  }
  if (line) lines.push(line)
  return lines
}

function hit(r, x, y) {
  return !!r && x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h
}
// 夜空背景
function bg(ctx, W, H) {
  const g = ctx.createLinearGradient(0, 0, 0, H)
  g.addColorStop(0, PAL.bgTop)
  g.addColorStop(0.45, PAL.bgMid)
  g.addColorStop(1, PAL.bgBot)
  ctx.fillStyle = g
  ctx.fillRect(0, 0, W, H)
}

// 夜市灯泡
function lamp(ctx, x, y, r) {
  const g = ctx.createRadialGradient(x, y, r * 0.4, x, y, r * 7)
  g.addColorStop(0, 'rgba(255,214,120,0.55)')
  g.addColorStop(0.35, 'rgba(255,190,90,0.18)')
  g.addColorStop(1, 'rgba(255,190,90,0)')
  ctx.fillStyle = g
  ctx.fillRect(x - r * 7, y - r * 7, r * 14, r * 14)
  ctx.fillStyle = '#fff3c4'
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
  ctx.fill()
}

// 按钮：绘制并返回矩形
function button(ctx, x, y, w, h, label, opt) {
  opt = opt || {}
  const r = opt.radius != null ? opt.radius : Math.min(14, h / 2)
  if (opt.bg) fillRR(ctx, x, y, w, h, r, opt.bg)
  if (opt.border) strokeRR(ctx, x, y, w, h, r, opt.border, opt.borderWidth || 1)
  text(ctx, label, x + w / 2, y + h / 2, {
    size: opt.size || 16,
    weight: opt.weight || 'bold',
    color: opt.color || '#fff',
    align: 'center',
    baseline: 'middle'
  })
  return { x, y, w, h }
}

// 进度条
function bar(ctx, x, y, w, h, ratio, color, bgc) {
  fillRR(ctx, x, y, w, h, h / 2, bgc || 'rgba(0,0,0,0.5)')
  const rw = Math.max(0, Math.min(1, ratio)) * w
  if (rw > 1) fillRR(ctx, x, y, rw, h, Math.min(h / 2, rw / 2), color)
}

// 垂直滚动
function Scroller() {
  this.off = 0
  this.max = 0
  this.dragging = false
  this.lastY = 0
  this.moved = false
}
Scroller.prototype.setMax = function (contentH, viewH) {
  this.max = Math.max(0, contentH - viewH)
  this.clamp()
}
Scroller.prototype.clamp = function () {
  if (this.off > 0) this.off = 0
  if (this.off < -this.max) this.off = -this.max
}
Scroller.prototype.down = function (y) {
  this.dragging = true
  this.lastY = y
  this.moved = false
}
Scroller.prototype.move = function (y) {
  if (!this.dragging) return
  const dy = y - this.lastY
  this.lastY = y
  if (Math.abs(dy) > 0) {
    this.off += dy
    this.clamp()
    this.moved = true
  }
}
Scroller.prototype.up = function () {
  this.dragging = false
}

// 模态弹窗布局（支持 m.buttons 多按钮，或 confirm/cancel 双按钮）
function modalLayout(W, H, m) {
  const bw = Math.min(W * 0.86, 360)
  const lineCount = (m.lines || []).length
  const bh = 92 + lineCount * 24 + 56
  const box = { x: (W - bw) / 2, y: (H - bh) / 2, w: bw, h: bh }
  const by = box.y + bh - 66
  if (m.buttons && m.buttons.length) {
    const n = m.buttons.length
    const gap = 10
    const btnW = (bw - 48 - gap * (n - 1)) / n
    const btns = []
    for (let i = 0; i < n; i++) {
      btns.push({ x: box.x + 24 + i * (btnW + gap), y: by, w: btnW, h: 44 })
    }
    return { box, btns, cancel: null, confirm: null }
  }
  const btnW = (bw - 60) / 2
  const cancel = { x: box.x + 24, y: by, w: btnW, h: 44 }
  const confirm = { x: box.x + bw - 24 - btnW, y: by, w: btnW, h: 44 }
  return { box, cancel, confirm }
}

function drawModal(ctx, W, H, m, L) {
  ctx.save()
  ctx.fillStyle = 'rgba(0,0,0,0.62)'
  ctx.fillRect(0, 0, W, H)
  fillRR(ctx, L.box.x, L.box.y, L.box.w, L.box.h, 18, '#1c1726')
  strokeRR(ctx, L.box.x, L.box.y, L.box.w, L.box.h, 18, 'rgba(255,201,60,0.5)', 1.5)
  text(ctx, m.title, W / 2, L.box.y + 38, {
    size: 20, weight: 'bold', color: PAL.gold, align: 'center'
  })
  let ly = L.box.y + 72
  const lines = m.lines || []
  for (let i = 0; i < lines.length; i++) {
    text(ctx, lines[i], W / 2, ly, { size: 14, color: PAL.sub, align: 'center' })
    ly += 24
  }
  if (m.buttons && L.btns) {
    const colors = m.buttonColors || []
    for (let i = 0; i < m.buttons.length; i++) {
      button(ctx, L.btns[i].x, L.btns[i].y, L.btns[i].w, L.btns[i].h, m.buttons[i], {
        bg: colors[i] || '#3a3348', color: '#fff', size: m.buttonSize || 13
      })
    }
    if (m.life != null) {
      text(ctx, '倒计时 ' + Math.max(0, m.life).toFixed(1) + 's', W / 2, L.btns[0].y - 10, {
        size: 12, color: '#ff9a7a', align: 'center'
      })
    }
  } else {
    button(ctx, L.cancel.x, L.cancel.y, L.cancel.w, L.cancel.h, m.cancelLabel || '再想想', {
      bg: 'rgba(255,255,255,0.08)', border: 'rgba(255,255,255,0.25)', color: PAL.sub, size: 15
    })
    button(ctx, L.confirm.x, L.confirm.y, L.confirm.w, L.confirm.h, m.confirmLabel || '确定', {
      bg: m.confirmColor || '#e0452f', color: '#fff', size: 15
    })
  }
  ctx.restore()
}

// 模态触摸判定：多按钮返回索引数字，双按钮返回 'confirm' | 'cancel' | null
function modalTouch(m, L, x, y) {
  if (L.btns) {
    for (let i = 0; i < L.btns.length; i++) {
      if (hit(L.btns[i], x, y)) return i
    }
    return null
  }
  if (hit(L.confirm, x, y)) return 'confirm'
  if (hit(L.cancel, x, y)) return 'cancel'
  return null
}

module.exports = {
  FONT, PAL,
  roundRect, fillRR, strokeRR, setFont, text, wrapLines,
  hit, bg, lamp, button, bar,
  Scroller,
  modalLayout, drawModal, modalTouch
}