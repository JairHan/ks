#!/usr/bin/env python3
"""Parse mitmproxy flows.dump: extract luckycat / amemv API request+response details."""
import json, sys, collections
from mitmproxy import io
from mitmproxy.http import HTTPFlow

DUMP = "/Users/jair/Desktop/VibeCoding/ks/capture/flows.dump"
OUT = "/Users/jair/Desktop/VibeCoding/ks/capture/luckycat_flows.jsonl"

interesting_hosts = ("amemv.com", "zijieapi.com")
records = []
hosts = collections.Counter()
paths = collections.Counter()

with open(DUMP, "rb") as f:
    reader = io.FlowReader(f)
    for fl in reader.stream():
        if not isinstance(fl, HTTPFlow):
            continue
        req = fl.request
        host = req.pretty_host
        hosts[host] += 1
        if not any(h in host for h in interesting_hosts):
            continue
        path = req.path.split("?")[0]
        if "luckycat" not in path:
            continue
        paths[(host, path, req.method)] += 1
        resp = fl.response
        rec = {
            "host": host,
            "method": req.method,
            "path": path,
            "query": req.query._multidict if False else req.path.split("?", 1)[1] if "?" in req.path else "",
            "req_headers": {k: v for k, v in req.headers.items()},
            "req_body": req.get_text(strict=False) or "",
            "resp_status": resp.status_code if resp else None,
            "resp_body": (resp.get_text(strict=False) or "")[:4000] if resp else None,
        }
        records.append(rec)

with open(OUT, "w", encoding="utf-8") as f:
    for r in records:
        f.write(json.dumps(r, ensure_ascii=False) + "\n")

print(f"total flows: {sum(hosts.values())}, luckycat records: {len(records)}")
print("\n== hosts ==")
for h, c in hosts.most_common(30):
    print(f"{c:5d}  {h}")
print("\n== luckycat paths ==")
for (h, p, m), c in sorted(paths.items(), key=lambda x: -x[1]):
    print(f"{c:4d}  {m:4s} {h}{p}")
