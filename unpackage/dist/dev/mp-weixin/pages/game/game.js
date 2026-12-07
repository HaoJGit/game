"use strict";
const common_vendor = require("../../common/vendor.js");
const common_store = require("../../common/store.js");
const common_audio = require("../../common/audio.js");
const NIGHT_LEN = 150;
const _sfc_main = {
  data() {
    return {
      s: common_store.state,
      heat: 45,
      slots: [],
      customers: [],
      held: null,
      notices: [],
      bubbles: [],
      bagParticles: [],
      event: null,
      weather: "晴",
      weatherMult: 1,
      night: { revenue: 0, cost: 0, fines: 0, served: 0, perfect: 0, bad: 0 },
      elapsed: 0,
      spawnTimer: 3,
      copDone: false,
      viralDone: false,
      timer: null,
      bubbleTimer: null,
      uid: 1
    };
  },
  computed: {
    perRow() {
      const n = this.slots.length;
      if (n === 6)
        return 3;
      return 4;
    },
    progress() {
      return Math.min(1, this.elapsed / NIGHT_LEN);
    },
    clock() {
      const startMin = 18 * 60;
      const totalMin = 8 * 60;
      const m = startMin + Math.floor(this.progress * totalMin);
      const h = Math.floor(m / 60) % 24;
      const mm = m % 60;
      return String(h).padStart(2, "0") + ":" + String(mm).padStart(2, "0");
    },
    price() {
      return common_store.sausagePrice();
    },
    bottles() {
      return common_store.SEASONINGS.map((x) => {
        const locked = !this.s.seasonings.includes(x.id);
        return {
          id: x.id,
          color: x.color,
          locked,
          active: this.held && this.held.toppings.includes(x.id)
        };
      });
    }
  },
  onLoad() {
    common_store.loadSave();
    common_store.checkUnlocks();
    this.initNight();
  },
  onShow() {
    if (!this.timer)
      this.startLoop();
  },
  onHide() {
    this.stopLoop();
  },
  onUnload() {
    this.stopLoop();
  },
  onBackPress() {
    this.confirmClose();
    return true;
  },
  methods: {
    // ---------- 初始化 ----------
    initNight() {
      const n = common_store.grillSlots();
      this.slots = Array(n).fill(null);
      const r = Math.random();
      if (r < 0.55) {
        this.weather = "晴";
        this.weatherMult = 1;
      } else if (r < 0.85) {
        this.weather = "周末";
        this.weatherMult = 1.45;
      } else {
        this.weather = "小雨";
        this.weatherMult = 0.65;
      }
      this.night = { revenue: 0, cost: 0, fines: 0, served: 0, perfect: 0, bad: 0 };
      this.emitNotice(`今夜天气：${this.weather}，出摊！`, "good");
    },
    startLoop() {
      this.stopLoop();
      this.timer = setInterval(this.tick, 100);
      this.bubbleTimer = setInterval(this.spawnBubble, 420);
    },
    stopLoop() {
      if (this.timer) {
        clearInterval(this.timer);
        this.timer = null;
      }
      if (this.bubbleTimer) {
        clearInterval(this.bubbleTimer);
        this.bubbleTimer = null;
      }
    },
    // ---------- 主循环 ----------
    tick() {
      const dt = 0.1;
      this.elapsed += dt;
      if (this.elapsed >= NIGHT_LEN) {
        this.finishNight(false);
        return;
      }
      const cooking = this.heat > 0 && !(this.event && this.event.type === "cop" && this.event.pressed === true);
      if (cooking) {
        for (const sg of this.slots) {
          if (!sg)
            continue;
          const rate = this.heat / 100 * 22 * (1 + sg.cuts * 0.15) * dt;
          const key = sg.side === 0 ? "a" : "b";
          sg[key] = Math.min(130, sg[key] + rate);
        }
      }
      this.updateEvent(dt);
      const spawnBlocked = this.event && this.event.type === "cop";
      if (!spawnBlocked) {
        this.spawnTimer -= dt;
        if (this.spawnTimer <= 0 && this.customers.length < this.maxQueue()) {
          this.spawnCustomer();
          const base = (4.5 + Math.random() * 2.5) / (common_store.customerFlowMult() * this.weatherMult);
          const boost = this.event && this.event.type === "viral" ? 0.35 : 1;
          this.spawnTimer = base * boost;
        }
      }
      const pf = common_store.pricePatienceFactor();
      for (const c of this.customers) {
        if (!c.leaving) {
          c.patience -= dt * pf;
          if (c.patience <= 0) {
            c.leaving = true;
            this.night.bad++;
            this.emitNotice(`${c.def.name}等不及走了…差评`, "bad");
            common_audio.play("fail");
            setTimeout(() => {
              this.customers = this.customers.filter((x) => x.uid !== c.uid);
            }, 600);
          }
        }
      }
    },
    maxQueue() {
      return 3 + (this.s.upgrades.cart === 1 ? 1 : 0);
    },
    // ---------- 事件 ----------
    updateEvent(dt) {
      if (this.event) {
        this.event.remain -= dt;
        if (this.event.type === "cop" && this.event.pressed === false && this.event.remain <= 4.5) {
          this.event.pressed = "missed";
          this.s.money = Math.max(0, this.s.money - 50);
          this.night.fines += 50;
          this.emitNotice("被逮了个正着，罚款 50 元！", "bad");
          common_audio.play("fail");
        }
        if (this.event.remain <= 0) {
          const t = this.event.type;
          this.event = null;
          if (t === "cop")
            this.copDone = true;
          if (t === "viral") {
            this.viralDone = true;
            this.emitNotice("网红发帖了，明晚客流+？", "good");
          }
        }
        return;
      }
      const p = this.elapsed / NIGHT_LEN;
      if (!this.copDone && p > 0.42 && p < 0.75 && Math.random() < 0.02) {
        this.event = { type: "cop", remain: 6, pressed: false };
        common_audio.play("cop");
      } else if (!this.viralDone && p > 0.2 && p < 0.6 && Math.random() < 0.015) {
        this.event = { type: "viral", remain: 12, pressed: false };
        this.emitNotice("探店网红来了，快烤！", "good");
      }
    },
    runAway() {
      if (!this.event || this.event.type !== "cop")
        return;
      this.event.pressed = true;
      common_audio.play("flip");
      this.emitNotice("呼——好险，锅先护住", "good");
    },
    // ---------- 烤肠操作 ----------
    placeSausage(i) {
      if (this.held) {
        this.emitNotice("先把手里的肠处理掉", "bad");
        return;
      }
      if (this.s.money < common_store.COST_PER_SAUSSAGE) {
        this.emitNotice("钱不够进货了…", "bad");
        return;
      }
      this.s.money -= common_store.COST_PER_SAUSSAGE;
      this.night.cost += common_store.COST_PER_SAUSSAGE;
      this.slots.splice(i, 1, {
        id: this.uid++,
        a: 0,
        b: 0,
        side: 0,
        cuts: 0,
        toppings: []
      });
      common_audio.play("place");
    },
    onTouchStart(e, sg) {
      sg._tx = e.touches[0].clientX;
      sg._ty = e.touches[0].clientY;
      sg._moved = false;
    },
    onTouchEnd(e, sg) {
      const dx = e.changedTouches[0].clientX - (sg._tx || 0);
      const dy = e.changedTouches[0].clientY - (sg._ty || 0);
      if (Math.abs(dx) > 26 && Math.abs(dx) > Math.abs(dy)) {
        sg._moved = true;
        this.flip(sg);
      } else if (Math.abs(dy) > 26) {
        sg._moved = true;
        this.cutSausage(sg);
      } else if (!sg._moved) {
        this.pickUp(sg);
      }
    },
    flip(sg) {
      sg.side = sg.side === 0 ? 1 : 0;
      common_audio.play("flip");
      common_vendor.index.vibrateShort({ type: "light" });
      const b = sg.side === 0 ? sg.b : sg.a;
      if (b > 100)
        this.emitNotice("翻晚了！糊了…", "bad");
      else if (b >= 50 && b <= 95)
        this.emitNotice("滋啦——完美翻面", "good");
    },
    cutSausage(sg) {
      if (sg.cuts >= 3) {
        this.emitNotice("已经改了三刀了", "bad");
        return;
      }
      sg.cuts++;
      common_audio.play("cut");
      common_vendor.index.vibrateShort({ type: "light" });
      this.emitNotice("改刀，熟得更快", "good");
    },
    // 点击 = 装袋（touchend 无位移时触发）
    pickUp(sg) {
      if (this.held) {
        this.emitNotice("手里已经有一根了", "bad");
        return;
      }
      const idx = this.slots.indexOf(sg);
      if (idx < 0)
        return;
      this.slots.splice(idx, 1, null);
      this.held = sg;
      common_audio.play("place");
    },
    // ---------- 调料 ----------
    addTopping(b) {
      if (b.locked) {
        common_vendor.index.showToast({ title: "去摊位升级解锁：" + b.id, icon: "none" });
        return;
      }
      if (!this.held) {
        this.emitNotice("先装袋一根肠", "bad");
        return;
      }
      if (this.held.toppings.includes(b.id))
        return;
      this.held.toppings.push(b.id);
      common_audio.play("season");
      for (let i = 0; i < 8; i++) {
        const p = { id: this.uid++, color: b.color, x: 20 + Math.random() * 60 };
        this.bagParticles.push(p);
        setTimeout(() => {
          this.bagParticles = this.bagParticles.filter((x) => x.id !== p.id);
        }, 700);
      }
    },
    // ---------- 出餐 ----------
    serve(c) {
      if (!this.held) {
        this.emitNotice("先装袋再递给客人", "bad");
        return;
      }
      const sg = this.held;
      const a = sg.a;
      const b = sg.b;
      const burnt = a > 105 || b > 105;
      const raw = a < 25 || b < 25;
      const perfect = !burnt && !raw && a >= 45 && a <= 100 && b >= 45 && b <= 100;
      if (burnt || raw) {
        this.held = null;
        c.leaving = true;
        this.night.bad++;
        this.emitNotice(burnt ? "烤糊了！客人摔脸走了" : "是生的！客人气走了", "bad");
        common_audio.play("fail");
        setTimeout(() => {
          this.customers = this.customers.filter((x) => x.uid !== c.uid);
        }, 600);
        return;
      }
      const combo = sg.toppings;
      let recipeTip = 1;
      let recipeName = "";
      for (const r of common_store.RECIPES) {
        if (r.need.length === combo.length && r.need.every((n) => combo.includes(n))) {
          if (r.tip > recipeTip) {
            recipeTip = r.tip;
            recipeName = r.name;
          }
        }
      }
      const newRecipes = common_store.checkRecipes(combo);
      let pay = this.price * c.def.tip * recipeTip;
      if (perfect)
        pay *= 1.2;
      pay = Math.max(1, Math.round(pay));
      this.s.money += pay;
      this.night.revenue += pay;
      this.night.served++;
      if (perfect)
        this.night.perfect++;
      c.orderLeft--;
      this.held = null;
      common_audio.play("cash");
      common_vendor.index.vibrateShort({ type: "medium" });
      let msg = `${c.def.name} +${pay}元`;
      if (perfect)
        msg += " 脆皮完美！";
      if (recipeName)
        msg += `〔${recipeName}〕`;
      this.emitNotice(msg, "good");
      if (newRecipes.length) {
        setTimeout(() => {
          common_vendor.index.showToast({ title: "解锁猎奇配方：" + newRecipes[0].name, icon: "none" });
        }, 400);
      }
      common_store.customerUnlocked(common_store.CUSTOMERS.find((x) => x.id === c.def.id));
      if (c.orderLeft <= 0) {
        c.leaving = true;
        setTimeout(() => {
          this.customers = this.customers.filter((x) => x.uid !== c.uid);
        }, 500);
      }
    },
    spawnCustomer() {
      const pool = common_store.CUSTOMERS.filter((c) => this.s.unlockedCustomers.includes(c.id));
      if (!pool.length)
        return;
      const weights = pool.map((c) => ["blogger", "boss", "exself"].includes(c.id) ? 0.35 : 1);
      const total = weights.reduce((x, y) => x + y, 0);
      let r = Math.random() * total;
      let def = pool[0];
      for (let i = 0; i < pool.length; i++) {
        r -= weights[i];
        if (r <= 0) {
          def = pool[i];
          break;
        }
      }
      const order = def.qty[0] + Math.floor(Math.random() * (def.qty[1] - def.qty[0] + 1));
      const viralBoost = this.event && this.event.type === "viral" ? 2 : 1;
      this.customers.push({
        uid: this.uid++,
        def,
        orderLeft: order,
        patience: def.patience / viralBoost,
        maxPatience: def.patience / viralBoost,
        leaving: false
      });
    },
    // ---------- 结算 ----------
    confirmClose() {
      common_vendor.index.showModal({
        title: "收摊？",
        content: "现在收摊会按当前流水结算，进入下一天。",
        confirmText: "收摊",
        confirmColor: "#ffc93c",
        success: (r) => {
          if (r.confirm)
            this.finishNight(true);
        }
      });
    },
    finishNight(partial) {
      this.stopLoop();
      const beforeStories = [...this.s.unlockedStories];
      const beforeCustomers = [...this.s.unlockedCustomers];
      common_store.checkUnlocks();
      common_store.checkStories();
      common_store.save();
      const newStory = this.s.unlockedStories.find((id) => !beforeStories.includes(id));
      const newCustomers = this.s.unlockedCustomers.filter((id) => !beforeCustomers.includes(id));
      const profit = this.night.revenue - this.night.cost - this.night.fines;
      this.s.nights++;
      this.s.totalServed += this.night.served;
      this.s.totalRevenue += this.night.revenue;
      this.s.totalProfit += profit;
      this.s.badReviews += this.night.bad;
      this.s.day++;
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
        newStory: newStory || null,
        newCustomers: newCustomers || []
      };
      common_store.save();
      common_vendor.index.redirectTo({ url: "/pages/settle/settle" });
    },
    // ---------- 杂项 ----------
    sideOf(sg) {
      return sg.side === 0 ? "a" : "b";
    },
    topOf(sg) {
      return sg.side === 0 ? sg.a : sg.b;
    },
    bottomOf(sg) {
      return sg.side === 0 ? sg.b : sg.a;
    },
    colorOf(sg, key) {
      const d = sg[key];
      const stops = [
        [0, [233, 163, 163]],
        [30, [232, 165, 139]],
        [60, [232, 148, 74]],
        [90, [201, 111, 58]],
        [105, [122, 68, 35]],
        [130, [61, 36, 21]]
      ];
      let lo = stops[0], hi = stops[stops.length - 1];
      for (let i = 0; i < stops.length - 1; i++) {
        if (d >= stops[i][0] && d <= stops[i + 1][0]) {
          lo = stops[i];
          hi = stops[i + 1];
          break;
        }
      }
      const t = hi[0] === lo[0] ? 0 : (d - lo[0]) / (hi[0] - lo[0]);
      const c = lo[1].map((v, i) => Math.round(v + (hi[1][i] - v) * Math.max(0, Math.min(1, t))));
      return `rgb(${c[0]},${c[1]},${c[2]})`;
    },
    underColor(d) {
      if (d > 100)
        return "#ff3b1f";
      if (d > 60)
        return "#ffc93c";
      return "#7fe0a0";
    },
    toppingColor(id) {
      const t = common_store.SEASONINGS.find((x) => x.id === id);
      return t ? t.color : "#fff";
    },
    patienceColor(c) {
      const p = c.patience / c.maxPatience;
      if (p > 0.6)
        return "#7fe0a0";
      if (p > 0.3)
        return "#ffc93c";
      return "#ff5a3c";
    },
    onHeatChange(e) {
      this.heat = e.detail.value;
    },
    spawnBubble() {
      const cooking = this.heat > 0 && this.slots.some((x) => x);
      if (!cooking)
        return;
      const b = { id: this.uid++, x: 8 + Math.random() * 84, y: 12 + Math.random() * 60 };
      this.bubbles.push(b);
      setTimeout(() => {
        this.bubbles = this.bubbles.filter((x) => x.id !== b.id);
      }, 900);
    },
    emitNotice(text, type) {
      const n = { id: this.uid++, text, type: type || "good" };
      this.notices.push(n);
      if (this.notices.length > 3)
        this.notices.shift();
      setTimeout(() => {
        this.notices = this.notices.filter((x) => x.id !== n.id);
      }, 1600);
    },
    fmt(n) {
      return (Math.round(n * 10) / 10).toString();
    }
  }
};
function _sfc_render(_ctx, _cache, $props, $setup, $data, $options) {
  return common_vendor.e({
    a: common_vendor.t($data.s.day),
    b: common_vendor.t($data.weather),
    c: $options.progress * 100 + "%",
    d: common_vendor.t($options.clock),
    e: common_vendor.t($options.fmt($data.s.money)),
    f: common_vendor.t($options.fmt($data.night.revenue)),
    g: $data.customers.length === 0
  }, $data.customers.length === 0 ? {} : {}, {
    h: common_vendor.f($data.customers, (c, k0, i0) => {
      return {
        a: c.def.hair,
        b: c.patience / c.maxPatience < 0.3 ? 1 : "",
        c: c.def.face,
        d: common_vendor.t(c.def.name),
        e: common_vendor.t(c.orderLeft),
        f: Math.max(0, c.patience / c.maxPatience * 100) + "%",
        g: $options.patienceColor(c),
        h: c.uid,
        i: c.leaving ? 1 : "",
        j: common_vendor.o(($event) => $options.serve(c), c.uid)
      };
    }),
    i: common_vendor.f($data.notices, (n, k0, i0) => {
      return {
        a: common_vendor.t(n.text),
        b: n.id,
        c: common_vendor.n(n.type)
      };
    }),
    j: $data.event
  }, $data.event ? common_vendor.e({
    k: common_vendor.t($data.event.type === "cop" ? "警笛声——城管来了！" : "探店网红架起了补光灯！"),
    l: $data.event.type === "cop"
  }, $data.event.type === "cop" ? {
    m: common_vendor.t($data.event.remain.toFixed(1))
  } : {}, {
    n: $data.event.type === "cop" && !$data.event.pressed
  }, $data.event.type === "cop" && !$data.event.pressed ? {
    o: common_vendor.o((...args) => $options.runAway && $options.runAway(...args), "17")
  } : {}, {
    p: $data.event.type === "cop" && $data.event.pressed
  }, $data.event.type === "cop" && $data.event.pressed ? {} : {}, {
    q: common_vendor.n($data.event.type)
  }) : {}, {
    r: common_vendor.f($data.slots, (sg, i, i0) => {
      return common_vendor.e({
        a: !sg
      }, !sg ? {
        b: common_vendor.o(($event) => $options.placeSausage(i), sg ? sg.id : "e" + i)
      } : common_vendor.e({
        c: common_vendor.f(sg.cuts, (k, k1, i1) => {
          return {
            a: "c" + k,
            b: common_vendor.n("cut-" + k)
          };
        }),
        d: common_vendor.f(sg.toppings, (t, ti, i1) => {
          return {
            a: "t" + ti,
            b: $options.toppingColor(t),
            c: 12 + ti * 17 + "%"
          };
        }),
        e: $options.colorOf(sg, $options.sideOf(sg)),
        f: Math.min(100, $options.bottomOf(sg)) + "%",
        g: $options.underColor($options.bottomOf(sg)),
        h: $options.bottomOf(sg) > 95 || $options.topOf(sg) > 95
      }, $options.bottomOf(sg) > 95 || $options.topOf(sg) > 95 ? {} : {}, {
        i: common_vendor.o(($event) => $options.onTouchStart($event, sg), sg ? sg.id : "e" + i),
        j: common_vendor.o(($event) => $options.onTouchEnd($event, sg), sg ? sg.id : "e" + i)
      }), {
        k: sg ? sg.id : "e" + i
      });
    }),
    s: common_vendor.n("cols-" + $options.perRow),
    t: common_vendor.f($data.bubbles, (b, k0, i0) => {
      return {
        a: b.id,
        b: b.x + "%",
        c: b.y + "%"
      };
    }),
    v: $data.event && $data.event.type === "cop" && $data.event.pressed ? 1 : "",
    w: $data.heat,
    x: common_vendor.o((...args) => $options.onHeatChange && $options.onHeatChange(...args), "11"),
    y: common_vendor.o((...args) => $options.onHeatChange && $options.onHeatChange(...args), "53"),
    z: common_vendor.t($data.heat),
    A: $data.held
  }, $data.held ? {
    B: common_vendor.f($data.held.cuts, (k, k0, i0) => {
      return {
        a: "h" + k,
        b: common_vendor.n("cut-" + k)
      };
    }),
    C: common_vendor.f($data.held.toppings, (t, ti, i0) => {
      return {
        a: "ht" + ti,
        b: $options.toppingColor(t),
        c: 12 + ti * 17 + "%"
      };
    }),
    D: $options.colorOf($data.held, $options.sideOf($data.held))
  } : {}, {
    E: common_vendor.f($data.bagParticles, (p, k0, i0) => {
      return {
        a: p.id,
        b: p.color,
        c: p.x + "%"
      };
    }),
    F: $data.held ? 1 : "",
    G: common_vendor.f($options.bottles, (b, k0, i0) => {
      return {
        a: b.color,
        b: common_vendor.t(b.id),
        c: b.id,
        d: b.locked ? 1 : "",
        e: b.active ? 1 : "",
        f: common_vendor.o(($event) => $options.addTopping(b), b.id)
      };
    }),
    H: common_vendor.o((...args) => $options.confirmClose && $options.confirmClose(...args), "21")
  });
}
const MiniProgramPage = /* @__PURE__ */ common_vendor._export_sfc(_sfc_main, [["render", _sfc_render], ["__scopeId", "data-v-84820fe1"]]);
wx.createPage(MiniProgramPage);
//# sourceMappingURL=../../../.sourcemap/mp-weixin/pages/game/game.js.map
