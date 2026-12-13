// 背景图加载：首页 / 摆摊 / 切肠（子弹时间）
const imgs = {}
let started = false

function load() {
  if (started) return
  started = true
  // 首页背景已换新（与棋盘同系列的夜市地摊风），其余沿用原图
  const files = {
    home: 'img/bg_home_new.jpg', // 新首页背景；如需回退改为 img/bg_home.jpg
    stall: 'img/bg_stall.jpg',
    cut: 'img/bg_cut.jpg'
  }
  for (const n in files) {
    try {
      const im = wx.createImage()
      im.onload = function () { imgs[n] = im }
      im.src = files[n]
    } catch (e) {
      console.warn('背景加载失败', n, e)
    }
  }
}

function get(n) { return imgs[n] || null }

function sizeOf(img) {
  const iw = img.width || img.naturalWidth
  const ih = img.height || img.naturalHeight
  return (iw && ih) ? { iw, ih } : null
}

// 等比铺满屏幕（cover），返回是否绘制成功
function cover(ctx, n, w, h) {
  const img = imgs[n]
  if (!img) return false
  const s0 = sizeOf(img)
  if (!s0) return false
  const s = Math.max(w / s0.iw, h / s0.ih)
  try {
    ctx.drawImage(img, (w - s0.iw * s) / 2, (h - s0.ih * s) / 2, s0.iw * s, s0.ih * s)
    return true
  } catch (e) {
    return false
  }
}

// 摆摊背景：把「桌面边缘」(图内高度比例) 对齐到屏幕 edgeY，并保证铺满。
// 返回烤具应摆放的 y（桌面靠下一截，避开调料瓶），图片未就绪返回 -1。
const TABLE_EDGE_R = 0.376  // 桌沿在原图中的高度比例（用户裁剪版 720x1212：brownRatio 探测 456/1212）
const BOTTLE_BOT_R = 0.514  // 调料瓶底部在原图中的高度比例（用户裁剪版：白贴纸描边探测 623/1212）

function stall(ctx, w, h) {
  const img = imgs.stall
  if (!img) return -1
  const s0 = sizeOf(img)
  if (!s0) return -1
  const edgeY = h * 0.259
  // 缩放需同时满足：铺满宽、桌沿落在 edgeY、底部铺满
  let s = w / s0.iw
  s = Math.max(s, edgeY / (TABLE_EDGE_R * s0.ih))
  s = Math.max(s, (h - edgeY) / ((1 - TABLE_EDGE_R) * s0.ih))
  const dx = (w - s0.iw * s) / 2
  const dy = edgeY - TABLE_EDGE_R * s0.ih * s
  try {
    ctx.drawImage(img, dx, dy, s0.iw * s, s0.ih * s)
  } catch (e) {
    return -1
  }
  // 顶部压暗，保证 HUD 文字可读
  const g = ctx.createLinearGradient(0, 0, 0, h * 0.3)
  g.addColorStop(0, 'rgba(8,5,10,0.55)')
  g.addColorStop(1, 'rgba(8,5,10,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, w, h * 0.3)
  // 烤具放在调料瓶下方的桌面上
  const bottleBot = dy + BOTTLE_BOT_R * s0.ih * s
  return Math.max(edgeY + h * 0.1, Math.min(bottleBot + h * 0.008, h * 0.47))
}

load()

module.exports = { load, get, cover, stall }
