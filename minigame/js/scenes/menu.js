'use strict'
// 主菜单场景：夜市招牌标题 + 进度入口

const SM = require('../scene.js')
const store = require('../store.js')
const ui = require('../ui.js')

const scene = {
  sc: new ui.Scroller(),
  showProgress: false,
  L: null,      // 布局矩形（每帧更新）
  press: null,  // 按下记录
  modal: null,  // {m, L, onConfirm}

  enter() {
    store.checkUnlocks()
    store.checkStories()
    store.save()
    this.showProgress = false
    this.sc.off = 0
    this.modal = null
  },

  update(dt) {
    if (this.sc.dragging) { /* 滚动由 move 驱动 */ }
  },

  render(ctx) {
    const G = SM.G
    const w = G.W, h = G.H
    ui.bg(ctx, w, h)
    ui.lamp(ctx, w - 46, 46, 13)

    const L = this.L = { btns: {} }
    const pad = Math.round(w * 0.06)

    // 内容区（带滚动）
    const scrollOff = this.sc.off
    ctx.save()
    ctx.translate(0, scrollOff)

    let y = 96
    // 前世标题
    ui.text(ctx, '重 生 回 到 2 0 1 0', w / 2, y, {
      size: 12, color: '#8f8296', align: 'center'
    })
    y += 42
    // 标题字号自适应：保证「在地摊卖淀粉肠」7个字完整显示
    const tSize = Math.min(Math.round(w * 0.17), Math.floor((w - pad * 2) / 7))
    ui.text(ctx, '重生之我', w / 2, y, {
      size: tSize, weight: 'bold', color: '#ffd97a',
      align: 'center', shadow: '#7a3b12', shadowDy: 3
    })
    y += Math.round(tSize * 1.3)
    ui.text(ctx, '在地摊卖淀粉肠', w / 2, y, {
      size: tSize, weight: 'bold', color: '#ffd97a',
      align: 'center', shadow: '#7a3b12', shadowDy: 3
    })

    // 喷绘招牌
    y += 34
    const sw = w - pad * 2
    const sh = 138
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
    ui.text(ctx, '黄金脆皮烤肠', 0, -14, {
      size: Math.round(w * 0.145), weight: 'bold', color: ui.PAL.red,
      align: 'center', baseline: 'middle', shadow: '#ffffff', shadowDx: 1.5, shadowDy: 1.5
    })
    ui.text(ctx, store.sausagePrice() + '元一根', 0, 30, {
      size: Math.round(w * 0.10), weight: 'bold', color: ui.PAL.red,
      align: 'center', baseline: 'middle'
    })
    ui.text(ctx, '沙拉味 · 番茄味 · 五香味 · 秘制香辣 · 招牌香辣', 0, 58, {
      size: 11, color: '#6b4a00', align: 'center', baseline: 'middle'
    })
    ctx.restore()
    y += sh + 24

    // 数据三格
    const gap = 10
    const cw = (w - pad * 2 - gap * 2) / 3
    const stats = [
      ['第', String(store.state.day), '天'],
      ['余额', String(store.state.money), '元'],
      ['累计', String(store.state.totalServed), '根']
    ]
    L.stats = []
    stats.forEach((s, i) => {
      const x = pad + i * (cw + gap)
      ui.fillRR(ctx, x, y, cw, 62, 12, 'rgba(255,255,255,0.06)')
      ui.strokeRR(ctx, x, y, cw, 62, 12, 'rgba(255,255,255,0.12)', 1)
      const cx = x + cw / 2
      ui.text(ctx, s[0], cx - 26, y + 31, { size: 12, color: ui.PAL.gray, align: 'center', baseline: 'middle' })
      ui.text(ctx, s[1], cx + 4, y + 31, {
        size: 20, weight: 'bold', color: i === 1 ? ui.PAL.green : ui.PAL.gold,
        align: 'center', baseline: 'middle'
      })
      ui.text(ctx, s[2], cx + 32, y + 31, { size: 12, color: ui.PAL.gray, align: 'center', baseline: 'middle' })
    })
    y += 62 + 22

    // 开场白
    if (store.state.day === 1 && store.state.nights === 0) {
      const lines = ui.wrapLines(ctx, '闹钟没响，你睁眼还在 2010 年的出租屋里。口袋里只剩 100 块，楼下停着舅公留下的破三轮。今晚，就出摊吧。', w - pad * 2 - 24, 13)
      const ph = lines.length * 22 + 24
      ui.fillRR(ctx, pad, y, w - pad * 2, ph, 8, 'rgba(255,214,120,0.07)')
      ctx.fillStyle = ui.PAL.amber
      ctx.fillRect(pad, y, 3, ph)
      lines.forEach((ln, i) => {
        ui.text(ctx, ln, pad + 14, y + 22 + i * 22, { size: 13, color: '#c9bdd4' })
      })
      y += ph + 26
    }

    // 菜单按钮
    const bw = w - pad * 2
    L.btns.start = ui.button(ctx, pad, y, bw, 56, '开始营业', {
      bg: '#e0452f', size: 19, radius: 14
    })
    y += 56 + 16
    const hw = (bw - 14) / 2
    L.btns.shop = ui.button(ctx, pad, y, hw, 48, '摊位升级', {
      bg: 'rgba(255,255,255,0.08)', border: 'rgba(255,201,60,0.4)', color: ui.PAL.gold, size: 15
    })
    L.btns.collection = ui.button(ctx, pad + hw + 14, y, hw, 48, '摊主图鉴', {
      bg: 'rgba(255,255,255,0.08)', border: 'rgba(255,201,60,0.4)', color: ui.PAL.gold, size: 15
    })
    y += 48 + 16
    L.btns.progress = ui.button(ctx, pad, y, bw, 46, this.showProgress ? '收起夜市进度' : '夜市进度', {
      bg: 'rgba(255,255,255,0.08)', border: 'rgba(255,255,255,0.2)', color: '#cfc3da', size: 14
    })
    y += 46 + 20

    // 成就面板
    if (this.showProgress) {
      const achs = store.ACHIEVEMENTS.map(a => ({ ...a, done: a.check(store.state) }))
      const rowH = 58
      const ph = achs.length * rowH + 20
      ui.fillRR(ctx, pad, y, w - pad * 2, ph, 12, 'rgba(0,0,0,0.35)')
      achs.forEach((a, i) => {
        const ry = y + 10 + i * rowH
        ctx.fillStyle = a.done ? ui.PAL.green : '#4a4055'
        ctx.beginPath()
        ctx.arc(pad + 26, ry + 24, 6, 0, Math.PI * 2)
        ctx.fill()
        if (a.done) {
          ctx.save()
          ctx.shadowColor = ui.PAL.green
          ctx.shadowBlur = 8
          ctx.fill()
          ctx.restore()
        }
        ui.text(ctx, a.name, pad + 46, ry + 20, { size: 15, weight: 'bold', color: a.done ? '#efe6f5' : '#8a7f95' })
        ui.text(ctx, a.desc, pad + 46, ry + 40, { size: 12, color: ui.PAL.dim })
        ui.text(ctx, a.done ? '已达成' : '未达成', w - pad - 20, ry + 30, {
          size: 12, color: a.done ? ui.PAL.green : '#6f6578', align: 'right', baseline: 'middle'
        })
        if (i < achs.length - 1) {
          ctx.strokeStyle = 'rgba(255,255,255,0.08)'
          ctx.setLineDash([4, 4])
          ctx.beginPath()
          ctx.moveTo(pad + 16, ry + rowH)
          ctx.lineTo(w - pad - 16, ry + rowH)
          ctx.stroke()
          ctx.setLineDash([])
        }
      })
      y += ph + 24
    }

    // 重置存档
    L.btns.reset = ui.button(ctx, w / 2 - 70, y, 140, 36, '重置存档', {
      bg: 'rgba(0,0,0,0)', color: '#6f6578', size: 13, weight: 'normal'
    })
    y += 36 + 60

    ctx.restore()

    // 设置滚动范围（y 即内容总高）
    this.sc.setMax(y, h)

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

    if (ui.hit(L.btns.start, x, cy)) {
      G.go('game')
    } else if (ui.hit(L.btns.shop, x, cy)) {
      G.go('shop')
    } else if (ui.hit(L.btns.collection, x, cy)) {
      G.go('collection')
    } else if (ui.hit(L.btns.progress, x, cy)) {
      this.showProgress = !this.showProgress
    } else if (ui.hit(L.btns.reset, x, cy)) {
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
