// ============================================================
// 抖音极速版 刷金币脚本 (架构参照 ks改良版小飞专属翻倍版本.js)
// ------------------------------------------------------------
// 核心接口(2026-12-13 mitmproxy 真机抓包验证, 无需 x-gorgon 签名):
//   POST https://api26-normal-lf.amemv.com/luckycat/aweme/v1/task/done/read
//        → 看视频赚金币, 请求头 x-ss-stub = MD5(body) 必须携带,
//          body 每次需变化(服务端按 body 去重, 重复则 err_no=10006 "have read before")
//   GET  /luckycat/aweme/v1/task/page                    → 金币余额 + 任务列表
//   GET  /luckycat/aweme/v1/wallet/shortcut_profit_detail → 现金余额
//   GET  /luckycat/aweme/v1/widget/entry                  → 签到状态(is_signed)
// ------------------------------------------------------------
// 账号格式: 备注#cookie#query  或  cookie#query  (可再追加 #socks5://user:pass@ip:port)
//   cookie = 抓包得到的 Cookie 请求头(逗号/分号分隔均可, 脚本自动归一化)
//   query  = 抓包任意 luckycat 请求 URL "?" 后的完整参数串
//            (含 iid/device_id/luckydog_base/luckydog_data/luckydog_token 等,
//             ts/_rticket 由脚本自动刷新)
// 多账号: DYCK=a1&a2 或 DYCK1、DYCK2 ... (最多扫到 MAX_DYCK_INDEX)
// ------------------------------------------------------------
// 环境变量:
//   DY_ROUNDS=35                  执行轮数
//   DY_READS_PER_ROUND=5          每轮看视频次数(每次=一次 read 提交)
//   DY_INTERVAL=42                两次看视频最小间隔秒(仿客户端 40s 节奏, 随机加成)
//   DY_INTERVAL_MAX=58            两次看视频最大间隔秒
//   DY_COIN_LIMIT=300000          总金币上限(所有账号合计, 达标提前结束)
//   DY_SINGLE_ACCOUNT_COIN_LIMIT=150000  单号本次累计金币上限
//   DY_LOW_REWARD_LIMIT=3         连续低奖励次数停止
//   DY_LOW_REWARD_AMOUNT=1        低于等于该值算低奖励
//   DY_READ_LIMIT_STREAK=5        连续 "have read before"(10006) 次数停止(视为今日上限)
//   DY_MAX_CONCURRENCY=20         并发账号数
//   DY_HOST=api26-normal-lf.amemv.com   接口域名
//   DY_UA=...                     User-Agent(默认取抓包 UA, 建议换成自己抓包的)
//   DY_AWEME_ID=                  指定视频 aweme_id(默认用抓包内置视频池轮换)
//   DY_CHECK_WALLET=1             是否查询现金余额(默认开)
//   DY_QUIET=1                    精简日志
// ============================================================
process.noDeprecation = true;
const request = require("request");
const crypto = require("crypto");
const { SocksProxyAgent } = require("socks-proxy-agent");

// ============ 配置 ============
const HOST = (process.env.DY_HOST || "api26-normal-lf.amemv.com").trim();
const UA = (process.env.DY_UA ||
  "com.ss.android.ugc.aweme.lite/410501 (Linux; U; Android 12; zh_CN; AOSP on Intel Platform; Build/W528JS; Cronet/TTNetVersion:3becedfe 2026-11-17 QuicVersion:d4c21923 2026-11-02)").trim();
const AWEME_ID = (process.env.DY_AWEME_ID || "").trim();
const AWEME_POOL = (AWEME_ID ? [AWEME_ID] : [
  "7718372882170072383", "7707679709694102443",
  "7710901850019586267", "7717897495740697882",
]);
const ENABLE_COLOR = true;

const maxRounds = parseInt(process.env.DY_ROUNDS || "35", 10) || 35;
const readsPerRound = Math.max(1, parseInt(process.env.DY_READS_PER_ROUND || "5", 10) || 5);
const intervalMin = Math.max(1, parseInt(process.env.DY_INTERVAL || "42", 10) || 42);
const intervalMax = Math.max(intervalMin, parseInt(process.env.DY_INTERVAL_MAX || "58", 10) || 58);
const coinLimit = parseInt(process.env.DY_COIN_LIMIT || "300000", 10) || 300000;
const singleCoinLimit = parseInt(process.env.DY_SINGLE_ACCOUNT_COIN_LIMIT || "150000", 10) || 150000;
const lowRewardLimit = parseInt(process.env.DY_LOW_REWARD_LIMIT || "3", 10) || 3;
const lowRewardAmount = parseInt(process.env.DY_LOW_REWARD_AMOUNT || "1", 10) || 1;
const readLimitStreak = parseInt(process.env.DY_READ_LIMIT_STREAK || "5", 10) || 5;
const checkWallet = process.env.DY_CHECK_WALLET !== "0";
const QUIET = process.env.DY_QUIET === "1";

const userConcurrency = parseInt(process.env.DY_MAX_CONCURRENCY, 10);
const maxConcurrency = isNaN(userConcurrency) ? 20 : Math.min(Math.max(userConcurrency, 1), 200);
const MAX_DYCK_INDEX = parseInt(process.env.MAX_DYCK_INDEX || "666", 10) || 666;

// ============ 辅助 ============
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const randInt = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const md5hex = (s) => crypto.createHash("md5").update(s).digest("hex").toUpperCase();
const nowMs = () => Date.now();
const nowSec = () => Math.floor(Date.now() / 1000);

function formatAccountName(nickname, remark) {
  if (remark) return `【${remark}】`;
  if (!nickname || nickname.length <= 4) return `【${nickname || "未知"}】`;
  return `【${nickname.substring(0, 2)}**${nickname.substring(nickname.length - 2)}】`;
}

function log(msg) { if (!QUIET) console.log(msg); }

// ============ 账号加载 ============
function parseAccountConfig(configString) {
  const parts = String(configString || "").trim().split("#").filter((p) => p !== "");
  if (parts.length < 2) return null;
  let remark = null, cookie, query, proxyUrl = null;
  if (parts.length >= 4) [remark, cookie, query, proxyUrl] = parts;
  else if (parts.length === 3) {
    if (/^socks5:\/\//i.test(parts[2]) || parts[2].includes("|")) [cookie, query, proxyUrl] = parts;
    else [remark, cookie, query] = parts;
  } else [cookie, query] = parts;
  if (proxyUrl && proxyUrl.includes("|") && !/^socks5:\/\//i.test(proxyUrl)) {
    const [ip, port, username, password] = proxyUrl.split("|");
    proxyUrl = `socks5://${username}:${password}@${ip}:${port}`;
  }
  if (!/^socks5:\/\//i.test(proxyUrl || "")) proxyUrl = null;
  // Cookie 归一化: 逗号分隔 → 分号分隔, 去多余空白
  cookie = cookie.replace(/\s*,\s*/g, "; ").replace(/\s*;\s*/g, "; ").replace(/^;|;$/g, "").trim();
  return { remark: remark || null, cookie, query: (query || "").trim(), proxyUrl };
}

function loadAccounts() {
  const accounts = [];
  const seen = new Set();
  let count = 0;
  const add = (cfg, source) => {
    if (!cfg || seen.has(cfg)) return;
    const acc = parseAccountConfig(cfg);
    if (acc) { acc.index = ++count; acc.source = source; accounts.push(acc); seen.add(cfg); }
  };
  (process.env.DYCK || "").split("&").map((c) => c.trim()).filter(Boolean).forEach((c) => add(c, "DYCK"));
  for (let i = 1; i <= MAX_DYCK_INDEX; i++) add((process.env[`DYCK${i}`] || "").trim(), `DYCK${i}`);
  return accounts;
}

// ============ HTTP(keep-alive + 重试, Node 对部分节点 TLS 握手可能被重置) ============
function sendOnce(opts, proxyUrl) {
  const finalOpts = { ...opts, timeout: 15000, gzip: true, forever: true };
  if (proxyUrl) { try { finalOpts.agent = new SocksProxyAgent(proxyUrl); } catch (e) {} }
  return new Promise((resolve) => {
    request(finalOpts, (err, res, body) => {
      if (err) return resolve(null);
      try { resolve(JSON.parse(body)); } catch (e) { resolve(null); }
    });
  });
}

async function sendRequest(opts, proxyUrl = null, retries = 4, delayMs = 1500) {
  let last = null;
  for (let i = 0; i < retries; i++) {
    last = await sendOnce(opts, proxyUrl);
    if (last && last.err_no !== undefined) return last;
    if (i < retries - 1) await sleep(delayMs);
  }
  return last;
}

// ============ 抖音任务 ============
class DouyinTask {
  constructor(acc) {
    const { index, cookie, query, remark, proxyUrl } = acc;
    this.index = index;
    this.cookie = cookie;
    this.query = query;
    this.remark = remark;
    this.proxyUrl = proxyUrl;
    this.nickname = remark || `账号${index}`;
    this.displayName = formatAccountName(null, remark);
    this.accumulatedCoin = 0;         // 本次运行累计
    this.initialCoin = null;          // 起始金币(task/page amount1)
    this.finalCoin = null;
    this.initialCash = null;
    this.finalCash = null;
    this.lowRewardStreak = 0;
    this.readLimitStreakN = 0;        // 连续 10006
    this.stopAllTasks = false;
    this.stopReason = "";
    this.singleLimitReached = false;
    this.stats = { read: { success: 0, failed: 0, reward: 0 } };
    this.sessionSeq = 0;
    if (!this.query) {
      this.stopAllTasks = true;
      this.stopReason = "缺少 query 参数";
      console.log(`❌ ${this.displayName} 账号格式需为 备注#cookie#query`);
    }
  }

  // 刷新 query 中的 ts / _rticket
  buildQuery(extra) {
    let q = this.query
      .replace(/(^|&)ts=\d+/, `$1ts=${nowSec()}`)
      .replace(/(^|&)_rticket=\d+/, `$1_rticket=${nowMs()}`);
    if (extra) q = q + "&" + extra;
    return q;
  }

  url(path, query) { return `https://${HOST}${path}?${query}`; }

  async get(path, query) {
    return sendRequest({
      method: "GET", url: this.url(path, query || this.buildQuery()),
      headers: { Cookie: this.cookie, "User-Agent": UA, Accept: "application/json" },
    }, this.proxyUrl);
  }

  async post(path, query, bodyObj) {
    const body = JSON.stringify(bodyObj);
    return sendRequest({
      method: "POST", url: this.url(path, query || this.buildQuery()),
      headers: {
        Cookie: this.cookie, "User-Agent": UA,
        "Content-Type": "application/json; charset=UTF-8",
        "x-ss-stub": md5hex(body),
      },
      body,
    }, this.proxyUrl);
  }

  // ---- 任务页: 金币余额 ----
  async fetchCoinBalance() {
    const r = await this.get("/luckycat/aweme/v1/task/page");
    if (r?.err_no === 0 && r.data) {
      const gold = parseInt(r.data.income_data?.amount1, 10);
      return isNaN(gold) ? null : gold;
    }
    return null;
  }

  // ---- 现金余额 ----
  async fetchCashBalance() {
    const r = await this.get("/luckycat/aweme/v1/wallet/shortcut_profit_detail");
    if (r?.err_no === 0 && r.data) return r.data.cash_status?.cash_balance ?? null;
    return null;
  }

  // ---- 签到状态(仅展示) ----
  async signStatus() {
    const r = await this.get("/luckycat/aweme/v1/widget/entry");
    if (r?.err_no === 0 && r.data) return { isSigned: !!r.data.is_signed, showSignToast: !!r.data.is_show_sign_toast };
    return null;
  }

  // ---- 核心: 看视频赚金币 ----
  async watchVideo() {
    this.sessionSeq++;
    const body = {
      hidden_status: 1,
      is_user_active: true,
      widget_style: "default",
      has_alipay: "0",
      pendant_show_scene: "feed_recommend",
      online_feature: "",
      is_hit_pendant_version2_experiment: true,
      is_recommendation_feed: 1,
      fusion_pendant: "1",
      feed_session_id: nowSec() * 10 + (this.sessionSeq % 10),   // 每次唯一
      data_crop_opt: 1,
      dylite_ug_incentive_task_cost_source: "feed",
      auto_play_enable: false,
      normal_read_progress: {
        req_type: 1,
        start_time: 0,
        end_time: 5,
        reward_amount: 1,
        read_items: [{ aweme_id: pick(AWEME_POOL), item_info: "{}" }],
      },
      client_gold_num: 0,
      playlet_inner_stream_incr_time: 0,
      client_red_num: 0,
      unconsumed_read_items: [],
    };
    // read 接口带 luckydog 参数(抓包 query 已含)
    const r = await this.post("/luckycat/aweme/v1/task/done/read", this.buildQuery(), body);
    if (r?.err_no === 0) {
      const reward = parseInt(r.data?.score_amount, 10) || 0;
      const nextLoop = parseInt(r.data?.next_loop_duration, 10) || intervalMin;
      this.accumulatedCoin += reward;
      this.stats.read.success++;
      this.stats.read.reward += reward;
      this.readLimitStreakN = 0;
      // 低奖励检测
      if (reward <= lowRewardAmount) {
        this.lowRewardStreak++;
        if (this.lowRewardStreak >= lowRewardLimit) {
          this.stopAllTasks = true;
          this.stopReason = `连续${lowRewardLimit}次低奖励`;
        }
      } else {
        this.lowRewardStreak = 0;
      }
      // 单号上限
      if (!this.stopAllTasks && this.accumulatedCoin >= singleCoinLimit) {
        this.singleLimitReached = true;
        this.stopAllTasks = true;
        this.stopReason = `单号金币达上限(${singleCoinLimit})`;
      }
      const color = reward <= lowRewardAmount ? (ENABLE_COLOR ? "\x1b[33m" : "") : (ENABLE_COLOR ? "\x1b[36m" : "");
      const colorEnd = ENABLE_COLOR ? "\x1b[0m" : "";
      const pad = " ".repeat(Math.max(0, 10 - this.displayName.length));
      log(`${color}🎬 ${this.displayName}${pad} 视频: +${String(reward).padStart(3, " ")} → 累计: ${String(this.accumulatedCoin).padStart(5, " ")}${colorEnd}`);
      return { reward, nextLoop };
    }
    // 10006: 服务端认为重复(多为今日已达上限/节奏过快)
    if (r?.err_no === 10006) {
      this.readLimitStreakN++;
      this.stats.read.failed++;
      log(`⭕ ${this.displayName} 今日看视频奖励已达上限(${this.readLimitStreakN}/${readLimitStreak})`);
      if (this.readLimitStreakN >= readLimitStreak) {
        this.stopAllTasks = true;
        this.stopReason = "看视频已达今日上限";
      }
      return { reward: 0, limit: true };
    }
    this.stats.read.failed++;
    const tips = r?.err_tips || (r === null ? "网络异常(重试后仍失败)" : "响应异常");
    if (!QUIET || this.stats.read.failed % 5 === 1) console.log(`⚠️ ${this.displayName} 看视频失败: ${tips}${r?.err_no ? `(err_no=${r.err_no})` : ""}`);
    // 登录失效
    if (r && [8, 9, 1105].includes(r.err_no)) {
      this.stopAllTasks = true;
      this.stopReason = `登录失效(${r.err_no})`;
    }
    return { reward: 0 };
  }

  printTaskStats() {
    const s = this.stats.read;
    console.log(`   │ ${"看视频".padEnd(6, "　")}: 成功${String(s.success).padStart(4)}次, 失败${String(s.failed).padStart(4)}次, 奖励${String(s.reward).padStart(7)}金币`);
  }
}

// ============ 单账号流程 ============
async function processAccount(acc) {
  const task = new DouyinTask(acc);
  if (task.stopAllTasks) return task;

  // 初始信息
  task.initialCoin = await task.fetchCoinBalance();
  if (task.initialCoin === null) {
    log(`⚠️ ${task.displayName} 获取金币余额失败, cookie 可能失效`);
  }
  if (checkWallet) task.initialCash = await task.fetchCashBalance();
  const sign = await task.signStatus();
  log(`📌 ${task.displayName} 初始金币: ${task.initialCoin ?? "?"}${task.initialCash !== null ? ` | 现金: ¥${task.initialCash}` : ""}${sign ? ` | 今日签到: ${sign.isSigned ? "✅" : "未签到"}` : ""}`);

  // 总金币上限检查
  if (task.initialCoin !== null && task.initialCoin >= coinLimit) {
    task.stopAllTasks = true;
    task.stopReason = `总金币已达上限(${coinLimit})`;
  }

  for (let round = 1; round <= maxRounds && !task.stopAllTasks; round++) {
    let roundReward = 0, roundReads = 0;
    for (let i = 0; i < readsPerRound && !task.stopAllTasks; i++) {
      const res = await task.watchVideo();
      roundReward += res.reward || 0;
      if (res.reward > 0) roundReads++;
      if (task.stopAllTasks) break;
      // 间隔: 优先用服务端 next_loop_duration, 再加随机抖动
      const wait = Math.max(randInt(intervalMin, intervalMax), res.nextLoop ? res.nextLoop + randInt(1, 8) : 0);
      await sleep(wait * 1000);
    }
    if (!task.stopAllTasks && maxRounds > 1) {
      log(`🌸 ${task.displayName} 第${round}/${maxRounds}轮: +${roundReward}金币 (${roundReads}次有效)`);
      if (round < maxRounds) await sleep(randInt(8, 15) * 1000);
    }
  }

  task.finalCoin = await task.fetchCoinBalance();
  if (checkWallet) task.finalCash = await task.fetchCashBalance();
  log(`🥀 ${task.displayName} 结束: ${task.stopReason || "轮数完成"} | 本次+${task.accumulatedCoin} | 余额 ${task.finalCoin ?? "?"}`);
  return task;
}

// ============ 并发执行 ============
async function concurrentExecute(items, concurrency, processor) {
  const results = new Array(items.length);
  let idx = 0;
  async function worker() {
    while (true) {
      const i = idx++;
      if (i >= items.length) return;
      try { results[i] = await processor(items[i], i); }
      catch (e) { console.log(`❌ 账号[${items[i].index}] 执行异常: ${e.message}`); results[i] = null; }
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, worker));
  return results;
}

function printSummary(results) {
  const ok = results.filter(Boolean);
  if (!ok.length) return;
  let totalInit = 0, totalFinal = 0, totalInitCash = 0, totalFinalCash = 0;
  let totalReward = 0, totalSuc = 0, totalFail = 0;
  ok.forEach((r) => {
    totalInit += r.initialCoin || 0;
    totalFinal += r.finalCoin || 0;
    totalInitCash += r.initialCash || 0;
    totalFinalCash += r.finalCash || 0;
    totalReward += r.stats.read.reward;
    totalSuc += r.stats.read.success;
    totalFail += r.stats.read.failed;
  });
  const totalTasks = totalSuc + totalFail;
  const rate = totalTasks > 0 ? ((totalSuc / totalTasks) * 100).toFixed(1) : "0.0";
  console.log("\n🥀 任务完成");
  console.log("═══════════════════════════════════════");
  console.log("\n📊 账号统计");
  ok.forEach((r) => {
    const status = r.stopReason ? ` ⚠️(${r.stopReason})` : "";
    console.log(`${r.displayName} 金币: ${r.finalCoin ?? "?"}${status}`);
  });
  console.log(`\n🎯 汇总信息`);
  console.log(`我的金币: ${totalFinal}`);
  console.log(`余额变化: ${totalFinal - totalInit >= 0 ? "+" : ""}${totalFinal - totalInit}${totalReward > 0 && totalFinal === totalInit ? "(服务端结算延迟, 以获得奖励为准)" : ""}`);
  if (checkWallet) {
    console.log(`我的现金: ¥${totalFinalCash.toFixed(2)}`);
    console.log(`现金变化: ¥${(totalFinalCash - totalInitCash) >= 0 ? "+" : ""}${(totalFinalCash - totalInitCash).toFixed(2)}`);
  }
  console.log(`获得奖励: ${totalReward}`);
  console.log(`看视频成功率: ${rate}% (${totalSuc}/${totalTasks})`);
  console.log("\n═══════════════════════════════════════");
}

// ============ 启动横幅 ============
function printBanner(accountCount) {
  console.log("\n═══════════════════════════════════════");
  console.log("           🎵 抖音极速版·刷金币 🎵");
  console.log("═══════════════════════════════════════");
  console.log(`\n📱 账号数量: ${accountCount}`);
  console.log(`\n⚙️ 核心功能`);
  console.log(`├─ ✅ 看视频赚金币 (task/done/read)`);
  console.log(`├─ ✅ 服务端节奏自适应 (next_loop_duration)`);
  console.log(`├─ ✅ 低奖励检测 (≤${lowRewardAmount}金币×${lowRewardLimit}次停止)`);
  console.log(`├─ ✅ 今日上限检测 (10006×${readLimitStreak}次停止)`);
  console.log(`├─ ✅ 总金币上限: ${coinLimit}`);
  console.log(`└─ ✅ 单号上限: ${singleCoinLimit}`);
  console.log(`\n📈 运行参数`);
  console.log(`├─ 执行轮数: ${maxRounds} × 每轮${readsPerRound}次`);
  console.log(`├─ 视频间隔: ${intervalMin}~${intervalMax}秒`);
  console.log(`└─ 并发数量: ${maxConcurrency}`);
  console.log("\n═══════════════════════════════════════");
  console.log("          ....开始执行任务....");
  console.log("═══════════════════════════════════════\n");
}

// ============ 主入口 ============
(async () => {
  const accounts = loadAccounts();
  if (!accounts.length) {
    console.log("❌ 未配置账号: DYCK=备注#cookie#query (cookie/query 来自 mitmproxy 抓包)");
    process.exit(1);
  }
  printBanner(accounts.length);
  const results = await concurrentExecute(accounts, maxConcurrency, processAccount);
  results.sort((a, b) => (a?.index ?? 9999) - (b?.index ?? 9999));
  printSummary(results);
})().catch((e) => { console.error(e); process.exit(1); });
