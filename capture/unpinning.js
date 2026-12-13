/*
 * Generic Android SSL-pinning bypass for Frida 16.x
 * Covers: OkHttp3/4 CertificatePinner, Conscrypt TrustManagerImpl,
 *         X509ExtendedTrustManager, HttpsURLConnection, hostname verifiers.
 */

function log(msg) { console.log('[unpin] ' + msg); }

Java.perform(function () {
    // ---- 1. OkHttp CertificatePinner ----
    try {
        var CertPinner = Java.use('okhttp3.CertificatePinner');
        var overloads = CertPinner.check.overloads;
        for (var i = 0; i < overloads.length; i++) {
            overloads[i].implementation = function () {
                // log('okhttp CertificatePinner.check bypassed');
                return;
            };
        }
        // okhttp4 kotlin-style
        try {
            CertPinner['check$okhttp'].implementation = function (hostname, peerCertificates, cleanliness) {
                return;
            };
        } catch (e) {}
        log('OkHttp CertificatePinner hooked (' + overloads.length + ' overloads)');
    } catch (e) { log('OkHttp CertificatePinner not found: ' + e); }

    // ---- 2. Conscrypt TrustManagerImpl ----
    try {
        var TrustManagerImpl = Java.use('com.android.org.conscrypt.TrustManagerImpl');
        // verifyChain(pemEncodedCerts, ...
        try {
            TrustManagerImpl.verifyChain.implementation = function () {
                return arguments[0];
            };
            log('TrustManagerImpl.verifyChain hooked');
        } catch (e) {}
        try {
            TrustManagerImpl.checkTrustedRecursive.implementation = function () {
                return arguments[1];
            };
        } catch (e) {}
        try {
            TrustManagerImpl.checkServerTrusted.overload('[Ljava.security.cert.X509Certificate;', 'java.lang.String').implementation = function (chain, authType) {
                return chain;
            };
        } catch (e) {}
        try {
            TrustManagerImpl.checkServerTrusted.overload('[Ljava.security.cert.X509Certificate;', 'java.lang.String', 'java.net.Socket').implementation = function (chain, authType, socket) {
                return chain;
            };
        } catch (e) {}
    } catch (e) { log('TrustManagerImpl not found: ' + e); }

    // ---- 3. All X509TrustManager / X509ExtendedTrustManager implementations ----
    try {
        var X509ExtendedTrustManager = Java.use('javax.net.ssl.X509ExtendedTrustManager');
        X509ExtendedTrustManager.checkServerTrusted.overload('[Ljava.security.cert.X509Certificate;', 'java.lang.String').implementation = function (chain, authType) {
            return;
        };
        X509ExtendedTrustManager.checkServerTrusted.overload('[Ljava.security.cert.X509Certificate;', 'java.lang.String', 'java.net.Socket').implementation = function (chain, authType, socket) {
            return;
        };
        X509ExtendedTrustManager.checkServerTrusted.overload('[Ljava.security.cert.X509Certificate;', 'java.lang.String', 'javax.net.ssl.SSLEngine').implementation = function (chain, authType, engine) {
            return;
        };
        log('X509ExtendedTrustManager.checkServerTrusted hooked');
    } catch (e) { log('X509ExtendedTrustManager hook error: ' + e); }

    // ---- 4. Default TrustManager checkServerTrusted via factory ----
    try {
        var TMF = Java.use('javax.net.ssl.TrustManagerFactory$1'); // wrapper sometimes
    } catch (e) {}

    // ---- 5. HttpsURLConnection default hostname verifier ----
    try {
        var HttpsURLConn = Java.use('javax.net.ssl.HttpsURLConnection');
        HttpsURLConn.setDefaultHostnameVerifier.implementation = function (v) {
            // keep whatever is set, but we also patch verify below
            return this.setDefaultHostnameVerifier(v);
        };
        log('HttpsURLConnection hooked');
    } catch (e) {}

    // ---- 6. OkHttp HostnameVerifier ----
    try {
        var OkHostnameVerifier = Java.use('okhttp3.internal.tls.OkHostnameVerifier');
        OkHostnameVerifier.verify.overload('java.lang.String', 'javax.net.ssl.SSLSession').implementation = function () {
            return true;
        };
        OkHostnameVerifier.verify.overload('java.lang.String', 'java.security.cert.X509Certificate').implementation = function () {
            return true;
        };
        log('OkHostnameVerifier hooked');
    } catch (e) { log('OkHostnameVerifier not found: ' + e); }

    // ---- 7. SSLContext.init -> inject permissive trust manager ----
    try {
        var X509TrustManager = Java.use('javax.net.ssl.X509TrustManager');
        var PermissiveTM = Java.registerClass({
            name: 'com.mitm.PermissiveTrustManager',
            implements: [X509TrustManager],
            methods: {
                checkClientTrusted: function (chain, authType) {},
                checkServerTrusted: function (chain, authType) {},
                getAcceptedIssuers: function () { return []; }
            }
        });
        var SSLContext = Java.use('javax.net.ssl.SSLContext');
        SSLContext.init.overload('[Ljavax.net.ssl.KeyManager;', '[Ljavax.net.ssl.TrustManager;', 'java.security.SecureRandom').implementation = function (km, tm, sr) {
            // log('SSLContext.init patched');
            return this.init(km, [PermissiveTM.$new()], sr);
        };
        log('SSLContext.init hooked');
    } catch (e) { log('SSLContext hook error: ' + e); }

    // ---- 8. Network security config / CertPathValidator last resort ----
    try {
        var CPV = Java.use('sun.security.provider.certpath.SunCertPathBuilder');
    } catch (e) {}

    log('all hooks installed');
});
