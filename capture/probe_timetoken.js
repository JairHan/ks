// 探测 general_get_time_token 完整响应, 找 v1.eyJ 时间令牌
const request = require("request");
const crypto = require("crypto");
const fs = require("fs");
const cfg = fs.readFileSync(__dirname + "/dyck1.txt", "utf8").trim();
const p = cfg.split("#");
const cookie = p.length >= 3 ? p[1] : p[0];
const query = p.length >= 3 ? p[2] : p[1];
const UA = "com.ss.android.ugc.aweme.lite/410501 (Linux; U; Android 12; zh_CN; AOSP on Intel Platform; Build/W528JS; Cronet/TTNetVersion:3becedfe 2026-11-17 QuicVersion:d4c21923 2026-11-02)";
const md5hex = (s) => crypto.createHash("md5").update(s).digest("hex").toUpperCase();
const q = query
  .replace(/(^|&)ts=\d+/, `$1ts=${Math.floor(Date.now() / 1000)}`)
  .replace(/(^|&)_rticket=\d+/, `$1_rticket=${Date.now()}`);
const body = JSON.stringify({
  act_common: {
    sdk_version: "8.89.0-rc.27", api_version: "8.89.0-rc.27",
    static_settings_version: 60, dynamic_settings_version: 60, polling_settings_version: 0,
  },
  key_list: ["reward_time_token"],
});
request({
  method: "POST",
  url: "https://polaris5-normal-gl2.zijieapi.com/luckycat/crossover/v1.0/general_get_time_token/?" + q,
  headers: { Cookie: cookie, "User-Agent": UA, "Content-Type": "application/json; charset=UTF-8", "x-ss-stub": md5hex(body) },
  body, timeout: 15000, gzip: true,
}, (e, r, b) => {
  if (e) return console.log("err", e.message);
  const idx = b.indexOf("v1.eyJ");
  console.log("len:", b.length, "v1.eyJ at:", idx);
  if (idx >= 0) console.log("token:", b.slice(idx, idx + 60) + "...");
  else console.log(b.slice(0, 600));
});
