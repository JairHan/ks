// ============================================================
// 抖音极速版 刷金币脚本 (架构参照 ks改良版小飞专属翻倍版本.js)
// ------------------------------------------------------------
// 任务优先级(2026-12-14 真机抓包逆向验证):
//   阶段1 立刻获得金币:
//     a. 新人连续看视频红包领取  POST /luckycat/aweme/v1/enhance_pendant/manual_reward (task_id=100177)
//     b. 天天领金币钱包签到      GET  webcast26-normal-c-lf.amemv.com/caijing/wallet_point/coin/home
//                                   → /caijing/wallet_point/coin/sign_in?type=DoubleSign (+10金币/日)
//     c. 吃饭打卡补贴            POST minigame5-normal-lf.zijieapi.com/ttgame/meal/check_in
//                                   (餐段: 早5-9/午11-14/晚17-20/夜21-24, 服务端校验时段)
//   阶段2 看广告类:
//     d. 看广告赚金币            GET  ads5-normal-lf.zijieapi.com/api/ad/v1/inspire/
//                                   → POST /api/incentive/marketing/done (post_done_extra 原样回传,
//                                     time_token nbf=签发+27s, 需模拟观看≥28秒; 有 shark 风控可能拒绝)
//   阶段3 刷视频:
//     e. 看视频赚金币            POST /luckycat/aweme/v1/task/done/read (原有逻辑)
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
//   DY_RED_PACK=1                 阶段1a: 新人红包领取(默认开)
//   DY_SIGN_TASK=1                阶段1b: 天天领金币签到(默认开)
//   DY_MEAL_TASK=1                阶段1c: 吃饭打卡(默认开)
//   DY_AD_TASK=1                  阶段2: 看广告赚金币(默认开, 失败自动降级)
//   DY_AD_WAIT=31                 模拟观看广告秒数(time_token nbf=+27s, 需≥28)
// ============================================================
process.noDeprecation = true;

// ============ .env 自动加载(脚本同目录; 已存在的环境变量优先) ============
// 这样可直接 `node 抖音极速版.js` 运行; 无需再手动 set -a && source .env
(function loadDotEnv() {
  try {
    const fs = require("fs");
    const path = require("path");
    const file = path.join(__dirname, ".env");
    if (!fs.existsSync(file)) return;
    let n = 0;
    for (const raw of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
      const line = raw.trim();
      if (!line || line.startsWith("#")) continue;
      const kv = line.replace(/^export\s+/, "");
      const eq = kv.indexOf("=");
      if (eq <= 0) continue;
      const key = kv.slice(0, eq).trim();
      let val = kv.slice(eq + 1).trim();
      const q = val[0];
      if ((q === '"' || q === "'") && val.length > 1 && val.endsWith(q)) val = val.slice(1, -1);
      else { const h = val.indexOf(" #"); if (h >= 0) val = val.slice(0, h).trim(); }
      if (key && process.env[key] === undefined) { process.env[key] = val; n++; }
    }
    if (n) console.log(`[env] 已从 ${path.basename(file)} 加载 ${n} 个变量`);
  } catch (e) { /* .env 加载失败不阻断运行 */ }
})();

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
const HOST_SIGN = "webcast26-normal-c-lf.amemv.com";   // 天天领金币(钱包签到)
const HOST_MEAL = "minigame5-normal-lf.zijieapi.com";  // 吃饭打卡
const HOST_AD = "ads5-normal-lf.zijieapi.com";         // 激励视频广告
// ============ 广告接口 query 模板(2026-12-14 真机抓包, 身份参数运行时以账号自身 query 覆盖) ============
const AD_INSPIRE_QUERY = "ad_task_session_id=session_id_111_1797187788_2688726127086524&change_times=0&rewarded_times=0&client_extra_params=%7B%22qoe%22%3A96%2C%22har_info%22%3A%7B%7D%2C%22charging%22%3A1%2C%22is_wifi%22%3A1%2C%22net_quality_level%22%3A7%2C%22last_ad_watch_time%22%3A313%2C%22leftPercent%22%3A0.99822426%2C%22business_extra_data%22%3A%7B%7D%2C%22har_status%22%3A0%2C%22ohr_real_time%22%3A1%2C%22ad_times%22%3A1%2C%22ad_times_without_change%22%3A1%2C%22filter_live%22%3A0%2C%22download_sdk_info%22%3A%7B%22su%22%3A114550%2C%22su_pct%22%3A0.8952715904650254%2C%22pure_mode_enable%22%3A4%2C%22pure_mode%22%3A4%2C%22pure_enhanced_mode_enable%22%3A4%2C%22pure_enhanced_mode%22%3A4%7D%2C%22ad_incentive_feature%22%3A%22%7B%5C%22access_type_label%5C%22%3A%5C%220.0%5C%22%2C%5C%22brightness%5C%22%3A0.4%2C%5C%22dylite_assistant_task_page_anchor_7d%5C%22%3A14%2C%5C%22cl_ai_har%5C%22%3A%5C%220%5C%22%2C%5C%22is_charging%5C%22%3A1%2C%5C%22dylite_assistant_task_page_anchor_30m%5C%22%3A3%2C%5C%22task_page_stay_time_last_10_avg%5C%22%3A39%2C%5C%22cnt_inspire_ad_live_show_1d%5C%22%3A1%2C%5C%22do_task_click_1h%5C%22%3A2%2C%5C%22task_page_stay_time_last_10_min%5C%22%3A2%2C%5C%22is_ecom_active_user%5C%22%3A%5C%22%E5%90%A6%5C%22%2C%5C%22do_task_click_3d%5C%22%3A2%2C%5C%22cnt_inspire_ad_again_panel_show_3d%5C%22%3A1%2C%5C%22cnt_inspire_ad_again_panel_show_12h%5C%22%3A1%2C%5C%22task_page_stay_time_1d%5C%22%3A16%2C%5C%22cnt_inspire_ad_show_14d%5C%22%3A1%2C%5C%22cnt_inspire_ad_show_3d%5C%22%3A1%2C%5C%22task_page_stay_time_last_10_max%5C%22%3A120%2C%5C%22battery%5C%22%3A96%2C%5C%22item_inspire_ad_cvr%5C%22%3A2.709626714931801E-4%2C%5C%22cnt_inspire_ad_live_show_goldtask_3d%5C%22%3A1%2C%5C%22cnt_inspire_ad_live_show_goldtask_1d%5C%22%3A1%2C%5C%22cnt_inspire_ad_invalid_enter_live_3d%5C%22%3A3%2C%5C%22dylite_assistant_task_page_anchor_1h%5C%22%3A6%2C%5C%22task_page_stay_time_1h%5C%22%3A6%2C%5C%22item_inspire_ad_landing_type%5C%22%3A4%2C%5C%22task_page_stay_time_last_10%5C%22%3A%5B60%2C2%2C120%2C4%2C7%2C76%2C6%2C3%2C110%2C2%5D%2C%5C%22dylite_assistant_task_page_anchor_3d%5C%22%3A14%2C%5C%22dylite_assistant_task_page_anchor_1d%5C%22%3A13%2C%5C%22cnt_inspire_ad_receive_reward_3d%5C%22%3A1%2C%5C%22cnt_inspire_ad_show_1d%5C%22%3A1%2C%5C%22disk_available%5C%22%3A114693%2C%5C%22cnt_inspire_ad_show_7d%5C%22%3A1%2C%5C%22cnt_inspire_ad_live_show_3d%5C%22%3A1%2C%5C%22solaria_feature_cl_is_wifi%5C%22%3A1%2C%5C%22cnt_inspire_ad_auto_live_show_1d%5C%22%3A1%2C%5C%22item_inspire_ad_ecpm%5C%22%3A19955030%2C%5C%22cl_ai_ohr%5C%22%3A%5C%221%5C%22%2C%5C%22task_page_stay_time_3d%5C%22%3A17%2C%5C%22cnt_inspire_ad_invalid_enter_live_7d%5C%22%3A3%2C%5C%22item_inspire_ad_external_action%5C%22%3A169%2C%5C%22solaria_feature_cl_ai_ohr_habit%5C%22%3A1%2C%5C%22cnt_inspire_ad_invalid_enter_live_1d%5C%22%3A1%2C%5C%22device_score%5C%22%3A%7B%5C%22p_dev%5C%22%3A0%2C%5C%22sp_dev%5C%22%3A0%2C%5C%22overall_score%5C%22%3A-1%7D%2C%5C%22do_task_click_7d%5C%22%3A2%2C%5C%22item_inspire_ad_reward_amount%5C%22%3A-1%2C%5C%22device_type%5C%22%3A%5C%22SAMSUNG+AOSP+on+Intel+Platform%5C%22%2C%5C%22cnt_inspire_ad_receive_reward_1d%5C%22%3A1%2C%5C%22cnt_inspire_ad_auto_live_show_3d%5C%22%3A1%2C%5C%22item_inspire_ad_group_type%5C%22%3A304%2C%5C%22network_status%5C%22%3A%5C%22WiFi%5C%22%2C%5C%22task_page_stay_time_30m%5C%22%3A3%2C%5C%22do_task_click_30m%5C%22%3A2%2C%5C%22do_task_click_1d%5C%22%3A2%2C%5C%22task_page_stay_time_7d%5C%22%3A17%2C%5C%22item_inspire_ad_ctr%5C%22%3A0.2020263522863388%2C%5C%22cl_net_quality_level%5C%22%3A7%2C%5C%22live_prod_clk_cnt_30d%5C%22%3A4%7D%22%7D&ad_from=rit_identity_28038&van_package=30000303&armor_sdk_info=AWsAZqkCzU6mpMPP57zV8MldW44bU1JTD4vfjrfFShOBbKLnHMkTGbKSQMMnb5cTLw%2BAWr1o9vzC%0A%2B9qGxFAGs3a1VUux6fxNvHxtkqBMTIIV8KjjhipmSrl5Xa4WVDC9ZTRFZ5tPyGrwNK90%2Bqnz2SmR%0AiJB2SeZpmfE3X5k%2BJKYchgfKcco%2BJAT0bZ2f3RxGA7ykrngYUIeoMpYYRiQ%2BZVZZycFP6fBd%2FvUg%0AeyGGSx3npBws6FvzKqpwm%2BdZqTYJpZ29ca%2F2GyvhPTWXEkv0AoiyeJ57rtAnwwlAw3gq26obAyle%0AOsDSCKP9m%2BtlsSfn23lI6aWUb5v2zjtgNPFZq%2BzHeJvn07Ru4i8YxZiKJwHmKfV9YPwcs2EjWbR8%0AjnPhrPrGqvnES%2FR5RpFLrCiQ%2B5P%2BbDXGfE%2BTfk8NT8IJmtN3AV3mn%2FwWesYOzHZyTq0gjzCK1o4N%0AzxAT7Vi9ApTfzI4lFksNCqvYtVhB%2BGlGhD4V32KBzjOE2%2FvYYk8qjLQ6d%2F3mV9hZXG%2BHYrsRT6yF%0AZw%2BNMA5q8DS1peJemn00jP1qIpI96FBwAN%2B2eXdb5kPxUEUeEcDdr67WEkYp6yk765dm%2BYXBUUEK%0AhUYMyeFRmn9UcTj0UlV8XohKoHGDJFB64ZkHHsyHvWr8O%2BdwEgGu49TGu3K1zusyj%2F4h3MRByKCp%0AmKlDhiXW2BfRF0CsOtvGDQ%3D%3D&one_more_round=-1&ad_count=1&support_ad_mix=1&creator_id=12315&need_one_stage_amount=1&creator_scene=0&rit_identity=28038&support_forest=1&enable_one_more=true&klink_egdi=AAI4SIZH4TNEPTXG__mJoG2IZy5aMLLKWtv3ggl85bjCqkHwM0mLiXJ4&iid=2688726127090620&device_id=2688726127086524&ac=wifi&channel=huawei_2329_64_1115&aid=2329&app_name=douyin_lite&version_code=410500&version_name=41.5.0&device_platform=android&os=android&ssmix=a&device_type=AOSP+on+Intel+Platform&device_brand=SAMSUNG&language=zh&os_api=32&os_version=12&manifest_version_code=410501&resolution=1440*2560&dpi=480&update_version_code=41509900&_rticket=1797187817752&package=com.ss.android.ugc.aweme.lite&gold_container=0&first_launch_timestamp=1797085977&last_deeplink_update_version_code=41509900&cpu_support64=true&host_abi=arm64-v8a&is_guest_mode=0&app_type=normal&minor_status=0&appTheme=light&is_preinstall=0&need_personal_recommend=1&is_android_pad=1&is_android_fold=0&is_pad_landscape=0&ts=1797187816&cdid=b9c2c984-c862-4066-8792-5cffe1f3e20b&client_extra=%7B%22ad_feature%22%3A%22%7B%5C%22cnt_video_play_50p_10m%5C%22%3A1%2C%5C%22cnt_video_play_3m%5C%22%3A1%2C%5C%22cnt_video_play_10m%5C%22%3A2%2C%5C%22cnt_video_play_sess%5C%22%3A2%2C%5C%22cnt_video_play_30p_10m%5C%22%3A2%2C%5C%22cnt_video_play_30p_3m%5C%22%3A1%2C%5C%22cnt_video_play_50p_sess%5C%22%3A1%2C%5C%22package_version%5C%22%3A34860%2C%5C%22cnt_video_play_30p_sess%5C%22%3A2%2C%5C%22cnt_all_video_show_10m%5C%22%3A2%2C%5C%22cnt_video_show_10m%5C%22%3A2%2C%5C%22cnt_1m_bitmap%5C%22%3A1073741823%2C%5C%22cnt_3m_bitmap%5C%22%3A1073741663%2C%5C%22cnt_10m_bitmap%5C%22%3A536870479%2C%5C%22cnt_sess_bitmap%5C%22%3A1073741407%2C%5C%22ts%5C%22%3A1797187812%7D%22%7D";
const AD_DONE_QUERY = "klink_egdi=AAI4SIZH4TNEPTXG__mJoG2IZy5aMLLKWtv3ggl85bjCqkHwM0mLiXJ4&iid=2688726127090620&device_id=2688726127086524&ac=wifi&channel=huawei_2329_64_1115&aid=2329&app_name=douyin_lite&version_code=410500&version_name=41.5.0&device_platform=android&os=android&ssmix=a&device_type=AOSP+on+Intel+Platform&device_brand=SAMSUNG&language=zh&os_api=32&os_version=12&manifest_version_code=410501&resolution=1440*2560&dpi=480&update_version_code=41509900&_rticket=1797187850328&package=com.ss.android.ugc.aweme.lite&gold_container=0&first_launch_timestamp=1797085977&last_deeplink_update_version_code=41509900&cpu_support64=true&host_abi=arm64-v8a&is_guest_mode=0&app_type=normal&minor_status=0&appTheme=light&is_preinstall=0&need_personal_recommend=1&is_android_pad=1&is_android_fold=0&is_pad_landscape=0&ts=1797187850&cdid=b9c2c984-c862-4066-8792-5cffe1f3e20b";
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
const redPackEnable = process.env.DY_RED_PACK !== "0";
const signTaskEnable = process.env.DY_SIGN_TASK !== "0";
const mealTaskEnable = process.env.DY_MEAL_TASK !== "0";
const adTaskEnable = process.env.DY_AD_TASK !== "0";
const adWatchSec = Math.max(28, parseInt(process.env.DY_AD_WAIT || "31", 10) || 31);
const adFailLimit = Math.max(1, parseInt(process.env.DY_AD_FAIL_LIMIT || "2", 10) || 2);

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
    // luckycat 用 err_no, 钱包/小游戏/广告用 ret_code 或 code, 均视为有效响应
    if (last && (last.err_no !== undefined || last.ret_code !== undefined || last.code !== undefined)) return last;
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
    this.stats = {
      read: { success: 0, failed: 0, reward: 0 },
      redpack: 0, signin: 0, meal: 0, ad: 0,
    };
    this.adFails = 0;               // 连续看广告失败次数
    this.lastTaskPageData = null;   // 最近一次 task/page 完整 data
    this.deviceId = (query.match(/device_id=(\d+)/) || [])[1] || "";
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

  async get(path, query, host) {
    return sendRequest({
      method: "GET", url: `https://${host || HOST}${path}?${query || this.buildQuery()}`,
      headers: { Cookie: this.cookie, "User-Agent": UA, Accept: "application/json" },
    }, this.proxyUrl);
  }

  async post(path, query, bodyObj, host) {
    const body = JSON.stringify(bodyObj);
    return sendRequest({
      method: "POST", url: `https://${host || HOST}${path}?${query || this.buildQuery()}`,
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
      this.lastTaskPageData = r.data;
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

  // ============ 阶段1: 立刻获得金币 ============

  // a. 新人连续看视频红包领取 (task_id=100177, 每日一次, 10006=已领)
  async claimRedPack() {
    try {
      let dayIndex = null;
      const t177 = (this.lastTaskPageData?.task_list || []).find((t) => t.task_id === 100177);
      if (t177?.status_extra) {
        try {
          const extra = JSON.parse(t177.status_extra);
          dayIndex = extra?.manual_reward_info?.current_day_index ?? null;
        } catch (e) { /* status_extra 解析失败则不带 day_index */ }
      }
      const extra = `req_from=new_page&task_id=100177${dayIndex ? `&day_index=${dayIndex}` : ""}`;
      const r = await this.post("/luckycat/aweme/v1/enhance_pendant/manual_reward", this.buildQuery(extra), { dylite_ug_incentive_task_cost_source: "task_page" });
      if (r?.err_no === 0) {
        const amount = parseInt(r.data?.amount, 10) || 0;
        const pendant = parseInt(r.data?.enhance_manual_amount, 10) || 0;
        this.stats.redpack += amount;
        log(`🧧 ${this.displayName} 新人红包领取: +${amount} 金币${pendant ? ` (挂件累计+${pendant})` : ""}`);
      } else if (r?.err_no === 10006) {
        log(`🧧 ${this.displayName} 新人红包: 今日已领取`);
      } else {
        log(`🧧 ${this.displayName} 新人红包: 暂无可领(${r?.err_tips || "无响应"})`);
      }
    } catch (e) {
      console.log(`⚠️ ${this.displayName} 新人红包异常: ${e.message}`);
    }
  }

  // b. 天天领金币·钱包签到 (DoubleSign, +10金币/日)
  async dailySignIn() {
    try {
      const home = await this.get("/caijing/wallet_point/coin/home", this.buildQuery("request_tag_from=lynx&enter_from=ug_coin_task"), HOST_SIGN);
      const cell = home?.sign_cell;
      if (!cell) { log(`📅 ${this.displayName} 天天领金币: 状态获取失败`); return; }
      if (cell.has_sign || cell.button?.disabled) { log(`📅 ${this.displayName} 天天领金币: 今日已签到`); return; }
      if (!cell.token) { log(`📅 ${this.displayName} 天天领金币: 缺少 token, 跳过`); return; }
      const q = this.buildQuery(`request_tag_from=lynx&enter_from=ug_coin_task&type=${cell.sign_play_type || "DoubleSign"}&cur_index=${cell.cur_index ?? 0}&token=${encodeURIComponent(cell.token)}`);
      const r = await this.get("/caijing/wallet_point/coin/sign_in", q, HOST_SIGN);
      if (r?.ret_code === "TP0000") {
        const prize = (r.sign_in_prize || []).reduce((s, p) => s + (parseInt(p.prize_num, 10) || 0), 0);
        this.stats.signin += prize;
        log(`📅 ${this.displayName} 天天领金币签到: +${prize} 金币`);
      } else {
        log(`📅 ${this.displayName} 天天领金币签到失败: ${r?.ret_msg || "无响应"}`);
      }
    } catch (e) {
      console.log(`⚠️ ${this.displayName} 天天领金币异常: ${e.message}`);
    }
  }

  // c. 吃饭打卡补贴 (餐段由服务端校验: 早5-9/午11-14/晚17-20/夜21-24)
  async mealCheckIn() {
    try {
      const home = await this.post("/ttgame/meal/home", this.buildQuery(), { schema_v2_tag: true }, HOST_MEAL);
      if (home?.code !== 0) { log(`🍚 ${this.displayName} 吃饭打卡: 状态获取失败`); return; }
      const r = await this.post("/ttgame/meal/check_in", this.buildQuery(), { schema_v2_tag: true }, HOST_MEAL);
      if (r?.code === 0) {
        const amount = parseInt(r.data?.amount ?? r.data?.reward ?? 0, 10) || 50;
        this.stats.meal += amount;
        log(`🍚 ${this.displayName} 吃饭打卡: +${amount} 金币`);
      } else if ((r?.message || "").includes("未到时段")) {
        log(`🍚 ${this.displayName} 吃饭打卡: 未到餐段(早5-9/午11-14/晚17-20/夜21-24)`);
      } else {
        log(`🍚 ${this.displayName} 吃饭打卡: ${r?.message || "未成功"}`);
      }
    } catch (e) {
      console.log(`⚠️ ${this.displayName} 吃饭打卡异常: ${e.message}`);
    }
  }

  async runInstantTasks() {
    if (redPackEnable) await this.claimRedPack();
    if (signTaskEnable) await this.dailySignIn();
    if (mealTaskEnable) await this.mealCheckIn();
  }

  // ============ 阶段2: 看广告类 ============

  // 广告接口 query: 抓包模板, 仅替换身份参数并刷新时间戳(保持参数集与客户端一致)
  buildAdQuery(template) {
    let q = String(template)
      .replace(/ad_task_session_id=[^&]*/, `ad_task_session_id=session_id_111_${nowSec()}_${this.deviceId || ""}`);
    for (const name of ["iid", "device_id", "cdid", "channel", "device_type", "device_brand", "resolution", "dpi", "os_api", "os_version", "language", "update_version_code", "manifest_version_code"]) {
      const v = (this.query.match(new RegExp("(?:^|&)" + name + "=([^&]*)")) || [])[1];
      if (v) q = q.replace(new RegExp("(^|&)" + name + "=[^&]*"), (m, p1) => p1 + name + "=" + v);
    }
    return q
      .replace(/(ts%22%3A|&ts=)\d+/g, `$1${nowSec()}`)
      .replace(/_rticket=\d+/g, `_rticket=${nowMs()}`);
  }

  // d. 看广告赚金币 (激励视频, 20分钟一次, 有 shark 风控)
  async watchAd() {
    if (!adTaskEnable || this.adFails >= adFailLimit) return;
    try {
      const ad = await this.get("/api/ad/v1/inspire/", this.buildAdQuery(AD_INSPIRE_QUERY), HOST_AD);
      const pde = ad?.post_done_extra;
      if (!ad || ad.code !== 0 || !pde) {
        this.adFails++;
        log(`📺 ${this.displayName} 看广告: 未获取到广告(${ad?.message || ad?.code || "无响应"})`);
        return;
      }
      let creatorId = 12315;
      try {
        const item = ad.ad_item?.[0];
        creatorId = JSON.parse(JSON.parse(item?.ad_data?.action_extra || "{}").log_extra || "{}").creator_id ?? creatorId;
      } catch (e) { /* 用默认 */ }
      const pdeObj = typeof pde === "string" ? JSON.parse(pde) : pde;
      const amount = ad.one_stage_amount || Object.values(pdeObj.coin_info || {})[0] || 0;
      log(`📺 ${this.displayName} 看广告: 已获取(约${amount}金币), 模拟观看${adWatchSec}秒...`);
      await sleep(adWatchSec * 1000);
      const doneBody = {
        post_done_extra: typeof pde === "string" ? pde : JSON.stringify(pde),
        one_more_round: 0,
        rit: ad.ad_item?.[0]?.ad_data?.rit || 28038,
        amount,
        creator_id: creatorId,
      };
      const r = await this.post("/api/incentive/marketing/done", this.buildAdQuery(AD_DONE_QUERY), doneBody, HOST_AD);
      if (r?.code === 0) {
        this.stats.ad += amount;
        this.adFails = 0;
        log(`📺 ${this.displayName} 看广告完成: +${amount} 金币`);
      } else {
        this.adFails++;
        const reason = r?.data?.error === "shark_reject" ? "风控未通过, 金币溜走了" : (r?.msg || r?.error || "无响应");
        log(`📺 ${this.displayName} 看广告未到账: ${reason}${this.adFails >= adFailLimit ? " (本次运行不再尝试)" : ""}`);
      }
    } catch (e) {
      this.adFails++;
      console.log(`⚠️ ${this.displayName} 看广告异常: ${e.message}`);
    }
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
    const instant = this.stats.redpack + this.stats.signin + this.stats.meal;
    if (instant > 0 || this.stats.ad > 0) {
      const parts = [];
      if (this.stats.redpack > 0) parts.push(`红包+${this.stats.redpack}`);
      if (this.stats.signin > 0) parts.push(`签到+${this.stats.signin}`);
      if (this.stats.meal > 0) parts.push(`吃饭+${this.stats.meal}`);
      if (this.stats.ad > 0) parts.push(`广告+${this.stats.ad}`);
      console.log(`   │ ${"即时任务".padEnd(6, "　")}: ${parts.join(", ") || "无到账"}`);
    }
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

  // ===== 阶段1: 立刻获得金币(红包/签到/吃饭打卡) =====
  if (!task.stopAllTasks) {
    log(`🚀 ${task.displayName} 阶段1: 立刻获得金币任务`);
    await task.runInstantTasks();
  }

  // ===== 阶段2: 看广告类赚金币 =====
  if (!task.stopAllTasks && adTaskEnable && task.adFails < adFailLimit) {
    log(`🚀 ${task.displayName} 阶段2: 看广告赚金币`);
    await task.watchAd();
  }

  // ===== 阶段3: 刷视频赚金币 =====
  if (!task.stopAllTasks) log(`🚀 ${task.displayName} 阶段3: 刷视频赚金币`);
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
  const instantTotal = task.stats.redpack + task.stats.signin + task.stats.meal + task.stats.ad;
  log(`🥀 ${task.displayName} 结束: ${task.stopReason || "轮数完成"} | 本次+${task.accumulatedCoin + instantTotal}${instantTotal ? `(含即时任务${instantTotal})` : ""} | 余额 ${task.finalCoin ?? "?"}`);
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
  let totalInstant = 0, totalAd = 0;
  ok.forEach((r) => {
    totalInit += r.initialCoin || 0;
    totalFinal += r.finalCoin || 0;
    totalInitCash += r.initialCash || 0;
    totalFinalCash += r.finalCash || 0;
    totalReward += r.stats.read.reward;
    totalSuc += r.stats.read.success;
    totalFail += r.stats.read.failed;
    totalInstant += r.stats.redpack + r.stats.signin + r.stats.meal;
    totalAd += r.stats.ad;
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
  if (totalInstant > 0) console.log(`即时任务(红包/签到/吃饭): +${totalInstant}`);
  if (totalAd > 0) console.log(`看广告奖励: +${totalAd}`);
  console.log(`看视频成功率: ${rate}% (${totalSuc}/${totalTasks})`);
  console.log("\n═══════════════════════════════════════");
}

// ============ 启动横幅 ============
function printBanner(accountCount) {
  console.log("\n═══════════════════════════════════════");
  console.log("           🎵 抖音极速版·刷金币 🎵");
  console.log("═══════════════════════════════════════");
  console.log(`\n📱 账号数量: ${accountCount}`);
  console.log(`\n⚙️ 任务优先级`);
  console.log(`├─ 1️⃣ 立刻获得金币`);
  console.log(`│   ├─ ${redPackEnable ? "✅" : "⚪"} 新人红包领取 (manual_reward)`);
  console.log(`│   ├─ ${signTaskEnable ? "✅" : "⚪"} 天天领金币签到 (DoubleSign)`);
  console.log(`│   └─ ${mealTaskEnable ? "✅" : "⚪"} 吃饭打卡补贴 (meal/check_in)`);
  console.log(`├─ 2️⃣ ${adTaskEnable ? "✅" : "⚪"} 看广告赚金币 (inspire→marketing/done, 模拟观看${adWatchSec}s)`);
  console.log(`└─ 3️⃣ ✅ 刷视频赚金币 (task/done/read)`);
  console.log(`\n🛡️ 保护机制`);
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
    console.log("❌ 未配置账号: 请在脚本同目录 .env 里配置 DYCK1='备注#cookie#query' (或环境变量 DYCK1)");
    console.log("   cookie/query 可用抖音极速版弹窗热补丁一键复制; 注意 query 含 &, 不要写在 DYCK 里(会被 & 拆分)");
    process.exit(1);
  }
  printBanner(accounts.length);
  const results = await concurrentExecute(accounts, maxConcurrency, processAccount);
  results.sort((a, b) => (a?.index ?? 9999) - (b?.index ?? 9999));
  printSummary(results);
})().catch((e) => { console.error(e); process.exit(1); });
