'use strict'
// 轻量音效（小游戏版）：播放失败自动禁用

const SRC = {
  flip: 'audio/flip.wav',
  cut: 'audio/cut.wav',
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

// ============ 背景音乐（双场景切换：可爱日常 / 紧张交易） ============
let bgm = null
let bgmTrade = null
let bgmScene = 'cute'

function ensureBgm() {
  if (bgm) return
  bgm = wx.createInnerAudioContext()
  bgm.src = 'audio/bgm.mp3'
  bgm.loop = true
  bgm.volume = 0.15 // 全局 BGM 调柔：音量减半，不刺耳
  bgm.onError = function (e) {
    console.warn('bgm播放失败', e)
    try { if (bgm && bgm.destroy) bgm.destroy() } catch (err) { /* 忽略 */ }
    bgm = null
  }
}

function ensureBgmTrade() {
  if (bgmTrade) return
  bgmTrade = wx.createInnerAudioContext()
  bgmTrade.src = 'audio/bgm_trade.mp3'
  bgmTrade.loop = true
  bgmTrade.volume = 0.16 // 交易 BGM 同样调柔
  bgmTrade.onError = function (e) {
    console.warn('trade bgm播放失败', e)
    try { if (bgmTrade && bgmTrade.destroy) bgmTrade.destroy() } catch (err) { /* 忽略 */ }
    bgmTrade = null
  }
}

function setBgmScene(scene) {
  if (bgmScene === scene) {
    // 场景没变，但若处于暂停（如退后台回来）也要恢复播放
    if (scene === 'trade') { try { if (bgmTrade) bgmTrade.play() } catch (e) { /* 忽略 */ } }
    else { try { if (bgm) bgm.play() } catch (e) { /* 忽略 */ } }
    return
  }
  bgmScene = scene
  try {
    if (scene === 'trade') {
      ensureBgmTrade()
      if (bgm) bgm.pause()
      if (bgmTrade) bgmTrade.play()
    } else {
      if (bgmTrade) bgmTrade.pause()
      ensureBgm()
      if (bgm) bgm.play()
    }
  } catch (e) { /* 忽略 */ }
}

function startBgm() {
  ensureBgm()
  try { if (bgm && bgmScene === 'cute') bgm.play() } catch (e) { /* 忽略 */ }
}

function pauseBgm() {
  try { if (bgm) bgm.pause() } catch (e) { /* 忽略 */ }
}

function resumeBgm() {
  try { if (bgm) bgm.play() } catch (e) { /* 忽略 */ }
}

module.exports = { play, startBgm, pauseBgm, resumeBgm, setBgmScene, sizzleOn, sizzleOff }
