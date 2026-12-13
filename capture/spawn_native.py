import frida, time, sys

device = frida.get_device_manager().add_remote_device('127.0.0.1:8888')
PKG = 'com.ss.android.ugc.aweme.lite'

def on_message(message, data):
    t = message.get('type')
    if t == 'send':
        print('[msg]', message.get('payload'), flush=True)
    elif t == 'error':
        print('[err]', message.get('description'), flush=True)
    elif t == 'log':
        print('[log]', message.get('payload'), flush=True)
    else:
        print('[?]', message, flush=True)

print('spawning', PKG, flush=True)
pid = device.spawn([PKG])
print('spawned pid', pid, flush=True)
session = device.attach(pid)
for path in ('/Users/jair/Desktop/VibeCoding/ks/capture/native_unpin.js',
             '/Users/jair/Desktop/VibeCoding/ks/capture/java_unpin2.js'):
    src = open(path).read()
    script = session.create_script(src)
    script.on('message', on_message)
    script.load()
    print('loaded', path.rsplit('/', 1)[-1], flush=True)
device.resume(pid)
print('resumed', flush=True)
while True:
    time.sleep(5)
