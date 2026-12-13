setTimeout(function () {
    Java.perform(function () {
        var classes = ['com.android.org.conscrypt.TrustManagerImpl',
                       'android.security.net.config.NetworkSecurityTrustManager',
                       'android.security.net.config.RootTrustManager'];
        for (var c = 0; c < classes.length; c++) {
            try {
                var K = Java.use(classes[c]);
                var ovs = K.checkServerTrusted.overloads;
                for (var i = 0; i < ovs.length; i++) {
                    var args = [];
                    for (var j = 0; j < ovs[i].argumentTypes.length; j++) {
                        args.push(ovs[i].argumentTypes[j].className);
                    }
                    send(classes[c] + ' | (' + args.join(', ') + ') -> ' + ovs[i].returnType.className);
                }
            } catch (e) {
                send(classes[c] + ' ERR ' + e);
            }
        }
        send('SIG_DONE');
    });
}, 500);
