setTimeout(function () {
    var m = Process.findModuleByName('libttboringssl.so');
    if (!m) { send('NO_LIB'); return; }
    var okCb = new NativeCallback(function (ssl, out_alert) {
        send('OKCB_CALLED');
        return 0; // ssl_verify_ok
    }, 'int', ['pointer', 'pointer']);
    var hsAddr = m.findExportByName('SSL_do_handshake');
    var count = 0, written = 0, okc = 0, okrv = 0;
    Interceptor.attach(hsAddr, {
        onEnter: function (args) {
            count++;
            try {
                var cfg = args[0].add(0x8).readPointer();
                if (!cfg.isNull()) {
                    cfg.add(0x30).writePointer(okCb);
                    written++;
                }
            } catch (e) { if (count <= 3) send('write err ' + e); }
        },
        onLeave: function (rv) {
            var v = rv.toInt32();
            if (v === 1) okrv++;
            if (count <= 15) send('hs#' + count + ' rv=' + v);
        }
    });
    setInterval(function () { send('stats hs=' + count + ' written=' + written + ' rv1=' + okrv); }, 6000);
    send('diag2 installed');
}, 800);
