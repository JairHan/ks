/*
 * Native SSL pinning bypass for bytedance TTNet cronet (natural-flow variant).
 *
 * Facts (disassembled from libttboringssl.so 16.x):
 *   SSL_CTX_set_custom_verify(ctx, mode, cb): [ctx+0x130]=mode, [ctx+0xc8]=cb
 *   SSL_set_custom_verify(ssl, mode, cb):     cfg=[ssl+0x8]; [cfg+0xe8]=mode(byte); [cfg+0x30]=cb
 *
 * Strategy: let cronet install its pinning callback normally (no ctx patching,
 * avoids its CHECK assertions), then for every SSL created via SSL_new,
 * overwrite config->custom_verify_callback (cfg+0x30) with a callback that
 * always returns ssl_verify_ok (0). The verify flow runs naturally and passes.
 */
var stats = { sslNew: 0, patched: 0, okCalled: 0, noCfg: 0 };
var okCb = null;

function install(mod) {
    if (okCb) return true;
    var sslNew = mod.findExportByName('SSL_new');
    if (!sslNew) return false;

    okCb = new NativeCallback(function (ssl, out_alert) {
        stats.okCalled++;
        return 0; // ssl_verify_ok
    }, 'int', ['pointer', 'pointer']);

    Interceptor.attach(sslNew, {
        onLeave: function (ssl) {
            stats.sslNew++;
            try {
                var cfg = ssl.add(0x8).readPointer();
                if (cfg.isNull()) { stats.noCfg++; return; }
                cfg.add(0x30).writePointer(okCb);
                stats.patched++;
            } catch (e) {
                send('ssl patch err: ' + e);
            }
        }
    });
    send('SSL_new hooked: config+0x30 callback -> ssl_verify_ok');
    return true;
}

function tryPatch(tries) {
    var m = Process.findModuleByName('libttboringssl.so');
    var ok = false;
    if (m) ok = install(m);
    if (ok) {
        // periodic stats
        setInterval(function () {
            send('stats ' + JSON.stringify(stats));
        }, 8000);
        return;
    }
    if (tries > 0) {
        setTimeout(function () { tryPatch(tries - 1); }, 30);
    } else {
        send('native unpin incomplete');
    }
}

send('native unpin start (natural-flow)');
tryPatch(400);
