setTimeout(function () {
    var m = Process.findModuleByName('libttboringssl.so');
    if (!m) { send('NO_LIB'); return; }
    var origFn = null, wrapper = null, okCbCalls = 0;
    var hsAddr = m.findExportByName('SSL_do_handshake');
    var count = 0;
    Interceptor.attach(hsAddr, {
        onEnter: function (args) {
            count++;
            try {
                var cfg = args[0].add(0x8).readPointer();
                if (cfg.isNull()) return;
                if (!origFn) {
                    var origCb = cfg.add(0x30).readPointer();
                    if (origCb.isNull()) return;
                    send('captured cronet callback @ ' + origCb);
                    origFn = new NativeFunction(origCb, 'int', ['pointer', 'pointer']);
                    wrapper = new NativeCallback(function (ssl, out_alert) {
                        okCbCalls++;
                        var r = origFn(ssl, out_alert);   // run cronet's real verify (populates state)
                        return 0;                          // force ssl_verify_ok
                    }, 'int', ['pointer', 'pointer']);
                }
                cfg.add(0x30).writePointer(wrapper);
            } catch (e) { if (count <= 3) send('err ' + e); }
        },
        onLeave: function (rv) {
            if (count <= 18) send('hs#' + count + ' rv=' + rv.toInt32());
        }
    });
    setInterval(function () { send('stats hs=' + count + ' okcb=' + okCbCalls); }, 6000);
    send('diag3 installed');
}, 800);
