setTimeout(function () {
    var m = Process.findModuleByName('libttboringssl.so');
    if (!m) { send('NO_LIB'); return; }
    var n = 0;
    var hs = m.findExportByName('SSL_do_handshake');
    Interceptor.attach(hs, {
        onLeave: function (rv) {
            n++;
            if (n <= 25) send('handshake#' + n + ' rv=' + rv.toInt32() + ' tid=' + Process.getCurrentThreadId());
        }
    });
    var gn = m.findExportByName('SSL_get_verify_result');
    if (gn) Interceptor.attach(gn, {
        onLeave: function (rv) {
            send('get_verify_result=' + rv.toInt32());
        }
    });
    setInterval(function () { send('total_handshakes=' + n); }, 6000);
    send('diag installed');
}, 800);
