// Find internal boringssl symbols in libsscronet.so / libttboringssl.so via .symtab
setTimeout(function () {
    var libs = ['libsscronet.so', 'libttboringssl.so'];
    for (var li = 0; li < libs.length; li++) {
        var m = Process.findModuleByName(libs[li]);
        if (!m) { send('MISSING ' + libs[li]); continue; }
        send('LIB ' + libs[li] + ' base=' + m.base + ' size=' + m.size);
        var syms;
        try { syms = m.enumerateSymbols(); } catch (e) { send('ENUM_ERR ' + e); continue; }
        send('SYM_COUNT ' + syms.length);
        var hits = 0;
        for (var i = 0; i < syms.length; i++) {
            var n = syms[i].name;
            if (!n) continue;
            var ln = n.toLowerCase();
            if (ln.indexOf('ssl_set_verify') !== -1 || ln.indexOf('ssl_get_verify_result') !== -1 ||
                ln.indexOf('x509_verify_cert') !== -1 || ln.indexOf('ssl_verify_cert_chain') !== -1 ||
                ln.indexOf('pin') !== -1 || ln.indexOf('custom_verify') !== -1 ||
                ln.indexOf('ssl_ctx_set_verify') !== -1) {
                send('SYM ' + n + ' @ ' + syms[i].address + ' size=' + syms[i].size);
                hits++;
                if (hits > 60) { send('...truncated'); break; }
            }
        }
        send('HITS ' + libs[li] + ' = ' + hits);
    }
    send('done');
}, 1500);
