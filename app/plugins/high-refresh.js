// Ask Android for the phone's highest refresh rate (90 / 120 / 144 Hz) at the current resolution,
// so scrolling and the sliding screens are as smooth as the phone allows. Same idea as JCM HQ's MainActivity.
const { withMainActivity } = require("@expo/config-plugins");

const KOTLIN = `
  override fun onResume() {
    super.onResume()
    pickHighestRefreshRate()
  }

  private fun pickHighestRefreshRate() {
    try {
      @Suppress("DEPRECATION")
      val d = if (android.os.Build.VERSION.SDK_INT >= 30) display else windowManager.defaultDisplay
      if (d == null) return
      val cur = d.mode
      val best = d.supportedModes
        .filter { it.physicalWidth == cur.physicalWidth && it.physicalHeight == cur.physicalHeight }
        .maxByOrNull { it.refreshRate } ?: return
      val lp = window.attributes
      if (lp.preferredDisplayModeId != best.modeId) {
        lp.preferredDisplayModeId = best.modeId
        window.attributes = lp
      }
    } catch (e: Throwable) { }
  }
`;

module.exports = function withHighRefresh(config) {
  return withMainActivity(config, (cfg) => {
    let src = cfg.modResults.contents;
    if (cfg.modResults.language !== "kt" || src.includes("pickHighestRefreshRate")) return cfg;
    const end = src.lastIndexOf("}");
    src = src.slice(0, end) + KOTLIN + src.slice(end);
    cfg.modResults.contents = src;
    return cfg;
  });
};
