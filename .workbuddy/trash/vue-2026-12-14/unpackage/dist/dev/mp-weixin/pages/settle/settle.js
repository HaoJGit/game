"use strict";
const common_vendor = require("../../common/vendor.js");
const common_store = require("../../common/store.js");
const _sfc_main = {
  data() {
    return {
      s: common_store.state,
      n: common_store.state.lastNight || { day: 1, weather: "晴", served: 0, revenue: 0, cost: 0, fines: 0, perfect: 0, bad: 0, profit: 0, newCustomers: [] }
    };
  },
  computed: {
    story() {
      if (!this.n.newStory)
        return null;
      return common_store.STORIES.find((x) => x.id === this.n.newStory) || null;
    },
    stars() {
      if (this.n.served === 0)
        return 1;
      const ratio = this.n.perfect / Math.max(1, this.n.served);
      let sc = 3;
      if (ratio > 0.5)
        sc = 5;
      else if (ratio > 0.25)
        sc = 4;
      if (this.n.bad > 2)
        sc = Math.max(1, sc - 2);
      else if (this.n.bad > 0)
        sc = Math.max(1, sc - 1);
      return sc;
    },
    ratingText() {
      return [
        "肠都凉了，明天加油",
        "客人皱着眉走了",
        "街坊凑合买单",
        "火候到位，老客点头",
        "脆皮咔嚓，排队了！",
        "整条街都在传你的肠"
      ][this.stars - 1];
    }
  },
  methods: {
    fmt(n) {
      return (Math.round(n * 10) / 10).toString();
    },
    nameOf(id) {
      const c = common_store.CUSTOMERS.find((x) => x.id === id);
      return c ? c.name : id;
    },
    nextNight() {
      common_vendor.index.redirectTo({ url: "/pages/game/game" });
    },
    go(url) {
      common_vendor.index.navigateTo({ url });
    },
    backMenu() {
      common_vendor.index.navigateBack({ fail: () => common_vendor.index.redirectTo({ url: "/pages/index/index" }) });
    }
  }
};
function _sfc_render(_ctx, _cache, $props, $setup, $data, $options) {
  return common_vendor.e({
    a: common_vendor.t($data.n.day),
    b: common_vendor.t($data.n.weather),
    c: common_vendor.t($data.n.partial ? " · 提前收摊" : ""),
    d: common_vendor.t($data.n.served),
    e: common_vendor.t($data.n.perfect),
    f: common_vendor.t($options.fmt($data.n.revenue)),
    g: common_vendor.t($options.fmt($data.n.cost)),
    h: common_vendor.t($options.fmt($data.n.fines)),
    i: $data.n.bad > 0
  }, $data.n.bad > 0 ? {
    j: common_vendor.t($data.n.bad)
  } : {}, {
    k: common_vendor.t($data.n.profit >= 0 ? "+" : ""),
    l: common_vendor.t($options.fmt($data.n.profit)),
    m: common_vendor.f(5, (i, k0, i0) => {
      return {
        a: i,
        b: i <= $options.stars ? 1 : ""
      };
    }),
    n: common_vendor.t($options.ratingText),
    o: common_vendor.t($options.fmt($data.s.money)),
    p: common_vendor.t($data.s.day),
    q: $options.story
  }, $options.story ? {
    r: common_vendor.t($options.story.title),
    s: common_vendor.t($options.story.text)
  } : {}, {
    t: $data.n.newCustomers && $data.n.newCustomers.length
  }, $data.n.newCustomers && $data.n.newCustomers.length ? {
    v: common_vendor.f($data.n.newCustomers, (cid, k0, i0) => {
      return {
        a: common_vendor.t($options.nameOf(cid)),
        b: cid
      };
    })
  } : {}, {
    w: common_vendor.o((...args) => $options.nextNight && $options.nextNight(...args), "d8"),
    x: common_vendor.o(($event) => $options.go("/pages/shop/shop"), "cf"),
    y: common_vendor.o(($event) => $options.go("/pages/collection/collection"), "ae"),
    z: common_vendor.o((...args) => $options.backMenu && $options.backMenu(...args), "0d")
  });
}
const MiniProgramPage = /* @__PURE__ */ common_vendor._export_sfc(_sfc_main, [["render", _sfc_render], ["__scopeId", "data-v-5f53db61"]]);
wx.createPage(MiniProgramPage);
//# sourceMappingURL=../../../.sourcemap/mp-weixin/pages/settle/settle.js.map
