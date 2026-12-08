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

    let y = 96
    // 前世标题（深色底签，防止和背景糊在一起）
    ui.fillRR(ctx, w / 2 - 92, y - 12, 184, 24, 12, 'rgba(0,0,0,0.6)')
    // ui.text(ctx, '重 生 回 到 2 0 1 0', w / 2, y, {
    //   size: 12, color: '#efe6f8', align: 'center', baseline: 'middle'
    // })
    y += 42
    // 标题字号自适应：保证「在地摊卖淀粉肠」7个字完整显示
    const tSize = Math.min(Math.round(w * 0.17), Math.floor((w - pad * 2) / 7))
    ui.text(ctx, '重生之我', w / 2, y, {
      size: tSize, weight: 'bold', color: '#ffd97a',
      align: 'center', shadow: '#000000', shadowDy: 3
    })
    y += Math.round(tSize * 1.3)
    ui.text(ctx, '在地摊卖淀粉肠', w / 2, y, {
      size: tSize, weight: 'bold', color: '#ffd97a',
      align: 'center', shadow: '#000000', shadowDy: 3
    })

    // 喷绘招牌
    y += 24
    const sw = w - pad * 2
    const sh = 130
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
    ui.text(ctx, '黄金脆皮烤肠', 0, -30, {
      size: Math.round(w * 0.135), weight: 'bold', color: ui.PAL.red,
      align: 'center', baseline: 'middle', shadow: '#ffffff', shadowDx: 1.5, shadowDy: 1.5
    })
    ui.text(ctx, store.sausagePrice() + '元一根', 0, 18, {
      size: Math.round(w * 0.095), weight: 'bold', color: ui.PAL.red,
      align: 'center', baseline: 'middle'
    })
    ui.text(ctx, '沙拉味 · 番茄味 · 五香味 · 秘制香辣 · 招牌香辣', 0, 52, {
      size: 11, color: '#6b4a00', align: 'center', baseline: 'middle'
    })
    ctx.restore()
    y += sh + 20

    // 数据三格：标签在上、数值在下（单行整串不重叠），深底防背景干扰，余额格更宽
    const gap = 10
    const base = w - pad * 2 - gap * 2
    const ws = [Math.round(base * 0.28), Math.round(base * 0.40), 0]
    ws[2] = base - ws[0] - ws[1]
    const stats = [
      ['营业天数', store.state.day + ' 天', ui.PAL.gold, 17],
      ['余额', '¥' + store.state.money.toFixed(2), ui.PAL.green, 19],
      ['累计卖出', store.state.totalServed + ' 根', ui.PAL.gold, 17]
    ]
    L.stats = []
    let statX = pad
    stats.forEach((s, i) => {
      const cwi = ws[i]
      L.stats.push({ x: statX, y, w: cwi, h: 64 })
      ui.fillRR(ctx, statX, y, cwi, 64, 12, 'rgba(6,4,10,0.78)')
      ui.strokeRR(ctx, statX, y, cwi, 64, 12, 'rgba(255,201,60,0.30)', 1)
      ui.text(ctx, s[0], statX + cwi / 2, y + 18, {
        size: 11, color: '#b9adc7', align: 'center', baseline: 'middle'
      })
      ui.text(ctx, s[1], statX + cwi / 2, y + 44, {
        size: s[3], weight: 'bold', color: s[2],
        align: 'center', baseline: 'middle', shadow: '#000000', shadowDy: 2
      })
      statX += cwi + gap
    })
    y += 64 + 16

    // 开场白（固定占位 3 行：有无内容都不挪动下方按钮）
    const ph = 72
    ui.fillRR(ctx, pad, y, w - pad * 2, ph, 8, 'rgba(6,4,12,0.72)')
    ctx.fillStyle = ui.PAL.amber
    ctx.fillRect(pad, y, 3, ph)
    const introText = (store.state.day === 1 && store.state.nights === 0)
      ? '闹钟没响，你睁眼还在 2010 年的出租屋里。口袋里只剩 100 块，楼下停着舅公留下的破三轮。今晚，就出摊吧。'
      : '第 ' + store.state.day + ' 天 · 收摊后去摊位升级：招牌加宽时机黄区，提价延长子弹时间。'
    ui.wrapLines(ctx, introText, w - pad * 2 - 24, 13).slice(0, 3).forEach((ln, i) => {
      ui.text(ctx, ln, pad + 14, y + 16 + i * 19, { size: 13, color: '#efe6f5' })
    })
    y += ph + 16

    // 菜单按钮
    const bw = w - pad * 2
    L.btns.start = ui.button(ctx, pad, y, bw, 56, '开始营业', {
      bg: '#e0452f', size: 19, radius: 14
    })
    y += 56 + 14
    const hw = (bw - 14) / 2
    L.btns.shop = ui.button(ctx, pad, y, hw, 48, '摊位升级', {
      bg: 'rgba(0,0,0,0.55)', border: 'rgba(255,201,60,0.55)', color: '#ffe9a8', size: 15
    })
    L.btns.collection = ui.button(ctx, pad + hw + 14, y, hw, 48, '摊主图鉴', {
      bg: 'rgba(0,0,0,0.55)', border: 'rgba(255,201,60,0.55)', color: '#ffe9a8', size: 15
    })
    y += 48 + 14
    L.btns.progress = ui.button(ctx, pad, y, bw, 46, this.showProgress ? '收起夜市进度' : '夜市进度', {
      bg: 'rgba(0,0,0,0.5)', border: 'rgba(255,255,255,0.3)', color: '#e4dae8', size: 14
    })
    y += 46 + 12
    // L.btns.story = ui.button(ctx, pad, y, bw, 46, '前世今生 · 背景故事', {
    //   bg: 'rgba(0,0,0,0.55)', border: 'rgba(255,201,60,0.45)', color: '#ffe9a8', size: 14
    // })
    y += 46 + 7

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
        '创业、融资、对赌——最后负债 12 万，',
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
  },

  down(x, y) {
    if (this.modal) return
    this.sc.down(y)
    this.press = { x, y }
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
