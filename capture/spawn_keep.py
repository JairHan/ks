#!/usr/bin/env python3
# spawn 抖音极速版 + final_unpin.js 并保持会话
import frida, time, subprocess, sys

dev = frida.get_usb_device(timeout=10)
PKG = 'com.ss.android.ugc.aweme.lite'

def on_message(m, d):
    t = m.get('type')
    if t == 'send': print('[msg]', m.get('payload'), flush=True)
    elif t == 'error': print('[err]', (m.get('description') or '')[:300], flush=True)

pid = dev.spawn([PKG])
print('spawned', pid, flush=True)
session = dev.attach(pid)
script = session.create_script(open('/Users/jair/Desktop/VibeCoding/ks/capture/final_unpin.js').read())
script.on('message', on_message)
script.load()
dev.resume(pid)
print('resumed', flush=True)
last = pid
while True:
    time.sleep(5)
    out = subprocess.run(['adb', '-s', dev.id, 'shell', 'pidof', PKG],
                         capture_output=True, text=True).stdout.strip()
    if out != str(last):
        print('pid changed:', last, '->', out, flush=True)
        last = out
