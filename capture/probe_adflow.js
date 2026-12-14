// 完整激励视频 HTTP 流程: inspire → 等待 → 打点 → marketing/done
const request = require("request");
const crypto = require("crypto");
const fs = require("fs");
const cfg = fs.readFileSync(__dirname + "/dyck1.txt", "utf8").trim();
const p = cfg.split("#");
const cookie = p.length >= 3 ? p[1] : p[0];
const query = p.length >= 3 ? p[2] : p[1];
const UA = "com.ss.android.ugc.aweme.lite/410501 (Linux; U; Android 12; zh_CN; AOSP on Intel Platform; Build/W528JS; Cronet/TTNetVersion:3becedfe 2026-11-17 QuicVersion:d4c21923 2026-11-02)";
const md5hex = (s) => crypto.createHash("md5").update(s).digest("hex").toUpperCase();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const buildQuery = () => query
  .replace(/(^|&)ts=\d+/, `$1ts=${Math.floor(Date.now() / 1000)}`)
  .replace(/(^|&)_rticket=\d+/, `$1_rticket=${Date.now()}`);

function get(url) {
  return new Promise((resolve) => request({ method: "GET", url, headers: { Cookie: cookie, "User-Agent": UA }, timeout: 20000, gzip: true },
    (e, r, b) => { try { resolve(JSON.parse(b)); } catch (_) { resolve(null); } }));
}
function post(url, bodyObj) {
  const body = JSON.stringify(bodyObj);
  return new Promise((resolve) => request({ method: "POST", url, headers: { Cookie: cookie, "User-Agent": UA, "Content-Type": "application/json; charset=UTF-8", "x-ss-stub": md5hex(body) }, body, timeout: 20000, gzip: true },
    (e, r, b) => resolve(b || null)));
}

(async () => {
  // 余额 before
  const page1 = await get(`https://api26-normal-lf.amemv.com/luckycat/aweme/v1/task/page?${buildQuery()}`);
  console.log("gold before:", page1?.data?.income_data?.amount1);

  // 1) 拉广告
  const inspireQ = fs.readFileSync(__dirname + "/inspire_query.txt", "utf8").trim()
    .replace(/(ts%22%3A|&ts=)\d+/g, "$1" + Math.floor(Date.now() / 1000))
    .replace(/_rticket=\d+/g, "_rticket=" + Date.now());
  const ad = await get(`https://ads5-normal-lf.zijieapi.com/api/ad/v1/inspire/?${inspireQ}`);
  if (!ad || ad.code !== 0 || !ad.post_done_extra) { console.log("inspire failed:", ad && (ad.message || ad.code)); return; }
  console.log("ad got: one_stage_amount =", ad.one_stage_amount, "| message:", (ad.message || "").slice(0, 80));
  const pde = typeof ad.post_done_extra === "string" ? JSON.parse(ad.post_done_extra) : ad.post_done_extra;
  const creativeIds = Object.keys(pde.coin_info || {});
  const amount = Object.values(pde.coin_info || {})[0] || ad.one_stage_amount;
  const item = ad.ad_item && ad.ad_item[0];
  const rit = item?.rit || 28038;

  // 2) 模拟观看: 打 play track + 等 30s (time_token nbf = iat+27s)
  const tracks = [...(item?.play_track_url_list || []).slice(0, 3), ...(item?.effective_play_track_url_list || []).slice(0, 2)];
  console.log("pinging", tracks.length, "track urls");
  for (const t of tracks) { try { await new Promise((res) => request({ method: "GET", url: t, headers: { "User-Agent": UA }, timeout: 8000 }, () => res())); } catch (_) {} }
  await sleep(31000);

  // 3) 提交完成
  const doneBody = {
    post_done_extra: JSON.stringify(pde),
    one_more_round: 0,
    rit,
    amount,
    creator_id: 12315,
  };
  const doneResp = await post(`https://ads5-normal-lf.zijieapi.com/api/incentive/marketing/done?${buildQuery()}`, doneBody);
  console.log("marketing/done:", (doneResp || "").slice(0, 300));

  await sleep(3000);
  const page2 = await get(`https://api26-normal-lf.amemv.com/luckycat/aweme/v1/task/page?${buildQuery()}`);
  console.log("gold after:", page2?.data?.income_data?.amount1);
})();
