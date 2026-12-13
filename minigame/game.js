'use strict'

// ============ 微信小游戏入口 ============
// 初始化画布、主循环、全局触摸分发、场景管理

const SceneManager = require('./js/scene.js')
require('./js/scenes/menu.js')
require('./js/scenes/game.js')
require('./js/scenes/settle.js')
require('./js/scenes/exchange.js')
require('./js/scenes/prologue.js')
require('./js/scenes/shop.js')
require('./js/scenes/collection.js')
require('./js/scenes/event.js')
require('./js/scenes/debtcall.js')
require('./js/scenes/merge.js')
require('./js/scenes/skinShop.js')

const store = require('./js/store.js')
const audio = require('./js/audio.js')

// 主画布（wx.createCanvas 首次调用返回上屏画布）
const canvas = wx.createCanvas()
const ctx = canvas.getContext('2d')

// 屏幕信息
let info = {}
try {
  info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync()
} catch (e) {
  info = wx.getSystemInfoSync()
}
const W = info.windowWidth || 375
const H = info.windowHeight || 667
const dpr = info.pixelRatio || 2

canvas.width = Math.round(W * dpr)
canvas.height = Math.round(H * dpr)
ctx.scale(dpr, dpr)

// 全局上下文对象（场景共享）
const G = {
  ctx, W, H, dpr,
  time: 0,
  toast: null, // {text, life}
  showText(text) {
    this.toast = { text: String(text), life: 1.8 }
  },
  go(name, params) {
    SceneManager.switch(name, params)
  }
}

// 存档只在启动时读一次
store.loadSave()

// 注入全局上下文到场景管理器
SceneManager.setEnv(G)

// 背景音乐：启动即播，失败则每次触摸时重试
audio.startBgm()
try {
  wx.onHide(function () { audio.pauseBgm() })
  wx.onShow(function () { audio.resumeBgm() })
} catch (e) { /* 忽略 */ }

// 触摸分发（统一转成逻辑坐标）
function posOf(t) {
  return { x: t.clientX, y: t.clientY }
}
wx.onTouchStart(function (e) {
  audio.startBgm() // 若启动时播放失败，借首次触摸重试
  if (e.touches && e.touches[0]) {
    const p = posOf(e.touches[0])
    SceneManager.down(p.x, p.y)
  }
})
wx.onTouchMove(function (e) {
  if (e.touches && e.touches[0]) {
    const p = posOf(e.touches[0])
    SceneManager.move(p.x, p.y)
  }
})
wx.onTouchEnd(function (e) {
  const t = (e.changedTouches && e.changedTouches[0]) || (e.touches && e.touches[0])
  if (t) {
    const p = posOf(t)
    SceneManager.up(p.x, p.y)
  }
})
wx.onTouchCancel(function (e) {
  const t = e.changedTouches && e.changedTouches[0]
  if (t) {
    const p = posOf(t)
    SceneManager.up(p.x, p.y)
  }
})

// 主循环
let last = Date.now()
const raf = (typeof requestAnimationFrame === 'function')
  ? requestAnimationFrame
  : function (cb) { return setTimeout(cb, 16) }

function loop() {
  const now = Date.now()
  let dt = (now - last) / 1000
  last = now
  if (dt > 0.1) dt = 0.1
  if (dt < 0) dt = 0
  G.time += dt

  try {
    SceneManager.update(dt)
    ctx.clearRect(0, 0, W, H)
    SceneManager.render(ctx)

    // 全局飘字提示
    if (G.toast) {
      G.toast.life -= dt
      const a = Math.max(0, Math.min(1, G.toast.life / 0.5))
      ctx.save()
      ctx.globalAlpha = a
      ctx.font = 'bold 14px sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      const tw = ctx.measureText(G.toast.text).width + 28
      const tx = W / 2
      const ty = H * 0.36
      ctx.fillStyle = 'rgba(0,0,0,0.75)'
      roundRect(ctx, tx - tw / 2, ty - 17, tw, 34, 17)
      ctx.fill()
      ctx.fillStyle = '#ffd97a'
      ctx.fillText(G.toast.text, tx, ty)
      ctx.restore()
      if (G.toast.life <= 0) G.toast = null
    }
  } catch (err) {
    console.error('[loop error]', err)
  }

  raf(loop)
}

function roundRect(c, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2)
  c.beginPath()
  c.moveTo(x + r, y)
  c.arcTo(x + w, y, x + w, y + h, r)
  c.arcTo(x + w, y + h, x, y + h, r)
  c.arcTo(x, y + h, x, y, r)
  c.arcTo(x, y, x + w, y, r)
  c.closePath()
}

// 启动：直接进入合成玩法（新合成版为首屏；不再经过旧序章/旧菜单/旧烤肠场景）
SceneManager.switch('merge')
loop()
