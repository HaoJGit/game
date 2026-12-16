'use strict'
// 摊主图鉴场景：顾客 / 剧情

const SM = require('../scene.js')
const store = require('../store.js')
const ui = require('../ui.js')

const scene = {
  sc: new ui.Scroller(),
  tab: 'customer',
  L: null,
  press: null,

  enter() {
    this.sc.off = 0
    this.press = null
    this.tab = 'customer'
    this.guide = !store.state.guides.collection ? { idx: 0 } : null
  },
  update() {},
  leave() {},

  // 首次进入指引
  guideSteps() {
    const self = this
    return [
      {
        text: '顾客图鉴：卡片上写着解锁条件和小费倍率，倍率越高单笔越赚。注意——那个穿旧夹克的人只在还债日来，你要是老用快钱，他就不来了。',
        rect() {
          return self.L && self.L.guideCard && {
            x: self.L.guideCard.x, y: self.L.guideCard.y + self.sc.off,
            w: self.L.guideCard.w, h: self.L.guideCard.h
          }
        }
      },
      {
        text: '「记忆碎片」不再按天数自动送——它跟着你做过的事解锁：接了老刘的邀请、卖肠给那个人、还清第 5 期……点开每张卡能看到真实条件。8 块拼出你这一世的故事。',
        rect() { return self.L && self.L.tabs && self.L.tabs.story }
      }
    ]
  },
  finishGuide() {
    this.guide = null
    store.state.guides.collection = true
    store.save()
  },

  render(ctx) {
    const G = SM.G
    const w = G.W, h = G.H
    ui.bg(ctx, w, h)
    const pad = Math.round(w * 0.06)
    const topInset = 104
    const L = this.L = { btns: {}, tabs: {} }

    // 顶栏
    ctx.fillStyle = 'rgba(10,8,16,0.92)'
    ctx.fillRect(0, 0, w, topInset)
    ctx.strokeStyle = 'rgba(255,201,60,0.3)'
    ctx.beginPath()
    ctx.moveTo(0, 56)
    ctx.lineTo(w, 56)
    ctx.stroke()
    L.btns.back = ui.button(ctx, pad, 11, 74, 34, '← 返回', {
      bg: 'rgba(255,255,255,0.08)', border: 'rgba(255,255,255,0.25)', color: '#cfc3da', size: 13, radius: 17
    })
    ui.text(ctx, '摊 主 图 鉴', w / 2, 28, {
      size: 16, weight: 'bold', color: ui.PAL.gold, align: 'center', baseline: 'middle'
    })

    // 标签页
    const tabs = [
      { id: 'customer', label: '顾客图鉴' },
      { id: 'story', label: '记忆碎片' },
      { id: 'ach', label: '成就' }
    ]
    const tGap = 10
    const tw = (w - pad * 2 - tGap * (tabs.length - 1)) / tabs.length
    tabs.forEach((t, i) => {
      const x = pad + i * (tw + tGap)
      const on = this.tab === t.id
      L.tabs[t.id] = ui.button(ctx, x, 64, tw, 32, t.label, {
        bg: on ? 'rgba(255,201,60,0.18)' : 'rgba(255,255,255,0.07)',
        border: on ? 'rgba(255,201,60,0.6)' : 'rgba(255,255,255,0.12)',
        color: on ? ui.PAL.gold : ui.PAL.gray, size: 13, radius: 16
      })
    })

    // 内容（滚动）
    ctx.save()
    ctx.translate(0, this.sc.off)
    let y = topInset + 18

    if (this.tab === 'customer') {
      const gap = 12
      const cw = (w - pad * 2 - gap) / 2
      const ch = 176
      store.CUSTOMERS.forEach((c, i) => {
        const unlocked = store.state.unlockedCustomers.indexOf(c.id) >= 0
        const col = i % 2
        const row = Math.floor(i / 2)
        const x = pad + col * (cw + gap)
        const yy = y + row * (ch + gap)
        if (i === 0) L.guideCard = { x, y: yy, w: cw, h: ch } // 首张卡位置（指引用）
        ctx.save()
        if (!unlocked) ctx.globalAlpha = 0.5
        ui.fillRR(ctx, x, yy, cw, ch, 14, 'rgba(255,255,255,0.06)')
        ui.strokeRR(ctx, x, yy, cw, ch, 14, 'rgba(255,255,255,0.13)', 1)
        const ax = x + cw / 2
        const ay = yy + 44
        if (unlocked) {
          ui.drawFace(ctx, c, ax, ay, 26)
        } else {
          ctx.beginPath()
          ctx.arc(ax, ay, 26, 0, Math.PI * 2)
          ctx.fillStyle = '#2c2438'
          ctx.fill()
          ui.text(ctx, '？', ax, ay, {
            size: 24, color: '#6f6578', align: 'center', baseline: 'middle'
          })
        }
        ui.text(ctx, unlocked ? c.name : '？？？', ax, yy + 92, {
          size: 16, weight: 'bold', color: ui.PAL.text, align: 'center'
        })
        const hint = unlocked
          ? '一次点 ' + c.qty[0] + '~' + c.qty[1] + ' 根 · 耐心' + c.patience + 's'
          : c.hint
        const hintLines = ui.wrapLines(ctx, hint, cw - 24, 12)
        hintLines.forEach((ln, k) => {
          ui.text(ctx, ln, ax, yy + 118 + k * 18, {
            size: 12, color: ui.PAL.gray, align: 'center'
          })
        })
        if (unlocked) {
          ui.text(ctx, '小费 ×' + c.tip, ax, yy + ch - 18, {
            size: 13, color: ui.PAL.green, align: 'center'
          })
        }
        ctx.restore()
      })
      y += Math.ceil(store.CUSTOMERS.length / 2) * (ch + gap) + 20
    } else if (this.tab === 'story') {
      const FLAG_HINT = {
        liuInvited: '第 1 晚老刘邀请后解锁（选去看看或只卖肠都算）',
        exServed: '卖一根肠给「前世的自己」后解锁（第 6 天起）',
        tier5Paid: '还清第 5 期后解锁（终章前置）',
        heatHigh: '心魔过重时提前解锁（快钱还债太多）'
      }
      for (const st of store.STORIES) {
        const unlocked = store.state.unlockedStories.indexOf(st.id) >= 0
        const hint = st.need ? (FLAG_HINT[st.need] || '完成对应行为后解锁') : '第 ' + st.day + ' 天收摊后解锁'
        const body = unlocked ? st.text : hint
        const lines = ui.wrapLines(ctx, body, w - pad * 2 - 40, 13)
        const cardH = 66 + lines.length * 22
        ui.fillRR(ctx, pad, y, w - pad * 2, cardH, 14,
          unlocked ? 'rgba(255,255,255,0.06)' : 'rgba(255,255,255,0.03)')
        ui.strokeRR(ctx, pad, y, w - pad * 2, cardH, 14,
          unlocked ? 'rgba(255,140,200,0.35)' : 'rgba(255,255,255,0.1)', 1)
        ui.text(ctx, unlocked ? st.title : '未解锁', pad + 20, y + 32, {
          size: 16, weight: 'bold', color: unlocked ? ui.PAL.gold : ui.PAL.dim
        })
        lines.forEach((ln, i) => {
          ui.text(ctx, ln, pad + 20, y + 60 + i * 22, {
            size: 13, color: unlocked ? '#d9cfe4' : ui.PAL.dim
          })
        })
        y += cardH + 14
      }
      // 结局图鉴：明确标注解锁条件，避免玩家猜（阈值 [PLACEHOLDER] 待校准）
      y += 16
      ui.text(ctx, '—— 终章三分支 ——', w / 2, y, {
        size: 13, weight: 'bold', color: ui.PAL.gold, align: 'center', baseline: 'middle'
      })
      y += 16
      const END_HINT = [
        ['摊主线', '快钱占比 < 15% · 一根一根还到底'],
        ['平衡线', '快钱占比 15–40% · 赚的钱投回摊子'],
        ['赌徒线', '快钱占比 > 40% · 差一点就成了他']
      ]
      const cleared = store.state.debt.tier >= store.DEBT_TIERS.length
      const cur = store.state.ledger.hotRatio || 0
      for (const [name, cond] of END_HINT) {
        const isCur = cleared && (
          (name === '摊主线' && cur < 0.15) || (name === '平衡线' && cur >= 0.15 && cur <= 0.40) ||
          (name === '赌徒线' && cur > 0.40))
        ui.text(ctx, (isCur ? '✓ ' : '· ') + name + '：' + cond + (isCur ? '  ← 你的结局' : ''),
          pad + 20, y, { size: 12, color: isCur ? ui.PAL.green : ui.PAL.dim })
        y += 22
      }
      y += 10
    } else if (this.tab === 'ach') {
      // 成就页：夜市经营 + 暗盘成就（达成后永久点亮）
      const list = store.ACHIEVEMENTS
      const done = list.filter(a => store.state.unlockedAch.indexOf(a.id) >= 0).length
      ui.text(ctx, '已达成 ' + done + ' / ' + list.length + ' · 收摊与炒货都会解锁成就', w / 2, y + 10, {
        size: 12, weight: 'bold', color: ui.PAL.gold, align: 'center', baseline: 'middle'
      })
      y += 30
      for (const a of list) {
        const unlocked = store.state.unlockedAch.indexOf(a.id) >= 0
        const lines = ui.wrapLines(ctx, a.desc, w - pad * 2 - 96, 12)
        const cardH = Math.max(58, 26 + lines.length * 18 + 14)
        ui.fillRR(ctx, pad, y, w - pad * 2, cardH, 12,
          unlocked ? 'rgba(255,201,60,0.1)' : 'rgba(255,255,255,0.04)')
        ui.strokeRR(ctx, pad, y, w - pad * 2, cardH, 12,
          unlocked ? 'rgba(255,201,60,0.55)' : 'rgba(255,255,255,0.1)', 1.2)
        // 立体奖章：缎带 + 金色渐变章体 + 内环 + 星（未达成是灰色空章）
        const mx = pad + 34
        const my = y + cardH / 2 + 4
        ctx.fillStyle = unlocked ? '#e0452f' : 'rgba(255,255,255,0.14)'
        ctx.beginPath()
        ctx.moveTo(mx - 11, my - 24); ctx.lineTo(mx - 3, my - 14); ctx.lineTo(mx - 17, my - 14)
        ctx.closePath(); ctx.fill()
        ctx.beginPath()
        ctx.moveTo(mx + 11, my - 24); ctx.lineTo(mx + 17, my - 14); ctx.lineTo(mx + 3, my - 14)
        ctx.closePath(); ctx.fill()
        const mg = ctx.createRadialGradient(mx - 5, my - 5, 2, mx, my, 20)
        if (unlocked) {
          mg.addColorStop(0, '#fff3c9'); mg.addColorStop(0.55, '#ffd97a'); mg.addColorStop(1, '#d99a2b')
        } else {
          mg.addColorStop(0, 'rgba(255,255,255,0.14)'); mg.addColorStop(1, 'rgba(255,255,255,0.05)')
        }
        ctx.beginPath()
        ctx.arc(mx, my, 19, 0, Math.PI * 2)
        ctx.fillStyle = mg
        ctx.fill()
        ctx.strokeStyle = unlocked ? '#8a5a12' : 'rgba(255,255,255,0.2)'
        ctx.lineWidth = 2
        ctx.stroke()
        ctx.beginPath()
        ctx.arc(mx, my, 13, 0, Math.PI * 2)
        ctx.strokeStyle = unlocked ? 'rgba(255,255,255,0.8)' : 'rgba(255,255,255,0.14)'
        ctx.lineWidth = 1
        ctx.stroke()
        ui.text(ctx, unlocked ? '★' : '？', mx, my + 1, {
          size: 16, weight: 'bold', color: unlocked ? '#7a4a08' : ui.PAL.dim, align: 'center', baseline: 'middle'
        })
        ui.text(ctx, unlocked ? a.name : '？？？', mx + 28, y + 18, {
          size: 14, weight: 'bold', color: unlocked ? ui.PAL.gold : ui.PAL.dim
        })
        lines.forEach((ln, i) => {
          ui.text(ctx, ln, mx + 28, y + 40 + i * 18, {
            size: 12, color: unlocked ? '#d9cfe4' : ui.PAL.dim
          })
        })
        ui.text(ctx, unlocked ? '已达成 ✓' : '未达成', w - pad - 16, y + cardH / 2, {
          size: 12, weight: 'bold', color: unlocked ? ui.PAL.green : ui.PAL.dim, align: 'right', baseline: 'middle'
        })
        y += cardH + 10
      }
      y += 10
    }

    ctx.restore()
    this.sc.setMax(y, h)

    // 首次进入指引（最上层）
    if (this.guide) {
      const steps = this.guideSteps()
      const st = steps[this.guide.idx]
      this.L.guideSkip = ui.drawGuide(ctx, w, h, {
        text: st.text, rect: st.rect ? st.rect() : null, idx: this.guide.idx, total: steps.length, time: G.time
      })
    }
  },

  down(x, y) {
    this.sc.down(y)
    this.press = { x, y }
  },
  move(x, y) {
    if (this.guide) return
    this.sc.move(y)
  },
  up(x, y) {
    // 首次进入指引：接管点击
    if (this.guide) {
      const scrolled = this.sc.moved
      this.sc.up()
      if (!scrolled) {
        const start = this.press
        this.press = null
        if (start && Math.abs(x - start.x) <= 30 && Math.abs(y - start.y) <= 30) {
          const L = this.L
          const steps = this.guideSteps()
          if (L && L.guideSkip && ui.hit(L.guideSkip, x, y)) {
            this.finishGuide()
          } else {
            this.guide.idx++
            if (this.guide.idx >= steps.length) this.finishGuide()
          }
        }
      }
      return
    }
    const scrolled = this.sc.moved
    this.sc.up()
    if (scrolled) return
    const start = this.press
    this.press = null
    if (!start || !this.L) return
    if (Math.abs(x - start.x) > 30 || Math.abs(y - start.y) > 30) return

    const L = this.L
    if (ui.hit(L.btns.back, x, y)) { SM.G.go('menu'); return }
    for (const k in L.tabs) {
      if (ui.hit(L.tabs[k], x, y)) {
        this.tab = k
        this.sc.off = 0
        return
      }
    }
  }
}

SM.register('collection', scene)
module.exports = scene
