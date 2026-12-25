'use strict'
const store = require('./store.js')
const names = ['默认','爱心绽放','金币喷泉','彩虹星星','夜市烟花','樱花飘落','冰晶飞雪']
const prices = [0,60,80,100,120,140,160]
function owned(id) {
  return id === 0 || (store.state.mergeFxOwned || []).includes(id)
}
function adFx(id){return id===1 || id===2}
function equip(id, rewarded=false) {
  const s = store.state
  if (!Number.isInteger(id) || !names[id]) return
  if (!owned(id)) {
    if(adFx(id)){
      if(!rewarded)return
    }else{
      if (!(s.mergeCoins >= prices[id])) return
      s.mergeCoins -= prices[id]
    }
    s.mergeFxOwned = (s.mergeFxOwned || []).concat(id)
  }
  s.mergeFx = id
  store.save()
}
const rainbow = ['#ff5375','#ff9d35','#ffdc47','#38dba9','#61bfff','#bf8aff']
function draw(c,id,x,y,t,scale) {
  if (!id || t<0 || t>=1) return
  const count = id===4 ? 24 : 12
  c.save()
  c.translate(x,y)
  c.scale(scale,scale)
  c.globalAlpha=Math.min(1,(1-t)*3)
  for(let i=0;i<count;i++){
    const angle=i*2*Math.PI/count
    const speed=1-(1-t)*(1-t)
    const r=9+speed*(33+13*(i%3))
    let dx=r*Math.cos(angle),dy=r*Math.sin(angle)
    if(id===2){
      dx=(i%6-2.5)*22*t
      dy=150*t*t-(155+i%4*18)*t
    } else if(id===5){
      dx=(i%6-2.5)*17+11*Math.sin(t*6+i)
      dy=108*t-57-i%3*9
    } else if(id===1) dy-=27*t
    c.save()
    c.translate(dx,dy)
    c.lineWidth=1.4
    c.strokeStyle='#fff8dc'
    c.fillStyle=rainbow[i%6]
    c.beginPath()
    if(id===1){
      c.fillStyle=i%2?'#ff4679':'#ff8eac'
      c.moveTo(0,6)
      c.arc(-3,-2,3.5,2.5,5.76)
      c.arc(3,-2,3.5,3.66,6.92)
      c.closePath()
    } else if(id===2){
      c.scale(.35+.65*Math.abs(Math.cos(i+t*9)),1)
      c.fillStyle='#ffce35'
      c.strokeStyle='#d67b16'
      c.arc(0,0,6,0,Math.PI*2)
      c.moveTo(0,-3); c.lineTo(0,3)
    } else if(id===3){
      c.rotate(t*4)
      for(let j=0;j<10;j++){
        const a=j*Math.PI/5, d=j%2?3:7
        c.lineTo(Math.sin(a)*d,-Math.cos(a)*d)
      }
      c.closePath()
    } else if(id===4){
      c.rotate(angle)
      c.strokeStyle=['#ff7941','#ffd843','#ff4780'][i%3]
      c.lineWidth=2.5
      c.moveTo(-15*(1-t),0); c.lineTo(0,0)
      c.moveTo(4,0); c.lineTo(6,0)
    } else if(id===5){
      c.rotate(t*5+i)
      c.fillStyle=i%2?'#ffafca':'#ff76a7'
      c.ellipse(0,0,3,7,0,0,2*Math.PI)
    } else {
      c.rotate(t*3)
      c.strokeStyle=i%2?'#63cfff':'#bdfaff'
      c.lineWidth=1.8
      for(let j=0;j<6;j++){
        c.rotate(Math.PI/3)
        c.moveTo(0,0);c.lineTo(7,0)
        c.moveTo(6,-2);c.lineTo(4,0);c.lineTo(6,2)
      }
    }
    if(id!==4 && id!==6)c.fill()
    c.stroke()
    c.restore()
  }
  c.restore()
}

function panel(scene,c,btn,text) {
  const id=scene.fxId, active=store.state.mergeFx||0
  const time=scene.fxTime%1.45
  const size=22+4*Math.sin(Math.min(time*4,1)*Math.PI)
  // 主视觉上移、网格行距 58→66，与食材图鉴 tab 统一透气风格
  require('./skins.js').draw(c,4,(store.state.worn||{})[4]||0,187,195,size)
  draw(c,id,187,195,time,1.18)
  text(names[id],187,270,18)
  for(let i=1;i<names.length;i++){
    const x=16+(i-1)%2*175,y=290+Math.floor((i-1)/2)*66
    btn(x,y,168,54,'',()=>{scene.fxId=i;scene.fxTime=0},id===i?'#26766e':null)
    text(names[i],x+84,y+17,14)
    text(active===i?'已装备':owned(i)?'已拥有':adFx(i)?'看一次广告':prices[i]+' 金币',x+84,y+38,12,'#ffda87')
  }
  const ad=adFx(id)&&!owned(id)
  const ready=ad||owned(id)||store.state.mergeCoins>=prices[id]
  const label=id===active?'已装备':owned(id)?'装备特效':ad?'看一次广告 · 永久解锁并装备':ready?'购买并装备 · '+prices[id]+' 金币':'还差 '+(prices[id]-store.state.mergeCoins)+' 金币'
  btn(16,490,93,43,'恢复默认',()=>{equip(0);scene.fxId=0})
  btn(117,490,242,43,label,()=>{
    if(!ready || scene.fxId!==id || !scene.fxTab)return
    if(ad)scene.watch(()=>equip(id,true))
    else equip(id)
  },ready&&id!==active?'#26766e':'#403d57')
  text('已收集 '+(store.state.mergeFxOwned||[]).length+' / 6',187,568,14)
}
module.exports={draw,panel,equip,owned}
