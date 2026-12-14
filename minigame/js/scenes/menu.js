'use strict'
// 首页（用户拍板）：标题 + 金币称号条 + 合成图鉴 + 出摊日历 + 继续合成入口。
// 不再承载旧经营/债务剧情。换肤系统已删除。场景名保持 'menu'，供其它场景返回。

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

const WARM = {
  cream: '#fff3e0',
  brown: '#7a3f22',
  brownDeep: '#4a2b17',
  gold: '#ffd97a',
  card: 'rgba(255,243,224,0.92)',
  cardLine: 'rgba(122,63,34,0.35)'
}

const scene = {
  L: null,      // 布局矩形（每帧更新）
  press: null,  // 按下记录

  enter() {
    audio.setBgmScene('home') // 回首页切首页 BGM
    bg.load()                 // 加载新首页背景（幂等，bg.cover 需要）
    this.press = null
    this.L = null
  },
  update() {},

  render(ctx) {
    const G = SM.G
    const w = G.W || 375, h = G.H || 667
    if (!bg.cover(ctx, 'home', w, h)) ui.bg(ctx, w, h) // 缺图暖色兜底，不留黑

    // 顶部柔和压暗，保证白字标题可读（对齐首页视觉规范，不出现暗色硬边）
    const shade = ctx.createLinearGradient(0, 0, 0, h * 0.34)
    shade.addColorStop(0, 'rgba(20,8,4,0.5)')
    shade.addColorStop(1, 'rgba(20,8,4,0)')
    ctx.fillStyle = shade
    ctx.fillRect(0, 0, w, h * 0.34)

    const pad = Math.round(w * 0.05)
    const L = this.L = { cards: [], btns: {} }
    // 整块内容下移，避开刘海/状态栏，也让首页视觉重心落在屏幕中段（不再挤在顶部）
    const topGap = Math.round(Math.min(h * 0.18, 150))
    // 游戏全称《重生之我在地摊卖淀粉肠》不能变：分两行居中显示，避免长标题溢出屏幕
    let y = topGap
    const tSize = Math.min(30, Math.round(w * 0.08))
    fatTitle(ctx, '重生之我在', w / 2, y, tSize)
    y += Math.round(tSize * 1.0)
    fatTitle(ctx, '地摊卖淀粉肠', w / 2, y, tSize)
    y += 14

    // 金币 + 当前称号条（点右侧去称号铺）
    const pillW = w - pad * 2, pillH = 38
    ui.fillRR(ctx, pad, y, pillW, pillH, pillH / 2, 'rgba(255,243,224,0.92)')
    ui.strokeRR(ctx, pad, y, pillW, pillH, pillH / 2, WARM.cardLine, 1.5)
    ui.text(ctx, '🪙 ' + store.state.mergeCoins + ' · ' + store.currentTitleName(), pad + 18, y + pillH / 2, {
      size: 13, weight: 'bold', color: WARM.brown, align: 'left', baseline: 'middle', maxWidth: pillW - 100
    })
    const titleBtn = { x: w - pad - 96, y: y + 4, w: 92, h: pillH - 8 }
    ui.fillRR(ctx, titleBtn.x, titleBtn.y, titleBtn.w, titleBtn.h, (pillH - 8) / 2, '#ff8a3d')
    ui.text(ctx, '称号铺 ›', titleBtn.x + titleBtn.w / 2, titleBtn.y + titleBtn.h / 2, {
      size: 12, weight: 'bold', color: '#fff', align: 'center', baseline: 'middle'
    })
    L.titleBtn = titleBtn
    y += pillH + 12

    // ===== 合成图鉴卡 =====
    y = this.renderCodex(ctx, w, pad, y)

    // ===== 出摊日历卡 =====
    y = this.renderCalendar(ctx, w, pad, y)

    // 继续合成主按钮
    const bw = w - pad * 2
    L.merge = fatBtn(ctx, pad, y, bw, 50, '#40c4b5', '#2ea395', '继续合成', 18)
    y += 50 + 12

    // 小字提示
    ui.text(ctx, '合成赚金币 · L2/L3 补货 · 目标 L7', w / 2, Math.min(y, h - 14), {
      size: 12, color: 'rgba(255,243,224,0.9)', align: 'center', baseline: 'middle'
    })
  },

  // 合成图鉴：L1~L7 七格，点亮等级名 + 等级色；未点亮灰「?」；L7 目标金色描边
  renderCodex(ctx, w, pad, y) {
    const cw = w - pad * 2, ch = 92
    ui.fillRR(ctx, pad, y, cw, ch, 14, WARM.card)
    ui.strokeRR(ctx, pad, y, cw, ch, 14, WARM.cardLine, 1.5)
    ui.text(ctx, '合成图鉴', pad + 12, y + 17, { size: 13, weight: 'bold', color: WARM.brown, align: 'left', baseline: 'middle' })
    const codex = store.state.mergeCodex || []
    ui.text(ctx, codex.length + '/7', pad + cw - 12, y + 17, { size: 12, color: WARM.brown, align: 'right', baseline: 'middle' })

    const names = ['', '淀粉粒', '面糊', '生肠', '烤肠', '脆皮肠', '爆辣肠', '传说肠']
    const colors = ['', '#f3e2c0', '#e9c98b', '#e3a978', '#d98850', '#cf6a3a', '#d33b26', '#ffd24a']
    const gap = 5, inner = 11
    const cellW = (cw - inner * 2 - gap * 6) / 7, cellH = 48, cellY = y + 32
    for (let lv = 1; lv <= 7; lv++) {
      const x = pad + inner + (lv - 1) * (cellW + gap)
      const on = codex.indexOf(lv) >= 0
      if (on) {
        ui.fillRR(ctx, x, cellY, cellW, cellH, 8, colors[lv])
        ui.strokeRR(ctx, x, cellY, cellW, cellH, 8, 'rgba(74,43,23,0.35)', 1.2)
      } else {
        ui.fillRR(ctx, x, cellY, cellW, cellH, 8, 'rgba(122,63,34,0.10)')
        ui.strokeRR(ctx, x, cellY, cellW, cellH, 8, lv === 7 ? '#d2882b' : 'rgba(122,63,34,0.25)', lv === 7 ? 2 : 1)
      }
      ui.text(ctx, on ? 'L' + lv : '?', x + cellW / 2, cellY + 18, {
        size: 13, weight: 'bold', color: on ? WARM.brownDeep : 'rgba(122,63,34,0.45)', align: 'center', baseline: 'middle'
      })
      ui.text(ctx, on ? names[lv] : (lv === 7 ? '目标' : '未解锁'), x + cellW / 2, cellY + 35, {
        size: 9, color: on ? 'rgba(74,43,23,0.85)' : 'rgba(122,63,34,0.5)', align: 'center', baseline: 'middle', maxWidth: cellW - 4
      })
    }
    this.L.cards.push({ type: 'codex', rect: { x: pad, y: y, w: cw, h: ch } })
    return y + ch + 10
  },

  // 出摊日历：近 7 天日期 + 当天最高等级（当天合成过一次就算出摊，无断签惩罚）
  renderCalendar(ctx, w, pad, y) {
    const cw = w - pad * 2, ch = 92
    ui.fillRR(ctx, pad, y, cw, ch, 14, WARM.card)
    ui.strokeRR(ctx, pad, y, cw, ch, 14, WARM.cardLine, 1.5)
    ui.text(ctx, '出摊日历', pad + 12, y + 17, { size: 13, weight: 'bold', color: WARM.brown, align: 'left', baseline: 'middle' })
    ui.text(ctx, '累计 ' + (store.state.mergeRuns || 0) + ' 局', pad + cw - 12, y + 17, {
      size: 12, color: WARM.brown, align: 'right', baseline: 'middle'
    })

    const days = store.state.mergeDays || {}
    const gap = 5, inner = 11
    const cellW = (cw - inner * 2 - gap * 6) / 7, cellH = 48, cellY = y + 32
    const now = new Date()
    for (let i = 0; i < 7; i++) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (6 - i))
      const key = d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2)
      let rec = days[key]
      if (typeof rec === 'number') rec = { out: rec > 0, runs: rec, best: 0 } // 兼容旧档
      const played = !!(rec && (rec.out || rec.runs > 0))
      const x = pad + inner + i * (cellW + gap)
      if (played) {
        ui.fillRR(ctx, x, cellY, cellW, cellH, 8, 'rgba(64,196,181,0.20)')
        ui.strokeRR(ctx, x, cellY, cellW, cellH, 8, '#2ea395', 1.5)
      } else {
        ui.fillRR(ctx, x, cellY, cellW, cellH, 8, 'rgba(122,63,34,0.08)')
        ui.strokeRR(ctx, x, cellY, cellW, cellH, 8, 'rgba(122,63,34,0.2)', 1)
      }
      // 第一行永远显示日期，第二行显示当天合成出的最高等级
      ui.text(ctx, (d.getMonth() + 1) + '/' + d.getDate(), x + cellW / 2, cellY + 16, {
        size: 11, color: played ? '#2ea395' : 'rgba(122,63,34,0.5)', align: 'center', baseline: 'middle'
      })
      ui.text(ctx, played ? (rec.best ? 'L' + rec.best : '出摊') : '·', x + cellW / 2, cellY + 34, {
        size: 12, weight: played ? 'bold' : '400', color: played ? WARM.brownDeep : 'rgba(122,63,34,0.4)', align: 'center', baseline: 'middle'
      })
    }
    this.L.cards.push({ type: 'calendar', rect: { x: pad, y: y, w: cw, h: ch } })
    return y + ch + 12
  },

  down(x, y) { this.press = { x: x, y: y } },
  move(x, y) {},

  up(x, y) {
    const start = this.press
    this.press = null
    if (!start || !this.L) return
    if (Math.abs(x - start.x) > 30 || Math.abs(y - start.y) > 30) return

    if (ui.hit(this.L.merge, x, y)) { SM.G.go('merge'); return }
    if (ui.hit(this.L.titleBtn, x, y)) { SM.G.go('titleShop'); return }
  }
}

SM.register('menu', scene)
module.exports = scene
