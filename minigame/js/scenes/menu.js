'use strict'
// 极简商店页（用户拍板）：首页只作为从合成页返回的商店入口，不再承载旧经营/债务剧情。
// 仅两个入口：摊位升级·皮肤铺 / 继续合成。场景名保持 'menu'，供其它场景 G.go('menu') 返回。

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
    const shade = ctx.createLinearGradient(0, 0, 0, h * 0.42)
    shade.addColorStop(0, 'rgba(20,8,4,0.5)')
    shade.addColorStop(1, 'rgba(20,8,4,0)')
    ctx.fillStyle = shade
    ctx.fillRect(0, 0, w, h * 0.42)

    const pad = Math.round(w * 0.06)
    const L = this.L = {}
    // 游戏全称《重生之我在地摊卖淀粉肠》不能变：分两行居中显示，避免长标题溢出屏幕
    let y = Math.round(h * 0.15)
    const tSize = Math.min(34, Math.round(w * 0.09))
    fatTitle(ctx, '重生之我在', w / 2, y, tSize)
    y += Math.round(tSize * 1.05)
    fatTitle(ctx, '地摊卖淀粉肠', w / 2, y, tSize)
    y += 20

    // 金币条（合成金币，独立字段）
    const pillW = 168, pillH = 38
    ui.fillRR(ctx, w / 2 - pillW / 2, y, pillW, pillH, pillH / 2, 'rgba(255,243,224,0.92)')
    ui.strokeRR(ctx, w / 2 - pillW / 2, y, pillW, pillH, pillH / 2, WARM.cardLine, 1.5)
    ui.text(ctx, '🪙 金币 ' + store.state.mergeCoins, w / 2, y + pillH / 2, {
      size: 17, weight: 'bold', color: WARM.brown, align: 'center', baseline: 'middle'
    })
    y += pillH + 40

    // 两个胖按钮（商店入口 / 继续合成）
    const bw = w - pad * 2
    L.shop = fatBtn(ctx, pad, y, bw, 52, '#ff8a3d', '#d96f22', '摊位升级 · 皮肤铺', 17)
    y += 52 + 16
    L.merge = fatBtn(ctx, pad, y, bw, 52, '#40c4b5', '#2ea395', '继续合成', 18)
    y += 52 + 22

    // 小字提示
    ui.text(ctx, '合成赚金币 · 买皮肤装扮你的小摊', w / 2, y, {
      size: 13, color: 'rgba(255,243,224,0.9)', align: 'center', baseline: 'middle'
    })
  },

  down(x, y) { this.press = { x: x, y: y } },
  move(x, y) {},

  up(x, y) {
    const start = this.press
    this.press = null
    if (!start || !this.L) return
    if (Math.abs(x - start.x) > 30 || Math.abs(y - start.y) > 30) return

    if (ui.hit(this.L.shop, x, y)) { SM.G.go('skinShop'); return }
    if (ui.hit(this.L.merge, x, y)) { SM.G.go('merge'); return }
  }
}

SM.register('menu', scene)
module.exports = scene
