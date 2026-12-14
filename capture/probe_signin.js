// 探测 webcast 域的签到接口
const request = require("request");
const fs = require("fs");
const cfg = fs.readFileSync(__dirname + "/dyck1.txt", "utf8").trim();
const parts = cfg.split("#");
const cookie = parts.length >= 3 ? parts[1] : parts[0];
const query = parts.length >= 3 ? parts[2] : parts[1];
const UA = "com.ss.android.ugc.aweme.lite/410501 (Linux; U; Android 12; zh_CN; AOSP on Intel Platform; Build/W528JS; Cronet/TTNetVersion:3becedfe 2026-11-17 QuicVersion:d4c21923 2026-11-02)";
const q = query
  .replace(/(^|&)ts=\d+/, `$1ts=${Math.floor(Date.now() / 1000)}`)
  .replace(/(^|&)_rticket=\d+/, `$1_rticket=${Date.now()}`);
request({
  method: "GET",
  url: "https://webcast26-normal-c-lf.amemv.com/caijing/wallet_point/coin/sign_in?" + q,
  headers: { Cookie: cookie, "User-Agent": UA },
  timeout: 15000, gzip: true,
}, (e, r, b) => {
  console.log("err:", e && e.message);
  console.log((b || "").slice(0, 400));
});
