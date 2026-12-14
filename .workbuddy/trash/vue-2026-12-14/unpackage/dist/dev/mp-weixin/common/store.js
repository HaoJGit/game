"use strict";
const common_vendor = require("./vendor.js");
const KEY = "starch_sausage_save_v1";
const defaults = () => ({
  day: 1,
  money: 100,
  totalServed: 0,
  totalRevenue: 0,
  totalProfit: 0,
  badReviews: 0,
  nights: 0,
  // 升级等级
  upgrades: {
    slots: 0,
    // 0:4槽 1:6槽 2:8槽
    sign: 0,
    // 招牌等级 -> 客流
    price: 0,
    // 0:3元 1:4元 2:5元
    cart: 0
    // 0:三轮车 1:餐车
  },
  seasonings: ["辣椒"],
  // 已解锁调料
  unlockedCustomers: ["worker", "student"],
  unlockedStories: [],
  unlockedRecipes: [],
  lastNight: null
  // 结算页读取
});
const state = common_vendor.reactive(defaults());
function loadSave() {
  try {
    const raw = common_vendor.index.getStorageSync(KEY);
    if (raw) {
      Object.assign(state, JSON.parse(raw));
    }
  } catch (e) {
    common_vendor.index.__f__("warn", "at common/store.js:37", "读取存档失败", e);
  }
}
function save() {
  try {
    common_vendor.index.setStorageSync(KEY, JSON.stringify(state));
  } catch (e) {
    common_vendor.index.__f__("warn", "at common/store.js:45", "写入存档失败", e);
  }
}
function resetSave() {
  Object.assign(state, defaults());
  save();
}
function grillSlots() {
  return [4, 6, 8][state.upgrades.slots] || 4;
}
function sausagePrice() {
  return [3, 4, 5][state.upgrades.price] || 3;
}
function pricePatienceFactor() {
  return [1, 1.18, 1.4][state.upgrades.price] || 1;
}
function customerFlowMult() {
  let m = 1 + state.upgrades.sign * 0.15;
  if (state.upgrades.cart === 1)
    m += 0.25;
  return m;
}
const COST_PER_SAUSSAGE = 0.8;
const UPGRADES = [
  {
    id: "slots",
    name: "加大铁板",
    icon: "plate",
    desc: ["4个烤位", "6个烤位", "8个烤位"],
    costs: [0, 120, 320]
  },
  {
    id: "sign",
    name: "喷绘招牌",
    icon: "sign",
    desc: ["客流 +0%", "客流 +15%", "客流 +30%", "客流 +45%"],
    costs: [0, 100, 260, 600]
  },
  {
    id: "price",
    name: "提价策略",
    icon: "money",
    desc: ["3元一根（顾客耐心正常）", "4元一根（耐心 -18%）", "5元一根（耐心 -40%）"],
    costs: [0, 200, 520]
  },
  {
    id: "cart",
    name: "换辆餐车",
    icon: "cart",
    desc: ["破旧三轮车", "锃亮不锈钢餐车（客流+25%）"],
    costs: [0, 800]
  }
];
function upgradeCost(uid) {
  const u = UPGRADES.find((x) => x.id === uid);
  const lv = state.upgrades[uid];
  if (lv >= u.costs.length - 1)
    return null;
  return u.costs[lv + 1];
}
function buyUpgrade(uid) {
  const c = upgradeCost(uid);
  if (c === null || state.money < c)
    return false;
  state.money -= c;
  state.upgrades[uid]++;
  save();
  return true;
}
const SEASONINGS = [
  { id: "辣椒", color: "#c62b1d", cost: 0 },
  { id: "孜然", color: "#8a6a2f", cost: 80 },
  { id: "芝麻", color: "#e8dcc0", cost: 160 },
  { id: "番茄酱", color: "#e0392b", cost: 240 },
  { id: "辣条粉", color: "#ff5a1f", cost: 400, dark: true }
];
function buySeasoning(id) {
  const s = SEASONINGS.find((x) => x.id === id);
  if (!s || state.seasonings.includes(id) || state.money < s.cost)
    return false;
  state.money -= s.cost;
  state.seasonings.push(id);
  save();
  return true;
}
const CUSTOMERS = [
  { id: "worker", name: "打工人", hint: "初始解锁", qty: [1, 2], patience: 46, tip: 1, face: "#c68a5e", hair: "#1d1a17" },
  { id: "student", name: "大学生", hint: "初始解锁", qty: [1, 3], patience: 50, tip: 1, face: "#e8b98a", hair: "#2b2118" },
  { id: "driver", name: "代驾小哥", hint: "第2天解锁", qty: [1, 2], patience: 38, tip: 1.2, face: "#b57a52", hair: "#111" },
  { id: "auntie", name: "广场舞阿姨", hint: "第3天解锁", qty: [2, 3], patience: 55, tip: 1, face: "#e3a97b", hair: "#3a2a20" },
  { id: "drunk", name: "深夜醉汉", hint: "第4天解锁", qty: [2, 4], patience: 42, tip: 1.5, face: "#d99873", hair: "#26201b" },
  { id: "coder", name: "程序员", hint: "累计卖出30根解锁", qty: [1, 2], patience: 34, tip: 1.3, face: "#dfae83", hair: "#16130f", served: 30 },
  { id: "blogger", name: "探店网红", hint: "第6天解锁", qty: [2, 3], patience: 30, tip: 2, face: "#f0c39a", hair: "#4a2f1d" },
  { id: "kid", name: "嘴馋小孩", hint: "累计卖出60根解锁", qty: [1, 2], patience: 40, tip: 0.8, face: "#f2c9a4", hair: "#221a12", served: 60 },
  { id: "exself", name: "前世的自己", hint: "第10天解锁", qty: [2, 3], patience: 60, tip: 3, face: "#c9976c", hair: "#111" },
  { id: "boss", name: "夜市霸主", hint: "第15天解锁", qty: [3, 5], patience: 48, tip: 2.5, face: "#a86b45", hair: "#1a1512" }
];
function customerUnlocked(c) {
  if (state.unlockedCustomers.includes(c.id))
    return true;
  if (c.served && state.totalServed >= c.served) {
    state.unlockedCustomers.push(c.id);
    save();
    return true;
  }
  if (!c.served && c.hint.includes("第") && state.day >= parseInt(c.hint.replace(/[^0-9]/g, ""))) {
    state.unlockedCustomers.push(c.id);
    save();
    return true;
  }
  return false;
}
function checkUnlocks() {
  CUSTOMERS.forEach(customerUnlocked);
}
const RECIPES = [
  { id: "classic", name: "经典三件套", need: ["辣椒", "孜然", "芝麻"], hint: "同时撒辣椒、孜然、芝麻", tip: 1.3 },
  { id: "sweetspicy", name: "番茄甜辣", need: ["番茄酱", "辣椒"], hint: "番茄酱 + 辣椒", tip: 1.4 },
  { id: "latiao", name: "辣条风暴", need: ["辣条粉", "辣椒"], hint: "辣条粉 + 辣椒", tip: 1.8 },
  { id: "pure", name: "极简原味", need: [], hint: "不撒任何料直接装袋", tip: 1.5 },
  { id: "allin", name: "全家桶", need: ["辣椒", "孜然", "芝麻", "番茄酱", "辣条粉"], hint: "五种料全撒一遍", tip: 2.5 }
];
const STORIES = [
  { id: 1, day: 2, title: "碎片一 · 债", text: "前世你欠了网贷 12 万，催收电话打到爸妈手机上。这一世，你只想一根一根肠，把钱挣干净。" },
  { id: 2, day: 4, title: "碎片二 · 摊", text: "这个三轮车是舅公传给你的。他说：夜市不骗肯站住的人。车把上还刻着 2008。" },
  { id: 3, day: 6, title: "碎片三 · 人", text: "你记得前世有个女孩每晚都来买两根，从不加辣。后来她再也没来过。这一世你想问问她名字。" },
  { id: 4, day: 8, title: "碎片四 · 竞争", text: "街尾老刘的烤肠摊下个月要改成炸串。夜市的江湖，比你想象的凉薄。" },
  { id: 5, day: 10, title: "碎片五 · 自己", text: "昨晚收摊，你看见一个穿旧夹克的年轻人在摊前站了很久。长得和前世的你一模一样。" },
  { id: 6, day: 13, title: "碎片六 · 城管", text: "城管老周其实记得你。他说：别跑，把秤摆正，占道少半米，我不为难你。" },
  { id: 7, day: 16, title: "碎片七 · 信号", text: "你把摊车擦得锃亮，灯泡换成新的。有人举着手机拍你——前世这条街，从没人拍过你。" },
  { id: 8, day: 20, title: "碎片八 · 重生的答案", text: "原来重生不是让你暴富，是让你再站一次这个路口，把每一根肠，烤得刚刚好。" }
];
function checkStories() {
  STORIES.forEach((s) => {
    if (state.day >= s.day && !state.unlockedStories.includes(s.id)) {
      state.unlockedStories.push(s.id);
    }
  });
}
function checkRecipes(combo) {
  const got = [];
  RECIPES.forEach((r) => {
    if (state.unlockedRecipes.includes(r.id))
      return;
    const ok = r.need.every((n) => combo.includes(n)) && combo.length === r.need.length;
    if (ok) {
      state.unlockedRecipes.push(r.id);
      got.push(r);
    }
  });
  return got;
}
const ACHIEVEMENTS = [
  { id: "a1", name: "第一桶金", desc: "累计利润 500 元", check: (s) => s.totalProfit >= 500 },
  { id: "a2", name: "肠王之路", desc: "累计卖出 200 根", check: (s) => s.totalServed >= 200 },
  { id: "a3", name: "整条街最靓", desc: "招牌升满级", check: (s) => s.upgrades.sign >= 3 },
  { id: "a4", name: "不锈钢餐车", desc: "换上新餐车", check: (s) => s.upgrades.cart >= 1 },
  { id: "a5", name: "五料齐全", desc: "解锁全部调料", check: (s) => s.seasonings.length >= 5 },
  { id: "a6", name: "图鉴大师", desc: "解锁全部顾客", check: (s) => s.unlockedCustomers.length >= CUSTOMERS.length },
  { id: "a7", name: "记忆完整", desc: "解锁全部剧情碎片", check: (s) => s.unlockedStories.length >= STORIES.length }
];
exports.ACHIEVEMENTS = ACHIEVEMENTS;
exports.COST_PER_SAUSSAGE = COST_PER_SAUSSAGE;
exports.CUSTOMERS = CUSTOMERS;
exports.RECIPES = RECIPES;
exports.SEASONINGS = SEASONINGS;
exports.STORIES = STORIES;
exports.UPGRADES = UPGRADES;
exports.buySeasoning = buySeasoning;
exports.buyUpgrade = buyUpgrade;
exports.checkRecipes = checkRecipes;
exports.checkStories = checkStories;
exports.checkUnlocks = checkUnlocks;
exports.customerFlowMult = customerFlowMult;
exports.customerUnlocked = customerUnlocked;
exports.grillSlots = grillSlots;
exports.loadSave = loadSave;
exports.pricePatienceFactor = pricePatienceFactor;
exports.resetSave = resetSave;
exports.sausagePrice = sausagePrice;
exports.save = save;
exports.state = state;
exports.upgradeCost = upgradeCost;
//# sourceMappingURL=../../.sourcemap/mp-weixin/common/store.js.map
