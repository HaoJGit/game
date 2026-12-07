<template>
  <view class="page">
    <view class="money-bar">
      <text class="money-label">摊位余额</text>
      <text class="money-num">¥{{ fmt(s.money) }}</text>
    </view>

    <view class="section-title">装备升级</view>
    <view
      class="up-card"
      v-for="u in upgradeList"
      :key="u.id"
    >
      <view class="up-head">
        <view class="up-name">{{ u.name }}</view>
        <view class="up-lv">Lv.{{ u.lv }}</view>
      </view>
      <view class="up-desc">{{ u.curDesc }}</view>
      <view class="up-next" v-if="u.nextDesc">下一级：{{ u.nextDesc }}</view>
      <view class="up-foot">
        <view class="up-cost" v-if="u.cost !== null">{{ u.cost }} 元</view>
        <view class="up-cost max" v-else>已满级</view>
        <view
          class="buy"
          :class="{ disabled: u.cost === null || s.money < u.cost }"
          @tap="buy(u)"
        >{{ u.cost === null ? 'MAX' : (s.money < u.cost ? '钱不够' : '购买') }}</view>
      </view>
    </view>

    <view class="section-title">调料摊</view>
    <view class="season-row">
      <view
        class="se-card"
        v-for="t in seasonList"
        :key="t.id"
        :class="{ owned: t.owned }"
        @tap="buySeason(t)"
      >
        <view class="se-bottle" :style="{ background: t.color }">
          <view class="se-cap"></view>
        </view>
        <view class="se-name">{{ t.id }}</view>
        <view class="se-state">{{ t.owned ? '已备' : t.cost + '元' }}</view>
      </view>
    </view>

    <view class="tip">
      提示：左右划肠翻面、上下划肠改刀。火候越大熟得越快，也越容易糊。卖得越贵，客人越没耐心。
    </view>

    <view class="btn-back" @tap="back">返回</view>
  </view>
</template>

<script>
import {
  state, UPGRADES, SEASONINGS, upgradeCost, buyUpgrade, buySeasoning, save
} from '../../common/store.js'

export default {
  data() {
    return {
      s: state
    }
  },
  computed: {
    upgradeList() {
      return UPGRADES.map(u => {
        const lv = this.s.upgrades[u.id]
        return {
          id: u.id,
          name: u.name,
          lv,
          curDesc: u.desc[lv],
          nextDesc: lv < u.desc.length - 1 ? u.desc[lv + 1] : null,
          cost: upgradeCost(u.id)
        }
      })
    },
    seasonList() {
      return SEASONINGS.map(t => ({
        ...t,
        owned: this.s.seasonings.includes(t.id)
      }))
    }
  },
  methods: {
    fmt(n) {
      return (Math.round(n * 10) / 10).toString()
    },
    buy(u) {
      if (u.cost === null || this.s.money < u.cost) {
        uni.showToast({ title: '钱还不够，多烤几晚', icon: 'none' })
        return
      }
      if (buyUpgrade(u.id)) {
        uni.showToast({ title: u.name + ' 升级成功！', icon: 'none' })
        this.s = state
      }
    },
    buySeason(t) {
      if (t.owned) return
      if (buySeasoning(t.id)) {
        uni.showToast({ title: '解锁调料：' + t.id, icon: 'none' })
      } else {
        uni.showToast({ title: '钱不够或已拥有', icon: 'none' })
      }
    },
    back() {
      uni.navigateBack({ fail: () => uni.redirectTo({ url: '/pages/index/index' }) })
    }
  }
}
</script>

<style scoped>
.page {
  min-height: 100vh;
  background: linear-gradient(180deg, #07060d 0%, #171220 50%, #241a12 100%);
  padding: 40rpx 32rpx 60rpx;
}
.money-bar {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  background: rgba(255, 201, 60, 0.1);
  border: 1rpx solid rgba(255, 201, 60, 0.4);
  border-radius: 14rpx;
  padding: 20rpx 26rpx;
}
.money-label { font-size: 25rpx; color: #b7a9c4; }
.money-num { font-size: 42rpx; font-weight: 900; color: #7fe0a0; }
.section-title {
  margin-top: 36rpx;
  font-size: 28rpx;
  font-weight: 800;
  color: #ffd97a;
  letter-spacing: 4rpx;
}
.up-card {
  margin-top: 20rpx;
  background: rgba(255,255,255,0.06);
  border: 1rpx solid rgba(255,255,255,0.13);
  border-radius: 16rpx;
  padding: 22rpx 24rpx;
}
.up-head { display: flex; justify-content: space-between; align-items: center; }
.up-name { font-size: 30rpx; font-weight: 800; color: #efe6f5; }
.up-lv { font-size: 24rpx; color: #ffc93c; font-weight: 700; }
.up-desc { margin-top: 10rpx; font-size: 25rpx; color: #c9bdd4; }
.up-next { margin-top: 6rpx; font-size: 23rpx; color: #7fa8c9; }
.up-foot {
  margin-top: 16rpx;
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.up-cost { font-size: 27rpx; font-weight: 800; color: #7fe0a0; }
.up-cost.max { color: #8a7f95; font-weight: 400; }
.buy {
  background: linear-gradient(180deg, #ff5a3c, #d92b1f);
  color: #fff;
  font-size: 25rpx;
  font-weight: 800;
  padding: 12rpx 38rpx;
  border-radius: 30rpx;
}
.buy.disabled { background: #4a4055; color: #9d92a8; }
.buy:active { transform: scale(0.96); }

.season-row { margin-top: 20rpx; display: flex; flex-wrap: wrap; gap: 18rpx; }
.se-card {
  width: 128rpx;
  background: rgba(255,255,255,0.06);
  border: 1rpx solid rgba(255,255,255,0.13);
  border-radius: 14rpx;
  padding: 18rpx 8rpx 14rpx;
  display: flex;
  flex-direction: column;
  align-items: center;
}
.se-card.owned { border-color: rgba(127, 224, 160, 0.6); background: rgba(127, 224, 160, 0.08); }
.se-card:active { transform: scale(0.96); }
.se-bottle {
  width: 48rpx; height: 76rpx;
  border-radius: 10rpx;
  position: relative;
  box-shadow: inset 0 -8rpx 12rpx rgba(0,0,0,0.3), inset 0 6rpx 8rpx rgba(255,255,255,0.4);
}
.se-cap {
  position: absolute;
  top: -12rpx; left: 50%;
  transform: translateX(-50%);
  width: 24rpx; height: 14rpx;
  background: #eee;
  border-radius: 5rpx 5rpx 0 0;
}
.se-name { margin-top: 12rpx; font-size: 23rpx; color: #efe6f5; }
.se-state { margin-top: 4rpx; font-size: 21rpx; color: #7fe0a0; }
.se-card:not(.owned) .se-state { color: #ffc93c; }

.tip {
  margin-top: 36rpx;
  font-size: 23rpx;
  line-height: 1.8;
  color: #8a7f95;
  background: rgba(255,255,255,0.04);
  border-left: 5rpx solid #5b4a70;
  border-radius: 8rpx;
  padding: 16rpx 20rpx;
}
.btn-back {
  margin-top: 40rpx;
  text-align: center;
  color: #cfc3da;
  font-size: 27rpx;
  background: rgba(255,255,255,0.08);
  border: 1rpx solid rgba(255,255,255,0.2);
  border-radius: 14rpx;
  padding: 20rpx 0;
}
</style>
