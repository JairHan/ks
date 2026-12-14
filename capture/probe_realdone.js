// 完整链路: 精确重放 inspire(真实广告) → 纯HTTP提交 done
const request = require("request");
const crypto = require("crypto");
const fs = require("fs");
const cfg = fs.readFileSync(__dirname + "/dyck1.txt", "utf8").trim();
const p = cfg.split("#");
const cookie = p.length >= 3 ? p[1] : p[0];
const UA = "com.ss.android.ugc.aweme.lite/410501 (Linux; U; Android 12; zh_CN; AOSP on Intel Platform; Build/W528JS; Cronet/TTNetVersion:3becedfe 2026-11-17 QuicVersion:d4c21923 2026-11-02)";
const md5hex = (s) => crypto.createHash("md5").update(s).digest("hex").toUpperCase();
const recs = fs.readFileSync(__dirname + "/../capture/task_flows.jsonl", "utf8").trim().split("\n");
let target = null;
for (const line of recs) { const r = JSON.parse(line); if (r.path === "/api/ad/v1/inspire/" && r.ts > "09:49") target = r; }
const devHeaders = { ...target.req_headers };
delete devHeaders.host; delete devHeaders["content-length"]; delete devHeaders.connection;
delete devHeaders["accept-encoding"];

// 1) 精确重放拿真实广告
request({ method: "GET", url: `https://ads5-normal-lf.zijieapi.com${target.path}?${target.query}`, headers: { ...devHeaders, "accept-encoding": "gzip, deflate" }, timeout: 20000, gzip: true }, (e, r, b) => {
  if (e) return console.log("inspire ERR:", e.message);
  const ad = JSON.parse(b);
  console.log("inspire: is_back_up:", ad.is_back_up_ad, "| amount:", ad.one_stage_amount);
  if (!ad.post_done_extra) return console.log("no pde");
  const pdeRaw = typeof ad.post_done_extra === "string" ? ad.post_done_extra : JSON.stringify(ad.post_done_extra);
  const pdeObj = JSON.parse(pdeRaw);
  console.log("pde.is_back_up:", pdeObj.is_back_up, "| req_id:", pdeObj.req_id);
  // 2) 等 nbf(+27s) 后纯 HTTP 提交
  setTimeout(() => {
    const doneQ = fs.readFileSync(__dirname + "/ad_done_query_fresh.txt", "utf8").trim()
      .replace(/(^|&)ts=\d+/, `$1ts=${Math.floor(Date.now() / 1000)}`)
      .replace(/_rticket=\d+/g, `_rticket=${Date.now()}`);
    const body = JSON.stringify({ post_done_extra: pdeRaw, one_more_round: 0, rit: ad.ad_item?.[0]?.ad_data?.rit || 28038, amount: ad.one_stage_amount || 0, creator_id: 12315 });
    request({ method: "POST", url: "https://ads5-normal-lf.zijieapi.com/api/incentive/marketing/done?" + doneQ, headers: { Cookie: cookie, "User-Agent": UA, "Content-Type": "application/json; charset=UTF-8", "x-ss-stub": md5hex(body), "sdk-version": "2" }, body, timeout: 20000, gzip: true }, (e2, r2, b2) => {
      console.log("done:", (b2 || "").slice(0, 220));
    });
  }, 31000);
});
