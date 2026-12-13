import frida, time
device = frida.get_device_manager().add_remote_device('127.0.0.1:8888')
pid = device.spawn(['com.ss.android.ugc.aweme.lite'])
print('spawned', pid, flush=True)
session = device.attach(pid)
script = session.create_script('send("alive");')
script.on('message', lambda m,d: print(m, flush=True))
script.load()
device.resume(pid)
print('resumed', flush=True)
while True:
    time.sleep(5)
