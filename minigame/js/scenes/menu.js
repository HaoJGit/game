'use strict'
// 主菜单场景：夜市招牌标题 + 进度入口

const SM = require('../scene.js')
const store = require('../store.js')
const ui = require('../ui.js')
const bg = require('../bg.js')

const scene = {
  sc: new ui.Scroller(),
  showProgress: false,
  showStory: false,
  L: null,      // 布局矩形（每帧更新）
  press: null,  // 按下记录
  modal: null,  // {m, L, onConfirm}

  enter() {
    store.checkUnlocks()
    store.checkStories()
    store.save()
    this.showProgress = false
    this.showStory = false
    this.sc.off = 0
    this.modal = null
    // 游戏目的指引：教学完成后首次回首页时触发（老玩家也补一次）
    this.guide = (store.state.tutorialDone && !store.state.guides.menu) ? { idx: 0 } : null
  },

  // 主线目的指引步骤：rect 返回内容坐标（渲染时换算成屏幕坐标）
  guideSteps() {
    const self = this
    return [
      {
        text: '这就是你的主线目标：前世的 20 万网贷！赚到的钱在这张卡里还债——每还清一期算过一关，解锁一段剧情。还清 20 万 = 真结局「无债一身轻」！',
        rect() { return self.L && self.L.debtCard }
      },
      {
        text: '钱不够还债，就点「开始营业」多摆几晚；顺手去摊位升级、买调料，每晚能挣更多。加油，无债一身轻！',
        rect() { return self.L && self.L.btns.start }
      }
    ]
  },

  finishGuide() {
    this.guide = null
    store.state.guides.menu = true
    store.save()
  },

  update(dt) {
    if (this.sc.dragging) { /* 滚动由 move 驱动 */ }
  },

  render(ctx) {
    const G = SM.G
    const w = G.W, h = G.H
    if (!bg.cover(ctx, 'home', w, h)) ui.bg(ctx, w, h)
    // 顶部压暗保证标题可读
    const shade = ctx.createLinearGradient(0, 0, 0, h * 0.45)
    shade.addColorStop(0, 'rgba(20,8,4,0.55)')
    shade.addColorStop(1, 'rgba(20,8,4,0)')
    ctx.fillStyle = shade
    ctx.fillRect(0, 0, w, h * 0.45)
    ui.lamp(ctx, w - 46, 46, 13)

    const L = this.L = { btns: {} }
    const pad = Math.round(w * 0.06)

    // 内容区（带滚动）
    const scrollOff = this.sc.off
    ctx.save()
    ctx.translate(0, scrollOff)

    let y = 150
    // 标题字号自适应：保证「在地摊卖淀粉肠」7个字完整显示
    const tSize = Math.min(Math.round(w * 0.15), Math.floor((w - pad * 2) / 7))
    ui.text(ctx, '重生之我', w / 2, y, {
      size: tSize, weight: 'bold', color: '#ffd97a',
      align: 'center', shadow: '#000000', shadowDy: 3
    })
    y += Math.round(tSize * 1.18)
    ui.text(ctx, '在地摊卖淀粉肠', w / 2, y, {
      size: tSize, weight: 'bold', color: '#ffd97a',
      align: 'center', shadow: '#000000', shadowDy: 3
    })

    // 喷绘招牌
    y += 20
    const sw = w - pad * 2
    const sh = 96
    const sx = pad
    L.sign = { x: sx, y, w: sw, h: sh }
    ctx.save()
    ctx.translate(sx + sw / 2, y + sh / 2)
    ctx.rotate(-0.02)
    const sg = ctx.createLinearGradient(0, -sh / 2, 0, sh / 2)
    sg.addColorStop(0, '#ffd21f')
    sg.addColorStop(1, '#f7b800')
    ui.fillRR(ctx, -sw / 2, -sh / 2, sw, sh, 12, sg)
    ui.strokeRR(ctx, -sw / 2, -sh / 2, sw, sh, 12, '#8a5a00', 3)
    ui.text(ctx, '黄金脆皮烤肠', 0, -24, {
      size: Math.round(w * 0.115), weight: 'bold', color: ui.PAL.red,
      align: 'center', baseline: 'middle', shadow: '#ffffff', shadowDx: 1.5, shadowDy: 1.5
    })
    ui.text(ctx, store.sausagePrice() + '元一根', 0, 12, {
      size: Math.round(w * 0.075), weight: 'bold', color: ui.PAL.red,
      align: 'center', baseline: 'middle'
    })
    ui.text(ctx, '沙拉味 · 番茄味 · 五香味 · 秘制香辣 · 招牌香辣', 0, 40, {
      size: 10, color: '#6b4a00', align: 'center', baseline: 'middle'
    })
    ctx.restore()
    y += sh + 14

    // 数据三格：标签在上、数值在下（单行整串不重叠），深底防背景干扰，余额格更宽
    const gap = 10
    const base = w - pad * 2 - gap * 2
    const ws = [Math.round(base * 0.28), Math.round(base * 0.40), 0]
    ws[2] = base - ws[0] - ws[1]
    const stats = [
      ['营业天数', store.state.day + ' 天', ui.PAL.gold, 16],
      ['余额', '¥' + store.state.money.toFixed(2), ui.PAL.green, 18],
      ['累计卖出', store.state.totalServed + ' 根', ui.PAL.gold, 16]
    ]
    L.stats = []
    let statX = pad
    stats.forEach((s, i) => {
      const cwi = ws[i]
      L.stats.push({ x: statX, y, w: cwi, h: 54 })
      ui.fillRR(ctx, statX, y, cwi, 54, 12, 'rgba(6,4,10,0.78)')
      ui.strokeRR(ctx, statX, y, cwi, 54, 12, 'rgba(255,201,60,0.30)', 1)
      ui.text(ctx, s[0], statX + cwi / 2, y + 15, {
        size: 10, color: '#b9adc7', align: 'center', baseline: 'middle'
      })
      ui.text(ctx, s[1], statX + cwi / 2, y + 38, {
        size: s[3], weight: 'bold', color: s[2],
        align: 'center', baseline: 'middle', shadow: '#000000', shadowDy: 2
      })
      statX += cwi + gap
    })
    y += 54 + 12

    // ---------- 前世债务（主线目标卡，紧凑版） ----------
    const debt = store.state.debt
    const debtLeft = store.DEBT_TOTAL - debt.paid
    const tierNow = store.DEBT_TIERS[debt.tier]
    const debtH = 102
    L.debtCard = { x: pad, y, w: w - pad * 2, h: debtH }
    ui.fillRR(ctx, pad, y, w - pad * 2, debtH, 12, 'rgba(20,16,28,0.85)')
    ui.strokeRR(ctx, pad, y, w - pad * 2, debtH, 12,
      debtLeft > 0 ? 'rgba(255,122,106,0.5)' : 'rgba(127,224,160,0.55)', 1)
    ui.text(ctx, '前世债务 · 20 万', pad + 14, y + 20, { size: 14, weight: 'bold', color: '#ff9a8a' })
    ui.text(ctx, debtLeft > 0 ? '还款进度 第 ' + (debt.tier + 1) + ' / ' + store.DEBT_TIERS.length + ' 期' : '已还清 · 真结局达成',
      w - pad - 14, y + 20, { size: 10, color: ui.PAL.gray, align: 'right', baseline: 'middle' })
    // 进度条
    ui.bar(ctx, pad + 14, y + 32, w - pad * 2 - 28, 10,
      debt.paid / store.DEBT_TOTAL, 'rgba(255,140,80,0.9)', 'rgba(255,255,255,0.08)')
    ui.text(ctx, '已还 ¥' + Math.round(debt.paid) + ' / ¥' + store.DEBT_TOTAL, pad + 14, y + 54, {
      size: 10, color: ui.PAL.sub, baseline: 'middle'
    })
    if (debtLeft > 0) {
      ui.text(ctx, '还差 ¥' + Math.round(debtLeft), w - pad - 14, y + 54, {
        size: 10, color: '#ff9a8a', align: 'right', baseline: 'middle'
      })
    }
    if (debtLeft > 0 && tierNow) {
      const canPay = store.state.money >= tierNow.amount
      L.btns.pay = ui.button(ctx, pad + 14, y + 64, w - pad * 2 - 28, 30,
        '还第 ' + (debt.tier + 1) + ' 期 ¥' + tierNow.amount + ' · 过一关看一段剧情', {
          bg: canPay ? '#e0452f' : 'rgba(74,64,85,0.9)',
          border: 'rgba(255,201,60,0.35)', color: canPay ? '#fff' : ui.PAL.gray,
          size: 12, radius: 10
        })
    } else {
      ui.text(ctx, '无债一身轻 · 这一世，你站住了', w / 2, y + 80, {
        size: 12, weight: 'bold', color: ui.PAL.green, align: 'center', baseline: 'middle'
      })
    }
    y += debtH + 14

    // 菜单按钮
    const bw = w - pad * 2
    L.btns.start = ui.button(ctx, pad, y, bw, 50, '开始营业', {
      bg: '#e0452f', size: 18, radius: 14
    })
    y += 50 + 12
    const hw = (bw - 14) / 2
    L.btns.shop = ui.button(ctx, pad, y, hw, 44, '摊位升级', {
      bg: 'rgba(0,0,0,0.55)', border: 'rgba(255,201,60,0.55)', color: '#ffe9a8', size: 14
    })
    L.btns.collection = ui.button(ctx, pad + hw + 14, y, hw, 44, '摊主图鉴', {
      bg: 'rgba(0,0,0,0.55)', border: 'rgba(255,201,60,0.55)', color: '#ffe9a8', size: 14
    })
    y += 44 + 12
    L.btns.progress = ui.button(ctx, pad, y, bw, 42, this.showProgress ? '收起夜市进度' : '夜市进度', {
      bg: 'rgba(0,0,0,0.5)', border: 'rgba(255,255,255,0.3)', color: '#e4dae8', size: 13
    })
    y += 42 + 10

    ctx.restore()

    // 设置滚动范围（y 即内容总高）
    this.sc.setMax(y, h)

    // 重置存档：固定在左上角，任何滚动状态下都在原位
    L.btns.reset = ui.button(ctx, pad, 12, 92, 30, '重置存档', {
      bg: 'rgba(0,0,0,0.45)', color: '#a89bad', size: 12, weight: 'normal', radius: 15
    })

    // 前世今生：固定浮层（背景故事）
    if (this.showStory) {
      const storyLines = [
        '前一世，你信了「风口上猪都能飞」。',
        '创业、融资、对赌——最后负债 20 万，',
        '催收电话打到爸妈手机上。',
        '',
        '2010 年，你睁开眼，回到了人生最低谷的那天：',
        '兜里 100 块，身后一辆舅公传下来的破三轮。',
        '',
        '这一世不追风口、不讲融资——',
        '一口铁板、一批淀粉肠，一根一根把钱挣干净。',
        '',
        '你会遇到挑剔的打工人、赊账的醉汉、',
        '拍视频的网红、辣王，甚至……前世的自己。',
        '',
        '夜市不骗肯站住的人。'
      ]
      const panelX = pad
      const panelY = 56
      const panelW = w - pad * 2
      const panelH = storyLines.length * 24 + 74
      L.storyPanel = { x: panelX, y: panelY, w: panelW, h: panelH }
      ctx.save()
      ctx.fillStyle = 'rgba(0,0,0,0.55)'
      ctx.fillRect(0, 0, w, h)
      ui.fillRR(ctx, panelX, panelY, panelW, panelH, 14, 'rgba(18,12,26,0.97)')
      ui.strokeRR(ctx, panelX, panelY, panelW, panelH, 14, 'rgba(255,201,60,0.5)', 1.5)
      ui.text(ctx, '前 世 今 生', w / 2, panelY + 26, {
        size: 16, weight: 'bold', color: ui.PAL.gold, align: 'center', baseline: 'middle'
      })
      storyLines.forEach((ln, i) => {
        if (!ln) return
        ui.text(ctx, ln, panelX + 18, panelY + 56 + i * 24, {
          size: 13, color: i === storyLines.length - 1 ? '#ffd97a' : '#efe6f5'
        })
      })
      ui.text(ctx, '点击任意处关闭', w / 2, panelY + panelH - 16, {
        size: 12, color: ui.PAL.dim, align: 'center', baseline: 'middle'
      })
      ctx.restore()
    }

    // 夜市进度：固定浮层（点开也不挪动下面任何按钮）
    if (this.showProgress) {
      const panelX = pad
      const panelY = 86
      const panelW = w - pad * 2
      const rowH = 52
      const achs = store.ACHIEVEMENTS.map(a => ({ ...a, done: a.check(store.state) }))
      const panelH = achs.length * rowH + 58
      L.achPanel = { x: panelX, y: panelY, w: panelW, h: panelH }
      ctx.save()
      ctx.fillStyle = 'rgba(0,0,0,0.45)'
      ctx.fillRect(0, 0, w, h)
      ui.fillRR(ctx, panelX, panelY, panelW, panelH, 14, 'rgba(18,12,26,0.97)')
      ui.strokeRR(ctx, panelX, panelY, panelW, panelH, 14, 'rgba(255,201,60,0.5)', 1.5)
      ui.text(ctx, '夜市进度', w / 2, panelY + 26, {
        size: 16, weight: 'bold', color: ui.PAL.gold, align: 'center', baseline: 'middle'
      })
      achs.forEach((a, i) => {
        const ry = panelY + 46 + i * rowH
        ctx.fillStyle = a.done ? ui.PAL.green : '#4a4055'
        ctx.beginPath()
        ctx.arc(panelX + 26, ry + 22, 6, 0, Math.PI * 2)
        ctx.fill()
        if (a.done) {
          ctx.save()
          ctx.shadowColor = ui.PAL.green
          ctx.shadowBlur = 8
          ctx.fill()
          ctx.restore()
        }
        ui.text(ctx, a.name, panelX + 46, ry + 16, { size: 14, weight: 'bold', color: a.done ? '#efe6f5' : '#8a7f95' })
        ui.text(ctx, a.desc, panelX + 46, ry + 35, { size: 11, color: ui.PAL.dim })
        ui.text(ctx, a.done ? '已达成' : '未达成', panelX + panelW - 18, ry + 25, {
          size: 12, color: a.done ? ui.PAL.green : '#6f6578', align: 'right', baseline: 'middle'
        })
        if (i < achs.length - 1) {
          ctx.strokeStyle = 'rgba(255,255,255,0.08)'
          ctx.setLineDash([4, 4])
          ctx.beginPath()
          ctx.moveTo(panelX + 16, ry + rowH)
          ctx.lineTo(panelX + panelW - 16, ry + rowH)
          ctx.stroke()
          ctx.setLineDash([])
        }
      })
      ui.text(ctx, '点击面板任意处关闭', w / 2, panelY + panelH - 16, {
        size: 11, color: ui.PAL.dim, align: 'center', baseline: 'middle'
      })
      ctx.restore()
    }

    // 模态
    if (this.modal) {
      this.modal.L = ui.modalLayout(w, h, this.modal.m)
      ui.drawModal(ctx, w, h, this.modal.m, this.modal.L)
    }

    // 主线目的指引（最上层）
    if (this.guide) {
      const steps = this.guideSteps()
      const st = steps[this.guide.idx]
      const r = st.rect()
      const rect = r ? { x: r.x, y: r.y + this.sc.off, w: r.w, h: r.h } : null
      this.L.guideSkip = ui.drawGuide(ctx, w, h, {
        text: st.text, rect, idx: this.guide.idx, total: steps.length, time: G.time
      })
    }
  },

  down(x, y) {
    if (this.modal) return
    this.sc.down(y)
    this.press = { x, y }
  },

  // 还债：还当前一期 → 弹出该期剧情 + 奖励
  onPayDebt() {
    const G = SM.G
    const tier = store.DEBT_TIERS[store.state.debt.tier]
    if (!tier) return
    if (store.state.money < tier.amount) {
      G.showText('余额不够，再摆几晚摊')
      return
    }
    this.modal = {
      m: {
        title: '还债',
        lines: ['拿出 ' + tier.amount + ' 元还第 ' + (store.state.debt.tier + 1) + ' 期？', '还完手头就紧了。'],
        confirmLabel: '还债',
        confirmColor: '#ffc93c',
        cancelLabel: '再想想'
      },
      onConfirm: () => {
        const t = store.payDebtTier()
        if (!t) return
        G.showText(t.title + ' · 奖励 +' + t.reward + ' 元')
        // 弹出该期剧情
        const lines = ui.wrapLines(G.ctx, t.text, G.W * 0.86 - 48, 14).slice(0, 6)
        this.modal = {
          m: {
            title: t.title,
            lines: lines.concat(['', '还清奖励 +' + t.reward + ' 元']),
            buttons: ['挺好的'],
            buttonColors: ['#2f7a4a'],
            buttonSize: 15
          },
          onButton() {}
        }
      }
    }
  },

  move(x, y) {
    if (this.modal) return
    this.sc.move(y)
  },

  up(x, y) {
    const G = SM.G
    // 模态
    if (this.modal) {
      const r = ui.modalTouch(this.modal.m, this.modal.L, x, y)
      if (r === 'confirm') {
        const cb = this.modal.onConfirm
        this.modal = null
        if (cb) cb()
      } else if (r === 'cancel') {
        this.modal = null
      }
      return
    }

    const scrolled = this.sc.moved
    this.sc.up()
    if (scrolled) return

    const start = this.press
    this.press = null
    if (!start) return
    if (Math.abs(x - start.x) > 30 || Math.abs(y - start.y) > 30) return

    const L = this.L
    if (!L) return
    const cy = y - this.sc.off // 按钮在内容坐标系，需换算

    // 主线目的指引：接管一切点击
    if (this.guide) {
      const steps = this.guideSteps()
      if (L.guideSkip && ui.hit(L.guideSkip, x, y)) {
        this.finishGuide()
        return
      }
      this.guide.idx++
      if (this.guide.idx >= steps.length) this.finishGuide()
      return
    }

    // 进度浮层优先：点面板任意处关闭
    if (this.showProgress && L.achPanel && ui.hit(L.achPanel, x, y)) {
      this.showProgress = false
      return
    }

    // 故事浮层：点任意处关闭
    if (this.showStory) {
      this.showStory = false
      return
    }

    if (ui.hit(L.btns.start, x, cy)) {
      G.go('game')
    } else if (L.btns.pay && ui.hit(L.btns.pay, x, cy)) {
      this.onPayDebt()
    } else if (ui.hit(L.btns.shop, x, cy)) {
      G.go('shop')
    } else if (ui.hit(L.btns.collection, x, cy)) {
      G.go('collection')
    } else if (ui.hit(L.btns.progress, x, cy)) {
      this.showProgress = !this.showProgress
    } else if (L.btns.story && ui.hit(L.btns.story, x, cy)) {
      this.showStory = true
    } else if (ui.hit(L.btns.reset, x, y)) { // 左上角固定按钮，屏幕坐标
      this.modal = {
        m: {
          title: '重置存档',
          lines: ['确定清空所有进度，重新开始摆摊吗？'],
          confirmLabel: '重置',
          confirmColor: '#d92b1f',
          cancelLabel: '取消'
        },
        onConfirm() {
          store.resetSave()
          store.checkUnlocks()
          G.showText('已重新开始')
        }
      }
    }
  }
}

// 注入全局上下文引用：SceneManager.setEnv(G)（入口调用）

SM.register('menu', scene)
module.exports = scene
