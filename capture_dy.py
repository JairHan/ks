# mitmproxy 插件:抓取抖音极速版 luckycat 接口的 Cookie 与 query
# 运行: mitmdump -p 8899 -s capture_dy.py
import json, time
from mitmproxy import http

OUT = "dy_capture.jsonl"

def request(flow: http.HTTPFlow):
    host = flow.request.pretty_host
    cookie = flow.request.headers.get("Cookie", "")
    url = flow.request.url
    query = url.split("?", 1)[1] if "?" in url else ""
    path = flow.request.path.split("?")[0]
    rec = {
        "ts": time.strftime("%Y-%m-%d %H:%M:%S"),
        "host": host,
        "path": path,
        "cookie": cookie,
        "query": query,
        "ua": flow.request.headers.get("User-Agent", ""),
    }
    # 全量记录(调试 WebView 用)
    with open("dy_all.jsonl", "a", encoding="utf-8") as f:
        f.write(json.dumps(rec, ensure_ascii=False) + "\n")
    if "amemv.com" not in host:
        return
    with open(OUT, "a", encoding="utf-8") as f:
        f.write(json.dumps(rec, ensure_ascii=False) + "\n")
    print(f"[捕获] {host}{path}  cookie_len={len(cookie)} query_len={len(query)}", flush=True)