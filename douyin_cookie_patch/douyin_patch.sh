#!/bin/bash
# ============================================================
# 抖音极速版 Cookie 热补丁 - 一键启动
# 用法: ./douyin_patch.sh          (重启应用并注入, 打开即弹窗)
#       ./douyin_patch.sh attach   (附加到已运行的应用)
# ============================================================
set -e
SERIAL=127.0.0.1:5555
DIR="$(cd "$(dirname "$0")" && pwd)"

# 1. 连接模拟器
adb connect $SERIAL >/dev/null 2>&1 || true

# 2. 端口转发
adb -s $SERIAL forward tcp:8888 tcp:8888 >/dev/null

# 3. 确保 frida-server 在跑 (设备上改名为 .sysuid 以隐蔽)
if ! adb -s $SERIAL shell "pidof .sysuid" >/dev/null 2>&1; then
    echo "[*] 启动 frida-server (.sysuid, 端口 8888)..."
    adb -s $SERIAL shell exec /data/local/tmp/.sysuid -l 127.0.0.1:8888 &
    FRIDA_SHELL_PID=$!
    sleep 2
fi

# 4. 验证 Frida 连接
if ! frida-ps -H 127.0.0.1:8888 >/dev/null 2>&1; then
    echo "[!] Frida 连接失败, 请检查模拟器 ADB 是否开启"
    exit 1
fi

# 5. 注入热补丁
MODE="${1:-spawn}"
python3 "$DIR/douyin_cookie_patch.py" "$MODE"
