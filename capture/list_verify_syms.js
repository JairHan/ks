setTimeout(function () {
    var m = Process.findModuleByName('libttboringssl.so');
    if (!m) { send('MISSING'); } else {
        var exps = m.enumerateExports();
        var out = [];
        for (var i = 0; i < exps.length; i++) {
            var n = exps[i].name;
            if (n.toLowerCase().indexOf('verify') !== -1 || n.toLowerCase().indexOf('pin') !== -1) {
                out.push(n + ' @ ' + exps[i].address);
            }
        }
        out.sort();
        for (var j = 0; j < out.length; j++) send(out[j]);
        send('TOTAL ' + out.length + ' of ' + exps.length + ' exports');
    }
}, 1000);
