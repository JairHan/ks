#!/usr/bin/env python3
# 抖音极速版 Cookie 弹窗热补丁加载器
# 用法:
#   python3 dy_popup_runner.py            # App 运行中则附加, 否则冷启动注入
#   python3 dy_popup_runner.py --spawn    # 强制 force-stop 后冷启动注入
import frida, subprocess, sys, time

PKG = "com.ss.android.ugc.aweme.lite"
SCRIPT_FILE = "dy_cookie_popup.js"


def on_message(message, data):
    if message["type"] == "send":
        print(message["payload"], flush=True)
    elif message["type"] == "error":
        print("[err] " + message.get("stack", message.get("description", "")), flush=True)


def adb(dev, *args):
    return subprocess.run(["adb", "-s", dev.id, "shell", *args],
                          capture_output=True, text=True, timeout=15)


def load(dev, pid):
    session = dev.attach(pid)
    script = session.create_script(open(SCRIPT_FILE, encoding="utf-8").read())
    script.on("message", on_message)
    script.load()
    print(f"[runner] patched pid={pid}", flush=True)
    return session


def wait_pid(dev, timeout=60):
    deadline = time.time() + timeout
    while time.time() < deadline:
        out = adb(dev, "pidof", PKG).stdout.strip()
        if out.isdigit():
            return int(out)
        time.sleep(1)
    return None


def main():
    force_spawn = "--spawn" in sys.argv
    dev = frida.get_usb_device(timeout=10)

    pid = None
    if not force_spawn:
        out = adb(dev, "pidof", PKG).stdout.strip()
        if out.isdigit():
            pid = int(out)

    if pid:
        print(f"[runner] attach running app pid={pid}", flush=True)
        load(dev, pid)
    else:
        if force_spawn:
            adb(dev, "am", "force-stop", PKG)
            time.sleep(1)
        print("[runner] cold start via adb ...", flush=True)
        # 模拟器较慢时 frida.spawn 易超时, 改用 adb 启动 + 轮询 pid 后附加
        subprocess.run(["adb", "-s", dev.id, "shell", "monkey", "-p", PKG,
                        "-c", "android.intent.category.LAUNCHER", "1"],
                       capture_output=True, timeout=20)
        pid = wait_pid(dev)
        if not pid:
            print("[runner] app 未启动成功", flush=True)
            sys.exit(1)
        load(dev, pid)

    print("[runner] 保持运行中, Ctrl+C 退出(退出后补丁随进程卸载)", flush=True)
    try:
        while True:
            time.sleep(5)
    except KeyboardInterrupt:
        print("[runner] bye", flush=True)


if __name__ == "__main__":
    main()
