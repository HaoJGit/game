// 轻量音效：播放失败时自动禁用，不影响游戏
const SRC = {
  flip: '/static/audio/flip.wav',
  cut: '/static/audio/cut.wav',
  place: '/static/audio/place.wav',
  season: '/static/audio/season.wav',
  cash: '/static/audio/cash.wav',
  fail: '/static/audio/fail.wav',
  cop: '/static/audio/cop.wav'
}

const ctxs = {}
const broken = {}

export function play(name) {
  if (broken[name] || !SRC[name]) return
  try {
    let c = ctxs[name]
    if (!c) {
      c = uni.createInnerAudioContext()
      c.src = SRC[name]
      c.volume = 0.7
      c.onError = () => { broken[name] = true }
      ctxs[name] = c
    }
    c.stop()
    c.play()
  } catch (e) {
    broken[name] = true
  }
}
