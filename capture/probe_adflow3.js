// marketing/done: 加 x-tt-token / sdk-version 头再试
const request = require("request");
const crypto = require("crypto");
const fs = require("fs");
const cfg = fs.readFileSync(__dirname + "/dyck1.txt", "utf8").trim();
const p = cfg.split("#");
const cookie = p.length >= 3 ? p[1] : p[0];
const query = p.length >= 3 ? p[2] : p[1];
const UA = "com.ss.android.ugc.aweme.lite/410501 (Linux; U; Android 12; zh_CN; AOSP on Intel Platform; Build/W528JS; Cronet/TTNetVersion:3becedfe 2026-11-17 QuicVersion:d4c21923 2026-11-02)";
const md5hex = (s) => crypto.createHash("md5").update(s).digest("hex").toUpperCase();
// 从抓包头提取 x-tt-token
const hdrs = JSON.parse(fs.readFileSync(__dirname + "/marketing_done_headers.json", "utf8"));
const TT_TOKEN = hdrs["x-tt-token"] || "";
const buildQuery = () => query
  .replace(/(^|&)ts=\d+/, `$1ts=${Math.floor(Date.now() / 1000)}`)
  .replace(/(^|&)_rticket=\d+/, `$1_rticket=${Date.now()}`);

(async () => {
  const raw = await new Promise((resolve) => request({ method: "GET", url: `https://ads5-normal-lf.zijieapi.com/api/ad/v1/inspire/?${fs.readFileSync(__dirname + "/inspire_query.txt", "utf8").trim().replace(/(ts%22%3A|&ts=)\d+/g, "$1" + Math.floor(Date.now() / 1000)).replace(/_rticket=\d+/g, "_rticket=" + Date.now())}`, headers: { Cookie: cookie, "User-Agent": UA }, timeout: 20000, gzip: true }, (e, r, b) => resolve(b || "")));
  const ad = JSON.parse(raw);
  if (ad.code !== 0 || !ad.post_done_extra) { console.log("inspire failed:", ad.message); return; }
  const item = ad.ad_item?.[0] || {};
  const logExtra = (() => { try { return JSON.parse(item.ad_data?.action_extra || "{}"); } catch (_) { return {}; } })();
  const creatorId = (JSON.parse(logExtra.log_extra || "{}").creator_id) ?? 12315;
  console.log("amount:", ad.one_stage_amount, "creator_id:", creatorId);

  await new Promise((r) => setTimeout(r, 30000));
  const pdeRaw = typeof ad.post_done_extra === "string" ? ad.post_done_extra : JSON.stringify(ad.post_done_extra);
  const body = JSON.stringify({ post_done_extra: pdeRaw, one_more_round: 0, rit: item.ad_data?.rit || 28038, amount: ad.one_stage_amount || 0, creator_id: creatorId });
  const resp = await new Promise((resolve) => request({
    method: "POST",
    url: `https://ads5-normal-lf.zijieapi.com/api/incentive/marketing/done?${buildQuery()}`,
    headers: {
      Cookie: cookie, "User-Agent": UA,
      "Content-Type": "application/json; charset=UTF-8",
      "x-ss-stub": md5hex(body),
      "sdk-version": "2", "x-ss-dp": "2329",
      ...(TT_TOKEN ? { "x-tt-token": TT_TOKEN } : {}),
    },
    body, timeout: 20000, gzip: true,
  }, (e, r, b) => resolve(b || "")));
  console.log("marketing/done:", resp.slice(0, 300));
  await new Promise((r) => setTimeout(r, 3000));
  const page2 = await new Promise((resolve) => request({ method: "GET", url: `https://api26-normal-lf.amemv.com/luckycat/aweme/v1/task/page?${buildQuery()}`, headers: { Cookie: cookie, "User-Agent": UA }, timeout: 20000, gzip: true }, (e, r, b) => { try { resolve(JSON.parse(b)); } catch (_) { resolve(null); } }));
  console.log("gold after:", page2?.data?.income_data?.amount1);
})();
