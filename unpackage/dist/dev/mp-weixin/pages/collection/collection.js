"use strict";
const common_vendor = require("../../common/vendor.js");
const common_store = require("../../common/store.js");
const _sfc_main = {
  data() {
    return {
      s: common_store.state,
      tab: "customer"
    };
  },
  computed: {
    customers() {
      return common_store.CUSTOMERS.map((c) => ({
        ...c,
        unlocked: this.s.unlockedCustomers.includes(c.id)
      }));
    },
    stories() {
      return common_store.STORIES.map((st) => ({
        ...st,
        unlocked: this.s.unlockedStories.includes(st.id)
      }));
    },
    recipes() {
      return common_store.RECIPES.map((r) => ({
        ...r,
        needText: r.need.length ? r.need.join(" + ") : "什么料都不加",
        unlocked: this.s.unlockedRecipes.includes(r.id)
      }));
    }
  },
  methods: {
    back() {
      common_vendor.index.navigateBack({ fail: () => common_vendor.index.redirectTo({ url: "/pages/index/index" }) });
    }
  }
};
function _sfc_render(_ctx, _cache, $props, $setup, $data, $options) {
  return common_vendor.e({
    a: $data.tab === "customer" ? 1 : "",
    b: common_vendor.o(($event) => $data.tab = "customer", "74"),
    c: $data.tab === "story" ? 1 : "",
    d: common_vendor.o(($event) => $data.tab = "story", "3d"),
    e: $data.tab === "recipe" ? 1 : "",
    f: common_vendor.o(($event) => $data.tab = "recipe", "5e"),
    g: $data.tab === "customer"
  }, $data.tab === "customer" ? {
    h: common_vendor.f($options.customers, (c, k0, i0) => {
      return common_vendor.e({
        a: c.unlocked
      }, c.unlocked ? {
        b: c.hair,
        c: c.face
      } : {}, {
        d: common_vendor.t(c.unlocked ? c.name : "？？？"),
        e: common_vendor.t(c.unlocked ? `一次点 ${c.qty[0]}~${c.qty[1]} 根 · 耐心${c.patience}s` : c.hint),
        f: c.unlocked
      }, c.unlocked ? {
        g: common_vendor.t(c.tip)
      } : {}, {
        h: c.id,
        i: !c.unlocked ? 1 : ""
      });
    })
  } : {}, {
    i: $data.tab === "story"
  }, $data.tab === "story" ? {
    j: common_vendor.f($options.stories, (st, k0, i0) => {
      return common_vendor.e({
        a: st.unlocked
      }, st.unlocked ? {
        b: common_vendor.t(st.title),
        c: common_vendor.t(st.text)
      } : {
        d: common_vendor.t(st.day),
        e: common_vendor.t($data.s.day)
      }, {
        f: st.id,
        g: !st.unlocked ? 1 : ""
      });
    })
  } : {}, {
    k: $data.tab === "recipe"
  }, $data.tab === "recipe" ? {
    l: common_vendor.f($options.recipes, (r, k0, i0) => {
      return common_vendor.e({
        a: common_vendor.t(r.unlocked ? "配方" : "？？"),
        b: common_vendor.t(r.unlocked ? r.name : "未知配方"),
        c: common_vendor.t(r.unlocked ? r.needText : r.hint),
        d: r.unlocked
      }, r.unlocked ? {
        e: common_vendor.t(r.tip)
      } : {}, {
        f: r.id,
        g: !r.unlocked ? 1 : ""
      });
    })
  } : {}, {
    m: common_vendor.o((...args) => $options.back && $options.back(...args), "ce")
  });
}
const MiniProgramPage = /* @__PURE__ */ common_vendor._export_sfc(_sfc_main, [["render", _sfc_render], ["__scopeId", "data-v-cd17183b"]]);
wx.createPage(MiniProgramPage);
//# sourceMappingURL=../../../.sourcemap/mp-weixin/pages/collection/collection.js.map
