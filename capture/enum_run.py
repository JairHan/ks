import frida, sys, time

device = frida.get_device_manager().add_remote_device('127.0.0.1:27042')
session = device.attach('com.ss.android.ugc.aweme.lite')
out = []

def on_message(message, data):
    if message.get('type') == 'send':
        out.append(message.get('payload'))
    elif message.get('type') == 'error':
        out.append('ERR: ' + str(message.get('description')))

with open('/Users/jair/Desktop/VibeCoding/ks/capture/enum.js', 'r') as f:
    src = f.read()
script = session.create_script(src)
script.on('message', on_message)
script.load()
time.sleep(12)
for line in out:
    print(line)
