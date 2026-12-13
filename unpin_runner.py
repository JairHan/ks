import frida, sys, time

pkg = "com.ss.android.ugc.aweme.lite"
script_src = open("unpin_dy.js", encoding="utf-8").read()

def on_message(message, data):
    if message["type"] == "send":
        print(message["payload"], flush=True)
    elif message["type"] == "error":
        print("[err] " + message.get("stack", message.get("description", "")), flush=True)

def attach(pid):
    dev = frida.get_usb_device(timeout=10)
    session = dev.attach(pid)
    script = session.create_script(script_src)
    script.on("message", on_message)
    script.load()
    print(f"[runner] attached pid={pid}", flush=True)
    return session

# 附加到现有进程
session = None
for _ in range(10):
    try:
        dev = frida.get_usb_device(timeout=10)
        for p in dev.enumerate_processes():
            if p.name == "com.ss.android.ugc.aweme.lite" or "aweme.lite" in p.name:
                session = attach(p.pid)
                break
        if session: break
    except Exception as e:
        print("[runner] retry: " + str(e), flush=True)
    time.sleep(2)

if not session:
    print("[runner] process not found, spawn mode", flush=True)
    dev = frida.get_usb_device(timeout=10)
    pid = dev.spawn([pkg])
    session = attach(pid)
    dev.resume(pid)

while True:
    time.sleep(5)