// 二分: 哪些头让反爬放行? (fresh query + 头子集)
const request = require("request");
const fs = require("fs");
const recs = fs.readFileSync(__dirname + "/../capture/task_flows.jsonl", "utf8").trim().split("\n");
let target = null;
for (const line of recs) { const r = JSON.parse(line); if (r.path === "/api/ad/v1/inspire/" && r.ts > "09:49") target = r; }
const allHeaders = { ...target.req_headers };
delete allHeaders.host; delete allHeaders["content-length"]; delete allHeaders.connection;
delete allHeaders["accept-encoding"];

// query 刷新 ts/_rticket(模拟脚本真实用法)
const freshQuery = target.query
  .replace(/(ts%22%3A|&ts=)\d+/g, "$1" + Math.floor(Date.now() / 1000))
  .replace(/_rticket=\d+/g, "_rticket=" + Date.now());

function test(label, headers, query) {
  return new Promise((resolve) => {
    request({ method: "GET", url: `https://ads5-normal-lf.zijieapi.com/api/ad/v1/inspire/?${query}`, headers: { "User-Agent": allHeaders["user-agent"], Accept: "application/json", ...headers }, timeout: 20000, gzip: true }, (e, r, b) => {
      if (e) { console.log(label, "ERR:", e.message.slice(0, 60)); return resolve(); }
      try {
        const ad = JSON.parse(b);
        console.log(label, "→ is_back_up:", ad.is_back_up_ad, "| msg:", (ad.message || "").slice(0, 60));
      } catch (_) { console.log(label, "non-json"); }
      resolve();
    });
  });
}

(async () => {
  const pick = (names) => { const h = {}; for (const n of names) { for (const k in allHeaders) if (k.toLowerCase() === n) h[k] = allHeaders[k]; } return h; };
  await test("A.仅 x-tt-token+x-tt-dt:", pick(["x-tt-token", "x-tt-dt"]), freshQuery);
  await test("B.token+dt+ladon+argus+gorgon:", pick(["x-tt-token", "x-tt-dt", "x-ladon", "x-argus", "x-gorgon"]), freshQuery);
  await test("C.全部头+刷新ts:", allHeaders, freshQuery);
  await test("D.仅cookie(基线):", {}, freshQuery);
})();
