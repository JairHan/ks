setTimeout(function () {
    Java.perform(function () {
        var found = [];
        Java.enumerateLoadedClasses({
            onMatch: function (name) {
                var l = name.toLowerCase();
                if (l.indexOf('pinner') !== -1 || l.indexOf('pinning') !== -1 ||
                    l.indexOf('trustmanager') !== -1 || l.indexOf('cronet') !== -1 ||
                    l.indexOf('ttnet') !== -1) {
                    found.push(name);
                }
            },
            onComplete: function () {
                found.sort();
                send('CLASSES_COUNT ' + found.length);
                for (var i = 0; i < found.length; i++) send('CLASS ' + found[i]);
                var nat = [];
                var mods = Process.enumerateModules();
                for (var j = 0; j < mods.length; j++) {
                    var n = mods[j].name.toLowerCase();
                    if (n.indexOf('cronet') !== -1 || n.indexOf('boringssl') !== -1 || n.indexOf('ssl') !== -1) {
                        nat.push(mods[j].name);
                    }
                }
                send('NATIVE: ' + JSON.stringify(nat));
            }
        });
    });
}, 3000);
