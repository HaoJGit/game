'use strict'
// 轻量音效（小游戏版）：播放失败自动禁用

const SRC = {
  flip: 'audio/flip.wav',
  cut: 'audio/cut.mp3', // 水果忍者切切音效（替换原 wav）
  place: 'audio/place.wav',
  season: 'audio/season.mp3', // 撒调料：用户自选的香料盐倾斜音效
  cash: 'audio/cash.wav',
  fail: 'audio/fail.wav',
  cop: 'audio/cop.wav',
  crit: 'audio/crit.wav',
  perfect: 'audio/perfect.wav',
  fever: 'audio/fever.wav',
  sizzle: 'audio/sizzle.wav'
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

// ============ 滋滋冒油循环（烤肠在火上时开启） ============
let sizz = null
let sizzActive = false

function sizzleOn() {
  if (sizzActive) return
  sizzActive = true
  try {
    if (!sizz) {
      sizz = wx.createInnerAudioContext()
      sizz.src = SRC.sizzle
      sizz.loop = true
      sizz.volume = 0.22
      sizz.onError = function () { sizz = null }
    }
    sizz.play()
  } catch (e) { sizz = null }
}

function sizzleOff() {
  if (!sizzActive) return
  sizzActive = false
  try { if (sizz) sizz.pause() } catch (e) { /* 忽略 */ }
}

// ============ 背景音乐（多场景切换：可爱日常 / 紧张交易 / 首页 / 烤肠） ============
const BGM_SRC = {
  cute: { file: 'audio/bgm.mp3', vol: 0.15 },        // 可爱日常
  trade: { file: 'audio/bgm_trade.mp3', vol: 0.16 }, // 紧张交易
  home: { file: 'audio/首页.mp3', vol: 0.15 },       // 首页 BGM
  grill: { file: 'audio/烤肠.mp3', vol: 0.15 }       // 烤肠（营业）界面 BGM
}
const bgmCtxs = {}
let bgmScene = 'cute'

function ensureBgmScene(scene) {
  if (bgmCtxs[scene]) return
  const cfg = BGM_SRC[scene]
  if (!cfg) return
  try {
    const a = wx.createInnerAudioContext()
    a.src = cfg.file
    a.loop = true
    a.volume = cfg.vol // 全局 BGM 调柔：不刺耳
    a.onError = function (e) {
      console.warn(scene + ' bgm播放失败', e)
      try { if (a.destroy) a.destroy() } catch (err) { /* 忽略 */ }
      bgmCtxs[scene] = null
    }
    bgmCtxs[scene] = a
  } catch (e) { /* 忽略 */ }
}

function setBgmScene(scene) {
  if (!BGM_SRC[scene]) scene = 'cute'
  const prev = bgmScene
  bgmScene = scene
  try {
    if (prev !== scene && bgmCtxs[prev]) bgmCtxs[prev].pause()
    ensureBgmScene(scene)
    // 场景没变，但若处于暂停（如退后台回来）也要恢复播放
    if (bgmCtxs[scene]) bgmCtxs[scene].play()
  } catch (e) { /* 忽略 */ }
}

function startBgm() {
  setBgmScene(bgmScene)
}

function pauseBgm() {
  try { const a = bgmCtxs[bgmScene]; if (a) a.pause() } catch (e) { /* 忽略 */ }
}

function resumeBgm() {
  try { const a = bgmCtxs[bgmScene]; if (a) a.play() } catch (e) { /* 忽略 */ }
}

module.exports = { play, startBgm, pauseBgm, resumeBgm, setBgmScene, sizzleOn, sizzleOff }
