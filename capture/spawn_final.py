import frida, time

device = frida.get_device_manager().add_remote_device('127.0.0.1:8888')
PKG = 'com.ss.android.ugc.aweme.lite'

def on_message(m, d):
    t = m.get('type')
    if t == 'send': print('[msg]', m.get('payload'), flush=True)
    elif t == 'error': print('[err]', m.get('description'), flush=True)

print('spawning', PKG, flush=True)
pid = device.spawn([PKG])
print('spawned', pid, flush=True)
session = device.attach(pid)
script = session.create_script(open('/Users/jair/Desktop/VibeCoding/ks/capture/final_unpin.js').read())
script.on('message', on_message)
script.load()
device.resume(pid)
print('resumed', flush=True)
while True:
    time.sleep(5)
