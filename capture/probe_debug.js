// 调试 manual_reward 与 coin/home
const request = require("request");
const crypto = require("crypto");
const fs = require("fs");
const cfg = fs.readFileSync(__dirname + "/dyck1.txt", "utf8").trim();
const p = cfg.split("#");
const cookie = p.length >= 3 ? p[1] : p[0];
const query = p.length >= 3 ? p[2] : p[1];
const UA = "com.ss.android.ugc.aweme.lite/410501 (Linux; U; Android 12; zh_CN; AOSP on Intel Platform; Build/W528JS; Cronet/TTNetVersion:3becedfe 2026-11-17 QuicVersion:d4c21923 2026-11-02)";
const md5hex = (s) => crypto.createHash("md5").update(s).digest("hex").toUpperCase();
const bq = () => query.replace(/(^|&)ts=\d+/, `$1ts=${Math.floor(Date.now() / 1000)}`).replace(/(^|&)_rticket=\d+/, `$1_rticket=${Date.now()}`);

function post(url, bodyObj) {
  const body = JSON.stringify(bodyObj);
  return new Promise((resolve) => request({ method: "POST", url, headers: { Cookie: cookie, "User-Agent": UA, "Content-Type": "application/json; charset=UTF-8", "x-ss-stub": md5hex(body) }, body, timeout: 15000, gzip: true }, (e, r, b) => resolve((b || "").slice(0, 250))));
}
function get(url) {
  return new Promise((resolve) => request({ method: "GET", url, headers: { Cookie: cookie, "User-Agent": UA, Accept: "application/json" }, timeout: 15000, gzip: true }, (e, r, b) => resolve({ status: r && r.statusCode, body: (b || "").slice(0, 250) })));
}
(async () => {
  console.log("== manual_reward 无 day_index:");
  console.log(await post(`https://api26-normal-lf.amemv.com/luckycat/aweme/v1/enhance_pendant/manual_reward?${bq()}&req_from=new_page&task_id=100177`, { dylite_ug_incentive_task_cost_source: "task_page" }));
  console.log("== manual_reward 带 day_index=3:");
  console.log(await post(`https://api26-normal-lf.amemv.com/luckycat/aweme/v1/enhance_pendant/manual_reward?${bq()}&req_from=new_page&task_id=100177&day_index=3`, { dylite_ug_incentive_task_cost_source: "task_page" }));
  console.log("== coin/home:");
  const h = await get(`https://webcast26-normal-c-lf.amemv.com/caijing/wallet_point/coin/home?${bq()}&request_tag_from=lynx&enter_from=ug_coin_task`);
  console.log("status:", h.status, "body:", h.body);
})();
