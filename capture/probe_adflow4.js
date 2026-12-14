// marketing/done: 用与抓包一致的精简 query
const request = require("request");
const crypto = require("crypto");
const fs = require("fs");
const cfg = fs.readFileSync(__dirname + "/dyck1.txt", "utf8").trim();
const p = cfg.split("#");
const cookie = p.length >= 3 ? p[1] : p[0];
const query = p.length >= 3 ? p[2] : p[1];
const UA = "com.ss.android.ugc.aweme.lite/410501 (Linux; U; Android 12; zh_CN; AOSP on Intel Platform; Build/W528JS; Cronet/TTNetVersion:3becedfe 2026-11-17 QuicVersion:d4c21923 2026-11-02)";
const md5hex = (s) => crypto.createHash("md5").update(s).digest("hex").toUpperCase();

// 抓包 marketing/done 的完整 query 直接复用(仅刷新 ts/_rticket)
const doneQueryTemplate = (() => {
  const recs = fs.readFileSync(__dirname + "/../capture/task_flows.jsonl", "utf8").trim().split("\n");
  for (const line of recs) {
    const r = JSON.parse(line);
    if (r.path.includes("marketing/done")) return r.query;
  }
  return query;
})();

function buildDoneQuery() {
  return doneQueryTemplate
    .replace(/(^|&)ts=\d+/, `$1ts=${Math.floor(Date.now() / 1000)}`)
    .replace(/(^|&)_rticket=\d+/, `$1_rticket=${Date.now()}`);
}

(async () => {
  const raw = await new Promise((resolve) => request({
    method: "GET",
    url: `https://ads5-normal-lf.zijieapi.com/api/ad/v1/inspire/?${fs.readFileSync(__dirname + "/inspire_query.txt", "utf8").trim().replace(/(ts%22%3A|&ts=)\d+/g, "$1" + Math.floor(Date.now() / 1000)).replace(/_rticket=\d+/g, "_rticket=" + Date.now())}`,
    headers: { Cookie: cookie, "User-Agent": UA }, timeout: 20000, gzip: true,
  }, (e, r, b) => resolve(b || "")));
  const ad = JSON.parse(raw);
  if (ad.code !== 0 || !ad.post_done_extra) { console.log("inspire failed:", ad.message); return; }
  console.log("amount:", ad.one_stage_amount);
  await new Promise((r) => setTimeout(r, 30000));
  const pdeRaw = typeof ad.post_done_extra === "string" ? ad.post_done_extra : JSON.stringify(ad.post_done_extra);
  const body = JSON.stringify({ post_done_extra: pdeRaw, one_more_round: 0, rit: ad.ad_item?.[0]?.ad_data?.rit || 28038, amount: ad.one_stage_amount || 0, creator_id: 12315 });
  const resp = await new Promise((resolve) => request({
    method: "POST",
    url: `https://ads5-normal-lf.zijieapi.com/api/incentive/marketing/done?${buildDoneQuery()}`,
    headers: { Cookie: cookie, "User-Agent": UA, "Content-Type": "application/json; charset=UTF-8", "x-ss-stub": md5hex(body), "sdk-version": "2", "x-ss-dp": "2329" },
    body, timeout: 20000, gzip: true,
  }, (e, r, b) => resolve(b || "")));
  console.log("marketing/done:", resp.slice(0, 300));
})();
