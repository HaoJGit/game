'use strict'
const store = require('./store.js')
const state = store.state
const names = ['原始','樱花','青瓷','熔岩','蜂蜜','极光','冰晶','熊猫','赤龙']
const colors = [
  ['#db753a','#ffe9ac'], ['#ec6297','#fff1d8'], ['#36c4b6','#e4fff3'],
  ['#513348','#ff6b21'], ['#ffbe35','#873e23'], ['#7164ea','#62ffdc'],
  ['#409fee','#defaff'], ['#63a64b','#fffbea'], ['#e44326','#ffd363']
]
function owned(lv,k) { return !k || !!(state.skinBook || {})[lv*10+k] }
function grant(lv,k) {
  if (!state.skinBook) state.skinBook = {}
  state.skinBook[lv*10+k] = true
}
function adSkin(lv,k) { return lv>=2 && lv<=7 && k===1 } // 仅樱花看广告送；青瓷(k=2)改为付费购买
function price(lv,k) { return (lv===2 && k===3 ? 50 : 10*lv + 15*k) * 2 } // 付费皮肤价格×2（主理人 2026-12-22 拍板）
function equip(lv,k) {
  if (!(lv>=2 && lv<=7 && k>=0 && k<names.length)) return
  if (!owned(lv,k)) {
    if (adSkin(lv,k) || lv===7 && k===5 || state.mergeCodex.indexOf(lv)<0 || state.mergeCoins<price(lv,k)) return
    state.mergeCoins -= price(lv,k)
    grant(lv,k)
  }
  if (!state.worn) state.worn = {}
  state.worn[lv] = k
  store.save()
}

const cache = {}
function sprite(lv,k) {
  const id = lv*10+k
  if (!cache[id]) {
    const im = wx.createImage()
    cache[id] = im
    im.src = k===0 ? 'img/L'+lv+'.png' : 'img/skins/L'+lv+'_'+k+'.png'
  }
  const im = cache[id]
  return im.width && im.height ? im : null
}

function draw(c,lv,k,x,y,size) {
  const im = sprite(lv,k)
  if (!im) return
  c.save()
  c.translate(x,y)
  // Original stickers include the level badge. Clip its central area only
  // so the flame, crown and sausage tips on either side stay visible.
  const top = k ? 0 : [0,0,.26,.19,.175,.18,.095,.05][lv]
  const scale = size*2/Math.max(im.width,im.height*(1-top))
  const w = im.width*scale, h = im.height*scale
  c.translate(-w/2,-h*(1+top)/2)
  if (!k) {
    const [left,right,bottom] = [null,null,[.26,.68,.25],[.30,.65,.214],
      [.25,.67,.24],[.235,.662,.24],[.328,.643,.221],[.36,.66,.204]][lv]
    c.beginPath()
    c.moveTo(0,top*h)
    c.lineTo(left*w,top*h)
    c.lineTo(left*w,bottom*h)
    c.lineTo(right*w,bottom*h)
    c.lineTo(right*w,top*h)
    c.lineTo(w,top*h)
    c.lineTo(w,h)
    c.lineTo(0,h)
    c.closePath()
    c.clip()
  }
  c.drawImage(im,0,0,w,h)
  c.restore()
}

// Keep the source level badge legible at board scale.
function sticker(ctx,key,x,y,w,h,original) {
  if (!/^lv[2-7]$/.test(key)) return false
  const lv = +key.slice(2)
  const k = (state.worn||{})[lv]
  if (!k || !original || !original.width) return false
  const im = sprite(lv,k)
  if (!im) return false
  const size = Math.min(w,h)
  const left = x+(w-size)/2, top = y+(h-size)/2
  ctx.drawImage(im,left+.06*size,top+.12*size,.88*size,.88*size)
  const [bx,bw,bh] = [null,null,[.267,.402,.24],[.31,.333,.21],
    [.253,.411,.236],[.24,.42,.236],[.332,.307,.218],[.366,.29,.2]][lv]
  ctx.drawImage(original,bx*original.width,0,bw*original.width,bh*original.height,
    left+.22*size,top,.4*size,.265*size)
  return true
}
module.exports={adSkin,names,colors,owned,grant,price,equip,draw,sticker}
