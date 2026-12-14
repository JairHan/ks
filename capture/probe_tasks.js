// 临时探测: 各任务接口的真实响应形状
const request = require("request");
const crypto = require("crypto");
const fs = require("fs");

const cfg = fs.readFileSync(__dirname + "/dyck1.txt", "utf8").trim();
const parts = cfg.split("#");
const cookie = parts.length >= 3 ? parts[1] : parts[0];
const query = parts.length >= 3 ? parts[2] : parts[1];
const HOST = "api26-normal-lf.amemv.com";
const UA = "com.ss.android.ugc.aweme.lite/410501 (Linux; U; Android 12; zh_CN; AOSP on Intel Platform; Build/W528JS; Cronet/TTNetVersion:3becedfe 2026-11-17 QuicVersion:d4c21923 2026-11-02)";
const md5hex = (s) => crypto.createHash("md5").update(s).digest("hex").toUpperCase();

function buildQuery(extra) {
  let q = query
    .replace(/(^|&)ts=\d+/, `$1ts=${Math.floor(Date.now() / 1000)}`)
    .replace(/(^|&)_rticket=\d+/, `$1_rticket=${Date.now()}`);
  if (extra) q += "&" + extra;
  return q;
}
function get(path, extra) {
  return new Promise((resolve) => {
    request({
      method: "GET", url: `https://${HOST}${path}?${buildQuery(extra)}`,
      headers: { Cookie: cookie, "User-Agent": UA, Accept: "application/json" },
      timeout: 15000, gzip: true,
    }, (e, r, b) => { try { resolve(JSON.parse(b)); } catch (_) { resolve(null); } });
  });
}
function post(path, extra, bodyObj, host) {
  const body = JSON.stringify(bodyObj);
  return new Promise((resolve) => {
    request({
      method: "POST", url: `https://${host || HOST}${path}?${buildQuery(extra)}`,
      headers: { Cookie: cookie, "User-Agent": UA, "Content-Type": "application/json; charset=UTF-8", "x-ss-stub": md5hex(body) },
      body, timeout: 15000, gzip: true,
    }, (e, r, b) => { try { resolve(JSON.parse(b)); } catch (_) { resolve(null); } });
  });
}

(async () => {
  // 1) 任务页 → 解析签到红包状态
  const page = await get("/luckycat/aweme/v1/task/page");
  if (page?.err_no === 0) {
    const gold = page.data.income_data?.amount1;
    console.log("gold balance:", gold);
    const t177 = (page.data.task_list || []).find((t) => t.task_id === 100177);
    if (t177) {
      let extra = {};
      try { extra = JSON.parse(t177.status_extra || "{}"); } catch (_) {}
      const mri = extra.manual_reward_info || {};
      console.log("manual_reward_info: current_day_index=%s, keys=%s", mri.current_day_index, Object.keys(mri).join(","));
      (mri.reward_list || []).forEach((r) => {
        console.log(`  day=${r.day_index} amount=${r.amount} status=${r.status} threshold=${r.threshold_amount}`);
      });
    } else console.log("task 100177 not in list");
  } else console.log("task/page failed:", page?.err_no, page?.err_tips);

  // 2) 再次领取红包(观察幂等响应)
  const mr = await post("/luckycat/aweme/v1/enhance_pendant/manual_reward", "req_from=new_page&task_id=100177", { dylite_ug_incentive_task_cost_source: "task_page" });
  console.log("\nmanual_reward again:", JSON.stringify(mr).slice(0, 300));

  // 3) 钱包签到(已签过的响应)
  const sign = await get("/caijing/wallet_point/coin/sign_in");
  console.log("\nsign_in again:", JSON.stringify(sign).slice(0, 300));

  // 4) 吃饭打卡 home
  const meal = await post("/ttgame/meal/home", "", { schema_v2_tag: true }, "minigame5-normal-lf.zijieapi.com");
  console.log("\nmeal/home:", JSON.stringify(meal)?.slice(0, 400));
})();
