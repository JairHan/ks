// 完整重放: 设备的 inspire 请求(query 原样 + 全部签名头原样)
const request = require("request");
const fs = require("fs");
const recs = fs.readFileSync(__dirname + "/../capture/task_flows.jsonl", "utf8").trim().split("\n");
let target = null;
for (const line of recs) {
  const r = JSON.parse(line);
  if (r.path === "/api/ad/v1/inspire/" && r.ts > "09:49") target = r;
}
if (!target) { console.log("no fresh inspire found"); process.exit(1); }
const headers = { ...target.req_headers };
delete headers.host; delete headers["content-length"]; delete headers.connection;
request({ method: "GET", url: `https://ads5-normal-lf.zijieapi.com${target.path}?${target.query}`, headers, timeout: 20000, gzip: true }, (e, r, b) => {
  if (e) return console.log("ERR:", e.message);
  try {
    const ad = JSON.parse(b);
    console.log("code:", ad.code, "| is_back_up_ad:", ad.is_back_up_ad, "| amount:", ad.one_stage_amount);
    console.log("message:", (ad.message || "").slice(0, 130));
  } catch (_) { console.log("non-json:", (b || "").slice(0, 150)); }
});
