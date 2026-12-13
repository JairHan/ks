#!/usr/bin/env bash
# 抖音极速版 cookie 捕获辅助脚本
# 用法: ./capture_cookie.sh
# 前提: mitmdump 已在 8899 监听(capture_dy.py),模拟器代理已指向 10.0.2.2:8899,
#       frida-server 运行中,unpin_runner.py 已挂载(尽量绕过证书锁定)。
set -e
cd "$(dirname "$0")"

echo "== 1. 确认 mitmproxy 监听 =="
lsof -iTCP:8899 -sTCP:LISTEN >/dev/null 2>&1 && echo "  OK 8899 监听中" || { echo "  未监听,请先: mitmdump -p 8899 -s capture_dy.py &"; exit 1; }

echo "== 2. 确认模拟器代理 =="
PROXY=$(adb shell settings get global http_proxy 2>/dev/null | tr -d '\r')
echo "  当前代理: $PROXY"
[ "$PROXY" = "10.0.2.2:8899" ] || { adb shell settings put global http_proxy 10.0.2.2:8899; echo "  已设为 10.0.2.2:8899"; }

echo "== 3. 启动 App =="
adb shell am force-stop com.ss.android.ugc.aweme.lite
sleep 1
adb shell monkey -p com.ss.android.ugc.aweme.lite -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1

echo "== 4. 等待捕获(请在 App 里进入'来赚钱'页并做几个任务)=="
: > dy_capture.jsonl
for i in $(seq 1 60); do
  sleep 3
  if [ -s dy_capture.jsonl ]; then
    echo "  捕获到 $(wc -l < dy_capture.jsonl) 条 amemv 请求"
    break
  fi
done

if [ -s dy_capture.jsonl ]; then
  echo "== 5. 提取 cookie + query =="
  python3 - <<'PY'
import json
best = {}
for line in open("dy_capture.jsonl", encoding="utf-8"):
    r = json.loads(line)
    if r.get("cookie") and "luckycat" in r.get("path", ""):
        best[r["path"]] = r
# 取一条 luckycat 请求的 cookie 与 query
for path, r in best.items():
    print("path:", path)
    print("cookie:", r["cookie"][:200])
    print("query:", r["query"][:200])
    break
else:
    # 没有 luckycat 就取任意 amemv
    for line in open("dy_capture.jsonl", encoding="utf-8"):
        r = json.loads(line)
        if r.get("cookie"):
            print("cookie:", r["cookie"][:200]); print("query:", r["query"][:200]); break
PY
else
  echo "  60 秒内无捕获。若 App 显示'网络错误',说明证书锁定仍未绕过,"
  echo "  可改用手动方式:在 App 内打开任意 H5 活动页(WebView 信任用户证书),"
  echo "  或用 HttpCanary/Packet Capture 抓取 luckycat 请求头。"
fi