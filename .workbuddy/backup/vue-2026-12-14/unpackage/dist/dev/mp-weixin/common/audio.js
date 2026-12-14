"use strict";
const common_vendor = require("./vendor.js");
const SRC = {
  flip: "/static/audio/flip.wav",
  cut: "/static/audio/cut.wav",
  place: "/static/audio/place.wav",
  season: "/static/audio/season.wav",
  cash: "/static/audio/cash.wav",
  fail: "/static/audio/fail.wav",
  cop: "/static/audio/cop.wav"
};
const ctxs = {};
const broken = {};
function play(name) {
  if (broken[name] || !SRC[name])
    return;
  try {
    let c = ctxs[name];
    if (!c) {
      c = common_vendor.index.createInnerAudioContext();
      c.src = SRC[name];
      c.volume = 0.7;
      c.onError = () => {
        broken[name] = true;
      };
      ctxs[name] = c;
    }
    c.stop();
    c.play();
  } catch (e) {
    broken[name] = true;
  }
}
exports.play = play;
//# sourceMappingURL=../../.sourcemap/mp-weixin/common/audio.js.map
