'use strict'
// Canvas UI 工具库：圆角矩形、文字、按钮、滚动、模态框

const FONT = '-apple-system, "PingFang SC", "Microsoft YaHei", sans-serif'

const PAL = {
  bgTop: '#141024',
  bgMid: '#231734',
  bgBot: '#33203a',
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

// 单行文字（阴影已按需求全部移除：真机上太黑影响可读性）
function text(ctx, str, x, y, opt) {
  opt = opt || {}
  setFont(ctx, opt.size || 14, opt.weight)
  ctx.fillStyle = opt.color || PAL.text
  ctx.textAlign = opt.align || 'left'
  ctx.textBaseline = opt.baseline || 'alphabetic'
  ctx.fillText(str, x, y, opt.maxWidth)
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
  // 星星（确定性伪随机，静态不闪）
  ctx.fillStyle = 'rgba(255,244,214,0.5)'
  for (let i = 0; i < 46; i++) {
    const sx = ((i * 97 + 31) % 100) / 100 * W
    const sy = ((i * 57 + 13) % 100) / 100 * H * 0.6
    const sr = (i % 3) * 0.5 + 0.8
    ctx.beginPath()
    ctx.arc(sx, sy, sr, 0, Math.PI * 2)
    ctx.fill()
  }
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
  const lineH = m.lineSize ? Math.max(18, m.lineSize + 10) : 24
  // 竖排按钮：每个按钮占满弹窗宽度，长文案不溢出（城管三选一用）
  if (m.vertical && m.buttons && m.buttons.length) {
    const n = m.buttons.length
    const btnH = 42, gap = 8
    const bh = 88 + lineCount * lineH + 24 + n * (btnH + gap)
    const box = { x: (W - bw) / 2, y: (H - bh) / 2, w: bw, h: bh }
    const btns = []
    for (let i = 0; i < n; i++) {
      btns.push({ x: box.x + 20, y: box.y + 76 + lineCount * lineH + 8 + i * (btnH + gap), w: bw - 40, h: btnH })
    }
    return { box, btns, cancel: null, confirm: null }
  }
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

// 弹窗专用暖色「胖按钮」：深底边 + 圆角主体 + 描边 + 加粗文字。
// 独立于通用 button()，避免影响非弹窗调用方；矩形/命中仍由 L 决定，绘制不改布局。
function modalFatBtn(ctx, x, y, w, h, label, opt) {
  opt = opt || {}
  const r = Math.min(16, Math.round(h * 0.36))
  fillRR(ctx, x, y + 4, w, h, r, opt.edge || '#c9601f')
  fillRR(ctx, x, y, w, h, r, opt.bg || '#ff9a4d')
  strokeRR(ctx, x, y, w, h, r, opt.border || '#c9601f', 2)
  text(ctx, label, x + w / 2, y + h / 2 + 1, {
    size: opt.size || 15, weight: 'bold', color: opt.color || '#fff',
    align: 'center', baseline: 'middle'
  })
}

function drawModal(ctx, W, H, m, L) {
  ctx.save()
  // 暖棕半透明遮罩（不再用纯黑压暗）
  ctx.fillStyle = 'rgba(74,43,23,0.5)'
  ctx.fillRect(0, 0, W, H)
  // 奶油卡片：不透明底 + 极淡暖色渐变 + 深棕描边，圆角加大到 20
  const cardGrad = ctx.createLinearGradient(L.box.x, L.box.y, L.box.x, L.box.y + L.box.h)
  cardGrad.addColorStop(0, '#fffaf0')
  cardGrad.addColorStop(1, '#ffe9cf')
  fillRR(ctx, L.box.x, L.box.y, L.box.w, L.box.h, 20, cardGrad)
  strokeRR(ctx, L.box.x, L.box.y, L.box.w, L.box.h, 20, '#7a3f22', 2)
  text(ctx, m.title, W / 2, L.box.y + 38, {
    size: 20, weight: 'bold', color: '#7a3f22', align: 'center', maxWidth: L.box.w - 36
  })
  let ly = L.box.y + 72
  const lines = m.lines || []
  const lh = m.lineSize ? Math.max(18, m.lineSize + 10) : 24
  for (let i = 0; i < lines.length; i++) {
    text(ctx, lines[i], W / 2, ly, {
      size: m.lineSize || 14, color: m.lineColors && m.lineColors[i] ? m.lineColors[i] : '#8a5a2b',
      align: 'center', maxWidth: L.box.w - 44
    })
    ly += lh
  }
  if (m.buttons && L.btns) {
    // 调用方 buttonColors 多为暗红/冷色，统一走暖色胖按钮兜底：首个为主操作暖橙，其余浅奶油
    for (let i = 0; i < m.buttons.length; i++) {
      const primary = i === 0
      const custom = m.buttonColors && m.buttonColors[i]
      modalFatBtn(ctx, L.btns[i].x, L.btns[i].y, L.btns[i].w, L.btns[i].h, m.buttons[i], {
        bg: custom ? custom.bg : (primary ? '#ff9a4d' : '#f0dcc0'),
        edge: custom ? custom.edge : (primary ? '#c9601f' : '#c9a67c'),
        border: custom ? custom.border : (primary ? '#c9601f' : '#b98a5e'),
        color: custom ? custom.color : (primary ? '#fff' : '#7a3f22'),
        size: m.buttonSize || 13
      })
    }
    if (m.life != null) {
      text(ctx, '倒计时 ' + Math.max(0, m.life).toFixed(1) + 's', W / 2, L.btns[0].y - 10, {
        size: 12, color: '#b5672f', align: 'center'
      })
    }
  } else {
    modalFatBtn(ctx, L.cancel.x, L.cancel.y, L.cancel.w, L.cancel.h, m.cancelLabel || '再想想', {
      bg: '#f0dcc0', edge: '#c9a67c', border: '#b98a5e', color: '#7a3f22', size: 15
    })
    // confirmColor/confirmText 为调用方旧暗夜配色，暖橙底统一白字加粗，避免刺眼/看不清
    modalFatBtn(ctx, L.confirm.x, L.confirm.y, L.confirm.w, L.confirm.h, m.confirmLabel || '确定', {
      bg: '#ff9a4d', edge: '#c9601f', border: '#c9601f', color: '#fff', size: 15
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

// 点击是否落在弹窗盒子之外：供场景实现「点遮罩关闭」。
// 刻意独立于 modalTouch——cancel 回调在部分弹窗有副作用（如老刘邀请=拒绝），
// 限时抉择（城管/砍价）也不该被点掉，所以由各场景自行决定是否调用。
function modalOutside(L, x, y) {
  return !L || !hit(L.box, x, y)
}

// 顾客差异化头像：按 def.look（发型/眼睛/嘴/配饰）绘制，内部自带圆形裁剪
// opt.skipMouth=true 时留白给调用方画表情嘴（如耐心嘴）
function drawFace(ctx, def, cx, cy, r, opt) {
  opt = opt || {}
  const look = def.look || {}
  const PI = Math.PI
  const hs = look.hair || 'short'
  const es = look.eyes || 'dot'
  const ms = look.mouth || 'smile'
  const ex = look.ex || []
  ctx.save()
  ctx.beginPath()
  ctx.arc(cx, cy, r, 0, PI * 2)
  ctx.clip()

  // 脸
  ctx.fillStyle = def.face
  ctx.fillRect(cx - r, cy - r, r * 2, r * 2)

  // ---------- 头发 / 帽子 ----------
  ctx.fillStyle = def.hair
  if (hs === 'short') {
    ctx.beginPath(); ctx.arc(cx, cy - r * 0.15, r, PI, 0); ctx.fill()
  } else if (hs === 'flat') {
    // 平头
    fillRR(ctx, cx - r * 0.88, cy - r, r * 1.76, r * 0.66, r * 0.22, def.hair)
  } else if (hs === 'curly') {
    // 卷发
    ctx.beginPath(); ctx.arc(cx, cy - r * 0.08, r, PI, 0); ctx.fill()
    for (let k = 0; k < 5; k++) {
      const a = PI + (k + 0.5) * (PI / 5)
      ctx.beginPath()
      ctx.arc(cx + Math.cos(a) * r * 0.7, cy + Math.sin(a) * r * 0.7, r * 0.3, 0, PI * 2)
      ctx.fill()
    }
  } else if (hs === 'messy') {
    // 乱发：碎发翘起
    ctx.beginPath(); ctx.arc(cx, cy - r * 0.1, r, PI, 0); ctx.fill()
    ctx.beginPath()
    for (let k = -1; k <= 1; k++) {
      const bx = cx + k * r * 0.5
      ctx.moveTo(bx - r * 0.22, cy - r * 0.6)
      ctx.lineTo(bx, cy - r * (k === 0 ? 1.08 : 0.98))
      ctx.lineTo(bx + r * 0.22, cy - r * 0.6)
    }
    ctx.fill()
  } else if (hs === 'hood') {
    // 连帽卫衣
    ctx.fillStyle = look.hoodCol || '#3f5170'
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, PI * 2); ctx.fill()
    ctx.fillStyle = def.face
    ctx.beginPath(); ctx.ellipse(cx, cy + r * 0.08, r * 0.68, r * 0.78, 0, 0, PI * 2); ctx.fill()
    ctx.fillStyle = def.hair
    ctx.beginPath(); ctx.arc(cx, cy - r * 0.08, r * 0.66, PI, 0); ctx.fill()
  } else if (hs === 'cap') {
    // 棒球帽
    ctx.beginPath(); ctx.arc(cx, cy - r * 0.18, r, PI, 0); ctx.fill()
    ctx.fillStyle = look.hatCol || '#2d6cb5'
    ctx.beginPath(); ctx.arc(cx, cy - r * 0.16, r * 0.96, PI, 0); ctx.fill()
    ctx.fillStyle = 'rgba(0,0,0,0.28)'
    ctx.beginPath(); ctx.ellipse(cx + r * 0.64, cy - r * 0.2, r * 0.5, r * 0.14, 0, 0, PI * 2); ctx.fill()
  } else if (hs === 'band') {
    // 红头带
    ctx.beginPath(); ctx.arc(cx, cy - r * 0.15, r, PI, 0); ctx.fill()
    ctx.fillStyle = look.bandCol || '#d21f10'
    ctx.fillRect(cx - r, cy - r * 0.5, r * 2, r * 0.26)
    ctx.beginPath()
    ctx.moveTo(cx + r * 0.8, cy - r * 0.42)
    ctx.lineTo(cx + r * 1.2, cy - r * 0.62)
    ctx.lineTo(cx + r * 1.05, cy - r * 0.26)
    ctx.closePath(); ctx.fill()
  } else if (hs === 'bangs') {
    // 齐刘海
    ctx.beginPath(); ctx.arc(cx, cy - r * 0.12, r, PI, 0); ctx.fill()
    ctx.fillRect(cx - r, cy - r * 0.52, r * 2, r * 0.28)
    ctx.fillStyle = def.face
    for (let k = -1; k <= 1; k++) {
      ctx.beginPath()
      ctx.moveTo(cx + k * r * 0.42 - r * 0.1, cy - r * 0.26)
      ctx.lineTo(cx + k * r * 0.42, cy - r * 0.1)
      ctx.lineTo(cx + k * r * 0.42 + r * 0.1, cy - r * 0.26)
      ctx.closePath(); ctx.fill()
    }
  } else if (hs === 'slick') {
    // 背头侧分
    ctx.beginPath(); ctx.arc(cx, cy - r * 0.16, r, PI * 1.02, PI * 1.98); ctx.fill()
    ctx.strokeStyle = 'rgba(255,255,255,0.18)'
    ctx.lineWidth = Math.max(1, r * 0.07)
    ctx.beginPath()
    ctx.moveTo(cx - r * 0.35, cy - r * 0.9)
    ctx.lineTo(cx + r * 0.1, cy - r * 0.35)
    ctx.stroke()
  }

  // ---------- 眼睛 ----------
  const ey = cy + r * 0.08
  const exd = r * 0.36
  if (es === 'dot') {
    ctx.fillStyle = '#1d1512'
    ctx.beginPath()
    ctx.arc(cx - exd, ey, r * 0.11, 0, PI * 2)
    ctx.arc(cx + exd, ey, r * 0.11, 0, PI * 2)
    ctx.fill()
  } else if (es === 'big') {
    for (const s of [-1, 1]) {
      ctx.fillStyle = '#fff'
      ctx.beginPath(); ctx.arc(cx + s * exd, ey, r * 0.19, 0, PI * 2); ctx.fill()
      ctx.fillStyle = '#1d1512'
      ctx.beginPath(); ctx.arc(cx + s * exd, ey + r * 0.03, r * 0.1, 0, PI * 2); ctx.fill()
    }
  } else if (es === 'tired') {
    ctx.fillStyle = '#1d1512'
    ctx.beginPath()
    ctx.arc(cx - exd, ey, r * 0.1, 0, PI * 2)
    ctx.arc(cx + exd, ey, r * 0.1, 0, PI * 2)
    ctx.fill()
    // 黑眼圈
    ctx.fillStyle = 'rgba(90,70,110,0.4)'
    ctx.beginPath()
    ctx.ellipse(cx - exd, ey + r * 0.2, r * 0.17, r * 0.08, 0, 0, PI * 2)
    ctx.ellipse(cx + exd, ey + r * 0.2, r * 0.17, r * 0.08, 0, 0, PI * 2)
    ctx.fill()
  } else if (es === 'line') {
    // 醉眼（闭着）
    ctx.strokeStyle = '#3a2a20'
    ctx.lineWidth = Math.max(1.5, r * 0.08)
    ctx.lineCap = 'round'
    for (const s of [-1, 1]) {
      ctx.beginPath()
      ctx.moveTo(cx + s * exd - r * 0.14, ey)
      ctx.lineTo(cx + s * exd + r * 0.14, ey + r * 0.04)
      ctx.stroke()
    }
  } else if (es === 'glasses') {
    ctx.strokeStyle = '#1a1a1a'
    ctx.lineWidth = Math.max(1.5, r * 0.08)
    for (const s of [-1, 1]) {
      ctx.beginPath(); ctx.arc(cx + s * exd, ey, r * 0.24, 0, PI * 2); ctx.stroke()
    }
    ctx.beginPath()
    ctx.moveTo(cx - exd + r * 0.24, ey); ctx.lineTo(cx + exd - r * 0.24, ey)
    ctx.stroke()
    ctx.fillStyle = '#1d1512'
    ctx.beginPath()
    ctx.arc(cx - exd, ey, r * 0.08, 0, PI * 2)
    ctx.arc(cx + exd, ey, r * 0.08, 0, PI * 2)
    ctx.fill()
  } else if (es === 'shades') {
    fillRR(ctx, cx - r * 0.6, ey - r * 0.14, r * 1.2, r * 0.3, r * 0.1, '#141414')
    ctx.fillStyle = 'rgba(255,255,255,0.3)'
    ctx.beginPath()
    ctx.moveTo(cx - r * 0.45, ey + r * 0.1)
    ctx.lineTo(cx - r * 0.15, ey - r * 0.1)
    ctx.lineTo(cx - r * 0.05, ey - r * 0.1)
    ctx.lineTo(cx - r * 0.35, ey + r * 0.1)
    ctx.closePath(); ctx.fill()
  } else if (es === 'brow') {
    ctx.fillStyle = '#1d1512'
    ctx.beginPath()
    ctx.arc(cx - exd, ey, r * 0.1, 0, PI * 2)
    ctx.arc(cx + exd, ey, r * 0.1, 0, PI * 2)
    ctx.fill()
    // 粗眉（内低外高，霸气）
    ctx.strokeStyle = '#1d1512'
    ctx.lineWidth = Math.max(1.5, r * 0.12)
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(cx - exd - r * 0.18, ey - r * 0.3)
    ctx.lineTo(cx - exd + r * 0.18, ey - r * 0.14)
    ctx.moveTo(cx + exd + r * 0.18, ey - r * 0.3)
    ctx.lineTo(cx + exd - r * 0.18, ey - r * 0.14)
    ctx.stroke()
  }

  // ---------- 嘴 ----------
  if (!opt.skipMouth) {
    const my = cy + r * 0.42
    ctx.lineCap = 'round'
    if (ms === 'smile') {
      ctx.strokeStyle = '#7a3a2a'
      ctx.lineWidth = Math.max(1.5, r * 0.08)
      ctx.beginPath(); ctx.arc(cx, cy + r * 0.3, r * 0.26, 0.15 * PI, 0.85 * PI); ctx.stroke()
    } else if (ms === 'flat') {
      ctx.strokeStyle = '#7a3a2a'
      ctx.lineWidth = Math.max(1.5, r * 0.08)
      ctx.beginPath(); ctx.moveTo(cx - r * 0.18, my); ctx.lineTo(cx + r * 0.18, my); ctx.stroke()
    } else if (ms === 'frown') {
      ctx.strokeStyle = '#7a3a2a'
      ctx.lineWidth = Math.max(1.5, r * 0.08)
      ctx.beginPath(); ctx.arc(cx, cy + r * 0.6, r * 0.26, 1.15 * PI, 1.85 * PI); ctx.stroke()
    } else if (ms === 'grin') {
      ctx.fillStyle = '#7a2a1a'
      ctx.beginPath(); ctx.arc(cx, cy + r * 0.3, r * 0.3, 0.1 * PI, 0.9 * PI); ctx.closePath(); ctx.fill()
      ctx.fillStyle = '#fff'
      ctx.fillRect(cx - r * 0.24, cy + r * 0.33, r * 0.48, r * 0.09)
    } else if (ms === 'lip') {
      ctx.strokeStyle = '#d23a4a'
      ctx.lineWidth = Math.max(2, r * 0.12)
      ctx.beginPath(); ctx.arc(cx, cy + r * 0.3, r * 0.24, 0.2 * PI, 0.8 * PI); ctx.stroke()
    } else if (ms === 'open') {
      ctx.fillStyle = '#7a2a1a'
      ctx.beginPath(); ctx.ellipse(cx, my + r * 0.05, r * 0.14, r * 0.17, 0, 0, PI * 2); ctx.fill()
    }
  }

  // ---------- 配饰 ----------
  for (const e of ex) {
    if (e === 'collar') {
      // 衬衫领 + 领带
      ctx.fillStyle = '#e8e8ee'
      ctx.beginPath()
      ctx.moveTo(cx - r * 0.55, cy + r)
      ctx.lineTo(cx, cy + r * 0.5)
      ctx.lineTo(cx + r * 0.55, cy + r)
      ctx.closePath(); ctx.fill()
      ctx.fillStyle = '#c22b1d'
      ctx.beginPath()
      ctx.moveTo(cx - r * 0.09, cy + r * 0.55)
      ctx.lineTo(cx + r * 0.09, cy + r * 0.55)
      ctx.lineTo(cx + r * 0.07, cy + r * 0.95)
      ctx.lineTo(cx, cy + r)
      ctx.lineTo(cx - r * 0.07, cy + r * 0.95)
      ctx.closePath(); ctx.fill()
    } else if (e === 'vest') {
      // 反光背心
      ctx.fillStyle = '#f5c518'
      ctx.fillRect(cx - r, cy + r * 0.55, r * 2, r * 0.45)
      ctx.fillStyle = 'rgba(220,225,235,0.9)'
      ctx.fillRect(cx - r, cy + r * 0.66, r * 2, r * 0.09)
      ctx.fillRect(cx - r, cy + r * 0.86, r * 2, r * 0.07)
    } else if (e === 'headphone') {
      ctx.strokeStyle = '#222'
      ctx.lineWidth = Math.max(1.5, r * 0.1)
      ctx.beginPath(); ctx.arc(cx, cy - r * 0.1, r * 0.92, PI * 1.1, PI * 1.9); ctx.stroke()
      fillRR(ctx, cx - r * 0.95, cy - r * 0.18, r * 0.22, r * 0.4, r * 0.08, '#333')
      fillRR(ctx, cx + r * 0.73, cy - r * 0.18, r * 0.22, r * 0.4, r * 0.08, '#333')
    } else if (e === 'earring') {
      ctx.fillStyle = '#ffd21f'
      ctx.beginPath(); ctx.arc(cx - r * 0.62, cy + r * 0.3, r * 0.09, 0, PI * 2); ctx.fill()
      ctx.beginPath(); ctx.arc(cx + r * 0.62, cy + r * 0.3, r * 0.09, 0, PI * 2); ctx.fill()
    } else if (e === 'stache') {
      ctx.fillStyle = def.hair
      ctx.beginPath()
      ctx.ellipse(cx - r * 0.14, cy + r * 0.24, r * 0.16, r * 0.08, -0.25, 0, PI * 2)
      ctx.ellipse(cx + r * 0.14, cy + r * 0.24, r * 0.16, r * 0.08, 0.25, 0, PI * 2)
      ctx.fill()
    } else if (e === 'flush') {
      ctx.fillStyle = 'rgba(230,90,80,0.45)'
      ctx.beginPath()
      ctx.ellipse(cx - r * 0.5, cy + r * 0.3, r * 0.17, r * 0.1, 0, 0, PI * 2)
      ctx.ellipse(cx + r * 0.5, cy + r * 0.3, r * 0.17, r * 0.1, 0, 0, PI * 2)
      ctx.fill()
    } else if (e === 'stubble') {
      ctx.strokeStyle = 'rgba(30,25,20,0.4)'
      ctx.lineWidth = r * 0.18
      ctx.beginPath(); ctx.arc(cx, cy + r * 0.1, r * 0.8, 0.2 * PI, 0.8 * PI); ctx.stroke()
    } else if (e === 'chain') {
      // 大金链
      ctx.fillStyle = '#ffd21f'
      for (let k = -2; k <= 2; k++) {
        ctx.beginPath()
        ctx.arc(cx + k * r * 0.3, cy + r * 0.86 - Math.abs(k) * r * 0.05, r * 0.1, 0, PI * 2)
        ctx.fill()
      }
      ctx.beginPath(); ctx.arc(cx, cy + r * 0.78, r * 0.14, 0, PI * 2); ctx.fill()
    } else if (e === 'drool') {
      ctx.fillStyle = 'rgba(140,210,255,0.85)'
      ctx.beginPath()
      ctx.ellipse(cx + r * 0.2, cy + r * 0.62, r * 0.07, r * 0.12, 0.1, 0, PI * 2)
      ctx.fill()
    } else if (e === 'sweat') {
      ctx.fillStyle = '#7ec8ff'
      ctx.beginPath()
      ctx.ellipse(cx + r * 0.58, cy - r * 0.42, r * 0.09, r * 0.13, 0.4, 0, PI * 2)
      ctx.fill()
    }
  }

  ctx.restore()
}

// ---------- 首次进入指引浮层（子页通用） ----------
// o: { text, rect?, idx, total, time }；rect 为屏幕坐标（可空）
// 返回「跳过指引」按钮矩形（由场景存到 L 里供 up() 命中）
function drawGuide(ctx, w, h, o) {
  ctx.save()
  ctx.fillStyle = 'rgba(74,43,23,0.12)'
  ctx.fillRect(0, 0, w, h)
  // 目标高亮圈：暖红（醒目，贴合夜市氛围），在暖奶油底上高对比
  // 主理人拍板：圈住整个棋盘/区域的大红框不要外层光晕，只留一圈红实线（格子内的小红框不受影响）
  if (o.rect) {
    const pulse = 3 + Math.sin(o.time * 6) * 2
    strokeRR(ctx, o.rect.x - pulse, o.rect.y - pulse, o.rect.w + pulse * 2, o.rect.h + pulse * 2, 16, '#e0452f', 4)
  }
  // 气泡：奶油卡片 + 深棕描边（不透明，暖色统一）
  const pad = 14
  const bw = w - pad * 2
  const lines = wrapLines(ctx, o.text, bw - 28, 14)
  const bh = 46 + lines.length * 22 + 26
  let by = h * 0.42
  if (o.rect) {
    // 气泡紧贴目标框：优先放目标上方（箭头在两者之间），放不下再放下方
    const aboveRoom = o.rect.y - 46 - bh
    if (aboveRoom >= 8) {
      by = aboveRoom
    } else {
      by = Math.min(o.rect.y + o.rect.h + 28, h - 24 - bh)
      if (by + bh > h - 8) by = 8
    }
  }
  fillRR(ctx, pad, by, bw, bh, 16, '#fff6e8')
  strokeRR(ctx, pad, by, bw, bh, 16, '#7a3f22', 2)
  lines.forEach((ln, i) => {
    text(ctx, ln, pad + 14, by + 20 + i * 22, { size: 14, color: '#7a3f22' })
  })
  const footY = by + bh - 18
  if (!o.hideSkip) {
    text(ctx, '指引 ' + (o.idx + 1) + '/' + o.total, pad + 14, footY, {
      size: 11, color: '#a5733f', baseline: 'middle'
    })
  }
  let skipR = null
  if (!o.hideSkip) {
    skipR = { x: pad + bw - 102, y: footY - 12, w: 90, h: 24 }
    button(ctx, skipR.x, skipR.y, skipR.w, skipR.h, '跳过指引', {
      bg: '#f0dcc0', border: '#b98a5e', color: '#7a3f22', size: 12, weight: 'normal', radius: 12
    })
  }
  // footText 可选：默认「轻点任意处继续」；传 '' 则整句不画（实操关不需要底部提示）
  if (o.footText !== '') {
    text(ctx, o.footText || '轻点任意处继续', pad + bw / 2 - 8, footY, {
      size: 12, weight: 'bold', color: '#c96a1c', align: 'center', baseline: 'middle'
    })
  }
  // 指向箭头（紧贴目标黄框：目标在气泡下方→箭头悬在框上方；反之在框下方；水平对准目标中心）
  if (o.rect) {
    const below = o.rect.y + o.rect.h / 2 > by + bh
    const ay = (below ? o.rect.y - 26 : o.rect.y + o.rect.h + 12) + Math.sin(o.time * 8) * 3
    const cx = Math.max(30, Math.min(w - 30, o.rect.x + o.rect.w / 2))
    ctx.fillStyle = '#e0452f'
    ctx.beginPath()
    if (below) {
      ctx.moveTo(cx - 10, ay); ctx.lineTo(cx + 10, ay); ctx.lineTo(cx, ay + 14)
    } else {
      ctx.moveTo(cx - 10, ay + 14); ctx.lineTo(cx + 10, ay + 14); ctx.lineTo(cx, ay)
    }
    ctx.closePath()
    ctx.fill()
  }
  ctx.restore()
  return skipR
}

module.exports = {
  FONT, PAL,
  roundRect, fillRR, strokeRR, setFont, text, wrapLines,
  hit, bg, lamp, button, bar, drawFace,
  Scroller,
  modalLayout, drawModal, modalTouch, modalOutside,
  drawGuide
}