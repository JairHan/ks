// marketing/done 参数修正测试: raw post_done_extra + 广告自带字段
const request = require("request");
const crypto = require("crypto");
const fs = require("fs");
const cfg = fs.readFileSync(__dirname + "/dyck1.txt", "utf8").trim();
const p = cfg.split("#");
const cookie = p.length >= 3 ? p[1] : p[0];
const query = p.length >= 3 ? p[2] : p[1];
const UA = "com.ss.android.ugc.aweme.lite/410501 (Linux; U; Android 12; zh_CN; AOSP on Intel Platform; Build/W528JS; Cronet/TTNetVersion:3becedfe 2026-11-17 QuicVersion:d4c21923 2026-11-02)";
const md5hex = (s) => crypto.createHash("md5").update(s).digest("hex").toUpperCase();
const buildQuery = () => query
  .replace(/(^|&)ts=\d+/, `$1ts=${Math.floor(Date.now() / 1000)}`)
  .replace(/(^|&)_rticket=\d+/, `$1_rticket=${Date.now()}`);

function get(url) {
  return new Promise((resolve) => request({ method: "GET", url, headers: { Cookie: cookie, "User-Agent": UA }, timeout: 20000, gzip: true, forever: true },
    (e, r, b) => { try { resolve(JSON.parse(b)); } catch (_) { resolve(null); } }));
}
function postRaw(url, bodyStr) {
  return new Promise((resolve) => request({ method: "POST", url, headers: { Cookie: cookie, "User-Agent": UA, "Content-Type": "application/json; charset=UTF-8", "x-ss-stub": md5hex(bodyStr) }, body: bodyStr, timeout: 20000, gzip: true, forever: true },
    (e, r, b) => resolve(b || null)));
}

(async () => {
  // 1) 拉广告(拿原始响应文本)
  const inspireQ = fs.readFileSync(__dirname + "/inspire_query.txt", "utf8").trim()
    .replace(/(ts%22%3A|&ts=)\d+/g, "$1" + Math.floor(Date.now() / 1000))
    .replace(/_rticket=\d+/g, "_rticket=" + Date.now());
  const raw = await new Promise((resolve) => request({ method: "GET", url: `https://ads5-normal-lf.zijieapi.com/api/ad/v1/inspire/?${inspireQ}`, headers: { Cookie: cookie, "User-Agent": UA }, timeout: 20000, gzip: true }, (e, r, b) => resolve(b || "")));
  const ad = JSON.parse(raw);
  if (ad.code !== 0 || !ad.post_done_extra) { console.log("inspire failed"); return; }
  const item = ad.ad_item && ad.ad_item[0];
  const adData = item?.ad_data || {};
  console.log("ad: amount=", ad.one_stage_amount, "rit=", adData.rit, "creator_id=", adData.customer_id, adData.creator_id, "is_back_up=", ad.is_back_up_ad);

  await new Promise((r) => setTimeout(r, 30000));

  // 2) body: post_done_extra 用响应中的原始字符串
  const pdeRaw = typeof ad.post_done_extra === "string" ? ad.post_done_extra : JSON.stringify(ad.post_done_extra);
  const body = JSON.stringify({
    post_done_extra: pdeRaw,
    one_more_round: 0,
    rit: adData.rit || 28038,
    amount: ad.one_stage_amount || 0,
    creator_id: adData.customer_id || 0,
  });
  console.log("done body head:", body.slice(0, 120));
  const resp = await new Promise((resolve) => request({ method: "POST", url: `https://ads5-normal-lf.zijieapi.com/api/incentive/marketing/done?${buildQuery()}`, headers: { Cookie: cookie, "User-Agent": UA, "Content-Type": "application/json; charset=UTF-8", "x-ss-stub": md5hex(body) }, body, timeout: 20000, gzip: true }, (e, r, b) => resolve(b || "")));
  console.log("marketing/done:", resp.slice(0, 300));

  await new Promise((r) => setTimeout(r, 3000));
  const page2 = await get(`https://api26-normal-lf.amemv.com/luckycat/aweme/v1/task/page?${buildQuery()}`);
  console.log("gold after:", page2?.data?.income_data?.amount1);
})();
