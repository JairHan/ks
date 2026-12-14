// 探针: 试探各任务的完成接口
const request = require("request");
const crypto = require("crypto");
const nowSec = () => Math.floor(Date.now() / 1000);
const nowMs = () => Date.now();
const md5 = (s) => crypto.createHash("md5").update(s).digest("hex").toUpperCase();

const HOST = process.env.DY_HOST || "api26-normal-lf.amemv.com";
const UA = process.env.DY_UA || "com.ss.android.ugc.aweme.lite/410501 (Linux; U; Android 12; zh_CN; AOSP on Intel Platform; Build/W528JS; Cronet/TTNetVersion:3becedfe 2026-11-17 QuicVersion:d4c21923 2026-11-02)";
const parts = (process.env.DYCK1 || "").trim().split("#").filter(p => p !== "");
let cookie, query;
if (parts.length >= 3) { cookie = parts[1]; query = parts[2]; }
else if (parts.length === 2) { cookie = parts[0]; query = parts[1]; }
else { console.log("DYCK1 未配置"); process.exit(1); }

const bq = () => query
  .replace(/(^|&)ts=\d+/, `$1ts=${nowSec()}`)
  .replace(/(^|&)_rticket=\d+/, `$1_rticket=${nowMs()}`);

function call(name, method, path, bodyObj) {
  return new Promise((resolve) => {
    const q = bq();
    const opts = {
      method,
      url: `https://${HOST}${path}?${q}`,
      headers: { Cookie: cookie, "User-Agent": UA, Accept: "application/json" },
      timeout: 15000, gzip: true,
    };
    if (bodyObj !== undefined) {
      const body = JSON.stringify(bodyObj);
      opts.body = body;
      opts.headers["Content-Type"] = "application/json; charset=UTF-8";
      opts.headers["x-ss-stub"] = md5(body);
    }
    request(opts, (err, res, body) => {
      if (err) { console.log(`[${name}] ERR ${err.message}`); return resolve(null); }
      try {
        const j = JSON.parse(body);
        const brief = JSON.stringify(j).slice(0, 260);
        console.log(`[${name}] err_no=${j.err_no} ${j.err_tips || ""}\n  ${brief}`);
        resolve(j);
      } catch (e) {
        console.log(`[${name}] 非JSON: ${String(body).slice(0, 150)}`);
        resolve(null);
      }
    });
  });
}

(async () => {
  await call("广告详情", "GET", "/luckycat/aweme/v1/task/excitation_ad/detail");
  await call("签到", "POST", "/luckycat/aweme/v1/task/done/sign_in", {});
  await call("看广告上报", "POST", "/luckycat/aweme/v1/task/done/excitation_ad", {});
  await call("挂件信息", "GET", "/luckycat/aweme/v1/enhance_pendant/enhance_info");
})();
