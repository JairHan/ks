// 探针: 拉取抖音极速版 赚钱页任务列表, 看看有什么任务可做
const request = require("request");
const crypto = require("crypto");
const nowSec = () => Math.floor(Date.now() / 1000);
const nowMs = () => Date.now();

const HOST = process.env.DY_HOST || "api26-normal-lf.amemv.com";
const UA = process.env.DY_UA || "com.ss.android.ugc.aweme.lite/410501 (Linux; U; Android 12; zh_CN; AOSP on Intel Platform; Build/W528JS; Cronet/TTNetVersion:3becedfe 2026-11-17 QuicVersion:d4c21923 2026-11-02)";
const cfg = (process.env.DYCK1 || "").trim();
const parts = cfg.split("#").filter(p => p !== "");
let cookie, query;
if (parts.length >= 3) { cookie = parts[1]; query = parts[2]; }
else if (parts.length === 2) { cookie = parts[0]; query = parts[1]; }
else { console.log("DYCK1 未配置"); process.exit(1); }

query = query
  .replace(/(^|&)ts=\d+/, `$1ts=${nowSec()}`)
  .replace(/(^|&)_rticket=\d+/, `$1_rticket=${nowMs()}`);

request({
  method: "GET",
  url: `https://${HOST}/luckycat/aweme/v1/task/page?${query}`,
  headers: { Cookie: cookie, "User-Agent": UA, Accept: "application/json" },
  timeout: 15000, gzip: true,
}, (err, res, body) => {
  if (err) { console.log("ERR", err.message); process.exit(1); }
  try {
    const j = JSON.parse(body);
    console.log("err_no:", j.err_no, j.err_tips || "");
    console.log(JSON.stringify(j.data, null, 2));
  } catch (e) { console.log("非JSON:", body.slice(0, 500)); }
});
