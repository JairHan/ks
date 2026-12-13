// ============================================================
// 抖音极速版刷金币脚本(参照 ks改良版小飞专属翻倍版本.js 架构)
// 接口族: https://luckycat.amemv.com/luckycat/aweme/v1/...
// 账号格式: 备注#cookie#query(query 为抓包得到的 URL ? 后参数串)
// 多账号: DYCK=a1&a2 或 DYCK1、DYCK2 ...
// ============================================================
const request = require("request");
const { SocksProxyAgent } = require("socks-proxy-agent");

const HOST = (process.env.DY_HOST || "luckycat.amemv.com").trim();
const UA = process.env.DY_UA || "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) DouyinLite/28.3.0 (cp03z)";
const INVITE_CODE = (process.env.DY_INVITE_CODE || "").trim();

const ROUNDS = parseInt(process.env.DY_ROUNDS || "35", 10) || 35;
const COIN_LIMIT = parseInt(process.env.DY_COIN_LIMIT || "300000", 10) || 300000;
const SINGLE_LIMIT = parseInt(process.env.DY_SINGLE_ACCOUNT_COIN_LIMIT || "150000", 10) || 150000;
const LOW_REWARD_LIMIT = parseInt(process.env.DY_LOW_REWARD_LIMIT || "3", 10) || 3;
const TASK_INTERVAL = parseInt(process.env.DY_INTERVAL || "10", 10) || 10; // 秒
const DOUBLE_ENABLE = process.env.DY_CONTINUE_ENABLE !== "false";
const MAX_CONCURRENCY = Math.min(Math.max(parseInt(process.env.DY_MAX_CONCURRENCY || "20", 10) || 20, 1), 200);

// ---------- 账号加载 ----------
function parseAccount(s) {
  const parts = String(s || "").trim().split("#");
  if (parts.length < 2) return null;
  let remark = null, cookie, query = "";
  if (parts.length === 3) [remark, cookie, query] = parts;
  else [cookie, query] = parts;
  return { remark: remark || null, cookie: cookie.trim(), query: query.trim() };
}
function loadAccounts() {
  const accs = [];
  const seen = new Set();
  const add = (cfg) => { const a = parseAccount(cfg); if (a && !seen.has(a.cookie)) { seen.add(a.cookie); accs.push(a); } };
  (process.env.DYCK || "").split("&").forEach(add);
  for (let i = 1; i <= 100; i++) { const v = process.env["DYCK" + i]; if (v) add(v); }
  accs.forEach((a, i) => { a.index = i + 1; a.name = a.remark || ("账号" + a.index); });
  return accs;
}

// ---------- HTTP ----------
function send(opts, proxyUrl) {
  const finalOpts = { ...opts, timeout: 12000 };
  if (proxyUrl) { try { finalOpts.agent = new SocksProxyAgent(proxyUrl); } catch (e) {} }
  return new Promise(resolve => {
    request(finalOpts, (err, res, body) => {
      if (err) return resolve(null);
      try { resolve(JSON.parse(body)); } catch (e) { resolve(null); }
    });
  });
}

// ---------- 抖音账号任务 ----------
class DouyinTask {
  constructor(acc) {
    Object.assign(this, acc);
    this.accumulated = 0;
    this.lowStreak = 0;
    this.stopped = false;
    this.stopReason = "";
    this.stats = { sign: 0, read: 0, walk: 0, invite: 0, fail: 0 };
  }
  headers() {
    return {
      Host: HOST, Cookie: this.cookie, "User-Agent": UA,
      "Content-Type": "application/json", Accept: "application/json",
    };
  }
  url(path) { return `https://${HOST}${path}${this.query ? "?" + this.query : ""}`; }
  async get(path) { return send({ method: "GET", url: this.url(path), headers: this.headers() }, this.proxyUrl); }
  async post(path, body) { return send({ method: "POST", url: this.url(path), headers: this.headers(), body: JSON.stringify(body) }, this.proxyUrl); }

  // 签到详情
  async signDetail() { return this.get("/luckycat/aweme/v1/task/sign_in/detail"); }
  // 签到
  async signIn() {
    const r = await this.post("/luckycat/aweme/v1/task/done/sign_in", { in_sp_time: 0 });
    if (r?.err_no === 0) { this.stats.sign++; console.log(`📣 [${this.name}] 签到成功`); return true; }
    if (r?.err_no === 10006) { console.log(`ℹ️ [${this.name}] ${r.err_tips || "今日已签到"}`); return false; }
    console.log(`⚠️ [${this.name}] 签到失败: ${r?.err_tips || "无响应"}`); this.stats.fail++; return false;
  }
  // 看视频(奖励 core:read)
  async watchVideo() {
    const r = await this.post("/luckycat/aweme/v1/task/done/read", { in_sp_time: 0, task_key: "read" });
    if (r?.err_no === 0) {
      const amt = r.data?.score_amount || 0;
      this.accumulated += amt; this.stats.read++;
      console.log(`🎬 [${this.name}] 看视频 +${amt} → 累计 ${this.accumulated}`);
      if (amt <= 10) { if (++this.lowStreak >= LOW_REWARD_LIMIT) this.stop(`连续${LOW_REWARD_LIMIT}次低奖励`); }
      else this.lowStreak = 0;
      if (DOUBLE_ENABLE) await this.doubleReward();
      return amt;
    }
    this.stats.fail++; return 0;
  }
  // ★ 翻倍钩子:看广告翻倍弹窗接口需抓包确认,抓到后替换 path/body
  async doubleReward() {
    // TODO: 抓包 "看广告翻倍" 请求,形如:
    // const r = await this.post("/luckycat/aweme/v1/task/done/ad_double", { ... });
    // if (r?.err_no === 0) { this.accumulated += r.data.score_amount; ... }
  }
  // 走路:提交步数 + 领奖励
  async walk() {
    const steps = Math.floor(Math.random() * 2000) + 12000;
    const sub = await this.post("/luckycat/aweme/v1/task/walk/step_submit", { step: steps, submit_time: Math.floor(Date.now() / 1000), in_sp_time: 0 });
    if (sub?.err_no !== 0) return 0;
    const rw = await this.post("/luckycat/aweme/v1/task/walk/receive_step_reward", { in_sp_time: 0 });
    if (rw?.err_no === 0) {
      const amt = rw.data?.reward_amount || 0;
      this.accumulated += amt; this.stats.walk++;
      console.log(`🚶 [${this.name}] 走路奖励 +${amt}`);
      return amt;
    }
    return 0;
  }
  // 邀请码绑定
  async invite() {
    if (!INVITE_CODE) return 0;
    const r = await this.post("/luckycat/aweme/v1/task/done/post_invite_code", { in_sp_time: 0, invite_code: INVITE_CODE });
    if (r?.err_no === 0) { this.stats.invite++; console.log(`🔗 [${this.name}] 邀请码绑定成功`); }
    return r?.err_no === 0 ? 1 : 0;
  }
  // 钱包余额(金币)
  async profit() {
    const r = await this.get("/luckycat/aweme/v1/wallet/profit_detail_page?income_type=1&offset=0&num=50&share_page=profits_detail_page&key=coin");
    return r?.data?.income_data?.cash_balance ?? null;
  }
  stop(reason) { this.stopped = true; this.stopReason = reason; console.log(`🥀 [${this.name}] 停止: ${reason}`); }

  async runRound(round) {
    if (this.stopped) return;
    if (this.accumulated >= SINGLE_LIMIT) return this.stop(`单号金币达上限(${SINGLE_LIMIT})`);
    await this.signIn();
    await sleep(TASK_INTERVAL * 1000);
    await this.watchVideo();
    await sleep(TASK_INTERVAL * 1000);
    await this.walk();
    await sleep(TASK_INTERVAL * 1000);
    await this.invite();
    if (round === 0) { const bal = await this.profit(); if (bal !== null) console.log(`👛 [${this.name}] 钱包余额 ${bal} 元`); }
  }
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

// ---------- 并发执行 ----------
async function main() {
  const accounts = loadAccounts();
  if (!accounts.length) { console.log("! 未配置 DYCK=备注#cookie#query"); process.exit(1); }
  console.log(`共 ${accounts.length} 个账号,并发 ${MAX_CONCURRENCY},轮数 ${ROUNDS}`);
  let idx = 0;
  async function worker() {
    while (idx < accounts.length) {
      const acc = accounts[idx++];
      const task = new DouyinTask(acc);
      for (let rd = 0; rd < ROUNDS && !task.stopped; rd++) {
        await task.runRound(rd);
        if (rd < ROUNDS - 1) await sleep(Math.floor(Math.random() * 5000) + TASK_INTERVAL * 1000);
      }
      console.log(`📊 [${task.name}] 完成: 签到${task.stats.sign} 视频${task.stats.read} 走路${task.stats.walk} 失败${task.stats.fail} 累计+${task.accumulated}`);
    }
  }
  await Promise.all(Array.from({ length: Math.min(MAX_CONCURRENCY, accounts.length) }, worker));
}
main().catch(e => { console.error(e); process.exit(1); });