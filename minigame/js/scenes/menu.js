'use strict'
// 首页（用户拍板）：标题 + 金币称号条 + 出摊日历 + 开始摆摊入口。
// 通关进度（全服云统计）、合成图鉴均已删除；出摊日历读本地存档。
// 不再承载旧经营/债务剧情。换肤系统已删除。场景名保持 'menu'，供其它场景返回。

require('./gallery.js')
const skins = require('../skins.js')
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
// 目标进度卡高度（首页标题下方的空白填充）
const GOAL_CARD_H = 66
// 进度格配色：L1~L7 与图鉴一致，达成即点亮
const GOAL_COLORS = ['', '#f3e2c0', '#e9c98b', '#e3a978', '#d98850', '#cf6a3a', '#d33b26', '#ffd24a']

// 目标进度卡用的香肠贴纸：真实 PNG（用户拍板不用 AI 图），幂等加载、失败静默降级为文字兜底。
// 与 merge.js 各自持有一份缓存，wx.createImage 底层对同一路径共享解码，不会真正翻倍占内存。
const stickers = {}
const stickerState = {}
function ensureSticker(key, path) {
  if (stickerState[key]) return
  stickerState[key] = 'loading'
  try {
    const im = wx.createImage()
    im.onload = function () { stickers[key] = im; stickerState[key] = 'ok' }
    im.onerror = function () { stickerState[key] = 'fail' }
    im.src = path
  } catch (e) { stickerState[key] = 'fail' }
}
function ensureGoalStickers() {
  for (let lv = 1; lv <= 7; lv++) ensureSticker('lv' + lv, 'img/L' + lv + '.png')
}
// 等比 contain 绘制贴纸；返回是否成功（失败时调用方画文字兜底）
function drawSticker(ctx, key, x, y, w, h) {
  const im = stickers[key]
  if (!im) return false
  const iw = im.width || im.naturalWidth
  const ih = im.height || im.naturalHeight
  if (!iw || !ih) return false
  if (skins.sticker(ctx, key, x, y, w, h, im)) return true
  const s = Math.min(w / iw, h / ih)
  const dw = iw * s, dh = ih * s
  try { ctx.drawImage(im, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh); return true } catch (e) { return false }
}

const scene = {
  L: null,      // 布局矩形（每帧更新）
  press: null,  // 按下记录

  enter() {
    audio.setBgmScene('home') // 回首页切首页 BGM
    bg.load()                 // 加载新首页背景（幂等，bg.cover 需要）
    this.press = null
    this.L = null
    this.toast = null // 清掉上次的客服轻提示
  },
  update() {},

  render(ctx) {
    const G = SM.G
    const w = G.W || 375, h = G.H || 667
    ensureGoalStickers() // 进度卡香肠贴纸：幂等加载
    if (!bg.cover(ctx, 'home', w, h)) ui.bg(ctx, w, h) // 缺图暖色兜底，不留黑

    // 顶部柔和压暗，保证白字标题可读（对齐首页视觉规范，不出现暗色硬边）
    const shade = ctx.createLinearGradient(0, 0, 0, h * 0.34)
    shade.addColorStop(0, 'rgba(20,8,4,0.5)')
    shade.addColorStop(1, 'rgba(20,8,4,0)')
    ctx.fillStyle = shade
    ctx.fillRect(0, 0, w, h * 0.34)

    const pad = Math.round(w * 0.05)
    const L = this.L = { cards: [], btns: {} }
    // 标题位置保持不变（用户拍板），避开刘海/状态栏
    const topGap = Math.round(Math.min(h * 0.18, 150))
    // 游戏全称《重生之我在地摊卖淀粉肠》不能变：分两行居中显示，避免长标题溢出屏幕
    let y = topGap
    const tSize = Math.min(30, Math.round(w * 0.08))
    fatTitle(ctx, '重生之我在', w / 2, y, tSize)
    y += Math.round(tSize * 1.0)
    fatTitle(ctx, '地摊卖淀粉肠', w / 2, y, tSize)
    // 金币条+日历居中定位锚点固定，
    // 进度卡已移到日历下方，金币条/日历位置保持不动。
    const titleBottom = y + 12
    const btnH = h < 620 ? 40 : 46
    const blockH = 38 + 14 + 92 // 金币条 + 间距 + 日历卡
    const anchorBottom = Math.round(h - 165) // 固定参考锚点
    y = titleBottom + Math.max(14, Math.round((anchorBottom - titleBottom - blockH) / 2))

    // 金币 + 当前称号条（点右侧去称号铺）
    y = Math.min(y, h - blockH - GOAL_CARD_H - 2 * btnH - 94)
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
    y += pillH + 14

    // ===== 合成图鉴卡：用户拍板已删除（没啥用），不再绘制 =====

    // ===== 出摊日历卡 =====
    y = this.renderCalendar(ctx, w, pad, y)

    // ===== 合成传说肠目标进度卡：移到日历下方、开始摆摊上方 =====
    y = this.renderGoal(ctx, w, pad, y)

    // 开始摆摊主按钮：紧跟目标进度卡下方
    const bw = w - pad * 2
    const galleryY = y + 12
    const mergeY = galleryY + btnH + 12
    L.gallery = fatBtn(ctx, pad, galleryY, bw, btnH, '#975ac4', '#673e91', '图鉴', 16)
    L.merge = fatBtn(ctx, pad, mergeY, bw, btnH, '#40c4b5', '#2ea395', '开始摆摊', 16)

    // 反馈入口：抽象搞笑文案「联系卖肠的」，低调小文字按钮，点它进微信客服会话
    const fbY = mergeY + btnH + 16
    const fbLabel = '💬 有好想法？请联系卖肠的'
    const fbW = 190, fbH = 26
    const fbX = (w - fbW) / 2
    ui.fillRR(ctx, fbX, fbY, fbW, fbH, 13, 'rgba(74,43,23,0.32)')
    ui.text(ctx, fbLabel, w / 2, fbY + fbH / 2, {
      size: 12, color: '#fff3e0', align: 'center', baseline: 'middle', maxWidth: fbW - 12
    })
    L.service = { x: fbX, y: fbY, w: fbW, h: fbH }

    const tour = store.state.galleryTour
    if (tour === 'gallery' || tour === 'start') {
      const gallery = tour === 'gallery'
      const r = gallery ? L.gallery : L.merge
      ctx.fillStyle = 'rgba(24,14,31,0.62)'
      ctx.fillRect(0,0,w,h)
      fatBtn(ctx,r.x,r.y,r.w,r.h,gallery?'#975ac4':'#40c4b5',
        gallery?'#673e91':'#2ea395',gallery?'图鉴':'开始摆摊',16)
      ui.strokeRR(ctx,r.x-2,r.y-2,r.w+4,r.h+4,16,'#ffe094',2)
      const msg = gallery ? '点图鉴，用金币换皮肤' : '从第一关开始，做出生肠再去夜市'
      ui.fillRR(ctx,r.x,r.y-48,r.w,38,14,'#fff3df')
      ui.text(ctx,msg,w/2,r.y-29,{size:14,weight:'bold',color:'#6e3924',align:'center',baseline:'middle',maxWidth:r.w-22})
      ensureSticker('hand','img/pointHand.png')
      drawSticker(ctx,'hand',r.x+r.w-62,r.y+3,42,42)
    }
    // 轻提示（客服不可用/调用失败时）
    if (this.toast) {
      ui.fillRR(ctx, w / 2 - 110, h - 46, 220, 32, 16, 'rgba(74,43,23,0.9)')
      ui.text(ctx, this.toast, w / 2, h - 30, {
        size: 12, color: '#fff', align: 'center', baseline: 'middle'
      })
    }
  },

  // 目标进度卡：读本地图鉴 mergeCodex 的历史最高等级，L1~L7 香肠贴纸达成亮色、未达成灰显。
  // 标题用一根传说肠图标代替「距离传说肠」文字；纯展示，不写存档、不碰逻辑。
  renderGoal(ctx, w, pad, y) {
    const cw = w - pad * 2, ch = GOAL_CARD_H
    ui.fillRR(ctx, pad, y, cw, ch, 14, WARM.card)
    ui.strokeRR(ctx, pad, y, cw, ch, 14, WARM.cardLine, 1.5)
    const codex = store.state.mergeCodex || []
    const best = codex.length ? Math.max.apply(null, codex) : 0

    // 标题行：左侧一根传说肠图标 + 文案，右侧历史最高
    const iconKey = 'lv7'
    if (!drawSticker(ctx, iconKey, pad + 9, y + 6, 24, 24)) {
      ui.fillRR(ctx, pad + 12, y + 9, 18, 18, 9, GOAL_COLORS[7]) // 图标未加载的兜底
    }
    ui.text(ctx, '合成传说肠', pad + 38, y + 17, { size: 13, weight: 'bold', color: WARM.brown, align: 'left', baseline: 'middle' })
    ui.text(ctx, '最高 L' + best, pad + cw - 12, y + 17, { size: 12, color: WARM.brown, align: 'right', baseline: 'middle' })

    // 7 根香肠贴纸进度格：达成亮色、未达成灰显；贴纸缺失时降级为色块 + Ln 文字
    const gap = 5, inner = 11
    const cellW = (cw - inner * 2 - gap * 6) / 7, cellH = 30, cellY = y + 31
    for (let lv = 1; lv <= 7; lv++) {
      const x = pad + inner + (lv - 1) * (cellW + gap)
      const on = lv <= best
      ui.fillRR(ctx, x, cellY, cellW, cellH, 8, 'rgba(122,63,34,0.10)')
      ui.strokeRR(ctx, x, cellY, cellW, cellH, 8, lv === 7 ? '#d2882b' : 'rgba(122,63,34,0.22)', lv === 7 ? 2 : 1)
      if (!on) { // 未达成灰显：低透明度
        ctx.save && ctx.save()
        ctx.globalAlpha = 0.28
      }
      const drew = drawSticker(ctx, 'lv' + lv, x + 2, cellY + 2, cellW - 4, cellH - 4)
      if (!on) {
        ctx.globalAlpha = 1
        ctx.restore && ctx.restore()
      }
      if (!drew) {
        ui.text(ctx, 'L' + lv, x + cellW / 2, cellY + cellH / 2, {
          size: 11, weight: 'bold', color: on ? WARM.brownDeep : 'rgba(122,63,34,0.45)', align: 'center', baseline: 'middle'
        })
      }
    }
    this.L.cards.push({ type: 'goal', rect: { x: pad, y: y, w: cw, h: ch } })
    return y + ch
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

    const tour = store.state.galleryTour
    if (tour === 'gallery' && !ui.hit(this.L.gallery,x,y)) return
    if (tour === 'start') {
      if (!ui.hit(this.L.merge,x,y)) return
      store.state.galleryTour = 'done'
      store.save()
    }
    if (ui.hit(this.L.gallery, x, y)) { SM.G.go('gallery'); return }
    if (ui.hit(this.L.merge, x, y)) { SM.G.go('merge'); return }
    if (ui.hit(this.L.titleBtn, x, y)) { SM.G.go('titleShop'); return }
    if (ui.hit(this.L.service, x, y)) { this.openFeedback(); return }
  },

  // 打开微信客服会话：必须在 touchEnd 回调里调用（本方法由 up() 触发，天然满足）。
  // 后台需在公众平台开通「客服」并添加客服人员，否则玩家进会话无人接待。
  openFeedback() {
    if (!wx.openCustomerServiceConversation) {
      this.showToast('当前微信版本不支持客服，请升级微信')
      return
    }
    const self = this
    try {
      wx.openCustomerServiceConversation({
        sessionFrom: 'starch_sausage_home_feedback', // 后台可据此识别来源
        fail: function (err) {
          console.warn('[menu] 打开客服失败', err)
          self.showToast('暂时打不开反馈，稍后再试')
        }
      })
    } catch (e) {
      console.warn('[menu] 客服调用异常', e)
      this.showToast('暂时打不开反馈，稍后再试')
    }
  },

  showToast(msg) {
    const self = this
    this.toast = msg
    setTimeout(function () { if (self.toast === msg) self.toast = '' }, 1800)
  }
}

SM.register('menu', scene)
module.exports = scene
