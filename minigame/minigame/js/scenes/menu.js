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
    this.taskPanel = false // 每日任务弹层默认关闭
  },
  update(dt) {
    this.gt = (this.gt || 0) + (dt || 0)
  },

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
    // 标题不动，标题以下所有模块（金币条/日历/目标卡/按钮/反馈入口）再整体上移 15px（累计上移 25px）
    y = titleBottom - 25 + Math.max(14, Math.round((anchorBottom - titleBottom - blockH) / 2))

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
      // 图鉴 / 开始摆摊两处引导手指左右来回摆动，提示可点（始终留在按钮左半边，不压文字）
      const swing = Math.sin((this.gt || 0) * 4) * 12
      drawSticker(ctx,'hand',r.x+20+swing,r.y+3,42,42)
    }
    if (this.taskPanel) this.renderTaskPanel(ctx, w, h)
    // 轻提示画在遮罩/面板之上：任务面板打开时贴顶部，不在底部被遮罩压暗
    this.renderToast(ctx, w, h)
  },

  renderToast(ctx, w, h) {
    if (!this.toast) return
    // 任务面板打开时紧贴面板顶端上方 6px（随面板位置自适应，不再压住首页标题）
    const panelTop = Math.round((h - 380) / 2)
    const ty = this.taskPanel ? Math.max(100, panelTop - 38) : 76
    ui.fillRR(ctx, w / 2 - 110, ty, 220, 32, 16, 'rgba(74,43,23,0.94)')
    ui.strokeRR(ctx, w / 2 - 110, ty, 220, 32, 16, '#ffd97a', 1.5)
    ui.text(ctx, this.toast, w / 2, ty + 16, {
      size: 12, weight: 'bold', color: '#fff', align: 'center', baseline: 'middle', maxWidth: 200
    })
  },

  // 每日摆摊任务面板：点出摊日历卡展开，不新增首页独立按钮
  renderTaskPanel(ctx, w, h) {
    const sum = store.dailySummary()
    ctx.save()
    ctx.fillStyle = 'rgba(74,43,23,0.55)'
    ctx.fillRect(0, 0, w, h)
    const cw = w - 44, ch = 380, x = 22, y = Math.round((h - ch) / 2)
    ui.fillRR(ctx, x, y, cw, ch, 20, '#fffaf0')
    ui.strokeRR(ctx, x, y, cw, ch, 20, '#7a3f22', 2)
    ui.text(ctx, '📋 每日任务', w / 2, y + 36, {
      size: 20, weight: 'bold', color: '#7a3f22', align: 'center', baseline: 'middle'
    })
    ui.text(ctx, '完成 ' + sum.done + '/' + sum.total + ' · 达成后点「领取」', w / 2, y + 64, {
      size: 12, color: '#8a5a2b', align: 'center', baseline: 'middle'
    })
    this.L.taskClaimBtns = []
    for (let i = 0; i < sum.items.length; i++) {
      const it = sum.items[i]
      const ry = y + 88 + i * 62
      ui.fillRR(ctx, x + 16, ry, cw - 32, 54, 12, it.claimed ? 'rgba(47,179,122,0.16)' : 'rgba(122,63,34,0.07)')
      ui.strokeRR(ctx, x + 16, ry, cw - 32, 54, 12, it.claimed ? '#2fb37a' : 'rgba(122,63,34,0.22)', 1)
      ui.text(ctx, (it.done ? '✅ ' : '▫️ ') + it.label, x + 28, ry + 18, {
        size: 13, weight: 'bold', color: it.claimed ? '#2f7a4a' : '#4a3520',
        align: 'left', baseline: 'middle', maxWidth: cw - 186
      })
      ui.text(ctx, '+' + it.reward + '金币', x + cw - 94, ry + 18, {
        size: 11, weight: 'bold', color: '#b5672f', align: 'right', baseline: 'middle'
      })
      const tx = x + 28, ty = ry + 39, tw = cw - 159
      ui.fillRR(ctx, tx, ty, tw, 8, 4, 'rgba(122,63,34,0.16)')
      if (it.progress > 0) ui.fillRR(ctx, tx, ty, Math.max(4, tw * Math.min(1, it.progress / it.target)), 8, 4, it.done ? '#2fb37a' : '#ff9a4d')
      ui.text(ctx, Math.min(it.progress, it.target) + '/' + it.target, x + cw - 94, ty + 4, {
        size: 11, color: '#8a5a2b', align: 'right', baseline: 'middle'
      })
      // 每条任务右侧「领取」按钮：与「知道啦」同款立体胖按钮，暖奶油底避免撞绿色卡片
      const cb = { x: x + cw - 84, y: ry + 6, w: 58, h: 26, id: it.id }
      this.L.taskClaimBtns.push(cb)
      const ready = it.done && !it.claimed
      fatBtn(ctx, cb.x, cb.y, cb.w, cb.h,
        ready ? '#ff9a4d' : (it.claimed ? '#f3e4cd' : '#e6d9c8'),
        ready ? '#c9601f' : (it.claimed ? '#c9a67c' : '#b9a79a'),
        it.claimed ? '已领' : '领取', 12, {
          border: ready ? '#c9601f' : 'rgba(122,63,34,0.28)',
          color: ready ? '#fff' : (it.claimed ? '#7a3f22' : '#8a7563')
        })
    }
    const by = y + 88 + sum.items.length * 62 + 6
    ui.fillRR(ctx, x + 16, by, cw - 32, 36, 10, sum.bonusClaimed ? 'rgba(47,179,122,0.16)' : (sum.bonusReady ? 'rgba(255,210,74,0.4)' : 'rgba(255,210,74,0.20)'))
    ui.text(ctx, sum.bonusClaimed ? '🎁 全完成奖励已领取'
      : (sum.bonusReady ? '🎁 全部完成，可领额外奖励' : '🎁 3 条都领取后额外 +' + sum.bonus + ' 金币'),
      x + 28, by + 18, { size: 12, weight: 'bold', color: '#7a3f22', align: 'left', baseline: 'middle', maxWidth: cw - 135 })
    const bb = { x: x + cw - 84, y: by + 2, w: 58, h: 26 }
    this.L.taskBonusBtn = bb
    fatBtn(ctx, bb.x, bb.y, bb.w, bb.h,
      sum.bonusReady ? '#ff9a4d' : (sum.bonusClaimed ? '#f3e4cd' : '#e6d9c8'),
      sum.bonusReady ? '#c9601f' : (sum.bonusClaimed ? '#c9a67c' : '#b9a79a'),
      sum.bonusClaimed ? '已领' : '领取', 12, {
        border: sum.bonusReady ? '#c9601f' : 'rgba(122,63,34,0.28)',
        color: sum.bonusReady ? '#fff' : (sum.bonusClaimed ? '#7a3f22' : '#8a7563')
      })
    const btn = fatBtn(ctx, w / 2 - 60, by + 44, 120, 40, '#ff9a4d', '#c9601f', '知道啦', 15)
    this.L.taskClose = btn
    this.L.taskBox = { x: x, y: y, w: cw, h: ch }
    ctx.restore()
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
    const sum = store.dailySummary()
    ui.text(ctx, '📋 每日任务 ' + sum.done + '/' + sum.total + ' ›', pad + cw - 12, y + 17, {
      size: 12, weight: 'bold', color: '#b5672f', align: 'right', baseline: 'middle'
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

    if (this.taskPanel) {
      for (let i = 0; i < (this.L.taskClaimBtns || []).length; i++) {
        const cb = this.L.taskClaimBtns[i]
        if (!ui.hit(cb, x, y)) continue
        const got = store.claimDailyTask(cb.id)
        if (got > 0) { audio.play('perfect'); this.showToast('领取成功 +' + got + '金币') }
        else this.showToast('任务还没完成哦')
        return
      }
      if (ui.hit(this.L.taskBonusBtn, x, y)) {
        const bonus = store.claimDailyBonus()
        if (bonus > 0) { audio.play('perfect'); this.showToast('全完成奖励 +' + bonus + '金币') }
        else this.showToast('3 条任务都领取后才能拿哦')
        return
      }
      if (ui.hit(this.L.taskClose, x, y) || !ui.hit(this.L.taskBox, x, y)) this.taskPanel = false
      return
    }
    // 点出摊日历卡展开今日任务
    for (let i = 0; i < (this.L.cards || []).length; i++) {
      const c = this.L.cards[i]
      if (c.type === 'calendar' && ui.hit(c.rect, x, y)) {
        store.dailySummary()
        this.taskPanel = true
        return
      }
    }

    const tour = store.state.galleryTour
    if (tour === 'gallery' && !ui.hit(this.L.gallery,x,y)) return
    if (tour === 'start') {
      if (!ui.hit(this.L.merge,x,y)) return
      store.state.galleryTour = 'done'
      store.save()
    }
    if (ui.hit(this.L.gallery, x, y)) { SM.G.go('gallery'); return }
    if (ui.hit(this.L.merge, x, y)) {
      // 装备「烤肠传说」后，「开始摆摊」直接进入第二关（正式夜市）
      SM.G.go('merge', store.isLegendEquipped() ? { startLevel: 2 } : {})
      return
    }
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
