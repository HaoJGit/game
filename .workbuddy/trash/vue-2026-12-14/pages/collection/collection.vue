<template>
  <view class="page">
    <view class="tabs">
      <view class="tab" :class="{ on: tab === 'customer' }" @tap="tab = 'customer'">顾客图鉴</view>
      <view class="tab" :class="{ on: tab === 'story' }" @tap="tab = 'story'">记忆碎片</view>
      <view class="tab" :class="{ on: tab === 'recipe' }" @tap="tab = 'recipe'">猎奇配方</view>
    </view>

    <!-- 顾客 -->
    <view v-if="tab === 'customer'" class="grid">
      <view
        v-for="c in customers"
        :key="c.id"
        class="cell"
        :class="{ locked: !c.unlocked }"
      >
        <view class="face" v-if="c.unlocked" :style="{ background: c.face }">
          <view class="hair" :style="{ background: c.hair }"></view>
          <view class="eye left"></view>
          <view class="eye right"></view>
        </view>
        <view class="face face-lock" v-else>？</view>
        <view class="cell-name">{{ c.unlocked ? c.name : '？？？' }}</view>
        <view class="cell-hint">{{ c.unlocked ? `一次点 ${c.qty[0]}~${c.qty[1]} 根 · 耐心${c.patience}s` : c.hint }}</view>
        <view class="cell-tip" v-if="c.unlocked">小费 ×{{ c.tip }}</view>
      </view>
    </view>

    <!-- 剧情 -->
    <view v-if="tab === 'story'">
      <view
        v-for="st in stories"
        :key="st.id"
        class="story-card"
        :class="{ locked: !st.unlocked }"
      >
        <template v-if="st.unlocked">
          <view class="s-title">{{ st.title }}</view>
          <view class="s-text">{{ st.text }}</view>
        </template>
        <template v-else>
          <view class="s-title lock">未解锁</view>
          <view class="s-text lock">第 {{ st.day }} 天收摊后解锁（当前第 {{ s.day }} 天）</view>
        </template>
      </view>
    </view>

    <!-- 配方 -->
    <view v-if="tab === 'recipe'" class="grid">
      <view
        v-for="r in recipes"
        :key="r.id"
        class="cell recipe"
        :class="{ locked: !r.unlocked }"
      >
        <view class="r-icon">{{ r.unlocked ? '配方' : '？？' }}</view>
        <view class="cell-name">{{ r.unlocked ? r.name : '未知配方' }}</view>
        <view class="cell-hint">{{ r.unlocked ? r.needText : r.hint }}</view>
        <view class="cell-tip" v-if="r.unlocked">小费 ×{{ r.tip }}</view>
      </view>
    </view>

    <view class="btn-back" @tap="back">返回</view>
  </view>
</template>

<script>
import { state, CUSTOMERS, STORIES, RECIPES } from '../../common/store.js'

export default {
  data() {
    return {
      s: state,
      tab: 'customer'
    }
  },
  computed: {
    customers() {
      return CUSTOMERS.map(c => ({
        ...c,
        unlocked: this.s.unlockedCustomers.includes(c.id)
      }))
    },
    stories() {
      return STORIES.map(st => ({
        ...st,
        unlocked: this.s.unlockedStories.includes(st.id)
      }))
    },
    recipes() {
      return RECIPES.map(r => ({
        ...r,
        needText: r.need.length ? r.need.join(' + ') : '什么料都不加',
        unlocked: this.s.unlockedRecipes.includes(r.id)
      }))
    }
  },
  methods: {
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
.tabs { display: flex; gap: 14rpx; }
.tab {
  flex: 1;
  text-align: center;
  font-size: 26rpx;
  padding: 16rpx 0;
  border-radius: 30rpx;
  background: rgba(255,255,255,0.07);
  color: #9d92a8;
  border: 1rpx solid rgba(255,255,255,0.12);
}
.tab.on {
  background: rgba(255, 201, 60, 0.18);
  color: #ffd97a;
  border-color: rgba(255, 201, 60, 0.6);
  font-weight: 800;
}
.grid {
  margin-top: 26rpx;
  display: flex;
  flex-wrap: wrap;
  gap: 18rpx;
}
.cell {
  width: calc(50% - 9rpx);
  background: rgba(255,255,255,0.06);
  border: 1rpx solid rgba(255,255,255,0.13);
  border-radius: 16rpx;
  padding: 22rpx 18rpx;
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
}
.cell.locked { opacity: 0.5; filter: grayscale(0.8); }
.face {
  width: 84rpx; height: 84rpx;
  border-radius: 50%;
  position: relative;
  overflow: hidden;
  box-shadow: inset 0 -8rpx 14rpx rgba(0,0,0,0.25);
}
.face-lock {
  background: #2c2438;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 40rpx;
  color: #6f6578;
}
.hair {
  position: absolute;
  top: 0; left: 0; right: 0;
  height: 28rpx;
  border-radius: 42rpx 42rpx 0 0;
}
.eye {
  position: absolute;
  top: 40rpx;
  width: 8rpx; height: 10rpx;
  background: #1d1512;
  border-radius: 50%;
}
.eye.left { left: 22rpx; }
.eye.right { right: 22rpx; }
.cell-name { margin-top: 12rpx; font-size: 27rpx; font-weight: 800; color: #efe6f5; }
.cell-hint { margin-top: 8rpx; font-size: 21rpx; color: #9d92a8; line-height: 1.6; }
.cell-tip { margin-top: 8rpx; font-size: 22rpx; color: #7fe0a0; }

.story-card {
  margin-top: 20rpx;
  background: rgba(255,255,255,0.06);
  border: 1rpx solid rgba(255, 140, 200, 0.3);
  border-radius: 16rpx;
  padding: 24rpx 26rpx;
}
.story-card.locked { border-color: rgba(255,255,255,0.1); opacity: 0.55; }
.s-title { font-size: 28rpx; font-weight: 800; color: #ffd97a; }
.s-title.lock { color: #8a7f95; }
.s-text { margin-top: 12rpx; font-size: 25rpx; line-height: 1.9; color: #d9cfe4; }
.s-text.lock { color: #8a7f95; }

.recipe .r-icon {
  width: 84rpx; height: 84rpx;
  border-radius: 16rpx;
  background: rgba(255, 201, 60, 0.15);
  border: 2rpx dashed rgba(255, 201, 60, 0.5);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 24rpx;
  color: #ffc93c;
  font-weight: 800;
}
.btn-back {
  margin-top: 44rpx;
  text-align: center;
  color: #cfc3da;
  font-size: 27rpx;
  background: rgba(255,255,255,0.08);
  border: 1rpx solid rgba(255,255,255,0.2);
  border-radius: 14rpx;
  padding: 20rpx 0;
}
</style>
