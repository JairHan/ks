// 用模拟器刚抓的新鲜 inspire query 走 HTTP, 看是否还降级为兜底广告
const request = require("request");
const crypto = require("crypto");
const fs = require("fs");
const cfg = fs.readFileSync(__dirname + "/dyck1.txt", "utf8").trim();
const p = cfg.split("#");
const cookie = p.length >= 3 ? p[1] : p[0];
const UA = "com.ss.android.ugc.aweme.lite/410501 (Linux; U; Android 12; zh_CN; AOSP on Intel Platform; Build/W528JS; Cronet/TTNetVersion:3becedfe 2026-11-17 QuicVersion:d4c21923 2026-11-02)";
const md5hex = (s) => crypto.createHash("md5").update(s).digest("hex").toUpperCase();
const doneQ = fs.readFileSync(__dirname + "/ad_done_query_fresh.txt", "utf8").trim()
  .replace(/(^|&)ts=\d+/, `$1ts=${Math.floor(Date.now() / 1000)}`)
  .replace(/_rticket=\d+/g, `_rticket=${Date.now()}`);
const iq = fs.readFileSync(__dirname + "/ad_inspire_query_fresh.txt", "utf8").trim()
  .replace(/(ts%22%3A|&ts=)\d+/g, "$1" + Math.floor(Date.now() / 1000))
  .replace(/_rticket=\d+/g, "_rticket=" + Date.now());

request({ method: "GET", url: "https://ads5-normal-lf.zijieapi.com/api/ad/v1/inspire/?" + iq, headers: { Cookie: cookie, "User-Agent": UA }, timeout: 20000, gzip: true }, (e, r, b) => {
  if (e) return console.log("ERR:", e.message);
  const ad = JSON.parse(b);
  const pde = typeof ad.post_done_extra === "string" ? JSON.parse(ad.post_done_extra) : ad.post_done_extra;
  console.log("code:", ad.code, "| amount:", ad.one_stage_amount, "| is_back_up_ad:", ad.is_back_up_ad);
  console.log("message:", (ad.message || "").slice(0, 120));
  console.log("pde.is_back_up:", pde && pde.is_back_up, "| time_token iat:", pde && JSON.parse(Buffer.from(pde.time_token.split(".")[1], "base64").toString()).iat);
  fs.writeFileSync(__dirname + "/fresh_http_inspire_resp.json", b);
  if (ad.code === 0 && pde) {
    setTimeout(() => {
      const body = JSON.stringify({ post_done_extra: typeof ad.post_done_extra === "string" ? ad.post_done_extra : JSON.stringify(pde), one_more_round: 0, rit: ad.ad_item?.[0]?.ad_data?.rit || 28038, amount: ad.one_stage_amount || 0, creator_id: 12315 });
      request({ method: "POST", url: "https://ads5-normal-lf.zijieapi.com/api/incentive/marketing/done?" + doneQ, headers: { Cookie: cookie, "User-Agent": UA, "Content-Type": "application/json; charset=UTF-8", "x-ss-stub": md5hex(body), "sdk-version": "2" }, body, timeout: 20000, gzip: true }, (e2, r2, b2) => {
        console.log("done:", (b2 || "").slice(0, 200));
      });
    }, 31000);
  }
});
