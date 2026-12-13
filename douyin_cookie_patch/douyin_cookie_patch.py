#!/usr/bin/env python3
"""
抖音极速版 Cookie 热补丁驱动
用法:
    python3 douyin_cookie_patch.py spawn   # 重启应用并注入 (推荐, 打开即弹窗)
    python3 douyin_cookie_patch.py attach  # 附加到已运行的应用
"""
import sys, time
import frida

HOST = '127.0.0.1:8888'
PKG = 'com.ss.android.ugc.aweme.lite'
SCRIPT = '/Users/jair/Desktop/VibeCoding/ks/douyin_cookie_patch/cookie_dialog.js'


def on_message(message, data):
    t = message.get('type')
    if t == 'send':
        print('[补丁]', message.get('payload'), flush=True)
    elif t == 'error':
        print('[错误]', message.get('description'), flush=True)


def main():
    mode = sys.argv[1] if len(sys.argv) > 1 else 'spawn'
    device = frida.get_device_manager().add_remote_device(HOST)

    if mode == 'spawn':
        import subprocess
        subprocess.run(['adb', '-s', '127.0.0.1:5555', 'shell',
                        'am', 'force-stop', PKG])
        time.sleep(1)
        pid = device.spawn([PKG])
        print(f'已启动 {PKG} (pid={pid})', flush=True)
        session = device.attach(pid)
    else:
        session = device.attach(PKG)
        print(f'已附加到 {PKG}', flush=True)

    src = open(SCRIPT, 'r', encoding='utf-8').read()
    script = session.create_script(src)
    script.on('message', on_message)
    script.load()

    if mode == 'spawn':
        device.resume(pid)
    print('热补丁已生效, 保持会话运行中... (Ctrl+C 退出)', flush=True)
    try:
        while True:
            time.sleep(5)
    except KeyboardInterrupt:
        print('退出 (应用将继续正常运行)', flush=True)


if __name__ == '__main__':
    main()
