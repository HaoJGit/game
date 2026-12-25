'use strict'
const SM=require('../scene.js')
const ui=require('../ui.js')
const book=require('../skins.js')
const levels=require('../mergeLogic.js').LEVELS
const state=require('../store.js').state
const fx=require('../mergeFx.js')
const scene={
  update(dt){ this.noticeTime-=dt; if(this.fxTab)this.fxTime+=dt },
  watch(unlock){
    if(this.pending)return
    const token={}
    this.pending=token
    const finish=(ok)=>{
      if(this.pending!==token)return
      this.pending=null
      if(ok)unlock()
      this.notice=ok?'已永久解锁并装备':'广告未完成，请稍后重试'
      this.noticeTime=2
    }
    require('./merge.js').watchGalleryAd(()=>finish(true),()=>finish(false))
  },
  enter(){
    this.pending=null
    this.noticeTime=0
    this.lv=state.legendWins?7:2
    this.k=(state.worn||{})[this.lv]||0
    this.touring=state.galleryTour==='gallery'
    if(this.touring){
      this.lv=2
      this.k=3
      state.galleryTour='start'
      require('../store.js').save()
    }
    this.fxTab=false
    this.fxTime=0
    this.fxId=state.mergeFx||1
    this.press=null
    this.buttons=[]
  },
  render(c){
    const W=SM.G.W,H=SM.G.H
    this.s=Math.min(W/375,H/667)
    this.x=(W-375*this.s)/2
    this.y=(H-667*this.s)/2
    this.buttons=[]
    c.fillStyle='#17162b'
    c.fillRect(0,0,W,H)
    c.save()
    c.translate(this.x,this.y)
    c.scale(this.s,this.s)
    const lv=this.lv,k=this.k, found=state.mergeCodex.indexOf(lv)>=0
    const text=(t,x,y,size,color)=>ui.text(c,t,x,y,{size,color:color||'#fff4de',weight:'bold',align:'center',baseline:'middle'})
    const btn=(x,y,w,h,t,fn,bg)=>{
      ui.fillRR(c,x,y,w,h,11,bg||'#363350')
      text(t,x+w/2,y+h/2,13)
      this.buttons.push({x,y,w,h,fn})
    }
    btn(16,49,65,33,'‹ 首页',()=>SM.G.go('menu'))
    btn(88,49,76,33,'食材图鉴',()=>{this.fxTab=false},this.fxTab?null:'#26766e')
    btn(170,49,76,33,'合成特效',()=>{this.fxTab=true;this.fxTime=0},this.fxTab?'#26766e':null)
    if(this.pending || this.noticeTime>0){
      text(this.pending?'广告加载中…':this.notice,187,31,13,'#ffda87')
    }
    if(this.fxTab){
      text('金币 '+state.mergeCoins,307,65,13,'#ffcd77')
      fx.panel(this,c,btn,text)
      c.restore()
      return
    }
    text('金币 '+state.mergeCoins,307,65,13,'#ffcd77')
    const equipped=(state.worn||{})[lv]||0
    for(let i=2;i<=7;i++){
      const x=16+(i-2)*58
      btn(x,92,53,44,'',()=>{
        this.lv=i
        this.k=(state.worn||{})[i]||0
      },i===lv?'#26766e':'#302e48')
      text('L'+i,x+26,104,11,i===lv?'#bfffee':'#b2adcc')
      text(levels[i].name,x+26,122,13)
    }
    // 主视觉区压缩 152→128（主图 197→185 / r56→52），省下的高度给网格行距和底部留白
    const glow=c.createRadialGradient(187,187,0,187,187,58)
    glow.addColorStop(0,book.colors[k][0])
    glow.addColorStop(1,'#17162b')
    c.fillStyle=glow
    c.fillRect(0,136,375,137)
    book.draw(c,lv,k,187,187,49)
    text(book.names[k]+' · '+levels[lv].name,187,249,17)
    text(this.touring?'金币可买皮肤，点左上角回首页继续':'点选皮肤预览',187,270,12,this.touring?'#ffda87':'#c5bddc')
    // 皮肤网格：行距 60→66（按钮 53→54），9 款分 3 行，整体更透气
    for(let i=0;i<book.names.length;i++){
      const x=16+(i%3)*117,y=282+Math.floor(i/3)*66
      const status=equipped===i?'已装备':i===0?'免费':book.owned(lv,i)?'已拥有':
        lv===7&&i===5?'首通奖励':book.adSkin(lv,i)?'看广告':book.price(lv,i)+' 金币'
      btn(x,y,109,54,'',()=>{this.k=i},i===k?'#354c57':'#302e48')
      if(i===k) ui.strokeRR(c,x,y,109,54,11,'#66e0cc',2)
      book.draw(c,lv,i,x+26,y+27,21)
      text(book.names[i],x+77,y+18,14)
      text(status,x+77,y+38,11,equipped===i?'#82edce':'#ffcf83')
    }
    const ad=book.adSkin(lv,k)&&!book.owned(lv,k)
    const price=book.price(lv,k)
    let label='购买并装备 · '+price+' 金币'
    let enabled=true
    if(equipped===k){label='已装备';enabled=false}
    else if(book.owned(lv,k)) label=k===0?'换回原始皮肤':'装备这款皮肤'
    else if(lv===7&&k===5){label='首次合成传说肠后获得';enabled=false}
    else if(ad) label='看一次广告 · 永久解锁并装备'
    else if(!found){label='先合成'+levels[lv].name+'，即可购买';enabled=false}
    else if(state.mergeCoins<price){label='还差 '+(price-state.mergeCoins)+' 金币';enabled=false}
    btn(16,483,343,45,label,()=>{
      if(!enabled || this.lv!==lv || this.k!==k || this.fxTab)return
      if(ad)this.watch(()=>{book.grant(lv,k);book.equip(lv,k)})
      else book.equip(lv,k)
    },enabled?'#26766e':'#403d57')
    const count=state.mergeCodex.filter(n=>n>=2&&n<=7).length
    text('成就   ·   食材 '+count+'/6     时装 '+Object.keys(state.skinBook||{}).length+'/'+(6*(book.names.length-1)),187,554,14)
    text('传说肠 '+(state.legendWins||0)+' 根    /    无尽纪录 '+(state.legendBest||0)+' 根',187,578,13,'#ffcd77')
    btn(16,600,343,42,state.legendWins?'无尽夜市  ›  不限时挑战':'合成传说肠，解锁无尽夜市',()=>{
      if(state.legendWins) SM.G.go('merge',{endless:true})
    },state.legendWins?'#9b5038':null)
    c.restore()
  },
  down(x,y){
    this.press={x,y}
  },
  up(x,y){
    const p=this.press
    this.press=null
    if(this.pending||!p||Math.abs(x-p.x)+Math.abs(y-p.y)>20)return
    const b=this.buttons.find(r=>ui.hit(r,(x-this.x)/this.s,(y-this.y)/this.s))
    if(b)b.fn()
  }
}
SM.register('gallery',scene)
module.exports=scene
