'use strict'
// 轻量音效（小游戏版）：播放失败自动禁用

const SRC = {
  flip: 'audio/flip.wav',
  cut: 'audio/cut.wav',
  place: 'audio/place.wav',
  season: 'audio/season.wav',
  cash: 'audio/cash.wav',
  fail: 'audio/fail.wav',
  cop: 'audio/cop.wav',
  crit: 'audio/crit.wav',
  perfect: 'audio/perfect.wav',
  fever: 'audio/fever.wav'
}

const ctxs = {}
const broken = {}

function play(name) {
  if (broken[name] || !SRC[name]) return
  try {
    let c = ctxs[name]
    if (!c) {
      c = wx.createInnerAudioContext()
      c.src = SRC[name]
      c.volume = 0.7
      c.onError = function () { broken[name] = true }
      ctxs[name] = c
    }
    c.stop()
    c.play()
  } catch (e) {
    broken[name] = true
  }
}

// ============ 背景音乐（循环播放） ============
let bgm = null

function startBgm() {
  if (bgm) return
  try {
    bgm = wx.createInnerAudioContext()
    bgm.src = 'audio/bgm.mp3'
    bgm.loop = true
    bgm.volume = 0.3
    bgm.onError = function (e) {
      console.warn('bgm播放失败', e)
      try { if (bgm && bgm.destroy) bgm.destroy() } catch (err) { /* 忽略 */ }
      bgm = null // 下次触摸时重试
    }
    bgm.play()
  } catch (e) {
    console.warn('bgm初始化失败', e)
    bgm = null
  }
}

function pauseBgm() {
  try { if (bgm) bgm.pause() } catch (e) { /* 忽略 */ }
}

function resumeBgm() {
  try { if (bgm) bgm.play() } catch (e) { /* 忽略 */ }
}

module.exports = { play, startBgm, pauseBgm, resumeBgm }
