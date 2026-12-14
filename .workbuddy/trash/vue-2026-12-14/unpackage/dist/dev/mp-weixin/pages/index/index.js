"use strict";
const common_vendor = require("../../common/vendor.js");
const common_store = require("../../common/store.js");
const _sfc_main = {
  data() {
    return {
      s: common_store.state,
      showProgress: false
    };
  },
  computed: {
    price() {
      return common_store.sausagePrice();
    },
    achievements() {
      return common_store.ACHIEVEMENTS.map((a) => ({ ...a, done: a.check(this.s) }));
    }
  },
  onShow() {
    common_store.loadSave();
    common_store.checkUnlocks();
    common_store.checkStories();
    common_store.save();
  },
  methods: {
    go(url) {
      common_vendor.index.navigateTo({ url });
    },
    startNight() {
      common_vendor.index.navigateTo({ url: "/pages/game/game" });
    },
    resetGame() {
      common_vendor.index.showModal({
        title: "重置存档",
        content: "确定清空所有进度，重新开始摆摊吗？",
        confirmColor: "#d92b1f",
        success: (r) => {
          if (r.confirm) {
            common_store.resetSave();
            common_store.checkUnlocks();
            this.s = common_store.state;
            common_vendor.index.showToast({ title: "已重新开始", icon: "none" });
          }
        }
      });
    }
  }
};
function _sfc_render(_ctx, _cache, $props, $setup, $data, $options) {
  return common_vendor.e({
    a: common_vendor.t($options.price),
    b: common_vendor.t($data.s.day),
    c: common_vendor.t($data.s.money),
    d: common_vendor.t($data.s.totalServed),
    e: $data.s.day === 1 && $data.s.nights === 0
  }, $data.s.day === 1 && $data.s.nights === 0 ? {} : {}, {
    f: common_vendor.o((...args) => $options.startNight && $options.startNight(...args), "ab"),
    g: common_vendor.o(($event) => $options.go("/pages/shop/shop"), "9a"),
    h: common_vendor.o(($event) => $options.go("/pages/collection/collection"), "e0"),
    i: common_vendor.o(($event) => $data.showProgress = !$data.showProgress, "bd"),
    j: $data.showProgress
  }, $data.showProgress ? {
    k: common_vendor.f($options.achievements, (a, k0, i0) => {
      return {
        a: common_vendor.t(a.name),
        b: common_vendor.t(a.desc),
        c: common_vendor.t(a.done ? "已达成" : "未达成"),
        d: a.id,
        e: a.done ? 1 : ""
      };
    })
  } : {}, {
    l: common_vendor.o((...args) => $options.resetGame && $options.resetGame(...args), "25")
  });
}
const MiniProgramPage = /* @__PURE__ */ common_vendor._export_sfc(_sfc_main, [["render", _sfc_render], ["__scopeId", "data-v-1cf27b2a"]]);
wx.createPage(MiniProgramPage);
//# sourceMappingURL=../../../.sourcemap/mp-weixin/pages/index/index.js.map
