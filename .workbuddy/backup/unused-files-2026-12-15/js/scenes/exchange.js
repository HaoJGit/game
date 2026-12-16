'use strict'
// 清晨 · 暗盘交易所（老刘的炸串摊后屋）—— 简化版 UI
// 点行情行 → 行内展开「买1 / 买10 / 全卖」；出摊按钮固定底部（滚动区预留，永不重叠）
// 晨报是可关闭的卡片（不是弹窗，避免和新手指引抢点击）

const SM = require('../scene.js')
const store = require('../store.js')
const ui = require('../ui.js')
const audio = require('../audio.js')

const UP = '#ff5a4e'     // 红涨
const DOWN = '#3ecf7a'   // 绿跌

function vibrate(type) {
  try { wx.vibrateShort({ type: type || 'light' }) } catch (e) { /* 忽略 */ }
}

function pctOf(id) {
  const m = store.state.market
  const cur = m.prices[id], prev = m.prev[id]
  if (!cur || !prev) return 0
  return (cur - prev) / prev
}

function fmtPct(p) {
  return (p >= 0 ? '+' : '') + (Math.round(p * 1000) / 10).toFixed(1) + '%'
}

const CAT_TITLES = {
  A: 'A 档 · 联动生意',
  B: 'B 档 · 妖货',
  C: 'C 档 · 大宗'
}

const scene = {
  sc: new ui.Scroller(),
  L: null,
  press: null,
  sel: null,        // 选中的商品 id（行内展开交易按钮）
  catFilter: 'ALL', // 行情分类筛选：ALL / A / B / C（40 种分档，避免长列表找不到货）
  holdOpen: false,  // 持仓明细展开开关
  modal: null,      // 仅用于破产/死线/逾期重置（阻塞型）
  newsPopup: null,  // 每日新闻弹窗（进入暗盘必弹，点按钮/遮罩关闭）
  report: null,     // 晨报卡片数据（可点关闭）
  banner: null,     // 大赚演出
  particles: [],
  msg: null,
  guide: null,

  enter() {
    const res = store.morningTick()
    // 从首页「下一天」等路径触发的重置判定：morningTick 已跑过（fresh=false），但重置标记还挂着
    if (!res.fresh && store.state.market.resetPending) {
      res.reset = true
      res.reason = store.state.market.resetPending
    }
    this.afterMorning(res)
    if (!res.reset) store.state.market.resetPending = null
    this.sc.off = 0
    this.sel = null
    this.catFilter = 'ALL' // 每次进入默认看全部，保证新手指引能定位到大豆/淀粉
    this.holdOpen = true // 持仓明细默认展开
    this.modal = null
    this.banner = null
    this.particles = []
    this.msg = null
    this.guide = !store.state.guides.exchange ? { idx: 0 } : null
    // 每日新闻弹窗：有新手引导时不弹（等引导结束再弹）；无引导时当天首次进入弹
    this.newsPopup = null
    this.maybeShowNews()
    audio.setBgmScene('trade') // 紧张交易 BGM
    store.save()
  },

  // 当天首次进入（且无引导、无阻塞弹窗）才弹新闻，弹出即标记，同一天不再重复
  maybeShowNews() {
    if (this.guide || this.pendingReset || this.modal) return
    const day = store.state.day
    if (store.state.market.newsPopupDay === day) return
    this.newsPopup = { day, news: (store.state.market.news || []).slice(), L: null }
    store.state.market.newsPopupDay = day
  },
  update(dt) {
    this.tick(dt || 0.016)
  },
  leave() {
    audio.setBgmScene('cute') // 离开交易所回到可爱日常 BGM
  },

  afterMorning(res) {
    if (res.reset) {
      this.report = null
      this.pendingReset = res.reason
    } else if (store.isBankrupt()) {
      this.report = null
      this.pendingReset = 'bankrupt'
    } else if (res.fresh && (res.interest > 0 || res.repaid || res.overdue || res.news)) {
      this.report = res
    } else {
      this.report = null
    }
  },

  guideSteps() {
    const self = this
    return [
      {
        text: '① 欢迎来到暗盘交易所（凌晨 0-6 点营业）。先看「今晨行情板」：红涨绿跌。老刘的话听一半——感叹号越多越假。',
        rect() { const r = self.L && self.L.gNews; return r && { x: r.x, y: r.y, w: r.w, h: r.h, content: true } }
      },
      {
        text: '② 点任意一行商品，行内直接展开「买 1 份 / 买 10 份 / 全卖」三个按钮，不用二次确认。',
        rect() { const r = self.L && (self.L.rows['starch'] || self.L.gFirstRow); return r && { x: r.x, y: r.y, w: r.w, h: r.h, content: true } }
      },
      {
        text: '③ 看上面这行大豆——老刘已经替你按了「买入 1 份」，连茶水费都是他出，这单算请客。',
        rect() { const r = self.L && (self.L.rows['soybean'] || self.L.gFirstRow); return r && { x: r.x, y: r.y, w: r.w, h: r.h, content: true } },
        auto: 'buy'
      },
      {
        text: '④ 「我的持仓」实时显示你买的货：数量、市值、浮动盈亏。点一下展开明细，行尾可一键「全卖」及时收手。',
        rect() { const r = self.L && self.L.gHold; return r && { x: r.x, y: r.y, w: r.w, h: r.h, content: true } }
      },
      {
        text: '⑤ 看完行情就点右下角「今晚出摊」。记住：还债靠卖肠，暗盘只是助攻——仓位别超过睡觉钱。',
        rect() { return self.L && self.L.gDepart }
      }
    ]
  },
  finishGuide() {
    this.guide = null
    store.state.guides.exchange = true
    this.maybeShowNews() // 引导结束后，当天若还没弹过新闻就弹
    store.save()
  },

  // ---------- 交易（简化：买1 / 买10(最大) / 全卖） ----------
  buyN(id, wantN) {
    const g = store.goodById(id)
    const p = store.state.market.prices[id] || g.base
    const maxBuy = Math.max(0, Math.min(
      Math.floor((store.state.money * 0.8) / (p * 1.015)),
      store.goodsCap() - store.totalShares()
    ))
    const n = Math.min(wantN, maxBuy)
    if (n <= 0) {
      this.msg = { text: maxBuy <= 0 ? '买不动了（现金 80% 上限 / 仓库满）' : '现金不够', color: '#ff8a80', life: 1.8 }
      return
    }
    const r = store.buyGood(id, n)
    if (r.ok) {
      vibrate('light')
      audio.play('cash')
      // 老刘请客：第一次买大豆，第一份免单（含茶水费他出）
      if (id === 'soybean' && !store.state.market.liuTreated) {
        store.state.market.liuTreated = true
        const treat = Math.round((store.state.market.prices[id] || g.base) * 1.015 * 100) / 100
        store.state.money = Math.round((store.state.money + Math.min(treat, r.total)) * 100) / 100
        this.msg = { text: '老刘请客：第一份大豆他买单！', color: '#ffd97a', life: 2.2 }
      } else {
        this.msg = { text: '买入 ' + n + ' 份「' + g.name + '」', color: '#ffd97a', life: 1.8 }
      }
      store.checkUnlocks()
      store.save()
    } else {
      this.msg = { text: r.msg, color: '#ff8a80', life: 1.8 }
    }
  },
  sellAll(id) {
    const have = store.state.market.holdings[id] || 0
    if (have <= 0) {
      this.msg = { text: '这个没有持仓', color: '#ff8a80', life: 1.6 }
      return
    }
    const r = store.sellGood(id, have)
    if (r.ok) {
      vibrate('medium')
      audio.play('cash')
      if (r.bigWin) {
        this.bigWinShow(r)
      } else {
        this.msg = {
          text: '清仓「' + store.goodById(id).name + '」' + (r.pnl >= 0 ? '赚 ' : '亏 ') + Math.abs(Math.round(r.pnl * 10) / 10) + ' 元',
          color: r.pnl >= 0 ? UP : DOWN, life: 2
        }
      }
      store.checkUnlocks()
      store.save()
    }
  },

  // ---------- 每日新闻弹窗（进入暗盘必弹，醒目 + 可点遮罩/按钮关闭） ----------
  drawNewsPopup(ctx, w, h) {
    const p = this.newsPopup
    const news = p.news
    const pad = Math.round(w * 0.05)
    const bw = w - pad * 2
    const innerW = bw - 36

    // 先把每条新闻折好行，算出卡片高度
    const cards = []
    for (const n of news) {
      const lines = ui.wrapLines(ctx, n.t, innerW - 20, 13)
      const tag = n.rumor ? '传闻 · 真假难辨' : (n.type || '消息')
      const ch = 10 + 16 + lines.length * 19 + 10
      cards.push({ n, lines, tag, h: ch })
    }
    if (!cards.length) cards.push({ n: null, lines: ['今晨没有消息，各行小幅晃动。'], tag: '今  晨', h: 10 + 16 + 19 + 10 })

    const titleH = 62
    const footH = 74
    const gap = 8
    let bh = titleH + 10
    for (const c of cards) bh += c.h + gap
    bh += footH - gap
    bh = Math.min(bh, h - 40)
    const bx = pad, by = (h - bh) / 2

    // 遮罩
    ctx.fillStyle = 'rgba(0,0,0,0.78)'
    ctx.fillRect(0, 0, w, h)
    // 卡片
    ui.fillRR(ctx, bx, by, bw, bh, 16, '#161d17')
    ui.strokeRR(ctx, bx, by, bw, bh, 16, 'rgba(255,201,60,0.7)', 2)
    ctx.fillStyle = 'rgba(255,201,60,0.85)'
    ctx.fillRect(bx + 18, by, bw - 36, 2)

    // 标题
    ui.text(ctx, '今 晨 行 情', w / 2, by + 26, { size: 19, weight: 'bold', color: '#ffd97a', align: 'center' })
    ui.text(ctx, '第 ' + p.day + ' 天 · 老刘的话，听一半', w / 2, by + 46, {
      size: 11, color: 'rgba(220,210,190,0.7)', align: 'center'
    })

    let cy = by + titleH + 4
    for (const c of cards) {
      const rumor = c.n && c.n.rumor
      // 卡纸底：传闻用暖红，普通消息用浅金
      ui.fillRR(ctx, bx + 18, cy, innerW, c.h, 10,
        rumor ? 'rgba(180,70,60,0.18)' : 'rgba(255,255,255,0.05)')
      ui.strokeRR(ctx, bx + 18, cy, innerW, c.h, 10,
        rumor ? 'rgba(255,138,128,0.4)' : 'rgba(255,255,255,0.1)', 1)
      // 类型标签
      ui.text(ctx, c.tag, bx + 30, cy + 15, {
        size: 10, weight: 'bold', color: rumor ? '#ff9a8a' : '#c9bfa9'
      })
      // 正文
      c.lines.forEach((ln, i) => {
        ui.text(ctx, ln, bx + 30, cy + 34 + i * 19, { size: 13, color: '#f0e6d0' })
      })
      cy += c.h + gap
    }

    // 底部按钮
    const fbY = by + bh - 58
    const btnW = bw - 36
    p.L = { box: { x: bx, y: by, w: bw, h: bh }, btn: ui.button(ctx, bx + 18, fbY, btnW, 40,
      '知道了 · 去看行情', { bg: '#b8860b', border: '#ffd97a', color: '#fff', size: 15, radius: 12 }) }
  },

  // ---------- 渲染 ----------
  // 顶栏：实底背景 + 标题 + 余额/还款 chips（在滚动内容之后绘制，绝不透底重叠）
  drawTopbar(ctx, w, h, pad, L) {
    // 顶栏：暖金渐变底 + 上下金线（比纯色更有质感）
    const tg = ctx.createLinearGradient(0, 0, 0, 94)
    tg.addColorStop(0, '#1a2e22')
    tg.addColorStop(1, '#0b1712')
    ctx.fillStyle = tg
    ctx.fillRect(0, 0, w, 94)
    ctx.fillStyle = 'rgba(255,201,60,0.5)'
    ctx.fillRect(0, 0, w, 2)
    ctx.strokeStyle = 'rgba(255,201,60,0.25)'
    ctx.beginPath(); ctx.moveTo(pad, 92); ctx.lineTo(w - pad, 92); ctx.stroke()

    ui.text(ctx, '暗  盘', w / 2, 26, { size: 21, weight: 'bold', color: '#ffd97a', align: 'center' })
    ui.text(ctx, '老刘的炸串摊 · 后屋交易时段', w / 2, 46, { size: 10, color: 'rgba(220,210,190,0.55)', align: 'center' })
    L.btns.help = ui.button(ctx, w - pad - 44, 14, 44, 26, '? 帮助', {
      bg: 'rgba(255,255,255,0.06)', border: 'rgba(255,201,60,0.35)', color: '#ffd97a', size: 12, radius: 8
    })
    const st = store.debtStatus()
    ui.fillRR(ctx, pad, 58, 118, 26, 13, 'rgba(255,255,255,0.07)')
    ui.text(ctx, '余额 ¥' + (Math.round(store.state.money * 10) / 10), pad + 59, 71, {
      size: 12, weight: 'bold', color: '#ffe9a8', align: 'center', baseline: 'middle'
    })
    if (st.total > 0) {
      const urgent = st.daysLeft != null && st.daysLeft <= 1
      ui.fillRR(ctx, w - pad - 178, 58, 178, 26, 13, urgent ? '#c83228' : 'rgba(255,255,255,0.07)')
      if (urgent) {
        ui.strokeRR(ctx, w - pad - 178, 58, 178, 26, 13, '#ffd97a', 2)
      }
      ui.text(ctx, '距还款 ¥' + st.dueAmt + ' · ' + (st.daysLeft === 0 ? '今晨到期！' : st.daysLeft + ' 天'), w - pad - 89, 71, {
        size: 12, weight: 'bold', color: urgent ? '#fff' : (st.daysLeft != null && st.daysLeft <= 2 ? '#ff9a8a' : '#d9cfe4'),
        align: 'center', baseline: 'middle'
      })
    } else {
      ui.fillRR(ctx, w - pad - 120, 58, 120, 26, 13, 'rgba(46,120,80,0.5)')
      ui.text(ctx, '无债一身轻 ✓', w - pad - 60, 71, {
        size: 12, weight: 'bold', color: '#7fe0a0', align: 'center', baseline: 'middle'
      })
    }
  },

  render(ctx) {
    const G = SM.G
    const w = G.W, h = G.H
    const pad = Math.round(w * 0.05)
    const L = this.L = { btns: {}, rows: {}, rowsHold: {} }

    // 毛毡底
    const gr = ctx.createLinearGradient(0, 0, 0, h)
    gr.addColorStop(0, '#0b1712')
    gr.addColorStop(1, '#040a06')
    ctx.fillStyle = gr
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = 'rgba(255,201,60,0.5)'
    ctx.fillRect(0, 0, w, 2)

    // 顶栏改在滚动内容【之后】绘制（实底背景），见 this.drawTopbar —— 内容滚上来也不会穿透
    const BOTTOM = 92 // 底部出摊区高度（滚动区预留，永不重叠）

    // ---------- 滚动内容 ----------
    ctx.save()
    ctx.translate(0, this.sc.off)
    let y = 106

    // 1) 晨报卡（可点关闭，不是弹窗！）
    if (this.report) {
      const rep = this.report
      const lines = []
      if (rep.interest > 0) lines.push('昨夜利息 +' + rep.interest + ' 元——债在长大，早还早解脱')
      if (rep.repaid) {
        lines.push('【' + rep.repaid.title + '】已还 ¥' + rep.repaid.amount + '，奖励 +' + rep.repaid.reward + ' 元')
        const tl = ui.wrapLines(ctx, rep.repaid.text, w - pad * 2 - 48, 13)
        tl.slice(0, 2).forEach(l => lines.push(l))
      }
      if (rep.overdue) lines.push('还款日钱不够！期款 ×1.5 顺延——再逾期一次就完了')
      if (!lines.length) lines.push('今晨风平浪静')
      const ch = 40 + lines.length * 20
      L.reportCard = { x: pad, y, w: w - pad * 2, h: ch }
      ui.fillRR(ctx, pad, y, w - pad * 2, ch, 12, 'rgba(60,44,18,0.75)')
      ui.strokeRR(ctx, pad, y, w - pad * 2, ch, 12, 'rgba(255,201,60,0.45)', 1)
      ui.text(ctx, '晨  报', pad + 14, y + 20, { size: 13, weight: 'bold', color: '#ffd97a' })
      ui.text(ctx, '轻点关闭 ×', w - pad - 14, y + 20, { size: 10, color: 'rgba(220,210,190,0.5)', align: 'right', baseline: 'middle' })
      lines.forEach((ln, i) => {
        ui.text(ctx, ln, pad + 14, y + 42 + i * 20, { size: 12, color: '#efe3c8' })
      })
      y += ch + 10
    }

    // 2) 行情板（紧凑；文字全部垂直居中）
    const newsY0 = y
    ui.text(ctx, '— 今晨行情板 —', w / 2, y + 9, { size: 12, weight: 'bold', color: '#c9bfa9', align: 'center', baseline: 'middle' })
    y += 26
    const news = store.state.market.news
    if (!news.length) {
      ui.text(ctx, '今晨没有消息，各品种小幅晃动', w / 2, y + 13, {
        size: 12, color: 'rgba(220,210,190,0.55)', align: 'center', baseline: 'middle'
      })
      y += 26
    } else {
      for (const n of news) {
        const lines = ui.wrapLines(ctx, n.t, w - pad * 2 - 56, 12)
        const ch = 8 + lines.length * 18 + 8
        ui.fillRR(ctx, pad, y, w - pad * 2, ch, 8, 'rgba(255,255,255,0.045)')
        ctx.fillStyle = n.fake ? 'rgba(255,138,128,0.9)' : 'rgba(255,201,60,0.8)'
        ctx.beginPath()
        ctx.arc(pad + 14, y + ch / 2, 3.5, 0, Math.PI * 2)
        ctx.fill()
        lines.forEach((ln, i) => {
          ui.text(ctx, ln, pad + 26, y + 17 + i * 18, { size: 12, color: '#e8dfcf', baseline: 'middle' })
        })
        y += ch + 6
      }
    }
    L.gNews = { x: pad, y: newsY0, w: w - pad * 2, h: y - newsY0 }
    y += 6

    // 3) 老刘情报
    const tip = store.state.market.tip
    if (tip && !tip.used) {
      const g = store.goodById(tip.goodId)
      ui.fillRR(ctx, pad, y, w - pad * 2, 34, 8, 'rgba(255,201,60,0.08)')
      ui.strokeRR(ctx, pad, y, w - pad * 2, 34, 8, 'rgba(255,201,60,0.4)', 1)
      ui.text(ctx, '情报：明天「' + (g ? g.name : '?') + '」要' + (tip.dir > 0 ? '涨' : '跌') + '（信一半）', pad + 14, y + 17, {
        size: 12, weight: 'bold', color: '#ffe9a8', baseline: 'middle'
      })
      y += 42
    } else {
      const heat0 = store.state.ledger.heat || 0
      const tipNote = heat0 >= 3 ? '（他就想看你输）' : heat0 >= 2 ? '（他觉得你还有救）' : '（七成真）'
      L.btns.tip = ui.button(ctx, pad, y, w - pad * 2, 36,
        '向老刘买情报 ¥' + store.tipPrice() + tipNote, {
          bg: 'rgba(255,201,60,0.08)', border: 'rgba(255,201,60,0.35)', color: '#ffe9a8', size: 13, radius: 10
        })
      y += 44
    }

    // 4) 持仓总览（单行，点开看全部持仓 + 快捷全卖，不用去行情列表里翻）
    const hv = store.holdingsValue()
    const pl = store.floatingPL()
    const holdH = 38
    const holdingsMap = store.state.market.holdings
    const heldIds = Object.keys(holdingsMap).filter(id => (holdingsMap[id] || 0) > 0 && store.goodById(id))
    L.gHold = { x: pad, y, w: w - pad * 2, h: holdH }
    ui.fillRR(ctx, pad, y, w - pad * 2, holdH, 10, this.holdOpen ? 'rgba(255,201,60,0.1)' : 'rgba(255,255,255,0.045)')
    ui.strokeRR(ctx, pad, y, w - pad * 2, holdH, 10, this.holdOpen ? 'rgba(255,201,60,0.55)' : 'rgba(255,255,255,0.08)', 1)
    ui.text(ctx, '我的持仓 ' + store.totalShares() + '/' + store.goodsCap() + ' 份 ' + (this.holdOpen ? '▾' : '▸'), pad + 14, y + holdH / 2, {
      size: 12, weight: 'bold', color: this.holdOpen ? '#ffd97a' : '#c9bfa9', baseline: 'middle'
    })
    if (store.totalShares() > 0) {
      ui.text(ctx, '市值 ¥' + hv + ' · 盈亏 ' + (pl >= 0 ? '+' : '') + pl, w - pad - 14, y + holdH / 2, {
        size: 12, weight: 'bold', color: pl >= 0 ? UP : DOWN, align: 'right', baseline: 'middle'
      })
    } else {
      ui.text(ctx, '空仓 · 低买高卖才有钱赚', w - pad - 14, y + holdH / 2, {
        size: 11, color: 'rgba(220,210,190,0.45)', align: 'right', baseline: 'middle'
      })
    }
    y += holdH + (this.holdOpen ? 6 : 10)
    // 展开的持仓明细：每个持仓一行（名称/数量/均价/浮盈 + 全卖按钮）
    if (this.holdOpen) {
      if (!heldIds.length) {
        ui.text(ctx, '还没有持仓 · 点下面行情行买入', w / 2, y + 14, {
          size: 12, color: 'rgba(220,210,190,0.5)', align: 'center', baseline: 'middle'
        })
        y += 24
      } else {
        for (const id of heldIds) {
          const g = store.goodById(id)
          const p = store.state.market.prices[id] || g.base
          const have = holdingsMap[id]
          const avg = store.state.market.avg[id]
          const fl = avg ? Math.round((p - avg) * have * 10) / 10 : 0
          const rh = 40
          L.rowsHold[id] = { x: pad, y, w: w - pad * 2, h: rh }
          ui.fillRR(ctx, pad, y, w - pad * 2, rh, 8, 'rgba(255,255,255,0.05)')
          ui.text(ctx, g.name, pad + 12, y + 13, { size: 13, weight: 'bold', color: '#e8dfcf' })
          ui.text(ctx, '持 ' + have + ' 份' + (avg ? ' · 均 ¥' + avg : ''), pad + 12, y + 29, {
            size: 10, color: 'rgba(220,210,190,0.55)'
          })
          ui.text(ctx, '¥' + p + ' · ' + (fl >= 0 ? '+' : '') + fl, w - pad - 88, y + rh / 2, {
            size: 12, weight: 'bold', color: fl >= 0 ? UP : DOWN, align: 'right', baseline: 'middle'
          })
          L.btns['hsell_' + id] = ui.button(ctx, w - pad - 80, y + 4, 72, rh - 8, '全卖', {
            bg: '#2f7a4a', color: '#fff', size: 12, radius: 9
          })
          y += rh + 4
        }
        y += 4
      }
    }

    // 5) 分类筛选 + 行情列表（点行展开交易按钮）
    // 40 种一次铺开太长，加档位筛选；按钮画在列表之前的滚动内容里
    const tabs = [
      { k: 'ALL', label: '全部' },
      { k: 'A', label: 'A 生意' },
      { k: 'B', label: 'B 妖货' },
      { k: 'C', label: 'C 收藏' }
    ]
    const tabGap = 6
    const tabW = (w - pad * 2 - tabGap * 3) / 4
    ui.text(ctx, '— 行情 · 点一行展开交易 —', w / 2, y + 8, { size: 11, color: '#c9bfa9', align: 'center', baseline: 'middle' })
    y += 20
    for (let i = 0; i < tabs.length; i++) {
      const t = tabs[i]
      const on = this.catFilter === t.k
      L.btns['cat_' + t.k] = ui.button(ctx, pad + i * (tabW + tabGap), y, tabW, 30, t.label, {
        bg: on ? 'rgba(255,201,60,0.18)' : 'rgba(255,255,255,0.05)',
        border: on ? 'rgba(255,201,60,0.6)' : 'rgba(255,255,255,0.12)',
        color: on ? '#ffd97a' : '#bfb4a4', size: 12, weight: on ? 'bold' : 'normal', radius: 8
      })
    }
    y += 38
    const shownCats = this.catFilter === 'ALL' ? ['A', 'B', 'C'] : [this.catFilter]
    let firstRowRect = null
    for (const cat of shownCats) {
      const goods = store.visibleGoods().filter(g => g.cat === cat)
      if (!goods.length) continue
      ui.text(ctx, CAT_TITLES[cat] + ' · ' + goods.length + ' 种', pad + 2, y + 8, { size: 11, weight: 'bold', color: '#c9bfa9' })
      y += 20
      for (const g of goods) {
        const p = store.state.market.prices[g.id] || g.base
        const pc = pctOf(g.id)
        const hold = store.state.market.holdings[g.id] || 0
        const selected = this.sel === g.id
        const rh = selected ? 118 : 44
        L.rows[g.id] = { x: pad, y, w: w - pad * 2, h: rh }
        if (!firstRowRect) firstRowRect = L.rows[g.id]
        // 行卡：左侧分类色条（A蓝/B橙红/C绿）+ 深底圆角
        const catCol = cat === 'A' ? '#6aa9ff' : cat === 'B' ? '#ff7a5c' : '#3ecf7a'
        ui.fillRR(ctx, pad, y, w - pad * 2, 44, 10,
          selected ? 'rgba(255,201,60,0.12)' : 'rgba(255,255,255,0.05)')
        ui.strokeRR(ctx, pad, y, w - pad * 2, rh, 10,
          selected ? 'rgba(255,201,60,0.8)' : 'rgba(255,255,255,0.1)', selected ? 1.5 : 1)
        ui.fillRR(ctx, pad, y + 8, 3.5, 28, 2, catCol)
        ui.text(ctx, g.name, pad + 14, y + 15, { size: 14, weight: 'bold', color: '#e8dfcf', baseline: 'middle' })
        if (hold > 0) {
          ui.fillRR(ctx, pad + 14, y + 24, 56, 15, 7, 'rgba(255,201,60,0.16)')
          ui.text(ctx, '持 ' + hold + ' 份', pad + 42, y + 31.5, {
            size: 9, weight: 'bold', color: '#ffd97a', align: 'center', baseline: 'middle'
          })
        }
        ui.text(ctx, '¥' + p, w - pad - 100, y + 15, { size: 14, weight: 'bold', color: '#f2ead8', align: 'right', baseline: 'middle' })
        // 涨跌徽章：小色块底 + 红涨绿跌，一眼可读
        ui.fillRR(ctx, w - pad - 58, y + 7, 56, 16, 8, pc >= 0 ? 'rgba(255,90,78,0.16)' : 'rgba(62,207,122,0.16)')
        ui.text(ctx, (pc >= 0 ? '▲' : '▼') + fmtPct(pc), w - pad - 30, y + 15, {
          size: 11, weight: 'bold', color: pc >= 0 ? UP : DOWN, align: 'center', baseline: 'middle'
        })
        if (hold > 0 && store.state.market.avg[g.id]) {
          ui.text(ctx, '均 ¥' + store.state.market.avg[g.id], w - pad - 14, y + 32, {
            size: 10, color: 'rgba(220,210,190,0.5)', align: 'right', baseline: 'middle'
          })
        }
        // 展开的交易区：一行三个大按钮
        if (selected) {
          const avg = store.state.market.avg[g.id]
          const fl = avg ? (p - avg) * hold : 0
          ui.text(ctx, '现价 ¥' + p + (hold > 0 ? ' · 持' + hold + '份 · 浮盈 ' + (fl >= 0 ? '+' : '') + (Math.round(fl * 10) / 10) : ''),
            pad + 14, y + 62, { size: 12, color: '#c9bfa9' })
          const bw3 = (w - pad * 2 - 28) / 3
          const by = y + 74
          const p1 = Math.round(p * 1.015 * 100) / 100
          const maxBuy = Math.max(0, Math.min(
            Math.floor((store.state.money * 0.8) / (p * 1.015)),
            store.goodsCap() - store.totalShares()
          ))
          const n10 = Math.min(10, maxBuy)
          const label10 = maxBuy >= 10 ? '买 10 份 ¥' + Math.round(p * 10 * 1.015 * 10) / 10
            : maxBuy >= 1 ? '买 ' + maxBuy + ' 份(最大)' : '买不起'
          L.btns['buy1_' + g.id] = ui.button(ctx, pad + 8, by, bw3, 34, '买 1 份 ¥' + p1, {
            bg: '#b3342a', color: '#fff', size: 11, radius: 9
          })
          L.btns['buy10_' + g.id] = ui.button(ctx, pad + 8 + bw3 + 6, by, bw3, 34, label10, {
            bg: n10 >= 1 ? '#b3342a' : 'rgba(255,255,255,0.08)',
            border: n10 >= 1 ? null : 'rgba(255,255,255,0.15)',
            color: n10 >= 1 ? '#fff' : 'rgba(220,210,190,0.4)', size: 11, radius: 9
          })
          L.btns['sell_' + g.id] = ui.button(ctx, pad + 8 + (bw3 + 6) * 2, by, bw3, 34,
            hold > 0 ? '全卖 ¥' + Math.round(p * hold * 10) / 10 : '无持仓', {
              bg: hold > 0 ? '#2f7a4a' : 'rgba(255,255,255,0.08)',
              border: hold > 0 ? null : 'rgba(255,255,255,0.15)',
              color: hold > 0 ? '#fff' : 'rgba(220,210,190,0.4)', size: 11, radius: 9
            })
        }
        y += rh + 6
      }
      y += 4
    }

    y += 8
    ui.text(ctx, '买入收 1.5% 茶水费 · 卖出免税 · 单笔 ≤ 现金 80%', w / 2, y + 6, {
      size: 10, color: 'rgba(220,210,190,0.4)', align: 'center'
    })
    y += 28
    ctx.restore()
    L.gFirstRow = firstRowRect
    this.sc.setMax(y, h - BOTTOM) // 关键：滚动区预留底部出摊区，永不重叠

    // ---------- 顶栏（实底背景，盖在滚动内容之上，绝不透底） ----------
    this.drawTopbar(ctx, w, h, pad, L)

    // ---------- 固定底部：回菜单 + 不出摊 + 今晚出摊 同一行（实底背景，绝不与滚动内容重叠） ----------
    const by = h - 84
    ctx.fillStyle = '#08110c'
    ctx.fillRect(0, by - 8, w, h - by + 8)
    ctx.fillStyle = 'rgba(255,201,60,0.25)'
    ctx.fillRect(0, by - 8, w, 1)
    const bw3 = Math.floor((w - pad * 2 - 20) / 3)
    L.btns.menu = ui.button(ctx, pad, by, bw3, 44, '回菜单', {
      bg: 'rgba(255,255,255,0.06)', border: 'rgba(255,255,255,0.2)', color: '#d9cfe4', size: 13, radius: 13
    })
    L.btns.depart = ui.button(ctx, pad + bw3 + 10, by, bw3, 44, '今晚出摊', {
      bg: '#e0452f', size: 16, radius: 13
    })
    L.btns.skip = ui.button(ctx, pad + bw3 * 2 + 20, by, bw3, 44, '不出摊 · 下一天', {
      bg: 'rgba(255,255,255,0.06)', border: 'rgba(255,255,255,0.2)', color: 'rgba(228,218,232,0.8)', size: 12, weight: 'normal', radius: 13
    })
    if (this.msg) {
      ui.text(ctx, this.msg.text, w / 2, by - 12, {
        size: 13, weight: 'bold', color: this.msg.color, align: 'center',
        baseline: 'middle'
      })
    }

    // ---------- 大赚演出 ----------
    if (this.banner) this.drawBanner(ctx, w, h)

    // ---------- 重置弹窗（唯一保留的弹窗：破产/死线/逾期×2） ----------
    if (this.pendingReset && !this.modal) this.buildResetModal()
    if (this.modal) {
      this.modal.L = ui.modalLayout(w, h, this.modal.m)
      ui.drawModal(ctx, w, h, this.modal.m, this.modal.L)
    }

    // ---------- 每日新闻弹窗（重置弹窗之上、指引之下） ----------
    // 有阻塞型重置弹窗时不显示，避免两层弹窗打架
    if (this.newsPopup && !this.modal) this.drawNewsPopup(ctx, w, h)

    // ---------- 首次指引（最上层） ----------
    if (this.guide) {
      const steps = this.guideSteps()
      const stp = steps[this.guide.idx]
      let r = stp.rect()
      if (r && r.content) {
        // 目标在屏幕外时自动滚到视野里（指引期间禁用手动滚动）
        const sy = r.y + this.sc.off
        if (sy > h - 150 || sy < 100) {
          this.sc.off = Math.max(-this.sc.max, Math.min(0, -(r.y - h * 0.35)))
        }
        r = { x: r.x, y: r.y + this.sc.off, w: r.w, h: r.h }
      }
      this.L.guideSkip = ui.drawGuide(ctx, w, h, {
        text: stp.text, rect: r || null, idx: this.guide.idx, total: steps.length, time: G.time
      })
    }
  },

  // 重置弹窗
  buildResetModal() {
    const reason = this.pendingReset
    const reasons = {
      overdue: '连续两次没能还上还款日——债务反噬，命运重掷。',
      deadline: '31 天到了，债没还完。这一世，到此为止。',
      bankrupt: '现金连一根肠都买不起，炒货也变不了现。身无分文。'
    }
    this.modal = {
      m: {
        title: '这一世又输给了钱',
        lines: [reasons[reason] || '债务反噬，命运重掷。', '', '前世你也是这么输的。再来？', '（图鉴 / 成就 / 剧情碎片会保留）'],
        buttons: ['重启人生'],
        buttonColors: ['#e0452f'],
        buttonSize: 15
      },
      onButton: () => {
        store.resetSave()
        SM.G.go('menu')
      }
    }
    this.pendingReset = null
  },

  // 大赚演出
  drawBanner(ctx, w, h) {
    const b = this.banner
    const a = Math.min(1, b.life / 0.4)
    ctx.save()
    ctx.globalAlpha = a
    for (const pt of this.particles) {
      ctx.fillStyle = pt.c
      ctx.fillRect(pt.x, pt.y, pt.s, pt.s * 1.4)
    }
    const bw = w - 60
    ui.fillRR(ctx, 30, h * 0.3, bw, 74, 16, 'rgba(20,16,6,0.92)')
    ui.strokeRR(ctx, 30, h * 0.3, bw, 74, 16, '#ffd97a', 2)
    ui.text(ctx, b.text, w / 2, h * 0.3 + 24, {
      size: 19, weight: 'bold', color: '#ffd97a', align: 'center', baseline: 'middle'
    })
    ui.text(ctx, b.sub, w / 2, h * 0.3 + 52, {
      size: 12, color: '#ffe9a8', align: 'center', baseline: 'middle'
    })
    ctx.restore()
  },

  bigWinShow(r) {
    const G = SM.G
    this.banner = {
      text: '大 赚 ！ +' + Math.round(r.pnl * 10) / 10 + ' 元',
      sub: '老刘：「疯了疯了……这都能被你猜中！」',
      life: 2.4
    }
    this.particles = []
    for (let i = 0; i < 46; i++) {
      this.particles.push({
        x: Math.random() * G.W,
        y: -20 - Math.random() * G.H * 0.5,
        vy: 90 + Math.random() * 160,
        vx: (Math.random() - 0.5) * 40,
        s: 3 + Math.random() * 5,
        c: Math.random() < 0.7 ? '#ffd97a' : '#fff2c9'
      })
    }
    vibrate('heavy')
    audio.play('cash')
    store.checkUnlocks()
    store.save()
  },

  tick(dt) {
    if (this.banner) {
      this.banner.life -= dt
      if (this.banner.life <= 0) this.banner = null
    }
    if (this.msg) {
      this.msg.life -= dt
      if (this.msg.life <= 0) this.msg = null
    }
    for (const pt of this.particles) {
      pt.y += pt.vy * dt
      pt.x += pt.vx * dt
    }
    this.particles = this.particles.filter(pt => pt.y < SM.G.H + 30)
  },

  // ---------- 交互 ----------
  down(x, y) {
    if (this.newsPopup || this.modal) { this.press = null; return }
    this.sc.down(y)
    this.press = { x, y }
  },
  move(x, y) {
    if (this.guide || this.newsPopup || this.modal) return
    this.sc.move(y)
  },
  up(x, y) {
    // 大赚演出：点击提前结束
    if (this.banner) {
      if (this.banner.life > 1.8) return // 刚弹出 0.6 秒内忽略（防误触）
      this.banner = null
      this.particles = []
      return
    }

    // 重置弹窗（阻塞）
    if (this.modal) {
      const r = ui.modalTouch(this.modal.m, this.modal.L, x, y)
      if (r === null) return
      const m = this.modal
      this.modal = null
      if (typeof r === 'number' && m.onButton) m.onButton(r)
      else if (r === 'confirm' && m.onConfirm) m.onConfirm()
      return
    }

    // 每日新闻弹窗：点按钮或点卡片外遮罩都关闭（优先于新手指引）
    if (this.newsPopup) {
      const L = this.newsPopup.L
      if (!L) return
      if (ui.hit(L.btn, x, y) || ui.modalOutside(L, x, y)) {
        this.newsPopup = null
        vibrate('light')
      }
      return
    }

    // ★ 首次指引最先处理：任何点击都推进（跳过按钮除外），绝不会被其他 UI 挡住
    if (this.guide) {
      if (this.L && this.L.guideSkip && ui.hit(this.L.guideSkip, x, y)) {
        this.finishGuide()
        return
      }
      const stp = this.guideSteps()[this.guide.idx]
      if (stp && stp.auto === 'buy') {
        // 老刘代买 1 份大豆并全额报销
        const price = store.state.market.prices['soybean'] || 4
        const total = Math.round(price * 1 * 1.015 * 100) / 100
        if (store.state.money < total) {
          store.state.money = Math.round((store.state.money + total) * 100) / 100
        }
        const r = store.buyGood('soybean', 1)
        if (r.ok) {
          store.state.market.liuTreated = true // 指引里的代买已含请客，标记避免重复免单
          store.state.money = Math.round((store.state.money + r.total) * 100) / 100
          store.save()
          this.sel = 'soybean'
          this.msg = { text: '老刘代买了 1 份大豆，茶水费他出——持仓 +1', color: '#ffd97a', life: 2.2 }
        }
      }
      this.guide.idx++
      if (this.guide.idx >= this.guideSteps().length) this.finishGuide()
      this.press = null
      return
    }

    const scrolled = this.sc.moved
    this.sc.up()
    const start = this.press
    this.press = null
    if (scrolled) return
    if (!start || !this.L) return
    if (Math.abs(x - start.x) > 30 || Math.abs(y - start.y) > 30) return

    const L = this.L
    const cy = y - this.sc.off

    // 分类筛选 Tab（内容坐标；指引期间不切，保证能看到大豆/淀粉）
    if (!this.guide) {
      for (const k of ['ALL', 'A', 'B', 'C']) {
        if (ui.hit(L.btns['cat_' + k], x, cy)) {
          if (this.catFilter !== k) {
            this.catFilter = k
            this.sel = null
            this.sc.off = 0
            vibrate('light')
          }
          return
        }
      }
    }

    // 固定底部（屏幕坐标）
    if (ui.hit(L.btns.menu, x, y)) {
      store.save()
      SM.G.go('menu')
      return
    }
    if (ui.hit(L.btns.depart, x, y)) {
      store.save()
      if (store.state.nights >= 1 && Math.random() < 0.55) SM.G.go('event', { next: 'game' })
      else SM.G.go('game')
      return
    }
    if (ui.hit(L.btns.skip, x, y)) {
      this.modal = {
        m: {
          title: '今晚不出摊？',
          lines: ['一分钱也不挣，但行情照走、利息照滚。', '全职炒家路线，后果自负。'],
          confirmLabel: '确认跳过', confirmColor: '#b3342a', cancelLabel: '还是出摊'
        },
        onConfirm: () => {
          const res = store.skipStallDay()
          this.afterMorning(res)
          this.sel = null
          this.sc.off = 0
          store.checkUnlocks()
          store.checkStories()
          store.save()
        }
      }
      return
    }

    // 顶栏 / 情报
    if (ui.hit(L.btns.help, x, y)) {
      store.state.guides.exchange = false
      this.guide = { idx: 0 }
      return
    }
    if (ui.hit(L.btns.tip, x, y)) {
      const r = store.buyTip()
      if (r.ok) {
        const g = store.goodById(r.tip.goodId)
        vibrate('light')
        audio.play('cash')
        this.msg = { text: '情报到手：明天「' + g.name + '」要' + (r.tip.dir > 0 ? '涨' : '跌') + '（信一半）', color: '#ffd97a', life: 2.4 }
      } else {
        this.msg = { text: r.msg, color: '#ff8a80', life: 1.8 }
      }
      return
    }

    // 晨报卡关闭（内容坐标）
    if (L.reportCard && ui.hit(L.reportCard, x, cy)) {
      this.report = null
      return
    }

    // 持仓明细：快捷全卖 / 展开收起（内容坐标，在行情行之前判）
    if (L.rowsHold) {
      for (const id in L.rowsHold) {
        if (ui.hit(L.btns['hsell_' + id], x, cy)) { this.sellAll(id); return }
      }
    }
    if (L.gHold && ui.hit(L.gHold, x, cy)) {
      this.holdOpen = !this.holdOpen
      vibrate('light')
      return
    }

    // 展开行的交易按钮（内容坐标）
    if (this.sel) {
      const gid = this.sel
      if (ui.hit(L.btns['buy1_' + gid], x, cy)) { this.buyN(gid, 1); return }
      if (ui.hit(L.btns['buy10_' + gid], x, cy)) { this.buyN(gid, 10); return }
      if (ui.hit(L.btns['sell_' + gid], x, cy)) { this.sellAll(gid); return }
    }

    // 点行情行：选中/收起（屏幕坐标必须在底部区之外——底部区已由滚动预留保证不重叠）
    for (const gid in L.rows) {
      if (ui.hit(L.rows[gid], x, cy)) {
        this.sel = this.sel === gid ? null : gid
        vibrate('light')
        return
      }
    }
  }
}

SM.register('exchange', scene)
module.exports = scene
