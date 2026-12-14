<template>
  <view class="page">
    <view class="street"></view>

    <view class="content">
      <view class="title-block">
        <!-- <view class="pre-title">重 生 回 到 2 0 1 0</view> -->
        <view class="main-title">重生之我</view>
        <view class="main-title">在地摊卖淀粉肠</view>
      </view>

      <!-- 复刻夜市喷绘招牌 -->
      <view class="sign">
        <view class="sign-top">黄金脆皮烤肠</view>
        <view class="sign-price">{{ price }}元一根</view>
        <view class="sign-flavors">沙拉味 · 番茄味 · 五香味 · 秘制香辣 · 招牌香辣</view>
      </view>

      <view class="stat-row">
        <view class="stat"><text class="stat-label">第</text><text class="stat-num">{{ s.day }}</text><text class="stat-label">天</text></view>
       <view class="stat"><text class="stat-label">余额</text><text class="stat-num money">{{ s.money.toFixed(2) }}</text><text class="stat-label">元</text></view>
        <view class="stat"><text class="stat-label">累计</text><text class="stat-num">{{ s.totalServed }}</text><text class="stat-label">根</text></view>
      </view>

      <view  class="prologue">
        <view v-if="s.day === 1 && s.nights === 0">闹钟没响，你睁眼还在 2010 年的出租屋里。口袋里只剩 100 块，
        楼下停着舅公留下的破三轮。前世欠下的 20 万网贷，今晚开始，一根一根肠还。</view>
      </view>

      <!-- 前世债务（主线目标） -->
      <view class="debt-card" :class="{ free: debtLeft <= 0 }">
        <view class="debt-head">
          <view class="debt-title">前世债务 · 20 万</view>
          <view class="debt-stage">{{ debtLeft <= 0 ? '已还清' : '还款进度 第 ' + (s.debt.tier + 1) + ' / ' + debtTiers.length + ' 期' }}</view>
        </view>
        <view class="debt-track">
          <view class="debt-fill" :style="{ width: debtPct + '%' }"></view>
        </view>
        <view class="debt-sub">
          <text>已还 ¥{{ Math.round(s.debt.paid) }} / ¥{{ debtTotal }}</text>
          <text v-if="debtLeft > 0">还差 ¥{{ Math.round(debtLeft) }}</text>
          <text v-else>真结局已达成</text>
        </view>
        <view v-if="debtLeft > 0 && nextTier" class="debt-btn" :class="{ disabled: s.money < nextTier.amount }" @tap="onPayDebt">
          还第 {{ s.debt.tier + 1 }} 期 ¥{{ nextTier.amount }} · 过一关看一段剧情
        </view>
      </view>

      <view class="menu">
        <view class="btn btn-main" @tap="startNight">开始营业</view>
        <view class="btn-row">
          <view class="btn btn-sub" @tap="go('/pages/shop/shop')">摊位升级</view>
          <view class="btn btn-sub" @tap="go('/pages/collection/collection')">摊主图鉴</view>
        </view>
        <view class="btn btn-sub" @tap="showProgress = !showProgress">夜市进度</view>
      </view>

      <view v-if="showProgress" class="progress-panel">
        <view v-for="a in achievements" :key="a.id" class="ach" :class="{ done: a.done }">
          <view class="ach-dot"></view>
          <view class="ach-info">
            <view class="ach-name">{{ a.name }}</view>
            <view class="ach-desc">{{ a.desc }}</view>
          </view>
          <view class="ach-state">{{ a.done ? '已达成' : '未达成' }}</view>
        </view>
      </view>

      <view class="foot">
        <text class="reset" @tap="resetGame">重置存档</text>
      </view>
    </view>
  </view>
</template>

<script>
import { state, loadSave, save, sausagePrice, ACHIEVEMENTS, checkUnlocks, checkStories, resetSave, DEBT_TOTAL, DEBT_TIERS, payDebtTier } from '../../common/store.js'

export default {
  data() {
    return {
      s: state,
      showProgress: false,
      debtTotal: DEBT_TOTAL,
      debtTiers: DEBT_TIERS
    }
  },
  computed: {
    price() {
      return sausagePrice()
    },
    nextTier() {
      return DEBT_TIERS[this.s.debt.tier] || null
    },
    debtLeft() {
      return DEBT_TOTAL - this.s.debt.paid
    },
    debtPct() {
      return Math.min(100, Math.round((this.s.debt.paid / DEBT_TOTAL) * 100))
    },
    achievements() {
      return ACHIEVEMENTS.map(a => ({ ...a, done: a.check(this.s) }))
    }
  },
  onShow() {
    loadSave()
    checkUnlocks()
    checkStories()
    save()
  },
  methods: {
    go(url) {
      uni.navigateTo({ url })
    },
    onPayDebt() {
      const t = DEBT_TIERS[this.s.debt.tier]
      if (!t) return
      if (this.s.money < t.amount) {
        uni.showToast({ title: '余额不够，再摆几晚摊', icon: 'none' })
        return
      }
      uni.showModal({
        title: '还债',
        content: `拿出 ${t.amount} 元还第 ${this.s.debt.tier + 1} 期？还完手头就紧了。`,
        confirmText: '还债',
        confirmColor: '#ffc93c',
        success: (r) => {
          if (!r.confirm) return
          const tier = payDebtTier()
          if (tier) {
            uni.showModal({
              title: tier.title,
              content: `${tier.text}\n\n还清奖励 +${tier.reward} 元`,
              showCancel: false,
              confirmText: '挺好的',
              confirmColor: '#ffc93c'
            })
          }
        }
      })
    },
    startNight() {
      uni.navigateTo({ url: '/pages/game/game' })
    },
    resetGame() {
      uni.showModal({
        title: '重置存档',
        content: '确定清空所有进度，重新开始摆摊吗？',
        confirmColor: '#d92b1f',
        success: (r) => {
          if (r.confirm) {
            resetSave()
            checkUnlocks()
            this.s = state
            uni.showToast({ title: '已重新开始', icon: 'none' })
          }
        }
      })
    }
  }
}
</script>

<style scoped>
.page {
  min-height: 100vh;
  position: relative;
  overflow: hidden;
  background: linear-gradient(180deg, #07060d 0%, #141020 45%, #241a12 100%);
}
.sky {
  position: absolute;
  top: 0; left: 0; right: 0;
  height: 420rpx;
}
.lamp {
  position: absolute;
  top: 40rpx; right: 70rpx;
  width: 46rpx; height: 46rpx;
  border-radius: 50%;
  background: #fff3c4;
  box-shadow: 0 0 60rpx 30rpx rgba(255, 214, 120, 0.55), 0 0 140rpx 70rpx rgba(255, 190, 90, 0.22);
}
.lamp-cord {
  position: absolute;
  top: 0; right: 91rpx;
  width: 4rpx; height: 46rpx;
  background: #333;
}
.street {
  position: absolute;
  bottom: 0; left: 0; right: 0;
  height: 300rpx;
  background: linear-gradient(180deg, rgba(60, 42, 28, 0) 0%, rgba(45, 32, 22, 0.85) 100%);
}
.content {
  position: relative;
  padding: 120rpx 44rpx 60rpx;
  display: flex;
  flex-direction: column;
  align-items: center;
}
.pre-title {
  font-size: 24rpx;
  letter-spacing: 8rpx;
  color: #8f8296;
  margin-bottom: 30rpx;
}
.main-title {
  font-size: 68rpx;
  font-weight: 900;
  line-height: 1.25;
  color: #ffd97a;
  text-shadow: 0 4rpx 0 #7a3b12, 0 10rpx 24rpx rgba(0,0,0,0.6);
  text-align: center;
}
.sign {
  margin-top: 44rpx;
  width: 100%;
  background: linear-gradient(180deg, #ffd21f 0%, #f7b800 100%);
  border: 6rpx solid #8a5a00;
  border-radius: 14rpx;
  padding: 26rpx 20rpx 22rpx;
  box-shadow: 0 12rpx 40rpx rgba(0,0,0,0.55), inset 0 4rpx 12rpx rgba(255,255,255,0.55);
  text-align: center;
  transform: rotate(-1.2deg);
}
.sign-top {
  font-size: 60rpx;
  font-weight: 900;
  color: #d92b1f;
  letter-spacing: 6rpx;
  text-shadow: 3rpx 3rpx 0 #fff, 6rpx 6rpx 0 rgba(0,0,0,0.18);
}
.sign-price {
  font-size: 46rpx;
  font-weight: 900;
  color: #d92b1f;
  margin-top: 6rpx;
}
.sign-flavors {
  margin-top: 10rpx;
  font-size: 22rpx;
  color: #6b4a00;
  letter-spacing: 2rpx;
}
.stat-row {
  margin-top: 40rpx;
  display: flex;
  gap: 20rpx;
  width: 100%;
  justify-content: center;
}
.stat {
  flex: 1;
  background: rgba(255,255,255,0.06);
  border: 1rpx solid rgba(255,255,255,0.12);
  border-radius: 14rpx;
  padding: 16rpx 8rpx;
  display: flex;
  align-items: baseline;
  justify-content: center;
  gap: 6rpx;
}
.stat-label { font-size: 22rpx; color: #9d92a8; }
.stat-num { font-size: 40rpx; font-weight: 800; color: #ffd97a; }
.stat-num.money { color: #7fe0a0; }
.prologue {
  margin-top: 30rpx;
  font-size: 25rpx;
  line-height: 1.9;
  color: #c9bdd4;
  background: rgba(255, 214, 120, 0.07);
  border-left: 6rpx solid #ffc93c;
  border-radius: 8rpx;
  padding: 18rpx 22rpx;
  width: 100%;
}
.debt-card {
  margin-top: 26rpx;
  width: 100%;
  background: rgba(20, 16, 28, 0.75);
  border: 1rpx solid rgba(255, 122, 106, 0.45);
  border-radius: 14rpx;
  padding: 22rpx 24rpx;
}
.debt-card.free { border-color: rgba(127, 224, 160, 0.55); }
.debt-head { display: flex; justify-content: space-between; align-items: baseline; }
.debt-title { font-size: 28rpx; font-weight: 800; color: #ff9a8a; }
.debt-stage { font-size: 22rpx; color: #b7a9c4; }
.debt-track {
  margin-top: 16rpx;
  height: 18rpx;
  background: rgba(255, 255, 255, 0.08);
  border-radius: 9rpx;
  overflow: hidden;
}
.debt-fill {
  height: 100%;
  background: linear-gradient(90deg, #ff5a3c, #ffc93c);
  transition: width 0.5s ease;
}
.debt-sub {
  margin-top: 12rpx;
  display: flex;
  justify-content: space-between;
  font-size: 22rpx;
  color: #9d92a8;
}
.debt-btn {
  margin-top: 18rpx;
  text-align: center;
  background: linear-gradient(180deg, #ff5a3c, #d92b1f);
  color: #fff;
  font-size: 26rpx;
  font-weight: 800;
  padding: 18rpx 0;
  border-radius: 12rpx;
}
.debt-btn.disabled { background: #4a4055; color: #9d92a8; }
.debt-btn:active { transform: scale(0.98); }
.menu {
  margin-top: 40rpx;
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 22rpx;
}
.btn {
  text-align: center;
  border-radius: 14rpx;
  font-weight: 800;
}
.btn-main {
  background: linear-gradient(180deg, #ff5a3c, #d92b1f);
  color: #fff;
  font-size: 38rpx;
  padding: 26rpx 0;
  box-shadow: 0 8rpx 24rpx rgba(217, 43, 31, 0.45), inset 0 3rpx 0 rgba(255,255,255,0.35);
}
.btn-main:active { transform: scale(0.98); }
.btn-row { display: flex; gap: 22rpx; }
.btn-sub {
  flex: 1;
  background: rgba(255,255,255,0.08);
  border: 1rpx solid rgba(255, 201, 60, 0.4);
  color: #ffd97a;
  font-size: 28rpx;
  padding: 20rpx 0;
}
.btn-sub:active { background: rgba(255, 201, 60, 0.18); }
.progress-panel {
  margin-top: 30rpx;
  width: 100%;
  background: rgba(0,0,0,0.35);
  border-radius: 14rpx;
  padding: 10rpx 20rpx;
}
.ach {
  display: flex;
  align-items: center;
  padding: 16rpx 0;
  border-bottom: 1rpx dashed rgba(255,255,255,0.12);
}
.ach:last-child { border-bottom: none; }
.ach-dot {
  width: 20rpx; height: 20rpx;
  border-radius: 50%;
  background: #4a4055;
  margin-right: 18rpx;
}
.ach.done .ach-dot { background: #7fe0a0; box-shadow: 0 0 12rpx #7fe0a0; }
.ach-info { flex: 1; }
.ach-name { font-size: 27rpx; color: #efe6f5; font-weight: 700; }
.ach-desc { font-size: 22rpx; color: #9d92a8; margin-top: 4rpx; }
.ach-state { font-size: 22rpx; color: #8a7f95; }
.ach.done .ach-state { color: #7fe0a0; }
.foot { margin-top: 0rpx; }
.reset { font-size: 22rpx; color: #6f6578; }
</style>
