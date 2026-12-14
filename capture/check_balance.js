const request = require("request");
const fs = require("fs");
const cfg = fs.readFileSync(__dirname + "/dyck1.txt", "utf8").trim();
const p = cfg.split("#");
const cookie = p.length >= 3 ? p[1] : p[0];
const query = p.length >= 3 ? p[2] : p[1];
const UA = "com.ss.android.ugc.aweme.lite/410501 (Linux; U; Android 12; zh_CN; AOSP on Intel Platform; Build/W528JS; Cronet/TTNetVersion:3becedfe 2026-11-17 QuicVersion:d4c21923 2026-11-02)";
const q = query
  .replace(/(^|&)ts=\d+/, `$1ts=${Math.floor(Date.now() / 1000)}`)
  .replace(/(^|&)_rticket=\d+/, `$1_rticket=${Date.now()}`);
request({ method: "GET", url: "https://api26-normal-lf.amemv.com/luckycat/aweme/v1/task/page?" + q, headers: { Cookie: cookie, "User-Agent": UA }, timeout: 15000, gzip: true, json: true }, (e, r, b) => {
  if (b && b.err_no === 0) {
    console.log("当前金币:", b.data.income_data.amount1, "| 现金:", b.data.income_data.amount2);
  } else console.log("查询失败", JSON.stringify(b).slice(0, 120));
});
