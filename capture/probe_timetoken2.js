// 探测 time_token: 用 luckydog_token 作为 act_token, 链式 act_base/act_data
const request = require("request");
const crypto = require("crypto");
const fs = require("fs");
const cfg = fs.readFileSync(__dirname + "/dyck1.txt", "utf8").trim();
const p = cfg.split("#");
const cookie = p.length >= 3 ? p[1] : p[0];
const query = p.length >= 3 ? p[2] : p[1];
const UA = "com.ss.android.ugc.aweme.lite/410501 (Linux; U; Android 12; zh_CN; AOSP on Intel Platform; Build/W528JS; Cronet/TTNetVersion:3becedfe 2026-11-17 QuicVersion:d4c21923 2026-11-02)";
const md5hex = (s) => crypto.createHash("md5").update(s).digest("hex").toUpperCase();

function qp(name) {
  const m = query.match(new RegExp("(?:^|&)" + name + "=([^&]*)"));
  return m ? decodeURIComponent(m[1]) : "";
}

function buildQuery() {
  return query
    .replace(/(^|&)ts=\d+/, `$1ts=${Math.floor(Date.now() / 1000)}`)
    .replace(/(^|&)_rticket=\d+/, `$1_rticket=${Date.now()}`);
}

function callTimeToken(act) {
  const body = JSON.stringify({ act_common: act });
  return new Promise((resolve) => {
    request({
      method: "POST",
      url: "https://polaris5-normal-gl2.zijieapi.com/luckycat/crossover/v1.0/general_get_time_token/?" + buildQuery(),
      headers: { Cookie: cookie, "User-Agent": UA, "Content-Type": "application/json; charset=UTF-8", "x-ss-stub": md5hex(body) },
      body, timeout: 15000, gzip: true,
    }, (e, r, b) => {
      if (e) return resolve(null);
      try { resolve(JSON.parse(b)); } catch (_) { resolve(null); }
    });
  });
}

(async () => {
  let act = {
    sdk_version: "8.89.0-rc.27", api_version: "8.89.0-rc.27",
    static_settings_version: 60, dynamic_settings_version: 60, polling_settings_version: 0,
    act_token: qp("luckydog_token"),
  };
  for (let i = 0; i < 2; i++) {
    const r = await callTimeToken(act);
    if (!r) { console.log("call failed"); break; }
    console.log(`--- call ${i + 1}: err_no=${r.err_no} data=${JSON.stringify(r.data).slice(0, 300)}`);
    const c = r.act_common || {};
    console.log("  act_base len:", (c.act_base || "").length, "act_data len:", (c.act_data || "").length, "act_token:", (c.act_token || "").slice(0, 20));
    act = { ...act, act_base: c.act_base, act_data: c.act_data, act_token: c.act_token || act.act_token };
    if (r.data && Object.keys(r.data).length) break;
  }
})();
