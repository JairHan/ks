#!/usr/bin/env python3
"""任务页专项抓包: 全量记录 amemv/zijieapi 请求+响应详情到 task_flows.jsonl"""
import json, time
from mitmproxy import http

OUT = "/Users/jair/Desktop/VibeCoding/ks/capture/task_flows.jsonl"
HOSTS = ("amemv.com", "zijieapi.com", "snssdk.com", "douyin.com")

def response(flow: http.HTTPFlow):
    host = flow.request.pretty_host
    if not any(h in host for h in HOSTS):
        return
    req = flow.request
    resp = flow.response
    try:
        rbody = resp.get_text(strict=False) or ""
    except Exception:
        rbody = ""
    rec = {
        "ts": time.strftime("%H:%M:%S"),
        "host": host,
        "method": req.method,
        "path": req.path.split("?")[0],
        "query": req.path.split("?", 1)[1] if "?" in req.path else "",
        "req_headers": dict(req.headers),
        "req_body": req.get_text(strict=False) or "",
        "status": resp.status_code,
        "resp_body": rbody[:6000],
    }
    with open(OUT, "a", encoding="utf-8") as f:
        f.write(json.dumps(rec, ensure_ascii=False) + "\n")
    print(f"[抓] {req.method} {host}{req.path.split('?')[0]}", flush=True)
