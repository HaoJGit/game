"use strict";
const common_vendor = require("../../common/vendor.js");
const common_store = require("../../common/store.js");
const _sfc_main = {
  data() {
    return {
      s: common_store.state
    };
  },
  computed: {
    upgradeList() {
      return common_store.UPGRADES.map((u) => {
        const lv = this.s.upgrades[u.id];
        return {
          id: u.id,
          name: u.name,
          lv,
          curDesc: u.desc[lv],
          nextDesc: lv < u.desc.length - 1 ? u.desc[lv + 1] : null,
          cost: common_store.upgradeCost(u.id)
        };
      });
    },
    seasonList() {
      return common_store.SEASONINGS.map((t) => ({
        ...t,
        owned: this.s.seasonings.includes(t.id)
      }));
    }
  },
  methods: {
    fmt(n) {
      return (Math.round(n * 10) / 10).toString();
    },
    buy(u) {
      if (u.cost === null || this.s.money < u.cost) {
        common_vendor.index.showToast({ title: "钱还不够，多烤几晚", icon: "none" });
        return;
      }
      if (common_store.buyUpgrade(u.id)) {
        common_vendor.index.showToast({ title: u.name + " 升级成功！", icon: "none" });
        this.s = common_store.state;
      }
    },
    buySeason(t) {
      if (t.owned)
        return;
      if (common_store.buySeasoning(t.id)) {
        common_vendor.index.showToast({ title: "解锁调料：" + t.id, icon: "none" });
      } else {
        common_vendor.index.showToast({ title: "钱不够或已拥有", icon: "none" });
      }
    },
    back() {
      common_vendor.index.navigateBack({ fail: () => common_vendor.index.redirectTo({ url: "/pages/index/index" }) });
    }
  }
};
function _sfc_render(_ctx, _cache, $props, $setup, $data, $options) {
  return {
    a: common_vendor.t($options.fmt($data.s.money)),
    b: common_vendor.f($options.upgradeList, (u, k0, i0) => {
      return common_vendor.e({
        a: common_vendor.t(u.name),
        b: common_vendor.t(u.lv),
        c: common_vendor.t(u.curDesc),
        d: u.nextDesc
      }, u.nextDesc ? {
        e: common_vendor.t(u.nextDesc)
      } : {}, {
        f: u.cost !== null
      }, u.cost !== null ? {
        g: common_vendor.t(u.cost)
      } : {}, {
        h: common_vendor.t(u.cost === null ? "MAX" : $data.s.money < u.cost ? "钱不够" : "购买"),
        i: u.cost === null || $data.s.money < u.cost ? 1 : "",
        j: common_vendor.o(($event) => $options.buy(u), u.id),
        k: u.id
      });
    }),
    c: common_vendor.f($options.seasonList, (t, k0, i0) => {
      return {
        a: t.color,
        b: common_vendor.t(t.id),
        c: common_vendor.t(t.owned ? "已备" : t.cost + "元"),
        d: t.id,
        e: t.owned ? 1 : "",
        f: common_vendor.o(($event) => $options.buySeason(t), t.id)
      };
    }),
    d: common_vendor.o((...args) => $options.back && $options.back(...args), "d8")
  };
}
const MiniProgramPage = /* @__PURE__ */ common_vendor._export_sfc(_sfc_main, [["render", _sfc_render], ["__scopeId", "data-v-2a6aaf81"]]);
wx.createPage(MiniProgramPage);
//# sourceMappingURL=../../../.sourcemap/mp-weixin/pages/shop/shop.js.map
