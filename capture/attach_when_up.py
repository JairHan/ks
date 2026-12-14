#!/usr/bin/env python3
# 等待 App 进程出现并立即附加 unpin 脚本
import frida, subprocess, sys, time

PKG = "com.ss.android.ugc.aweme.lite"
dev = frida.get_usb_device(timeout=10)
deadline = time.time() + 60
pid = None
while time.time() < deadline:
    out = subprocess.run(["adb", "-s", dev.id, "shell", "pidof", PKG],
                         capture_output=True, text=True).stdout.strip()
    if out.isdigit():
        pid = int(out)
        break
    time.sleep(0.3)
if not pid:
    print("app not up"); sys.exit(1)
time.sleep(0.5)
session = dev.attach(pid)
s = session.create_script(open("unpin_dy.js", encoding="utf-8").read())
s.on("message", lambda m, _: print("[unpin]", (m.get("payload") or "")[:100], flush=True))
s.load()
print(f"unpin attached pid={pid}", flush=True)
while True:
    time.sleep(5)
