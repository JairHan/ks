// Enumerate classes related to pinning/trust + loaded native libs
setTimeout(function () {
    Java.perform(function () {
        var found = {};
        Java.enumerateLoadedClasses({
            onMatch: function (name) {
                var l = name.toLowerCase();
                if (l.indexOf('pin') !== -1 || l.indexOf('pinner') !== -1 ||
                    l.indexOf('trustmanager') !== -1 || l.indexOf('cronet') !== -1 ||
                    l.indexOf('ttnet') !== -1 || l.indexOf('sslpinning') !== -1) {
                    found[name] = 1;
                }
            },
            onComplete: function () {
                var names = Object.keys(found).sort();
                send('CLASSES_START ' + names.length);
                for (var i = 0; i < names.length; i++) {
                    send('CLASS ' + names[i]);
                }
                send('CLASSES_END');
            }
        });
    });
    // native libs
    var mods = Process.enumerateModules();
    var nat = [];
    for (var i = 0; i < mods.length; i++) {
        var n = mods[i].name.toLowerCase();
        if (n.indexOf('cronet') !== -1 || n.indexOf('boringssl') !== -1 ||
            n.indexOf('ssl') !== -1 || n.indexOf('tt') !== -1 || n.indexOf('crypto') !== -1) {
            nat.push(mods[i].name);
        }
    }
    send('NATIVE_LIBS: ' + JSON.stringify(nat));
}, 2000);
