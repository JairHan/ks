// 探测吃饭打卡领取接口
const request = require("request");
const crypto = require("crypto");
const fs = require("fs");
const cfg = fs.readFileSync(__dirname + "/dyck1.txt", "utf8").trim();
const p = cfg.split("#");
const cookie = p.length >= 3 ? p[1] : p[0];
const query = p.length >= 3 ? p[2] : p[1];
const UA = "com.ss.android.ugc.aweme.lite/410501 (Linux; U; Android 12; zh_CN; AOSP on Intel Platform; Build/W528JS; Cronet/TTNetVersion:3becedfe 2026-11-17 QuicVersion:d4c21923 2026-11-02)";
const md5hex = (s) => crypto.createHash("md5").update(s).digest("hex").toUpperCase();
const buildQuery = () => query.replace(/(^|&)ts=\d+/, `$1ts=${Math.floor(Date.now() / 1000)}`).replace(/(^|&)_rticket=\d+/, `$1_rticket=${Date.now()}`);
function post(path, bodyObj) {
  const body = JSON.stringify(bodyObj || {});
  return new Promise((resolve) => request({
    method: "POST", url: `https://minigame5-normal-lf.zijieapi.com${path}?${buildQuery()}`,
    headers: { Cookie: cookie, "User-Agent": UA, "Content-Type": "application/json; charset=UTF-8", "x-ss-stub": md5hex(body) },
    body, timeout: 15000, gzip: true,
  }, (e, r, b) => resolve((b || "").slice(0, 150))));
}
(async () => {
  for (const path of ["/ttgame/meal/check_in", "/ttgame/meal/check", "/ttgame/meal/receive", "/ttgame/meal/reward", "/ttgame/meal/eat"]) {
    const r = await post(path, { schema_v2_tag: true });
    console.log(path, "→", r);
  }
})();
