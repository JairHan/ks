#!/usr/bin/env python3
# 附加到正在运行的抖音极速版进程, 加载 SSL unpin 脚本
import frida, sys, time

PKG = "com.ss.android.ugc.aweme.lite"
dev = frida.get_usb_device(timeout=10)
out = __import__("subprocess").run(["adb", "-s", dev.id, "shell", "pidof", PKG],
                                   capture_output=True, text=True).stdout.strip()
if not out.isdigit():
    print("app not running"); sys.exit(1)
pid = int(out)
session = dev.attach(pid)
s = session.create_script(open("unpin_dy.js", encoding="utf-8").read())
s.on("message", lambda m, _: print("[unpin]", (m.get("payload") or "")[:120], flush=True))
s.load()
print(f"unpin attached pid={pid}", flush=True)
while True:
    time.sleep(5)
