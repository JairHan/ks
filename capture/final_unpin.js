// Final: bytedance TTNet cronet SSL pinning bypass
// wrapper calls cronet's real verify callback (keeps internal state consistent)
// then forces ssl_verify_ok so the mitm cert is accepted.
setTimeout(function () {
    var m = Process.findModuleByName('libttboringssl.so');
    if (!m) { send('NO_LIB'); return; }
    var origFn = null, wrapper = null;
    var hsAddr = m.findExportByName('SSL_do_handshake');
    Interceptor.attach(hsAddr, {
        onEnter: function (args) {
            try {
                var cfg = args[0].add(0x8).readPointer();
                if (cfg.isNull()) return;
                if (!origFn) {
                    var origCb = cfg.add(0x30).readPointer();
                    if (origCb.isNull()) return;
                    origFn = new NativeFunction(origCb, 'int', ['pointer', 'pointer']);
                    wrapper = new NativeCallback(function (ssl, out_alert) {
                        try { origFn(ssl, out_alert); } catch (e) {}
                        return 0; // ssl_verify_ok
                    }, 'int', ['pointer', 'pointer']);
                    send('cronet verify callback hooked');
                }
                cfg.add(0x30).writePointer(wrapper);
            } catch (e) {}
        }
    });
    send('final unpin installed');
}, 800);
