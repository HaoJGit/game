'use strict'
// 轻量音效（小游戏版）：播放失败自动禁用

const SRC = {
  flip: 'audio/flip.wav',
  cut: 'audio/cut.mp3', // 水果忍者切切音效
  place: 'audio/place.wav',
  cash: 'audio/cash.wav',
  fail: 'audio/fail.wav',
  cop: 'audio/cop.wav',
  perfect: 'audio/perfect.wav',
  fever: 'audio/fever.wav',
  merge: 'audio/merge.wav', // 合成专用：嗖～飞行吸入 + 果冻砸落点（主理人 2026-12-16 拍板）
  tick: 'audio/tick.wav' // 时钟滴答：顾客盯梢 / 今晚最后10秒逐秒提醒
}

const ctxs = {}
const broken = {}

function play(name, volume) {
  if (broken[name] || !SRC[name]) return
  try {
    let c = ctxs[name]
    if (!c) {
      c = wx.createInnerAudioContext()
      c.src = SRC[name]
      c.onError = function () { broken[name] = true }
      ctxs[name] = c
    }
    c.volume = typeof volume === 'number' ? volume : 0.7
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
  if (sizzActive || !SRC.sizzle) return // 滋滋音效文件已删，直接跳过（旧场景调用安全降级）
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
// 文件名统一用 ASCII：真机上中文路径可能加载失败，导致首页 BGM 切不过去
const BGM_SRC = {
  home: { file: 'audio/home.mp3', vol: 0.5 },        // 首页 BGM：主理人拍板 0.5
  grill: { file: 'audio/grill.mp3', vol: 0.5 }       // 合成界面 BGM：同上 0.5
}
const BGM_MUTE_KEY = 'bgmMuted'
const bgmCtxs = {}
let bgmScene = 'grill' // 首屏即合成页，启动直接播烤肠 BGM，不再需要旧可爱日常 BGM
let bgmPlaying = false
let bgmMuted = false
try { bgmMuted = !!wx.getStorageSync(BGM_MUTE_KEY) } catch (e) { bgmMuted = false }

function applyBgmVolume(scene) {
  const a = bgmCtxs[scene], cfg = BGM_SRC[scene]
  if (!a || !cfg) return
  try { a.volume = bgmMuted ? 0 : cfg.vol } catch (e) { /* 忽略 */ }
}

function ensureBgmScene(scene) {
  if (bgmCtxs[scene]) {
    applyBgmVolume(scene)
    return bgmCtxs[scene]
  }
  const cfg = BGM_SRC[scene]
  if (!cfg) return null
  try {
    const a = wx.createInnerAudioContext()
    a.src = cfg.file
    a.loop = true
    a.volume = bgmMuted ? 0 : cfg.vol
    a.onError = function (e) {
      console.warn('[bgm] ' + scene + ' 播放失败', e)
      try { if (a.destroy) a.destroy() } catch (err) { /* 忽略 */ }
      bgmCtxs[scene] = null
      if (bgmScene === scene) bgmPlaying = false
    }
    bgmCtxs[scene] = a
    return a
  } catch (e) {
    console.warn('[bgm] 创建 ' + scene + ' 失败', e)
    return null
  }
}

// 切换场景：必须彻底移除其它 BGM。真机上 stop() 不保证旧曲真正退出
// （实例还留在 bgmCtxs 里，onShow/resume 时可能被再次 play 造成两条同时响），
// 所以这里 stop + destroy + 从表中删除，下次切回来会重建一个全新实例。
function stopOtherBgm(scene) {
  Object.keys(bgmCtxs).forEach(function (k) {
    if (k === scene || !bgmCtxs[k]) return
    try { bgmCtxs[k].stop() } catch (e) { /* 忽略 */ }
    try { if (bgmCtxs[k].destroy) bgmCtxs[k].destroy() } catch (e) { /* 忽略 */ }
    bgmCtxs[k] = null
  })
}

function setBgmScene(scene) {
  if (!BGM_SRC[scene]) scene = 'grill'
  const prev = bgmScene
  bgmScene = scene
  // leave 和 enter 可能连续调用同一场景；确实还在播就别二次重启
  // 注意实例若已被广告/onError 销毁（bgmCtxs[scene] 为 null），必须重建，不能跳过
  if (prev === scene && bgmPlaying && bgmCtxs[scene]) {
    applyBgmVolume(scene)
    return
  }
  try {
    stopOtherBgm(scene)
    const a = ensureBgmScene(scene)
    if (!a) { bgmPlaying = false; return }
    applyBgmVolume(scene)
    a.stop()   // 从头播，避免回到首页还残留合成页的半段旋律
    a.play()
    bgmPlaying = true
  } catch (e) {
    bgmPlaying = false
    console.warn('[bgm] 切换到 ' + scene + ' 失败', e)
  }
}

// 启动/首次触摸重试：已在播就不要重启，否则每次点屏幕 BGM 都会从头开始
function startBgm() {
  const a = bgmCtxs[bgmScene]
  if (a && bgmPlaying) {
    applyBgmVolume(bgmScene)
    return
  }
  setBgmScene(bgmScene)
}

function pauseBgm() {
  try {
    const a = bgmCtxs[bgmScene]
    if (a) a.pause()
    bgmPlaying = false
  } catch (e) { /* 忽略 */ }
}

function resumeBgm() {
  try {
    // 广告/切后台回来时，其它 BGM 可能还活着 → 先彻底停掉，保证同一时刻只有一条在播
    stopOtherBgm(bgmScene)
    let a = bgmCtxs[bgmScene]
    if (!a) a = ensureBgmScene(bgmScene) // 实例被广告/onError 销毁过则重建
    if (a) {
      applyBgmVolume(bgmScene)
      a.play()
      bgmPlaying = true
    }
  } catch (e) { /* 忽略 */ }
}

// BGM 静音开关：只静音背景音乐，不影响音效；偏好落存档，重进游戏仍保持
function setBgmMuted(muted) {
  bgmMuted = !!muted
  Object.keys(bgmCtxs).forEach(function (k) { applyBgmVolume(k) })
  try { wx.setStorageSync(BGM_MUTE_KEY, bgmMuted ? 1 : 0) } catch (e) { /* 忽略 */ }
  return bgmMuted
}

function toggleBgmMute() {
  return setBgmMuted(!bgmMuted)
}

function isBgmMuted() {
  return bgmMuted
}

module.exports = {
  play, startBgm, pauseBgm, resumeBgm, setBgmScene,
  setBgmMuted, toggleBgmMute, isBgmMuted,
  sizzleOn, sizzleOff
}
