import frida, time
device = frida.get_device_manager().add_remote_device('127.0.0.1:8888')
session = device.attach(13697)
out = []
def on_message(m, d):
    if m.get('type') == 'send': out.append(m.get('payload'))
script = session.create_script(open('list_verify_syms.js').read())
script.on('message', on_message)
script.load()
time.sleep(8)
for l in out: print(l)
