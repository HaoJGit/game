'use strict'
// 摊位升级 · 皮肤铺：用合成金币购买/装备合成页棋盘皮肤。
// 只改存档里 mergeCoins / ownedSkins / equippedSkin，不触碰旧经营系统的 money。

const SM = require('../scene.js')
const store = require('../store.js')
const ui = require('../ui.js')

// ============ 胖按钮 / 胖标题（沿用 menu.js 视觉规格） ============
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
function fatTitle(ctx, str, x, y, size) {
  ctx.font = 'bold ' + size + 'px sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'
  ctx.lineJoin = 'round'
  ctx.strokeStyle = '#4a2b17'
  ctx.lineWidth = Math.max(5, size * 0.16)
  ctx.strokeText(str, x, y)
  ctx.fillStyle = '#ffffff'
  ctx.fillText(str, x, y)
}

const SKINS = [
  { id: 'stall', name: '夜市摊', file: 'img/bg_board_stall.png' },
  { id: 'newyear', name: '新年', file: 'img/bg_board_newyear.png' },
  { id: 'snow', name: '雪夜', file: 'img/bg_board_snow.png' },
  { id: 'sakura', name: '樱花', file: 'img/bg_board_sakura.png' }
]

const imgs = {}
const imgState = {}
function ensureImg(key, path) {
  if (imgState[key]) return
  imgState[key] = 'loading'
  try {
    const im = wx.createImage()
    im.onload = function () { imgs[key] = im; imgState[key] = 'ok' }
    im.onerror = function () { imgState[key] = 'fail' }
    im.src = path
  } catch (e) { imgState[key] = 'fail' }
}
for (let i = 0; i < SKINS.length; i++) ensureImg('skin' + i, SKINS[i].file)

// 等比 contain 完整显示缩略图：皮肤是竖版构图，cover 会裁掉上下装饰；改为整张放进去。
function drawContain(ctx, im, x, y, w, h) {
  if (!im) return false
  const iw = im.width || im.naturalWidth
  const ih = im.height || im.naturalHeight
  if (!iw || !ih) return false
  const sc = Math.min(w / iw, h / ih)
  const dw = iw * sc, dh = ih * sc
  try { ctx.drawImage(im, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh); return true } catch (e) { return false }
}

const scene = {
  L: null,
  press: null,

  enter() { this.press = null; this.L = null },
  update() {},

  render(ctx) {
    const G = SM.G
    const w = G.W || 375, h = G.H || 667
    ui.bg(ctx, w, h)
    const pad = Math.round(w * 0.06)
    const L = this.L = { cards: {} }

    fatTitle(ctx, '摊位升级 · 皮肤铺', w / 2, 48, Math.min(24, Math.round(w * 0.062)))
    // 金币余额
    ui.fillRR(ctx, w / 2 - 66, 60, 132, 30, 15, 'rgba(255,217,122,0.14)')
    ui.strokeRR(ctx, w / 2 - 66, 60, 132, 30, 15, 'rgba(255,217,122,0.5)', 1.5)
    ui.text(ctx, '🪙 ' + store.state.mergeCoins, w / 2, 76, {
      size: 16, weight: 'bold', color: ui.PAL.gold, align: 'center', baseline: 'middle'
    })

    const equipped = store.state.equippedSkin
    const owned = store.state.ownedSkins || []
    const cardH = 112, gap = 10, cardTop = 104
    const cardW = w - pad * 2

    for (let i = 0; i < SKINS.length; i++) {
      const sk = SKINS[i]
      const cy = cardTop + i * (cardH + gap)
      const isOwned = owned.indexOf(sk.id) >= 0
      const isEquipped = equipped === sk.id

      // 卡片底板（暖色）
      ui.fillRR(ctx, pad, cy, cardW, cardH, 14, 'rgba(255,244,214,0.07)')
      ui.strokeRR(ctx, pad, cy, cardW, cardH, 14, isEquipped ? 'rgba(255,217,122,0.85)' : 'rgba(255,255,255,0.14)', isEquipped ? 2 : 1)

      // 缩略预览（cover 到卡片左侧）
      const tw = 66, th = 94
      const tx = pad + 9, ty = cy + 9
      ui.fillRR(ctx, tx, ty, tw, th, 8, '#fff6e8')
      if (!drawContain(ctx, imgs['skin' + i], tx, ty, tw, th)) {
        ui.fillRR(ctx, tx, ty, tw, th, 8, 'rgba(255,217,122,0.12)')
        ui.text(ctx, '加载中', tx + tw / 2, ty + th / 2, { size: 11, color: ui.PAL.dim, align: 'center', baseline: 'middle' })
      }
      ui.strokeRR(ctx, tx, ty, tw, th, 8, 'rgba(255,217,122,0.35)', 1)

      // 名称 + 状态
      const textX = tx + tw + 12
      ui.text(ctx, sk.name, textX, cy + 34, { size: 17, weight: 'bold', color: ui.PAL.text })
      let status, statusColor
      if (isEquipped) { status = '使用中'; statusColor = ui.PAL.gold }
      else if (isOwned) { status = '已拥有'; statusColor = ui.PAL.green }
      else {
        const price = store.SKIN_PRICES[sk.id]
        status = price + ' 金币'
        statusColor = store.state.mergeCoins >= price ? ui.PAL.amber : '#ff9a7a'
      }
      ui.text(ctx, status, textX, cy + 62, { size: 14, weight: 'bold', color: statusColor })

      // 操作按钮
      const bwx = w - pad - 78, bwy = cy + 38, bww = 68, bwh = 38
      let label, fill, dark, enabled = true
      if (isEquipped) { label = '使用中'; fill = '#5a5248'; dark = '#3a342c'; enabled = false }
      else if (isOwned) { label = '使用'; fill = '#3f7d5a'; dark = '#2c5a40' }
      else {
        const price = store.SKIN_PRICES[sk.id]
        const afford = store.state.mergeCoins >= price
        label = '购买'; fill = afford ? '#ff8a3d' : '#5a4a3a'; dark = afford ? '#d96f22' : '#3a2f24'; enabled = afford
      }
      fatBtn(ctx, bwx, bwy, bww, bwh, fill, dark, label, 14, { color: enabled ? '#fff' : '#cfc6b8' })
      L.cards[sk.id] = { x: bwx, y: bwy, w: bww, h: bwh, action: isEquipped ? 'none' : (isOwned ? 'use' : 'buy') }
    }

    // 底部返回
    L.back = fatBtn(ctx, pad, h - 60, 96, 40, '#3a3348', '#1c1726', '‹ 返回', 15)
    ui.text(ctx, '合成肠可赚金币', w - pad, h - 40, { size: 12, color: ui.PAL.dim, align: 'right', baseline: 'middle' })
  },

  down(x, y) { this.press = { x: x, y: y } },
  move(x, y) {},

  up(x, y) {
    if (!this.L) return
    const start = this.press
    this.press = null
    if (!start || Math.abs(x - start.x) > 30 || Math.abs(y - start.y) > 30) return

    if (ui.hit(this.L.back, x, y)) { SM.G.go('menu'); return }

    for (let i = 0; i < SKINS.length; i++) {
      const sk = SKINS[i]
      const r = this.L.cards[sk.id]
      if (r && ui.hit(r, x, y)) {
        if (r.action === 'buy') {
          if (store.buySkin(sk.id)) {
            SM.G.showText('购买成功！点「使用」换上' + sk.name)
          } else {
            SM.G.showText('金币不够，多合成几根肠')
          }
        } else if (r.action === 'use') {
          store.state.equippedSkin = sk.id
          store.save()
          SM.G.showText('已换上「' + sk.name + '」皮肤')
        }
        // 'none'（使用中）不响应
        return
      }
    }
  }
}

SM.register('skinShop', scene)
module.exports = scene
