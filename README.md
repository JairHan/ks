# ks · 抖音/快手极速版 刷金币脚本集

基于 **mitmproxy + Frida 真机抓包逆向** 的极速版 App 自动化脚本集。核心脚本通过逆向验证的官方接口自动完成「新人红包领取、天天领金币签到、吃饭打卡、看广告赚金币、刷视频赚金币」等任务，支持多账号并发、SOCKS5 代理与多重防风控保护。

> 抖音极速版 luckycat 接口经真机验证**无需 `x-gorgon` 签名**，仅需请求头 `x-ss-stub = MD5(body)`，且 body 每次需变化（服务端按 body 去重）。

## 📁 目录结构

```
.
├── 抖音极速版.js                  # 抖音极速版刷金币主脚本（Node.js，本仓库核心）
├── ks改良版小飞专属翻倍版本.js     # 快手极速版脚本（345yun 脚本库改良版，抖音脚本的原型参照）
├── 抓包-任务接口清单.md            # 接口逆向文档（金币余额/红包/签到/打卡/广告/刷视频）
├── capture_cookie.sh              # Cookie 捕获一键辅助脚本
├── capture_dy.py                  # mitmproxy 插件：抓取 luckycat Cookie 与 query
├── unpin_dy.js                    # Frida SSL 证书锁定绕过（Java + BoringSSL 双端）
├── unpin_runner.py                # unpin_dy.js 的 Frida 加载器
├── dy_cookie_popup.js             # 抖音极速版 Cookie 弹窗热补丁（App 内一键复制）
├── dy_popup_runner.py             # 热补丁加载器（attach / 冷启动注入）
├── douyin_cookie_patch/           # Cookie 热补丁另一套驱动（MuMu 模拟器 + 远程 frida-server）
├── capture/                       # 抓包证据：流量 JSONL、任务页响应、广告模板、探针脚本、截图
└── .env.example                   # 环境变量模板
```

## 🚀 快速开始

### 环境要求

- Node.js（运行刷金币脚本）
- 抓包工具链（可选，仅获取 Cookie/query 时需要）：Python 3 + `frida`、`mitmproxy`、`adb`，MuMu 等已 root/可注入的模拟器，设备端 frida-server

### 安装

```bash
git clone https://github.com/JairHan/ks.git
cd ks
npm install
cp .env.example .env
```

### 配置账号

编辑 `.env`，按以下格式填入账号（Cookie 与 query 均来自真机抓包）：

```
DYCK1='备注#cookie#query'
DYCK2='备注#cookie#query'
```

| 字段 | 说明 |
| --- | --- |
| `cookie` | 抓包得到的 `Cookie` 请求头（逗号/分号分隔均可，脚本自动归一化） |
| `query` | 抓包任意 luckycat 请求 URL `?` 后的完整参数串（含 `iid`/`device_id`/`luckydog_token` 等，`ts`/`_rticket` 由脚本自动刷新） |
| `socks5://user:pass@ip:port` | 可选，追加在末尾为该账号单独走代理 |

> ⚠️ `query` 含 `&`，不要把 query 直接拼进 `DYCK` 的 `&` 分隔多账号写法里；多账号建议用 `DYCK1`、`DYCK2`… 单独配置。

### 运行

```bash
node 抖音极速版.js
```

## 🎵 抖音极速版（`抖音极速版.js`）

### 任务优先级（2026-12-14 真机抓包逆向验证）

| 阶段 | 任务 | 接口 |
| --- | --- | --- |
| 1️⃣ 立刻获得金币 | 新人连续看视频 7 天红包（task_id=100177） | `POST /luckycat/aweme/v1/enhance_pendant/manual_reward` |
| | 天天领金币钱包签到（DoubleSign） | `GET /caijing/wallet_point/coin/sign_in` |
| | 吃饭打卡补贴（早5-9/午11-14/晚17-20/夜21-24） | `POST /ttgame/meal/check_in` |
| 2️⃣ 看广告类 | 看广告赚金币（task_id=111，20 分钟一次） | `GET /api/ad/v1/inspire/` → `POST /api/incentive/marketing/done` |
| 3️⃣ 刷视频 | 看视频赚金币 | `POST /luckycat/aweme/v1/task/done/read` |

### 环境变量

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `DY_ROUNDS` | `35` | 执行轮数 |
| `DY_READS_PER_ROUND` | `5` | 每轮看视频次数 |
| `DY_INTERVAL` / `DY_INTERVAL_MAX` | `42` / `58` | 两次看视频间隔秒数（随机区间，仿客户端节奏） |
| `DY_COIN_LIMIT` | `300000` | 总金币上限（所有账号合计，达标提前结束） |
| `DY_SINGLE_ACCOUNT_COIN_LIMIT` | `150000` | 单号本次累计金币上限 |
| `DY_LOW_REWARD_LIMIT` / `DY_LOW_REWARD_AMOUNT` | `3` / `1` | 连续低奖励（≤N 金币）次数达到后停止 |
| `DY_READ_LIMIT_STREAK` | `5` | 连续 `have read before`(10006) 次数达到后停止（视为今日上限） |
| `DY_MAX_CONCURRENCY` | `20` | 并发账号数 |
| `DY_RED_PACK` / `DY_SIGN_TASK` / `DY_MEAL_TASK` | `1` | 阶段 1 任务开关（红包/签到/吃饭打卡） |
| `DY_AD_TASK` | `1` | 阶段 2 看广告开关（失败自动降级） |
| `DY_AD_WAIT` | `31` | 模拟观看广告秒数（`time_token` nbf=+27s，需 ≥28） |
| `DY_HOST` | `api26-normal-lf.amemv.com` | 接口域名 |
| `DY_UA` | 抓包内置 | User-Agent，建议换成自己抓包的 |
| `DY_CHECK_WALLET` | `1` | 是否查询现金余额 |
| `DY_QUIET` | `1` | 精简日志 |

### 保护机制

- 服务端节奏自适应（`next_loop_duration`）
- 低奖励检测、今日上限检测（`err_no=10006`）
- 总金币 / 单号金币上限，达标即停

## 📸 快手极速版（`ks改良版小飞专属翻倍版本.js`）

来自 [345yun 脚本库](http://script.345yun.cn) 的改良版脚本，作为抖音脚本的任务架构参照保留。

```
ksck=cookie#salt          # 格式：备注#cookie#salt / cookie#salt#socks5://ip:port 等
Task=box,look             # 任务：box 开宝箱, look 刷视频
```

常用变量：`ROUNDS`（轮数，默认 35）、`MAX_CONCURRENCY`（并发，默认 888）、`COIN_LIMIT` / `SINGLE_ACCOUNT_COIN_LIMIT`（金币上限）、`LOW_REWARD_LIMIT`（连续低奖励停止）、`KS_CONTINUE_ENABLE` / `KS_CONTINUE_MAX_COUNT`（追加广告）、`KS_EXTRA_TASK_ENABLE`（额外任务翻倍）、`SCRIPT_TITLE`。

> ⚠️ 该脚本签名依赖第三方签名服务 `http://111.170.175.18:3000`（`/encsign`、`/nssig`），请知悉数据会发往该服务。

## 🔍 抓包工具链

抓包环境（参见 [抓包-任务接口清单.md](抓包-任务接口清单.md)）：MuMu 模拟器 (Android 12) + mitmproxy + Frida SSL unpinning（hook libttboringssl 的 `SSL_do_handshake` verify 回调）。

1. 启动抓包代理（输出 `dy_capture.jsonl` / 全量 `dy_all.jsonl`）：

   ```bash
   mitmdump -p 8899 -s capture_dy.py
   ```

2. 挂载 SSL 证书锁定绕过（附加运行中的 App，找不到进程则自动冷启动）：

   ```bash
   python3 unpin_runner.py
   ```

3. 一键捕获 Cookie（自动设置模拟器代理 → 启动 App → 提取 cookie + query）：

   ```bash
   ./capture_cookie.sh
   ```

4. 或者使用 **Cookie 弹窗热补丁**，在 App 内弹窗一键复制：

   ```bash
   # 方式一：USB 设备
   python3 dy_popup_runner.py            # App 运行中则附加
   python3 dy_popup_runner.py --spawn    # 强制冷启动注入

   # 方式二：MuMu 模拟器（adb 127.0.0.1:5555，frida-server 监听 8888）
   ./douyin_cookie_patch/douyin_patch.sh
   ```

## 📖 接口逆向文档

- [抓包-任务接口清单.md](抓包-任务接口清单.md) — 金币余额、新人红包、天天领金币、吃饭打卡、看广告（含 `post_done_extra`/`time_token` 细节）、刷视频等接口的完整请求/响应说明与实测结论。
- `capture/` 目录收录抓包证据：完整任务页响应 `task_page.json`、广告请求模板 `ad_inspire_query.txt` 等；含真实 Cookie 的证据文件（流量 JSONL、headers、`run_dy_test.sh` 等）仅保留在本地，未随仓库发布。

## ⚠️ 风控与已知问题

- **看广告任务存在 shark 风控**：走 mitm 提交可能返回 `code:402 "shark_reject"`，UI 显示领取成功但金币未到账。
- **兜底广告会话无法领奖**：反爬降级（`step:AdDisable, reason:disable_anti_spider1`）时只给兜底广告，纯 HTTP 提交返回 `code:500 "params error"`，此时看广告任务自动降级跳过。
- 刷视频 body 按服务端去重，重复提交返回 `err_no=10006 "have read before"`（脚本以此判断今日上限）。
- Cookie 有效期有限，失效后请重新抓包更新 `.env`。

## 📜 免责声明

本项目仅供学习与技术研究，请勿用于商业用途。使用本项目产生的账号安全、数据泄露、软件违规封禁、财产损失等问题由使用者自行承担。

[![](https://img.shields.io/badge/powered_by-dsh-4D6BFE?style=flat-square&logo=deepseek&logoColor=white)](https://github.com/deepseek-ai/deepseek-harness)
