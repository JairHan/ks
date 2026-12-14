// 二分定位: 新鲜pde + 逐字段替换为抓包值
const request = require("request");
const crypto = require("crypto");
const fs = require("fs");
const cfg = fs.readFileSync(__dirname + "/dyck1.txt", "utf8").trim();
const p = cfg.split("#");
const cookie = p.length >= 3 ? p[1] : p[0];
const UA = "com.ss.android.ugc.aweme.lite/410501 (Linux; U; Android 12; zh_CN; AOSP on Intel Platform; Build/W528JS; Cronet/TTNetVersion:3becedfe 2026-11-17 QuicVersion:d4c21923 2026-11-02)";
const md5hex = (s) => crypto.createHash("md5").update(s).digest("hex").toUpperCase();
const doneQ = fs.readFileSync(__dirname + "/ad_done_query.txt", "utf8").trim()
  .replace(/(^|&)ts=\d+/, `$1ts=${Math.floor(Date.now() / 1000)}`)
  .replace(/_rticket=\d+/g, `_rticket=${Date.now()}`);
const capBody = JSON.parse(fs.readFileSync(__dirname + "/marketing_done_body.json", "utf8"));
const capPde = JSON.parse(capBody.post_done_extra);

function submit(label, pde, amount) {
  const body = JSON.stringify({ post_done_extra: JSON.stringify(pde), one_more_round: 0, rit: 28038, amount, creator_id: 12315 });
  return new Promise((resolve) => request({
    method: "POST", url: "https://ads5-normal-lf.zijieapi.com/api/incentive/marketing/done?" + doneQ,
    headers: { Cookie: cookie, "User-Agent": UA, "Content-Type": "application/json; charset=UTF-8", "x-ss-stub": md5hex(body), "sdk-version": "2" },
    body, timeout: 20000, gzip: true,
  }, (e, r, b) => { console.log(label, "→", (b || "").slice(0, 130)); resolve(); }));
}

request({ method: "GET", url: "https://ads5-normal-lf.zijieapi.com/api/ad/v1/inspire/?" + fs.readFileSync(__dirname + "/ad_inspire_query.txt", "utf8").trim().replace(/(ts%22%3A|&ts=)\d+/g, "$1" + Math.floor(Date.now() / 1000)).replace(/_rticket=\d+/g, "_rticket=" + Date.now()), headers: { Cookie: cookie, "User-Agent": UA }, timeout: 20000, gzip: true }, async (e, r, b) => {
  const ad = JSON.parse(b);
  const fresh = typeof ad.post_done_extra === "string" ? JSON.parse(ad.post_done_extra) : ad.post_done_extra;
  const amount = ad.one_stage_amount || 0;
  await new Promise((res) => setTimeout(res, 30000));
  // 1) 新鲜pde但 marketing_coin_data 用抓包的
  await submit("1.新pde+旧blob:", { ...fresh, marketing_coin_data: capPde.marketing_coin_data }, amount);
  // 2) 新鲜pde但 time_token 用抓包的
  await submit("2.新pde+旧token:", { ...fresh, time_token: capPde.time_token }, amount);
  // 3) 新鲜pde但 req_id 用抓包的
  await submit("3.新pde+旧reqid:", { ...fresh, req_id: capPde.req_id }, amount);
});
