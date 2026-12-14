<template>
  <view class="page">
    <view class="lamp-glow"></view>

    <view class="card main">
      <view class="close-title">— 收摊 —</view>
      <view class="night-info">第{{ n.day }}晚 · {{ n.weather }}{{ n.partial ? ' · 提前收摊' : '' }}</view>

      <view class="rows">
        <view class="row"><text>卖出</text><text class="val">{{ n.served }} 根</text></view>
        <view class="row"><text>其中脆皮完美</text><text class="val good">{{ n.perfect }} 根</text></view>
        <view class="row"><text>流水</text><text class="val">+{{ fmt(n.revenue) }} 元</text></view>
        <view class="row"><text>进货成本</text><text class="val bad">-{{ fmt(n.cost) }} 元</text></view>
        <view class="row"><text>罚款</text><text class="val bad">-{{ fmt(n.fines) }} 元</text></view>
        <view class="row" v-if="n.bad > 0"><text>差评</text><text class="val bad">{{ n.bad }} 个</text></view>
        <view class="row" v-if="n.goal"><text>今晚目标</text><text class="val" :class="n.goal.done ? 'good' : 'bad'">{{ goalText }}</text></view>
        <view class="row total">
          <text>净利</text>
          <text class="val profit">{{ n.profit >= 0 ? '+' : '' }}{{ fmt(n.profit) }} 元</text>
        </view>
      </view>

      <view class="rating">
        <text class="star" v-for="i in 5" :key="i" :class="{ on: i <= stars }">★</text>
      </view>
      <view class="rating-text">{{ ratingText }}</view>

      <view class="balance">余额 {{ fmt(s.money) }} 元 · 第 {{ s.day }} 天</view>
      <view class="debt-hint" v-if="debtLeft > 0">债务还剩 ¥{{ Math.round(debtLeft) }} · 下期要还 ¥{{ nextAmount }}</view>
      <view class="debt-hint done" v-else>债务已还清 · 真结局达成</view>
    </view>

    <!-- 剧情碎片 -->
    <view v-if="story" class="card story">
      <view class="story-tag">前世记忆碎片 · 已解锁</view>
      <view class="story-title">{{ story.title }}</view>
      <view class="story-text">{{ story.text }}</view>
    </view>

    <!-- 新顾客 -->
    <view v-if="n.newCustomers && n.newCustomers.length" class="card unlock">
      <view class="unlock-title">新客人来到了摊前</view>
      <view class="unlock-list">
        <view class="unlock-item" v-for="cid in n.newCustomers" :key="cid">{{ nameOf(cid) }}</view>
      </view>
    </view>

    <view class="btns">
      <view class="btn btn-main" @tap="nextNight">接着摆下一晚</view>
      <view class="btn-row">
        <view class="btn btn-sub" @tap="go('/pages/shop/shop')">摊位升级</view>
        <view class="btn btn-sub" @tap="go('/pages/collection/collection')">摊主图鉴</view>
      </view>
      <view class="btn btn-ghost" @tap="backMenu">回菜单</view>
    </view>
  </view>
</template>

<script>
import { state, STORIES, CUSTOMERS, DEBT_TOTAL, DEBT_TIERS } from '../../common/store.js'

export default {
  data() {
    return {
      s: state,
      n: state.lastNight || { day: 1, weather: '晴', served: 0, revenue: 0, cost: 0, fines: 0, perfect: 0, bad: 0, profit: 0, newCustomers: [] }
    }
  },
  computed: {
    story() {
      if (!this.n.newStory) return null
      return STORIES.find(x => x.id === this.n.newStory) || null
    },
    goalText() {
      const g = this.n.goal
      if (!g) return ''
      return g.done ? `达成！奖金 +${g.bonus} 元` : `未达成 · ${g.text}`
    },
    debtLeft() {
      return DEBT_TOTAL - this.s.debt.paid
    },
    nextAmount() {
      const t = DEBT_TIERS[this.s.debt.tier]
      return t ? t.amount : 0
    },
    stars() {
      if (this.n.served === 0) return 1
      const ratio = this.n.perfect / Math.max(1, this.n.served)
      let sc = 3
      if (ratio > 0.5) sc = 5
      else if (ratio > 0.25) sc = 4
      if (this.n.bad > 2) sc = Math.max(1, sc - 2)
      else if (this.n.bad > 0) sc = Math.max(1, sc - 1)
      return sc
    },
    ratingText() {
      return [
        '肠都凉了，明天加油',
        '客人皱着眉走了',
        '街坊凑合买单',
        '火候到位，老客点头',
        '脆皮咔嚓，排队了！',
        '整条街都在传你的肠'
    ][this.stars - 1]
    }
  },
  methods: {
    fmt(n) {
      return (Math.round(n * 10) / 10).toString()
    },
    nameOf(id) {
      const c = CUSTOMERS.find(x => x.id === id)
      return c ? c.name : id
    },
    nextNight() {
      uni.redirectTo({ url: '/pages/game/game' })
    },
    go(url) {
      uni.navigateTo({ url })
    },
    backMenu() {
      uni.navigateBack({ fail: () => uni.redirectTo({ url: '/pages/index/index' }) })
    }
  }
}
</script>

<style scoped>
.page {
  min-height: 100vh;
  background: linear-gradient(180deg, #07060d 0%, #171220 50%, #241a12 100%);
  padding: 60rpx 36rpx 60rpx;
  position: relative;
}
.lamp-glow {
  position: absolute;
  top: -80rpx; left: 50%;
  transform: translateX(-50%);
  width: 500rpx; height: 300rpx;
  background: radial-gradient(ellipse, rgba(255, 201, 60, 0.28), transparent 70%);
  pointer-events: none;
}
.card {
  position: relative;
  background: rgba(20, 16, 28, 0.88);
  border: 1rpx solid rgba(255, 201, 60, 0.35);
  border-radius: 20rpx;
  padding: 34rpx 30rpx;
  margin-bottom: 26rpx;
}
.main { text-align: center; }
.close-title { font-size: 34rpx; letter-spacing: 10rpx; color: #ffc93c; font-weight: 800; }
.night-info { margin-top: 10rpx; font-size: 24rpx; color: #9d92a8; }
.rows { margin-top: 26rpx; text-align: left; }
.row {
  display: flex;
  justify-content: space-between;
  padding: 14rpx 6rpx;
  font-size: 27rpx;
  color: #c9bdd4;
  border-bottom: 1rpx dashed rgba(255,255,255,0.1);
}
.val { font-weight: 700; color: #efe6f5; }
.val.good { color: #7fe0a0; }
.val.bad { color: #ff7a6a; }
.row.total { border-bottom: none; margin-top: 6rpx; font-size: 30rpx; }
.row.total .val, .val.profit { font-size: 40rpx; font-weight: 900; color: #7fe0a0; }
.val.profit.negative { color: #ff7a6a; }
.rating { margin-top: 20rpx; font-size: 44rpx; color: #4a4055; letter-spacing: 10rpx; }
.star.on { color: #ffc93c; text-shadow: 0 0 16rpx rgba(255,201,60,0.6); }
.rating-text { margin-top: 8rpx; font-size: 25rpx; color: #ffd97a; }
.balance { margin-top: 18rpx; font-size: 24rpx; color: #9d92a8; }
.debt-hint {
  margin-top: 8rpx;
  font-size: 23rpx;
  color: #ff9a8a;
}
.debt-hint.done { color: #7fe0a0; }

.story {
  background: linear-gradient(135deg, rgba(60, 34, 60, 0.9), rgba(24, 18, 34, 0.95));
  border-color: rgba(255, 140, 200, 0.4);
  animation: fadeIn 0.8s ease;
}
@keyframes fadeIn { from { opacity: 0; transform: translateY(20rpx); } to { opacity: 1; } }
.story-tag { font-size: 22rpx; color: #ff9ad0; letter-spacing: 3rpx; }
.story-title { margin-top: 12rpx; font-size: 30rpx; font-weight: 800; color: #ffd97a; }
.story-text { margin-top: 14rpx; font-size: 26rpx; line-height: 1.9; color: #d9cfe4; }

.unlock-title { font-size: 26rpx; color: #7fe0a0; font-weight: 700; }
.unlock-list { margin-top: 14rpx; display: flex; flex-wrap: wrap; gap: 14rpx; }
.unlock-item {
  background: rgba(127, 224, 160, 0.15);
  border: 1rpx solid rgba(127, 224, 160, 0.5);
  color: #7fe0a0;
  font-size: 25rpx;
  padding: 8rpx 22rpx;
  border-radius: 30rpx;
}

.btns { margin-top: 10rpx; display: flex; flex-direction: column; gap: 20rpx; }
.btn { text-align: center; border-radius: 14rpx; font-weight: 800; }
.btn-main {
  background: linear-gradient(180deg, #ff5a3c, #d92b1f);
  color: #fff;
  font-size: 34rpx;
  padding: 24rpx 0;
  box-shadow: 0 8rpx 24rpx rgba(217, 43, 31, 0.45);
}
.btn-main:active { transform: scale(0.98); }
.btn-row { display: flex; gap: 20rpx; }
.btn-sub {
  flex: 1;
  background: rgba(255,255,255,0.08);
  border: 1rpx solid rgba(255, 201, 60, 0.4);
  color: #ffd97a;
  font-size: 27rpx;
  padding: 18rpx 0;
}
.btn-ghost { color: #8a7f95; font-size: 25rpx; padding: 10rpx 0; }
</style>
