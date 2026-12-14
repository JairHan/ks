// 尝试按 day_index 领取红包
const request = require("request");
const crypto = require("crypto");
const fs = require("fs");
const cfg = fs.readFileSync(__dirname + "/dyck1.txt", "utf8").trim();
const p = cfg.split("#");
const cookie = p.length >= 3 ? p[1] : p[0];
const query = p.length >= 3 ? p[2] : p[1];
const UA = "com.ss.android.ugc.aweme.lite/410501 (Linux; U; Android 12; zh_CN; AOSP on Intel Platform; Build/W528JS; Cronet/TTNetVersion:3becedfe 2026-11-17 QuicVersion:d4c21923 2026-11-02)";
const md5hex = (s) => crypto.createHash("md5").update(s).digest("hex").toUpperCase();
const buildQuery = (extra) => {
  let q = query.replace(/(^|&)ts=\d+/, `$1ts=${Math.floor(Date.now() / 1000)}`).replace(/(^|&)_rticket=\d+/, `$1_rticket=${Date.now()}`);
  if (extra) q += "&" + extra;
  return q;
};
function post(path, extra, bodyObj) {
  const body = JSON.stringify(bodyObj);
  return new Promise((resolve) => request({
    method: "POST", url: `https://api26-normal-lf.amemv.com${path}?${buildQuery(extra)}`,
    headers: { Cookie: cookie, "User-Agent": UA, "Content-Type": "application/json; charset=UTF-8", "x-ss-stub": md5hex(body) },
    body, timeout: 15000, gzip: true,
  }, (e, r, b) => { try { resolve(JSON.parse(b)); } catch (_) { resolve(null); } }));
}
(async () => {
  for (const day of [2, 3]) {
    const r = await post("/luckycat/aweme/v1/enhance_pendant/manual_reward", `req_from=new_page&task_id=100177&day_index=${day}`, { dylite_ug_incentive_task_cost_source: "task_page" });
    console.log(`day_index=${day} →`, JSON.stringify(r).slice(0, 220));
  }
})();
