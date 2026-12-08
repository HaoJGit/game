<template>
  <view class="page">
    <!-- 顶部 HUD -->
    <view class="hud">
      <view class="hud-left">
        <view class="hud-day">第{{ s.day }}晚 · {{ weather }}</view>
        <view class="time-bar">
          <view class="time-fill" :style="{ width: progress * 100 + '%' }"></view>
          <text class="clock">{{ clock }}</text>
        </view>
      </view>
      <view class="hud-right">
        <view class="hud-money">¥{{ fmt(s.money) }}</view>
        <view class="hud-sub">流水 ¥{{ fmt(night.revenue) }}</view>
      </view>
    </view>

    <!-- 今晚目标 -->
    <view v-if="goal" class="goal-bar">今晚目标：{{ goal.text }} · 奖金 ¥{{ goal.bonus }}</view>

    <!-- 顾客队列 -->
    <view class="queue">
      <view v-if="customers.length === 0" class="queue-empty">路灯亮了，等客人上前……</view>
      <view
        v-for="c in customers"
        :key="c.uid"
        class="customer"
        :class="{ leaving: c.leaving, 'tut-target': tut.on && tutStep.target === 'customer' && c.uid === tutGuestUid }"
        @tap="serve(c)"
      >
        <view class="avatar" :style="{ background: c.def.face }">
          <view class="hair" :style="{ background: c.def.hair }"></view>
          <view class="eye left"></view>
          <view class="eye right"></view>
          <view class="mouth" :class="{ frown: c.patience / c.maxPatience < 0.3 }"></view>
        </view>
        <view class="c-name">{{ c.def.name }}</view>
        <view class="c-order">×{{ c.orderLeft }}</view>
        <view class="patience">
          <view
            class="patience-fill"
            :style="{ width: Math.max(0, (c.patience / c.maxPatience) * 100) + '%', background: patienceColor(c) }"
          ></view>
        </view>
      </view>
    </view>

    <!-- 提示飘字 -->
    <view class="notices">
      <view v-for="n in notices" :key="n.id" class="notice" :class="n.type">{{ n.text }}</view>
    </view>

    <!-- 事件横幅 -->
    <view v-if="event" class="event-banner" :class="event.type">
      <view class="event-text">
        {{ event.type === 'cop' ? '警笛声——城管来了！' : '探店网红架起了补光灯！' }}
        <text v-if="event.type === 'cop'" class="event-sub">{{ event.remain.toFixed(1) }}s</text>
      </view>
      <view v-if="event.type === 'cop' && !event.pressed" class="run-btn" @tap="runAway">收摊跑路！</view>
      <view v-if="event.type === 'cop' && event.pressed" class="run-done">已跑路，等风头过去…</view>
    </view>

    <!-- 铁板区 -->
    <view class="grill-wrap">
      <view class="grill" :class="{ hidden: event && event.type === 'cop' && event.pressed }">
        <view class="grill-surface" :class="'cols-' + perRow">
          <view
            v-for="(sg, i) in slots"
            :key="sg ? sg.id : 'e' + i"
            class="slot"
          >
            <!-- 空位：点击放肠 -->
            <view v-if="!sg" class="empty-slot" :class="{ 'tut-target': tut.on && tutStep.target === 'empty' && i === 0 }" @tap="placeSausage(i)">
              <text class="empty-plus">＋</text>
            </view>
            <!-- 烤肠 -->
            <view
              v-else
              class="sausage-wrap"
              :class="{ 'tut-target': tut.on && tutStep.target === 'sausage' && i === 0 }"
              @touchstart="onTouchStart($event, sg)"
              @touchend="onTouchEnd($event, sg)"
            >
              <view class="sausage" :style="{ background: colorOf(sg, sideOf(sg)) }">
                <view v-for="k in sg.cuts" :key="'c' + k" class="cut" :class="'cut-' + k"></view>
                <view
                  v-for="(t, ti) in sg.toppings"
                  :key="'t' + ti"
                  class="topping-dot"
                  :style="{ background: toppingColor(t), left: (12 + ti * 17) + '%' }"
                ></view>
                <view class="shine"></view>
              </view>
              <view class="stick"></view>
              <!-- 底面火候条 -->
              <view class="under">
                <view
                  class="under-fill"
                  :style="{ width: Math.min(100, bottomOf(sg)) + '%', background: underColor(bottomOf(sg)) }"
                ></view>
              </view>
              <view v-if="bottomOf(sg) > 95 || topOf(sg) > 95" class="smoke">
                <view class="puff p1"></view>
                <view class="puff p2"></view>
              </view>
            </view>
          </view>
        </view>
        <!-- 滋啦油花 -->
        <view v-for="b in bubbles" :key="b.id" class="bubble" :style="{ left: b.x + '%', bottom: b.y + '%' }"></view>
      </view>
    </view>

    <!-- 火候控制 -->
    <view class="heat-row" :class="{ 'tut-target': tut.on && tutStep.target === 'heat' }">
      <view class="heat-label">火候</view>
      <slider
        class="heat-slider"
        :value="heat"
        min="0"
        max="100"
        activeColor="#ff5a3c"
        blockColor="#ffc93c"
        backgroundColor="rgba(255,255,255,0.15)"
        :block-size="18"
        @changing="onHeatChange"
        @change="onHeatChange"
      />
      <view class="heat-num">{{ heat }}</view>
    </view>

    <!-- 手里的纸袋 + 调料 -->
    <view class="hand-row">
      <view class="bag" :class="{ full: held }">
        <view v-if="held" class="held-sausage" :style="{ background: colorOf(held, sideOf(held)) }">
          <view v-for="k in held.cuts" :key="'h' + k" class="cut" :class="'cut-' + k"></view>
          <view
            v-for="(t, ti) in held.toppings"
            :key="'ht' + ti"
            class="topping-dot"
            :style="{ background: toppingColor(t), left: (12 + ti * 17) + '%' }"
          ></view>
        </view>
        <view v-else class="bag-empty">点烤肠装袋</view>
        <view class="bag-label">纸袋</view>
        <view v-for="p in bagParticles" :key="p.id" class="bag-particle" :style="{ background: p.color, left: p.x + '%' }"></view>
      </view>
      <view class="bottles" :class="{ 'tut-target': tut.on && tutStep.target === 'bottles' }">
        <view
          v-for="b in bottles"
          :key="b.id"
          class="bottle"
          :class="{ locked: b.locked, active: b.active }"
          @tap="addTopping(b)"
        >
          <view class="bottle-body" :style="{ background: b.color }">
            <view class="bottle-cap"></view>
          </view>
          <text class="bottle-name">{{ b.id }}</text>
        </view>
      </view>
    </view>

    <view class="hint">翻面：左右划肠 · 改刀：上下划肠 · 装袋：点肠 · 出餐：点客人</view>

    <!-- 结算按钮 -->
    <view class="close-btn" @tap="confirmClose">收摊</view>

    <!-- 新手引导 -->
    <view v-if="tut.on" class="tut-capture" @tap="tutMiss"></view>
    <view v-if="tut.on" class="tut-bubble" :class="{ shake: tutShake }" :style="{ top: tutStep.top }">
      <view class="tut-text">{{ tutStep.text }}</view>
      <view class="tut-actions">
        <view v-if="tutStep.btn" class="tut-btn" @tap="tutNext">{{ tutStep.btn }}</view>
        <view class="tut-skip" @tap="tutFinish">跳过引导</view>
      </view>
      <view v-if="tutStep.arrow" class="tut-arrow" :class="tutStep.arrow"></view>
    </view>
  </view>
</template>

<script>
import {
  state, loadSave, save, grillSlots, sausagePrice, pricePatienceFactor,
  customerFlowMult, COST_PER_SAUSSAGE, SEASONINGS, CUSTOMERS, RECIPES,
  customerUnlocked, checkUnlocks, checkStories, checkRecipes, nightGoal
} from '../../common/store.js'
import { play } from '../../common/audio.js'

const NIGHT_LEN = 150 // 一晚时长（秒），18:00 出摊 02:00 收摊

// 新手引导步骤：target=要高亮的区域，wait=通过条件（next=点按钮，其余=真实操作触发）
const TUT_STEPS = [
  { text: '欢迎回到 2010。这一世你欠着 20 万网贷——每一根烤肠，都是往岸上游的桨。先学会摆摊！', top: '32%', arrow: null, wait: 'next', btn: '开始学摆摊' },
  { text: '铁板烧热了。点空位上的「＋」，进一根肠', target: 'empty', top: '64%', arrow: 'up', wait: 'place' },
  { text: '拖动火候滑条，拉到 60 以上，火越大熟得越快', target: 'heat', top: '62%', arrow: 'up', wait: 'heat' },
  { text: '盯着烤肠底下的火候条：绿色是生，变黄就是好了。变黄了我喊你', target: 'sausage', top: '64%', arrow: 'up', wait: 'cooked' },
  { text: '底面熟了！在烤肠上左右划一下，翻面', target: 'sausage', top: '64%', arrow: 'up', wait: 'flip' },
  { text: '再上下划一下，改刀——花刀熟得更快', target: 'sausage', top: '64%', arrow: 'up', wait: 'cut' },
  { text: '等另一面也变黄后，点一下烤肠，装进纸袋', target: 'sausage', top: '64%', arrow: 'up', wait: 'pick' },
  { text: '点「辣椒」瓶，给肠撒料', target: 'bottles', top: '54%', arrow: 'down', wait: 'topping' },
  { text: '最后，点这位客人，把肠递给他！', target: 'customer', top: '34%', arrow: 'up', wait: 'serve' },
  { text: '出摊成功！记住你的目标：还清 20 万。今晚客人就交给你了', top: '34%', arrow: null, wait: 'next', btn: '开始营业！' }
]

export default {
  data() {
    return {
      s: state,
      heat: 45,
      slots: [],
      customers: [],
      held: null,
      notices: [],
      bubbles: [],
      bagParticles: [],
      event: null,
      weather: '晴',
      weatherMult: 1,
      goal: null,
      tut: { on: false, step: 0 },
      tutGuestUid: 0,
      tutShake: false,
      teachTimer: null,
      night: { revenue: 0, cost: 0, fines: 0, served: 0, perfect: 0, bad: 0 },
      elapsed: 0,
      spawnTimer: 3,
      copDone: false,
      viralDone: false,
      timer: null,
      bubbleTimer: null,
      uid: 1
    }
  },
  computed: {
    perRow() {
      const n = this.slots.length
      if (n === 6) return 3
      return 4
    },
    progress() {
      return Math.min(1, this.elapsed / NIGHT_LEN)
    },
    clock() {
      const startMin = 18 * 60
      const totalMin = 8 * 60
      const m = startMin + Math.floor(this.progress * totalMin)
      const h = Math.floor(m / 60) % 24
      const mm = m % 60
      return String(h).padStart(2, '0') + ':' + String(mm).padStart(2, '0')
    },
    price() {
      return sausagePrice()
    },
    bottles() {
      return SEASONINGS.map(x => {
        const locked = !this.s.seasonings.includes(x.id)
        return {
          id: x.id,
          color: x.color,
          locked,
          active: this.held && this.held.toppings.includes(x.id)
        }
      })
    },
    tutStep() {
      return TUT_STEPS[this.tut.step] || TUT_STEPS[0]
    }
  },
  onLoad() {
    loadSave()
    checkUnlocks()
    this.initNight()
  },
  onShow() {
    if (state.tutorialDone === false && !this.tut.on) {
      this.startTutorial()
    } else if (!this.timer) {
      this.startLoop()
    }
  },
  onHide() {
    this.stopLoop()
  },
  onUnload() {
    this.stopLoop()
  },
  onBackPress() {
    this.confirmClose()
    return true
  },
  methods: {
    // ---------- 初始化 ----------
    initNight() {
      const n = grillSlots()
      this.slots = Array(n).fill(null)
      // 天气
      const r = Math.random()
      if (r < 0.55) { this.weather = '晴'; this.weatherMult = 1 }
      else if (r < 0.85) { this.weather = '周末'; this.weatherMult = 1.45 }
      else { this.weather = '小雨'; this.weatherMult = 0.65 }
      this.night = { revenue: 0, cost: 0, fines: 0, served: 0, perfect: 0, bad: 0 }
      this.goal = nightGoal(this.s.day)
      this.emitNotice(`今夜天气：${this.weather} · 目标：${this.goal.text}`, 'good')
    },

    // ---------- 新手引导 ----------
    startTutorial() {
      this.tut = { on: true, step: 0 }
      // 教学客人：耐心无限，只教一次出餐
      const def = CUSTOMERS.find(c => c.id === 'student')
      this.tutGuestUid = this.uid++
      this.customers = [{
        uid: this.tutGuestUid,
        def,
        orderLeft: 1,
        patience: 9999,
        maxPatience: 9999,
        leaving: false
      }]
      this.teachTimer = setInterval(this.teachTick, 100)
    },
    teachTick() {
      const dt = 0.1
      if (this.heat > 0) {
        for (const sg of this.slots) {
          if (!sg) continue
          const rate = (this.heat / 100) * 22 * (1 + sg.cuts * 0.15) * dt
          const key = sg.side === 0 ? 'a' : 'b'
          sg[key] = Math.min(130, sg[key] + rate)
        }
      }
      // 自动步：等底面烤熟
      if (this.tutStep.wait === 'cooked') {
        const sg = this.slots[0]
        if (sg && this.bottomOf(sg) >= 45) this.tutNext()
      }
      this.spawnBubble()
    },
    tutNext() {
      if (this.tut.step >= TUT_STEPS.length - 1) { this.tutFinish(); return }
      this.tut.step++
      play('flip')
      uni.vibrateShort({ type: 'light' })
    },
    tutFinish() {
      if (this.teachTimer) { clearInterval(this.teachTimer); this.teachTimer = null }
      this.tut.on = false
      this.customers = this.customers.filter(c => c.uid !== this.tutGuestUid)
      state.tutorialDone = true
      save()
      this.spawnTimer = 2
      this.startLoop()
      this.emitNotice('路灯亮了，正式开张！', 'good')
    },
    tutMiss() {
      this.tutShake = true
      setTimeout(() => { this.tutShake = false }, 400)
    },
    startLoop() {
      this.stopLoop()
      this.timer = setInterval(this.tick, 100)
      this.bubbleTimer = setInterval(this.spawnBubble, 420)
    },
    stopLoop() {
      if (this.timer) { clearInterval(this.timer); this.timer = null }
      if (this.bubbleTimer) { clearInterval(this.bubbleTimer); this.bubbleTimer = null }
    },

    // ---------- 主循环 ----------
    tick() {
      const dt = 0.1
      this.elapsed += dt
      if (this.elapsed >= NIGHT_LEN) {
        this.finishNight(false)
        return
      }

      // 烤肠熟度
      const cooking = this.heat > 0 && !(this.event && this.event.type === 'cop' && this.event.pressed === true)
      if (cooking) {
        for (const sg of this.slots) {
          if (!sg) continue
          const rate = (this.heat / 100) * 22 * (1 + sg.cuts * 0.15) * dt
          const key = sg.side === 0 ? 'a' : 'b'
          sg[key] = Math.min(130, sg[key] + rate)
        }
      }

      // 事件
      this.updateEvent(dt)

      // 顾客（城管期间不刷客，网红期间疯狂刷客）
      const spawnBlocked = this.event && this.event.type === 'cop'
      if (!spawnBlocked) {
        this.spawnTimer -= dt
        if (this.spawnTimer <= 0 && this.customers.length < this.maxQueue()) {
          this.spawnCustomer()
          const base = (4.5 + Math.random() * 2.5) / (customerFlowMult() * this.weatherMult)
          const boost = this.event && this.event.type === 'viral' ? 0.35 : 1
          this.spawnTimer = base * boost
        }
      }
      const pf = pricePatienceFactor()
      for (const c of this.customers) {
        if (!c.leaving) {
          c.patience -= dt * pf
          if (c.patience <= 0) {
            c.leaving = true
            this.night.bad++
            this.emitNotice(`${c.def.name}等不及走了…差评`, 'bad')
            play('fail')
            setTimeout(() => {
              this.customers = this.customers.filter(x => x.uid !== c.uid)
            }, 600)
          }
        }
      }
    },

    maxQueue() {
      return 3 + (this.s.upgrades.cart === 1 ? 1 : 0)
    },

    // ---------- 事件 ----------
    updateEvent(dt) {
      if (this.event) {
        this.event.remain -= dt
        if (this.event.type === 'cop' && this.event.pressed === false && this.event.remain <= 4.5) {
          // 没跑路：被罚款
          this.event.pressed = 'missed'
          this.s.money = Math.max(0, this.s.money - 50)
          this.night.fines += 50
          this.emitNotice('被逮了个正着，罚款 50 元！', 'bad')
          play('fail')
        }
        if (this.event.remain <= 0) {
          const t = this.event.type
          this.event = null
          if (t === 'cop') this.copDone = true
          if (t === 'viral') { this.viralDone = true; this.emitNotice('网红发帖了，明晚客流+？', 'good') }
        }
        return
      }
      const p = this.elapsed / NIGHT_LEN
      if (!this.copDone && p > 0.42 && p < 0.75 && Math.random() < 0.02) {
        this.event = { type: 'cop', remain: 6, pressed: false }
        play('cop')
      } else if (!this.viralDone && p > 0.2 && p < 0.6 && Math.random() < 0.015) {
        this.event = { type: 'viral', remain: 12, pressed: false }
        this.emitNotice('探店网红来了，快烤！', 'good')
      }
    },
    runAway() {
      if (!this.event || this.event.type !== 'cop') return
      this.event.pressed = true
      play('flip')
      this.emitNotice('呼——好险，锅先护住', 'good')
    },

    // ---------- 烤肠操作 ----------
    placeSausage(i) {
      if (this.held) { this.emitNotice('先把手里的肠处理掉', 'bad'); return }
      if (this.s.money < COST_PER_SAUSSAGE) {
        this.emitNotice('钱不够进货了…', 'bad')
        return
      }
      this.s.money -= COST_PER_SAUSSAGE
      this.night.cost += COST_PER_SAUSSAGE
      this.slots.splice(i, 1, {
        id: this.uid++,
        a: 0, b: 0,
        side: 0,
        cuts: 0,
        toppings: []
      })
      play('place')
      if (this.tut.on && this.tutStep.wait === 'place') this.tutNext()
    },
    onTouchStart(e, sg) {
      sg._tx = e.touches[0].clientX
      sg._ty = e.touches[0].clientY
      sg._moved = false
    },
    onTouchEnd(e, sg) {
      const dx = e.changedTouches[0].clientX - (sg._tx || 0)
      const dy = e.changedTouches[0].clientY - (sg._ty || 0)
      if (Math.abs(dx) > 26 && Math.abs(dx) > Math.abs(dy)) {
        sg._moved = true
        this.flip(sg)
      } else if (Math.abs(dy) > 26) {
        sg._moved = true
        this.cutSausage(sg)
      } else if (!sg._moved) {
        this.pickUp(sg)
      }
    },
    flip(sg) {
      sg.side = sg.side === 0 ? 1 : 0
      play('flip')
      uni.vibrateShort({ type: 'light' })
      const b = sg.side === 0 ? sg.b : sg.a
      if (b > 100) this.emitNotice('翻晚了！糊了…', 'bad')
      else if (b >= 50 && b <= 95) this.emitNotice('滋啦——完美翻面', 'good')
      if (this.tut.on && this.tutStep.wait === 'flip') this.tutNext()
    },
    cutSausage(sg) {
      if (sg.cuts >= 3) {
        if (this.tut.on && this.tutStep.wait === 'cut') this.tutNext()
        else this.emitNotice('已经改了三刀了', 'bad')
        return
      }
      sg.cuts++
      play('cut')
      uni.vibrateShort({ type: 'light' })
      this.emitNotice('改刀，熟得更快', 'good')
      if (this.tut.on && this.tutStep.wait === 'cut') this.tutNext()
    },
    // 点击 = 装袋（touchend 无位移时触发）
    pickUp(sg) {
      // 引导：学会装袋那一步（index 6）之后才允许装袋
      if (this.tut.on && this.tut.step < 6) {
        this.emitNotice('先按箭头完成这一步哦', 'bad')
        return
      }
      if (this.held) { this.emitNotice('手里已经有一根了', 'bad'); return }
      const idx = this.slots.indexOf(sg)
      if (idx < 0) return
      this.slots.splice(idx, 1, null)
      this.held = sg
      play('place')
      if (this.tut.on && this.tutStep.wait === 'pick') this.tutNext()
    },

    // ---------- 调料 ----------
    addTopping(b) {
      if (b.locked) {
        uni.showToast({ title: '去摊位升级解锁：' + b.id, icon: 'none' })
        return
      }
      if (!this.held) { this.emitNotice('先装袋一根肠', 'bad'); return }
      if (this.held.toppings.includes(b.id)) return
      this.held.toppings.push(b.id)
      play('season')
      if (this.tut.on && this.tutStep.wait === 'topping') this.tutNext()
      // 袋口撒料粒子
      for (let i = 0; i < 8; i++) {
        const p = { id: this.uid++, color: b.color, x: 20 + Math.random() * 60 }
        this.bagParticles.push(p)
        setTimeout(() => {
          this.bagParticles = this.bagParticles.filter(x => x.id !== p.id)
        }, 700)
      }
    },

    // ---------- 出餐 ----------
    serve(c) {
      if (!this.held) { this.emitNotice('先装袋再递给客人', 'bad'); return }
      const sg = this.held
      const a = sg.a
      const b = sg.b
      const burnt = a > 105 || b > 105
      const raw = a < 25 || b < 25
      const perfect = !burnt && !raw && a >= 45 && a <= 100 && b >= 45 && b <= 100

      if (burnt || raw) {
        this.held = null
        if (this.tut.on) {
          this.emitNotice(burnt ? '糊了…点空位再进一根，火别太大' : '还是生的…点空位再进一根，等火候条变黄', 'bad')
          return
        }
        c.leaving = true
        this.night.bad++
        this.emitNotice(burnt ? '烤糊了！客人摔脸走了' : '是生的！客人气走了', 'bad')
        play('fail')
        setTimeout(() => {
          this.customers = this.customers.filter(x => x.uid !== c.uid)
        }, 600)
        return
      }

      // 配方加成
      const combo = sg.toppings
      let recipeTip = 1
      let recipeName = ''
      for (const r of RECIPES) {
        if (r.need.length === combo.length && r.need.every(n => combo.includes(n))) {
          if (r.tip > recipeTip) { recipeTip = r.tip; recipeName = r.name }
        }
      }
      const newRecipes = checkRecipes(combo)

      let pay = this.price * c.def.tip * recipeTip
      if (perfect) pay *= 1.2
      pay = Math.max(1, Math.round(pay))

      this.s.money += pay
      this.night.revenue += pay
      this.night.served++
      if (perfect) this.night.perfect++
      c.orderLeft--
      this.held = null

      play('cash')
      uni.vibrateShort({ type: 'medium' })
      let msg = `${c.def.name} +${pay}元`
      if (perfect) msg += ' 脆皮完美！'
      if (recipeName) msg += `〔${recipeName}〕`
      this.emitNotice(msg, 'good')

      if (newRecipes.length) {
        setTimeout(() => {
          uni.showToast({ title: '解锁猎奇配方：' + newRecipes[0].name, icon: 'none' })
        }, 400)
      }
      customerUnlocked(CUSTOMERS.find(x => x.id === c.def.id))

      // 教学出餐：收摊客人，进入最后一步
      if (this.tut.on) {
        this.customers = this.customers.filter(x => x.uid !== c.uid)
        this.tutNext()
        return
      }

      if (c.orderLeft <= 0) {
        c.leaving = true
        setTimeout(() => {
          this.customers = this.customers.filter(x => x.uid !== c.uid)
        }, 500)
      }
    },

    spawnCustomer() {
      const pool = CUSTOMERS.filter(c => this.s.unlockedCustomers.includes(c.id))
      if (!pool.length) return
      // 稀有顾客权重低
      const weights = pool.map(c => (['blogger', 'boss', 'exself'].includes(c.id) ? 0.35 : 1))
      const total = weights.reduce((x, y) => x + y, 0)
      let r = Math.random() * total
      let def = pool[0]
      for (let i = 0; i < pool.length; i++) {
        r -= weights[i]
        if (r <= 0) { def = pool[i]; break }
      }
      const order = def.qty[0] + Math.floor(Math.random() * (def.qty[1] - def.qty[0] + 1))
      const viralBoost = this.event && this.event.type === 'viral' ? 2 : 1
      this.customers.push({
        uid: this.uid++,
        def,
        orderLeft: order,
        patience: def.patience / viralBoost,
        maxPatience: def.patience / viralBoost,
        leaving: false
      })
    },

    // ---------- 结算 ----------
    confirmClose() {
      if (this.tut.on) {
        this.emitNotice('先跟完引导，老板娘看着你呢', 'bad')
        return
      }
      uni.showModal({
        title: '收摊？',
        content: '现在收摊会按当前流水结算，进入下一天。',
        confirmText: '收摊',
        confirmColor: '#ffc93c',
        success: (r) => {
          if (r.confirm) this.finishNight(true)
        }
      })
    },
    finishNight(partial) {
      this.stopLoop()
      if (this.teachTimer) { clearInterval(this.teachTimer); this.teachTimer = null }

      // 今晚小目标
      let goalDone = false
      const profit0 = this.night.revenue - this.night.cost - this.night.fines
      if (this.goal) {
        goalDone = this.goal.type === 'served'
          ? this.night.served >= this.goal.n
          : this.goal.type === 'perfect'
            ? this.night.perfect >= this.goal.n
            : profit0 >= this.goal.n
        if (goalDone) this.s.money += this.goal.bonus
      }

      const beforeStories = [...this.s.unlockedStories]
      const beforeCustomers = [...this.s.unlockedCustomers]

      checkUnlocks()
      checkStories()
      save()

      const newStory = this.s.unlockedStories.find(id => !beforeStories.includes(id))
      const newCustomers = this.s.unlockedCustomers.filter(id => !beforeCustomers.includes(id))

      const profit = this.night.revenue - this.night.cost - this.night.fines
      this.s.nights++
      this.s.totalServed += this.night.served
      this.s.totalRevenue += this.night.revenue
      this.s.totalProfit += profit
      this.s.badReviews += this.night.bad
      this.s.day++
      this.s.lastNight = {
        day: this.s.day - 1,
        weather: this.weather,
        partial,
        revenue: this.night.revenue,
        cost: this.night.cost,
        fines: this.night.fines,
        served: this.night.served,
        perfect: this.night.perfect,
        bad: this.night.bad,
        profit,
        goal: this.goal ? { ...this.goal, done: goalDone } : null,
        newStory: newStory || null,
        newCustomers: newCustomers || []
      }
      save()
      uni.redirectTo({ url: '/pages/settle/settle' })
    },

    // ---------- 杂项 ----------
    sideOf(sg) { return sg.side === 0 ? 'a' : 'b' },
    topOf(sg) { return sg.side === 0 ? sg.a : sg.b },
    bottomOf(sg) { return sg.side === 0 ? sg.b : sg.a },
    colorOf(sg, key) {
      const d = sg[key]
      const stops = [
        [0, [233, 163, 163]],
        [30, [232, 165, 139]],
        [60, [232, 148, 74]],
        [90, [201, 111, 58]],
        [105, [122, 68, 35]],
        [130, [61, 36, 21]]
      ]
      let lo = stops[0], hi = stops[stops.length - 1]
      for (let i = 0; i < stops.length - 1; i++) {
        if (d >= stops[i][0] && d <= stops[i + 1][0]) { lo = stops[i]; hi = stops[i + 1]; break }
      }
      const t = hi[0] === lo[0] ? 0 : (d - lo[0]) / (hi[0] - lo[0])
      const c = lo[1].map((v, i) => Math.round(v + (hi[1][i] - v) * Math.max(0, Math.min(1, t))))
      return `rgb(${c[0]},${c[1]},${c[2]})`
    },
    underColor(d) {
      if (d > 100) return '#ff3b1f'
      if (d > 60) return '#ffc93c'
      return '#7fe0a0'
    },
    toppingColor(id) {
      const t = SEASONINGS.find(x => x.id === id)
      return t ? t.color : '#fff'
    },
    patienceColor(c) {
      const p = c.patience / c.maxPatience
      if (p > 0.6) return '#7fe0a0'
      if (p > 0.3) return '#ffc93c'
      return '#ff5a3c'
    },
    onHeatChange(e) {
      this.heat = e.detail.value
      if (this.tut.on && this.tutStep.wait === 'heat' && this.heat >= 60) this.tutNext()
    },
    spawnBubble() {
      const cooking = this.heat > 0 && this.slots.some(x => x)
      if (!cooking) return
      const b = { id: this.uid++, x: 8 + Math.random() * 84, y: 12 + Math.random() * 60 }
      this.bubbles.push(b)
      setTimeout(() => {
        this.bubbles = this.bubbles.filter(x => x.id !== b.id)
      }, 900)
    },
    emitNotice(text, type) {
      const n = { id: this.uid++, text, type: type || 'good' }
      this.notices.push(n)
      if (this.notices.length > 3) this.notices.shift()
      setTimeout(() => {
        this.notices = this.notices.filter(x => x.id !== n.id)
      }, 1600)
    },
    fmt(n) {
      return (Math.round(n * 10) / 10).toString()
    }
  }
}
</script>

<style scoped>
.page {
  min-height: 100vh;
  background: linear-gradient(180deg, #07060d 0%, #171220 40%, #2a1e14 100%);
  padding: 20rpx 24rpx 40rpx;
  position: relative;
}

/* ---------- HUD ---------- */
.hud {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.hud-day { font-size: 24rpx; color: #b7a9c4; }
.time-bar {
  margin-top: 8rpx;
  width: 330rpx;
  height: 34rpx;
  background: rgba(255,255,255,0.1);
  border-radius: 17rpx;
  position: relative;
  overflow: hidden;
  border: 1rpx solid rgba(255,255,255,0.14);
}
.time-fill {
  position: absolute;
  left: 0; top: 0; bottom: 0;
  background: linear-gradient(90deg, #ffc93c, #ff5a3c);
  opacity: 0.75;
}
.clock {
  position: absolute;
  width: 100%;
  text-align: center;
  line-height: 34rpx;
  font-size: 22rpx;
  color: #fff;
  font-weight: 700;
  text-shadow: 0 2rpx 4rpx rgba(0,0,0,0.6);
}
.hud-right { text-align: right; }
.hud-money { font-size: 42rpx; font-weight: 900; color: #7fe0a0; }
.hud-sub { font-size: 22rpx; color: #b7a9c4; }

/* ---------- 顾客 ---------- */
.queue {
  margin-top: 22rpx;
  display: flex;
  gap: 16rpx;
  min-height: 210rpx;
  align-items: flex-start;
}
.queue-empty {
  width: 100%;
  text-align: center;
  color: #7a6f86;
  font-size: 25rpx;
  padding: 70rpx 0;
}
.customer {
  flex: 1;
  background: rgba(255,255,255,0.07);
  border: 1rpx solid rgba(255,255,255,0.14);
  border-radius: 16rpx;
  padding: 14rpx 10rpx;
  display: flex;
  flex-direction: column;
  align-items: center;
  transition: all 0.3s;
}
.customer:active { transform: scale(0.96); border-color: #ffc93c; }
.customer.leaving { opacity: 0.35; transform: translateX(40rpx); }
.avatar {
  width: 76rpx; height: 76rpx;
  border-radius: 50%;
  position: relative;
  overflow: hidden;
  box-shadow: inset 0 -8rpx 14rpx rgba(0,0,0,0.25);
}
.hair {
  position: absolute;
  top: 0; left: 0; right: 0;
  height: 26rpx;
  border-radius: 40rpx 40rpx 0 0;
}
.eye {
  position: absolute;
  top: 36rpx;
  width: 8rpx; height: 10rpx;
  background: #1d1512;
  border-radius: 50%;
}
.eye.left { left: 20rpx; }
.eye.right { right: 20rpx; }
.mouth {
  position: absolute;
  bottom: 14rpx;
  left: 50%;
  transform: translateX(-50%);
  width: 22rpx; height: 10rpx;
  border-bottom: 4rpx solid #8a4a3a;
  border-radius: 0 0 20rpx 20rpx;
}
.mouth.frown { border-bottom: none; border-top: 4rpx solid #8a4a3a; border-radius: 20rpx 20rpx 0 0; bottom: 8rpx; }
.c-name { font-size: 22rpx; color: #efe6f5; margin-top: 8rpx; }
.c-order {
  font-size: 30rpx;
  font-weight: 900;
  color: #ffd97a;
  margin-top: 2rpx;
}
.patience {
  margin-top: 8rpx;
  width: 100%;
  height: 10rpx;
  background: rgba(0,0,0,0.4);
  border-radius: 5rpx;
  overflow: hidden;
}
.patience-fill { height: 100%; transition: width 0.15s linear; }

/* ---------- 提示 ---------- */
.notices {
  min-height: 44rpx;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
}
.notice {
  font-size: 25rpx;
  font-weight: 700;
  animation: rise 1.6s ease forwards;
}
.notice.good { color: #7fe0a0; }
.notice.bad { color: #ff7a6a; }
@keyframes rise {
  0% { opacity: 0; transform: translateY(14rpx); }
  15% { opacity: 1; }
  75% { opacity: 1; }
  100% { opacity: 0; transform: translateY(-14rpx); }
}

/* ---------- 事件 ---------- */
.event-banner {
  margin-top: 8rpx;
  border-radius: 14rpx;
  padding: 16rpx 20rpx;
  display: flex;
  align-items: center;
  justify-content: space-between;
  animation: shake 0.5s infinite;
}
.event-banner.cop { background: linear-gradient(90deg, #7a1414, #b32222); }
.event-banner.viral { background: linear-gradient(90deg, #5b2a8a, #8a44c4); }
.event-text { font-size: 28rpx; font-weight: 800; color: #fff; }
.event-sub { margin-left: 12rpx; font-size: 24rpx; opacity: 0.85; }
.run-btn {
  background: #ffc93c;
  color: #4a2c00;
  font-weight: 900;
  font-size: 26rpx;
  padding: 12rpx 24rpx;
  border-radius: 10rpx;
}
.run-done { color: #ffd97a; font-size: 24rpx; }
@keyframes shake {
  0%, 100% { transform: translateX(0); }
  25% { transform: translateX(-6rpx); }
  75% { transform: translateX(6rpx); }
}

/* ---------- 铁板 ---------- */
.grill-wrap { margin-top: 16rpx; display: flex; gap: 14rpx; }
.grill {
  flex: 1;
  background: linear-gradient(180deg, #2c2622 0%, #1a1512 100%);
  border-radius: 18rpx;
  padding: 20rpx 14rpx;
  position: relative;
  overflow: hidden;
  border: 4rpx solid #3d352f;
  box-shadow: inset 0 10rpx 30rpx rgba(0,0,0,0.7), 0 10rpx 30rpx rgba(0,0,0,0.5);
  min-height: 300rpx;
  transition: opacity 0.3s;
}
.grill.hidden { opacity: 0.25; }
.grill::before {
  content: '';
  position: absolute;
  top: 0; left: 0; right: 0;
  height: 40%;
  background: linear-gradient(180deg, rgba(255, 140, 60, 0.12), transparent);
  pointer-events: none;
}
.grill-surface {
  display: flex;
  flex-wrap: wrap;
  gap: 18rpx 12rpx;
  position: relative;
  z-index: 1;
}
.grill-surface.cols-4 .slot { width: calc(25% - 9rpx); }
.grill-surface.cols-3 .slot { width: calc(33.33% - 8rpx); }
.slot { display: flex; flex-direction: column; align-items: center; }
.empty-slot {
  width: 100%;
  height: 96rpx;
  border: 2rpx dashed rgba(255, 201, 60, 0.35);
  border-radius: 12rpx;
  display: flex;
  align-items: center;
  justify-content: center;
}
.empty-plus { color: rgba(255, 201, 60, 0.6); font-size: 40rpx; }
.empty-slot:active { background: rgba(255, 201, 60, 0.12); }
.sausage-wrap { width: 100%; position: relative; padding-bottom: 16rpx; }
.sausage {
  width: 100%;
  height: 46rpx;
  border-radius: 26rpx;
  position: relative;
  overflow: hidden;
  box-shadow: inset 0 -8rpx 12rpx rgba(0,0,0,0.35), inset 0 6rpx 8rpx rgba(255,255,255,0.28), 0 4rpx 10rpx rgba(0,0,0,0.5);
}
.shine {
  position: absolute;
  top: 7rpx; left: 12%;
  width: 40%; height: 8rpx;
  background: rgba(255,255,255,0.4);
  border-radius: 8rpx;
  filter: blur(2rpx);
}
.cut {
  position: absolute;
  top: -4rpx;
  width: 5rpx;
  height: 54rpx;
  background: rgba(80, 40, 20, 0.65);
  transform: rotate(28deg);
  border-radius: 4rpx;
}
.cut-0 { left: 26%; }
.cut-1 { left: 50%; }
.cut-2 { left: 74%; }
.topping-dot {
  position: absolute;
  bottom: 8rpx;
  width: 9rpx; height: 9rpx;
  border-radius: 50%;
  opacity: 0.95;
  box-shadow: 14rpx 3rpx 0 -2rpx currentColor;
}
.stick {
  position: absolute;
  right: -16rpx;
  top: 16rpx;
  width: 30rpx;
  height: 7rpx;
  background: linear-gradient(180deg, #e8d3a8, #b89a62);
  border-radius: 4rpx;
}
.under {
  margin-top: 8rpx;
  width: 100%;
  height: 8rpx;
  background: rgba(0,0,0,0.55);
  border-radius: 4rpx;
  overflow: hidden;
}
.under-fill { height: 100%; transition: width 0.12s linear; }
.smoke { position: absolute; top: -34rpx; left: 0; right: 0; pointer-events: none; }
.puff {
  position: absolute;
  width: 20rpx; height: 20rpx;
  background: rgba(200, 200, 200, 0.4);
  border-radius: 50%;
  filter: blur(6rpx);
  animation: puffUp 1.4s infinite ease-out;
}
.puff.p1 { left: 30%; }
.puff.p2 { left: 60%; animation-delay: 0.7s; }
@keyframes puffUp {
  0% { opacity: 0; transform: translateY(10rpx) scale(0.6); }
  30% { opacity: 0.8; }
  100% { opacity: 0; transform: translateY(-40rpx) scale(1.6); }
}
.bubble {
  position: absolute;
  width: 10rpx; height: 10rpx;
  background: rgba(255, 220, 130, 0.85);
  border-radius: 50%;
  animation: sizzle 0.9s ease-out forwards;
  pointer-events: none;
  z-index: 2;
}
@keyframes sizzle {
  0% { opacity: 0; transform: scale(0.4); }
  30% { opacity: 1; transform: scale(1.1); }
  100% { opacity: 0; transform: scale(1.7) translateY(-16rpx); }
}

/* ---------- 火候 ---------- */
.heat-row {
  margin-top: 16rpx;
  background: rgba(0,0,0,0.4);
  border-radius: 16rpx;
  padding: 10rpx 20rpx;
  display: flex;
  align-items: center;
  gap: 12rpx;
  border: 1rpx solid rgba(255,90,60,0.3);
}
.heat-label { font-size: 26rpx; color: #ff9a7a; font-weight: 700; }
.heat-slider { flex: 1; margin: 0; }
.heat-num { font-size: 34rpx; font-weight: 900; color: #ffc93c; width: 60rpx; text-align: right; }

/* ---------- 纸袋与调料 ---------- */
.hand-row {
  margin-top: 22rpx;
  display: flex;
  gap: 16rpx;
  align-items: stretch;
}
.bag {
  width: 220rpx;
  background: linear-gradient(180deg, #d9b98a, #c4a173);
  border-radius: 14rpx;
  padding: 14rpx;
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-height: 150rpx;
  box-shadow: inset 0 6rpx 12rpx rgba(255,255,255,0.35), 0 6rpx 16rpx rgba(0,0,0,0.4);
}
.bag.full { outline: 4rpx solid rgba(255, 201, 60, 0.7); }
.bag-empty { color: #6f5638; font-size: 24rpx; }
.held-sausage {
  width: 150rpx;
  height: 42rpx;
  border-radius: 24rpx;
  position: relative;
  overflow: hidden;
  box-shadow: inset 0 -6rpx 10rpx rgba(0,0,0,0.35), inset 0 5rpx 7rpx rgba(255,255,255,0.28);
  transform: rotate(-6deg);
}
.bag-label {
  margin-top: 8rpx;
  font-size: 22rpx;
  color: #6f5638;
  font-weight: 700;
}
.bag-particle {
  position: absolute;
  top: -6rpx;
  width: 10rpx; height: 10rpx;
  border-radius: 50%;
  animation: sprinkle 0.7s ease-in forwards;
}
@keyframes sprinkle {
  0% { opacity: 1; transform: translateY(-16rpx); }
  100% { opacity: 0; transform: translateY(70rpx); }
}
.bottles {
  flex: 1;
  display: flex;
  flex-wrap: wrap;
  gap: 10rpx;
  align-content: center;
}
.bottle {
  display: flex;
  flex-direction: column;
  align-items: center;
  width: 84rpx;
}
.bottle.locked { opacity: 0.35; }
.bottle.active .bottle-body { outline: 4rpx solid #ffc93c; outline-offset: 3rpx; }
.bottle-body {
  width: 52rpx;
  height: 84rpx;
  border-radius: 12rpx 12rpx 14rpx 14rpx;
  position: relative;
  box-shadow: inset 0 -10rpx 14rpx rgba(0,0,0,0.3), inset 0 6rpx 8rpx rgba(255,255,255,0.4), 0 4rpx 8rpx rgba(0,0,0,0.4);
}
.bottle-cap {
  position: absolute;
  top: -14rpx;
  left: 50%;
  transform: translateX(-50%);
  width: 26rpx;
  height: 16rpx;
  background: #eee;
  border-radius: 6rpx 6rpx 0 0;
}
.bottle-name { font-size: 20rpx; color: #d6c9e2; margin-top: 8rpx; }
.bottle.locked .bottle-name::after { content: '锁'; }

.hint {
  margin-top: 22rpx;
  text-align: center;
  font-size: 22rpx;
  color: #8a7f95;
}
.close-btn {
  position: fixed;
  right: 24rpx;
  bottom: 40rpx;
  background: rgba(0,0,0,0.55);
  border: 1rpx solid rgba(255,255,255,0.25);
  color: #cfc3da;
  font-size: 26rpx;
  padding: 14rpx 34rpx;
  border-radius: 40rpx;
}
.close-btn:active { background: rgba(255,90,60,0.4); }

/* ---------- 今晚目标 ---------- */
.goal-bar {
  margin-top: 12rpx;
  font-size: 22rpx;
  color: #ffd97a;
  background: rgba(255, 201, 60, 0.1);
  border: 1rpx dashed rgba(255, 201, 60, 0.4);
  border-radius: 10rpx;
  padding: 8rpx 16rpx;
  text-align: center;
}

/* ---------- 新手引导 ---------- */
.tut-capture {
  position: fixed;
  top: 0; left: 0; right: 0; bottom: 0;
  z-index: 900;
  background: rgba(5, 4, 10, 0.55);
}
.tut-bubble {
  position: fixed;
  left: 40rpx; right: 40rpx;
  z-index: 920;
  background: linear-gradient(180deg, #2b2338, #1c1726);
  border: 2rpx solid #ffc93c;
  border-radius: 18rpx;
  padding: 26rpx 26rpx 20rpx;
  box-shadow: 0 12rpx 40rpx rgba(0,0,0,0.6);
  text-align: center;
  animation: tutPop 0.3s ease;
}
.tut-text { font-size: 28rpx; line-height: 1.8; color: #fff; font-weight: 600; }
.tut-actions { margin-top: 18rpx; display: flex; align-items: center; justify-content: center; gap: 26rpx; }
.tut-btn {
  background: linear-gradient(180deg, #ff5a3c, #d92b1f);
  color: #fff;
  font-size: 28rpx;
  font-weight: 800;
  padding: 14rpx 46rpx;
  border-radius: 34rpx;
}
.tut-skip { font-size: 22rpx; color: #8a7f95; padding: 10rpx 0; }
.tut-arrow {
  position: absolute;
  left: 50%;
  margin-left: -16rpx;
  width: 0; height: 0;
  border-left: 16rpx solid transparent;
  border-right: 16rpx solid transparent;
  animation: bob 0.8s infinite alternate;
}
.tut-arrow.down { bottom: -22rpx; border-top: 22rpx solid #ffc93c; }
.tut-arrow.up { top: -22rpx; border-bottom: 22rpx solid #ffc93c; }
.tut-bubble.shake { animation: tutShake 0.4s ease; }
@keyframes tutPop { from { opacity: 0; transform: scale(0.92); } to { opacity: 1; transform: scale(1); } }
@keyframes tutShake {
  0%, 100% { transform: translateX(0); }
  25% { transform: translateX(-10rpx); }
  75% { transform: translateX(10rpx); }
}
@keyframes bob { from { transform: translateY(0); } to { transform: translateY(8rpx); } }
.tut-target {
  position: relative;
  z-index: 910;
  animation: tutGlow 0.9s infinite alternate;
}
@keyframes tutGlow {
  from { box-shadow: 0 0 0 4rpx rgba(255, 201, 60, 0.5); }
  to { box-shadow: 0 0 0 10rpx rgba(255, 201, 60, 0.9), 0 0 30rpx rgba(255, 201, 60, 0.6); }
}
</style>
