// 探测激励视频广告接口完整响应
const request = require("request");
const fs = require("fs");
const cfg = fs.readFileSync(__dirname + "/dyck1.txt", "utf8").trim();
const p = cfg.split("#");
const cookie = p.length >= 3 ? p[1] : p[0];
const query = p.length >= 3 ? p[2] : p[1];
const UA = "com.ss.android.ugc.aweme.lite/410501 (Linux; U; Android 12; zh_CN; AOSP on Intel Platform; Build/W528JS; Cronet/TTNetVersion:3becedfe 2026-11-17 QuicVersion:d4c21923 2026-11-02)";

// 抓包获得的 inspire 请求 query(6083 字符)
const inspireQuery = fs.readFileSync(__dirname + "/inspire_query.txt", "utf8").trim();
// 刷新 ts/_rticket 类参数
const q = inspireQuery
  .replace(/(ts%22%3A|&ts=)\d+/g, "$1" + Math.floor(Date.now() / 1000))
  .replace(/_rticket=\d+/g, "_rticket=" + Date.now());

request({
  method: "GET",
  url: "https://ads5-normal-lf.zijieapi.com/api/ad/v1/inspire/?" + q,
  headers: { Cookie: cookie, "User-Agent": UA, Accept: "application/json" },
  timeout: 20000, gzip: true,
}, (e, r, b) => {
  if (e) return console.log("err", e.message);
  fs.writeFileSync(__dirname + "/inspire_resp.json", b || "");
  let j = null; try { j = JSON.parse(b); } catch (_) {}
  if (!j) return console.log("non-json:", (b || "").slice(0, 200));
  console.log("top keys:", Object.keys(j));
  const item = j.ad_item && j.ad_item[0];
  if (item) {
    console.log("ad_data keys:", Object.keys(item.ad_data || {}));
    const s = JSON.stringify(item);
    const i = s.indexOf("v1.eyJ");
    console.log("v1.eyJ in ad_item at:", i, i >= 0 ? s.slice(i, i + 50) : "");
    console.log("len ad_item:", s.length);
    // 找 marketing_coin_data / coin_info
    for (const k of ["marketing_coin_data", "coin_info", "marketing_coin_info", "req_id"]) {
      const idx = s.indexOf('"' + k + '"');
      console.log(k, "at", idx, idx >= 0 ? s.slice(idx, idx + 80) : "");
    }
  }
});
