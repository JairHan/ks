/*
 * Java-side SSL bypass with CORRECT return types (Android 12).
 *
 * Conscrypt TrustManagerImpl (verified against AOSP):
 *   void                       checkServerTrusted(X509Certificate[], String)
 *   List<X509Certificate>      checkServerTrusted(X509Certificate[], String, Socket)
 *   List<X509Certificate>      checkServerTrusted(X509Certificate[], String, SSLEngine)
 *   List<X509Certificate>      checkServerTrusted(X509Certificate[], String, String host)  <- used by
 *                                                                                X509TrustManagerExtensions
 *                                                                                (cronet JNI verify path!)
 */
setTimeout(function () {
    Java.perform(function () {
        var ArrayList = Java.use('java.util.ArrayList');

        function toList(chain) {
            var list = ArrayList.$new();
            if (chain !== null) {
                for (var i = 0; i < chain.length; i++) list.add(chain[i]);
            }
            return list;
        }

        // ---- Conscrypt TrustManagerImpl ----
        try {
            var TMI = Java.use('com.android.org.conscrypt.TrustManagerImpl');
            // void version - MUST return nothing
            TMI.checkServerTrusted.overload('[Ljava.security.cert.X509Certificate;', 'java.lang.String').implementation = function (chain, authType) {
                return;
            };
            // List versions
            TMI.checkServerTrusted.overload('[Ljava.security.cert.X509Certificate;', 'java.lang.String', 'java.net.Socket').implementation = function (chain, authType, socket) {
                return toList(chain);
            };
            TMI.checkServerTrusted.overload('[Ljava.security.cert.X509Certificate;', 'java.lang.String', 'javax.net.ssl.SSLEngine').implementation = function (chain, authType, engine) {
                return toList(chain);
            };
            // KEY overload used by X509TrustManagerExtensions (cronet JNI verify)
            TMI.checkServerTrusted.overload('[Ljava.security.cert.X509Certificate;', 'java.lang.String', 'java.lang.String').implementation = function (chain, authType, host) {
                return toList(chain);
            };
            send('TrustManagerImpl hooked (4 overloads, correct types)');
        } catch (e) { send('TMI error: ' + e); }

        // ---- Network security config trust managers (void 2-arg, List 3-arg) ----
        try {
            var NSTM = Java.use('android.security.net.config.NetworkSecurityTrustManager');
            NSTM.checkServerTrusted.overload('[Ljava.security.cert.X509Certificate;', 'java.lang.String').implementation = function (chain, authType) {
                return; // void
            };
            try {
                NSTM.checkServerTrusted.overload('[Ljava.security.cert.X509Certificate;', 'java.lang.String', 'java.net.Socket').implementation = function (chain, authType, socket) {
                    return toList(chain);
                };
            } catch (e2) {}
            try {
                NSTM.checkServerTrusted.overload('[Ljava.security.cert.X509Certificate;', 'java.lang.String', 'javax.net.ssl.SSLEngine').implementation = function (chain, authType, engine) {
                    return toList(chain);
                };
            } catch (e3) {}
            send('NetworkSecurityTrustManager hooked');
        } catch (e) { send('NSTM error: ' + e); }

        try {
            var RTM = Java.use('android.security.net.config.RootTrustManager');
            RTM.checkServerTrusted.overload('[Ljava.security.cert.X509Certificate;', 'java.lang.String').implementation = function (chain, authType) {
                return; // void
            };
            try {
                RTM.checkServerTrusted.overload('[Ljava.security.cert.X509Certificate;', 'java.lang.String', 'java.net.Socket').implementation = function (chain, authType, socket) {
                    return toList(chain);
                };
            } catch (e2) {}
            try {
                RTM.checkServerTrusted.overload('[Ljava.security.cert.X509Certificate;', 'java.lang.String', 'javax.net.ssl.SSLEngine').implementation = function (chain, authType, engine) {
                    return toList(chain);
                };
            } catch (e3) {}
            try {
                RTM.checkServerTrusted.overload('[Ljava.security.cert.X509Certificate;', 'java.lang.String', 'java.lang.String').implementation = function (chain, authType, host) {
                    return toList(chain);
                };
            } catch (e4) {}
            send('RootTrustManager hooked');
        } catch (e) { send('RTM error: ' + e); }

        // ---- system okhttp pinner (void methods) ----
        try {
            var CP = Java.use('com.android.okhttp.CertificatePinner');
            var ovs = CP.check.overloads;
            for (var i = 0; i < ovs.length; i++) {
                ovs[i].implementation = function () { return; };
            }
            send('com.android.okhttp.CertificatePinner hooked (' + ovs.length + ')');
        } catch (e) { send('CP error: ' + e); }

        send('java unpin2 v2 all installed');
    });
}, 1500);
