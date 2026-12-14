// 区分: 会话绑定 vs 签名/ts绑定
const request = require("request");
const fs = require("fs");
const recs = fs.readFileSync(__dirname + "/../capture/task_flows.jsonl", "utf8").trim().split("\n");
let target = null;
for (const line of recs) { const r = JSON.parse(line); if (r.path === "/api/ad/v1/inspire/" && r.ts > "09:49") target = r; }
const allHeaders = { ...target.req_headers };
delete allHeaders.host; delete allHeaders["content-length"]; delete allHeaders.connection;
delete allHeaders["accept-encoding"];

function test(label, query, headers) {
  return new Promise((resolve) => {
    request({ method: "GET", url: `https://ads5-normal-lf.zijieapi.com/api/ad/v1/inspire/?${query}`, headers: { "User-Agent": allHeaders["user-agent"], Accept: "application/json", ...headers }, timeout: 20000, gzip: true }, (e, r, b) => {
      if (e) { console.log(label, "ERR"); return resolve(); }
      try { const ad = JSON.parse(b); console.log(label, "→ is_back_up:", ad.is_back_up_ad, "| msg:", (ad.message || "").slice(0, 55)); } catch (_) { console.log(label, "non-json"); }
      resolve();
    });
  });
}

(async () => {
  const origQ = target.query;
  const now = Math.floor(Date.now() / 1000);
  const newSession = `session_id_111_${now}_2688726127086524`;
  // E. 原 query 原样(旧会话+旧ts) + 仅cookie
  await test("E.原query+仅cookie:", origQ, {});
  // F. 原 query 但换新会话 id + 全部头
  await test("F.原query+新会话id+全头:", origQ.replace(/ad_task_session_id=[^&]*/, "ad_task_session_id=" + newSession), allHeaders);
  // G. 刷新ts的新query + 保留旧会话id + 全部头
  await test("G.新ts+旧会话id+全头:", origQ.replace(/(^|&)ts=\d+/, `$1ts=${now}`).replace(/_rticket=\d+/g, `_rticket=${Date.now()}`), allHeaders);
})();
