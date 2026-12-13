import frida, time, sys

DEVICE = '127.0.0.1:8888'
PKG = 'com.ss.android.ugc.aweme.lite'

device = frida.get_device_manager().add_remote_device(DEVICE)

def on_message(message, data):
    try:
        if message.get('type') == 'send':
            print('[msg]', message.get('payload'))
        elif message.get('type') == 'error':
            print('[err]', message.get('description'))
        else:
            print('[?]', message)
        sys.stdout.flush()
    except Exception as e:
        print('msg handler error', e)

print('spawning', PKG, flush=True)
pid = device.spawn([PKG])
print('spawned pid', pid, flush=True)
session = device.attach(pid)
with open('/Users/jair/Desktop/VibeCoding/ks/capture/unpinning.js', 'r') as f:
    src = f.read()
script = session.create_script(src)
script.on('message', on_message)
script.load()
print('script loaded, resuming', flush=True)
device.resume(pid)
print('resumed; keeping session alive', flush=True)
while True:
    time.sleep(5)
