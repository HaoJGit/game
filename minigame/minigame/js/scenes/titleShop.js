'use strict'
// 称号铺（合成玩法）：用合成金币买纯装饰称号，首页与游玩界面都会展示，绝无数值加成。
// 金币还可买 L2/L3 投放物（那在合成页内），本页只管称号，两者不冲突。

const SM = require('../scene.js')
const store = require('../store.js')
const ui = require('../ui.js')

// 四档称号背景图（与合成场景共用同一套图）：卡片铺对应背景，纯装饰。
const TITLE_BG = {
  rookie: 'img/bg_rookie_v2.jpg',
  regular: 'img/bg_regular_v2.jpg',
  veteran: 'img/bg_veteran_v2.jpg',
  legend: 'img/bg_legend_v2.jpg'
}
const cardImgs = {}
function ensureCardImg(id) {
  if (cardImgs[id]) return
  try {
    const im = wx.createImage()
    im.onload = function () { cardImgs[id] = im }
    im.src = TITLE_BG[id]
  } catch (e) { /* 缺图静默兜底为纯色卡 */ }
}
// 卡片背景等比 cover 铺满圆角矩形（裁剪在圆角内，不溢出边框），返回是否绘制成功
function coverCard(ctx, im, x, y, w, h, r) {
  if (!im) return false
  const iw = im.width || im.naturalWidth, ih = im.height || im.naturalHeight
  if (!iw || !ih) return false
  const s = Math.max(w / iw, h / ih)
  const dw = iw * s, dh = ih * s
  try {
    ctx.save()
    ctx.beginPath()
    ctx.moveTo(x + r, y)
    ctx.arcTo(x + w, y, x + w, y + h, r)
    ctx.arcTo(x + w, y + h, x, y + h, r)
    ctx.arcTo(x, y + h, x, y, r)
    ctx.arcTo(x, y, x + w, y, r)
    ctx.closePath()
    ctx.clip()
    ctx.drawImage(im, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh)
    ctx.restore()
    return true
  } catch (e) { try { ctx.restore() } catch (_) {}; return false }
}

const WARM = {
  cream: '#fff3e0',
  brown: '#7a3f22',
  brownDeep: '#4a2b17',
  gold: '#ffd97a'
}

function fatBtn(ctx, x, y, w, h, fill, dark, label, size, opts) {
  const r = Math.min(14, Math.round(h * 0.36))
  ui.fillRR(ctx, x, y + 3, w, h, r, dark)
  ui.fillRR(ctx, x, y, w, h, r, fill)
  ui.strokeRR(ctx, x, y, w, h, r, (opts && opts.border) || 'rgba(0,0,0,0.22)', 2)
  ui.text(ctx, label, x + w / 2, y + h / 2 + 1, {
    size: size, weight: 'bold', color: (opts && opts.color) || '#fff', align: 'center', baseline: 'middle'
  })
  return { x: x, y: y, w: w, h: h }
}

const scene = {
  L: null,
  press: null,
  toast: '',

  enter() {
    this.press = null
    this.toast = ''
    this.modal = null
    for (const id in TITLE_BG) ensureCardImg(id)
  },
  update() {},
  leave() {},

  back() { SM.G.go('menu') },

  // 顶部返回 + 金币（金币条只读，展示当前持有）
  renderHeader(ctx, w) {
    const b = fatBtn(ctx, 12, 20, 54, 36, 'rgba(122,63,34,0.75)', 'rgba(74,43,23,0.85)', '‹', 24)
    const coin = fatBtn(ctx, w - 128, 20, 116, 36, 'rgba(255,243,224,0.92)', 'rgba(122,63,34,0.5)',
      '🪙 ' + store.state.mergeCoins, 15, { color: WARM.brown })
    return { back: b, coin: coin }
  },

  render(ctx) {
    const G = SM.G
    const w = G.W || 375, h = G.H || 667
    ui.bg(ctx, w, h)
    const L = this.L = { cards: [], btns: {} }
    const head = this.renderHeader(ctx, w)
    L.back = head.back

    ui.text(ctx, '称号铺', w / 2, 42, {
      size: 20, weight: 'bold', color: '#fff', align: 'center', baseline: 'middle'
    })
    ui.text(ctx, '逐级解锁 · 首页与游玩时可见', w / 2, 82, {
      size: 12, color: 'rgba(255,243,224,0.85)', align: 'center', baseline: 'middle'
    })

    const pad = 18
    const owned = store.state.ownedMergeTitles || ['rookie']
    const cur = store.state.mergeTitle
    const titles = store.MERGE_TITLES
    let y = 92
    const cardH = 118, gap = 10
    for (let i = 0; i < titles.length; i++) {
      const t = titles[i]
      const isOwned = owned.indexOf(t.id) >= 0
      const isCur = cur === t.id
      const unlocked = store.canBuyMergeTitle(t.id)
      const prevName = i > 0 ? titles[i - 1].name : ''
      // 卡片铺对应称号的背景图（纯装饰）；叠奶油半透明遮罩保证文字可读，缺图退回纯奶油底
      const cx = pad, cy = y, cw = w - pad * 2
      const drewBg = coverCard(ctx, cardImgs[t.id], cx, cy, cw, cardH, 14)
      if (drewBg) {
        // 浅奶油遮罩保证深棕文字始终可读；当前卡更不透明以突出，未拥有卡略透出场景
        ui.fillRR(ctx, cx, cy, cw, cardH, 14,
          isCur ? 'rgba(255,247,226,0.86)' : (isOwned ? 'rgba(255,243,224,0.80)' : 'rgba(255,243,224,0.72)'))
      } else {
        ui.fillRR(ctx, cx, cy, cw, cardH, 14,
          isCur ? 'rgba(255,247,226,0.97)' : 'rgba(255,243,224,0.9)')
      }
      ui.strokeRR(ctx, cx, cy, cw, cardH, 14,
        isCur ? WARM.gold : 'rgba(122,63,34,0.35)', isCur ? 2.5 : 1.5)

      // 称号名 + 装备标记
      ui.text(ctx, t.name, pad + 16, y + 30, {
        size: 17, weight: 'bold', color: WARM.brownDeep, align: 'left', baseline: 'middle'
      })
      if (isCur) {
        const tw = 40
        ui.fillRR(ctx, pad + 16 + 82, y + 19, tw, 22, 11, WARM.gold)
        ui.text(ctx, '使用中', pad + 16 + 82 + tw / 2, y + 30, {
          size: 11, weight: 'bold', color: WARM.brownDeep, align: 'center', baseline: 'middle'
        })
      }
      ui.text(ctx, t.desc, pad + 16, y + 56, {
        size: 12, color: 'rgba(122,63,34,0.8)', align: 'left', baseline: 'middle', maxWidth: w - pad * 2 - 32
      })
      // 特殊效果单独一行写清楚（烤肠传说：装备后开始摆摊直进第二关）
      if (t.effect) {
        ui.text(ctx, '✦ ' + t.effect, pad + 16, y + 78, {
          size: 11, weight: 'bold', color: '#b5672f', align: 'left', baseline: 'middle',
          maxWidth: w - pad * 2 - 124
        })
      }

      // 操作按钮：当前=禁用，已拥有=装备，未解锁=锁定，已解锁=购买（价）
      let label, fill, dark
      if (isCur) { label = '当前称号'; fill = '#cbb99c'; dark = '#a99681' }
      else if (isOwned) { label = '装备'; fill = '#40c4b5'; dark = '#2ea395' }
      else if (!unlocked) { label = '🔒 未解锁'; fill = '#c7b7a3'; dark = '#a89681' }
      else { label = '🪙 ' + t.price; fill = '#ff8a3d'; dark = '#d96f22' }
      const bw = 92, bh = 36
      const bx = w - pad - bw - 12, by = y + cardH - bh - 14
      const btn = fatBtn(ctx, bx, by, bw, bh, fill, dark, label, 14)
      L.cards.push({ id: t.id, owned: isOwned, cur: isCur, unlocked: unlocked,
        prevName: prevName, price: t.price, btn: btn })
      y += cardH + gap
    }

    // 底部说明
    ui.text(ctx, '称号逐级解锁，烤肠的还是那个味儿～', w / 2, h - 30, {
      size: 12, color: 'rgba(255,243,224,0.85)', align: 'center', baseline: 'middle'
    })

    // 确认弹窗（购买）
    if (this.modal) this.renderModal(ctx, w, h)
    // toast：统一贴顶部（画在弹窗遮罩之上），不再放底部
    if (this.toast) {
      ui.fillRR(ctx, w / 2 - 100, 88, 200, 32, 16, 'rgba(74,43,23,0.94)')
      ui.strokeRR(ctx, w / 2 - 100, 88, 200, 32, 16, '#ffd97a', 1.5)
      ui.text(ctx, this.toast, w / 2, 104, {
        size: 12, weight: 'bold', color: '#fff', align: 'center', baseline: 'middle', maxWidth: 180
      })
    }
  },

  renderModal(ctx, w, h) {
    const m = this.modal
    ui.fillRR(ctx, 0, 0, w, h, 0, 'rgba(20,8,4,0.55)')
    const cw = w - 56, ch = 176, cx = 28, cy = h / 2 - ch / 2
    ui.fillRR(ctx, cx, cy, cw, ch, 18, WARM.cream)
    ui.strokeRR(ctx, cx, cy, cw, ch, 18, WARM.brown, 2.5)
    ui.text(ctx, m.title, w / 2, cy + 38, {
      size: 18, weight: 'bold', color: WARM.brownDeep, align: 'center', baseline: 'middle'
    })
    for (let i = 0; i < m.lines.length; i++) {
      ui.text(ctx, m.lines[i], w / 2, cy + 74 + i * 22, {
        size: 13, color: WARM.brown, align: 'center', baseline: 'middle'
      })
    }
    const bw = (cw - 44) / 2, bh = 38, by = cy + ch - bh - 18
    const no = fatBtn(ctx, cx + 16, by, bw, bh, '#cbb99c', '#a99681', m.noLabel || '再想想', 14)
    const yes = fatBtn(ctx, cx + 28 + bw, by, bw, bh, m.yesFill || '#ff8a3d', m.yesDark || '#d96f22', m.yesLabel, 14)
    this.L.modalBtns = { no: no, yes: yes }
  },

  down(x, y) { this.press = { x: x, y: y } },
  move(x, y) {},
  up(x, y) {
    const start = this.press
    this.press = null
    if (!start || !this.L) return
    if (Math.abs(x - start.x) > 30 || Math.abs(y - start.y) > 30) return

    // 弹窗优先
    if (this.modal) {
      const mb = this.L.modalBtns
      if (mb) {
        if (ui.hit(mb.no, x, y)) { this.modal = null; return }
        if (ui.hit(mb.yes, x, y)) { const fn = this.modal.onYes; this.modal = null; if (fn) fn(); return }
      }
      return
    }
    if (ui.hit(this.L.back, x, y)) { this.back(); return }
    for (let i = 0; i < this.L.cards.length; i++) {
      const c = this.L.cards[i]
      if (!ui.hit(c.btn, x, y)) continue
      if (c.cur) { this.showToast('已经是当前称号啦'); return }
      if (c.owned) {
        if (store.equipMergeTitle(c.id)) this.showToast('已换上「' + this.titleName(c.id) + '」')
        return
      }
      // 递进购买：必须先买上一档，不可跳级
      if (!c.unlocked) {
        this.showToast('要先买「' + c.prevName + '」才能解锁哦')
        return
      }
      // 未拥有：确认购买
      const self = this
      const id = c.id, price = c.price, name = this.titleName(id)
      const affordable = store.state.mergeCoins >= price
      const def = (function () {
        const list = store.MERGE_TITLES
        for (let k = 0; k < list.length; k++) if (list[k].id === id) return list[k]
        return null
      })()
      this.modal = {
        title: affordable ? '买下「' + name + '」？' : '金币不够',
        lines: affordable
          ? ['花 ' + price + ' 金币，换个响亮名头', def && def.effect ? def.effect : '只是好看，不加成任何数值']
          : ['还差 ' + (price - store.state.mergeCoins) + ' 金币', '去合成几根肠再来吧～'],
        noLabel: '再想想',
        yesLabel: affordable ? '买！' : '知道了',
        yesFill: affordable ? '#ff8a3d' : '#cbb99c',
        yesDark: affordable ? '#d96f22' : '#a99681',
        onYes: function () {
          if (!affordable) return
          if (store.buyMergeTitle(id)) self.showToast('买下了！已换上「' + name + '」')
        }
      }
      return
    }
  },

  titleName(id) {
    const titles = store.MERGE_TITLES
    for (let i = 0; i < titles.length; i++) if (titles[i].id === id) return titles[i].name
    return id
  },

  showToast(msg) {
    const self = this
    this.toast = msg
    setTimeout(function () { if (self.toast === msg) self.toast = '' }, 1600)
  }
}

SM.register('titleShop', scene)
module.exports = scene
