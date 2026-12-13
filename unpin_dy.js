// 抖音极速版 SSL 绕过:Java + Native(BoringSSL 静态链接,按模块扫描)
const hookedModules = new Set();
// 永远返回 OK 的 BoringSSL 自定义校验回调
const alwaysOk = new NativeCallback(function (ssl, out, user) { return 1; }, 'int', ['pointer', 'pointer', 'pointer']);
// X509_STORE_CTX 版校验回调:永远 OK
const x509Ok = new NativeCallback(function (ctx, user) { return 1; }, 'int', ['pointer', 'pointer']);

function hookModule(m) {
  if (hookedModules.has(m.name + m.path)) return;
  hookedModules.add(m.name + m.path);
  let hits = [];
  try {
    m.enumerateExports().forEach(e => {
      if (e.type !== 'function') return;
      if (e.name === 'SSL_CTX_set_verify') {
        Interceptor.attach(e.address, {
          onEnter: function (args) { args[1] = ptr(0); } // SSL_VERIFY_NONE
        });
        hits.push('SSL_CTX_set_verify@' + m.name);
      } else if (e.name === 'SSL_set_verify') {
        Interceptor.attach(e.address, {
          onEnter: function (args) { args[1] = ptr(0); }
        });
        hits.push('SSL_set_verify@' + m.name);
      } else if (e.name === 'SSL_get_verify_result') {
        Interceptor.attach(e.address, { onLeave: function (rv) { rv.replace(ptr(0)); } });
        hits.push('SSL_get_verify_result@' + m.name);
      } else if (e.name === 'X509_verify_cert') {
        Interceptor.attach(e.address, { onLeave: function (rv) { rv.replace(ptr(1)); } });
        hits.push('X509_verify_cert@' + m.name);
      } else if (e.name === 'SSL_CTX_set_custom_verify' || e.name === 'SSL_set_custom_verify') {
        // 替换校验回调为永远 OK
        Interceptor.attach(e.address, {
          onEnter: function (args) { args[2] = alwaysOk; }
        });
        hits.push(e.name + '@' + m.name);
      } else if (e.name === 'SSL_CTX_set_cert_verify_callback' || e.name === 'SSL_set_cert_verify_callback') {
        Interceptor.attach(e.address, {
          onEnter: function (args) { args[1] = x509Ok; }
        });
        hits.push(e.name + '@' + m.name);
      } else if (e.name === 'Cronet_VerifyResult_is_issued_by_known_root_get') {
        // Cronet 信任标志:永远为真
        Interceptor.attach(e.address, { onLeave: function (rv) { rv.replace(ptr(1)); } });
        hits.push('cronet known_root@' + m.name);
      } else if (e.name === 'Cronet_VerifyResult_Create') {
        // 缓存创建函数,用于自造"可信"结果
        globalThis.__cronetResultCreate = e.address;
        hits.push('cronet Result_Create@' + m.name);
      } else if (e.name === 'Cronet_VerifyResult_is_issued_by_known_root_set') {
        globalThis.__cronetKnownRootSet = e.address;
        hits.push('cronet known_root_set@' + m.name);
      } else if (e.name === 'Cronet_CertVerify_DoVerifyV2') {
        Interceptor.attach(e.address, {
          onEnter: function (args) { this.handle = args[0]; this.params = args[1]; },
          onLeave: function (rv) {
            try {
              if (globalThis.__cronetResultCreate && globalThis.__cronetKnownRootSet) {
                var good = new NativeFunction(globalThis.__cronetResultCreate, 'pointer', [])();
                new NativeFunction(globalThis.__cronetKnownRootSet, 'void', ['pointer', 'int'])(good, 1);
                rv.replace(good);
              }
            } catch (err) {}
          }
        });
        hits.push('cronet DoVerifyV2@' + m.name);
      }
    });
  } catch (e) {}
  if (hits.length) send('native: ' + hits.join(', '));
}

function doNativeHooks() {
  Process.enumerateModules().forEach(hookModule);
  // 钩 dlopen:目标库一加载就立即 hook,消除重扫竞态
  ["dlopen", "android_dlopen_ext"].forEach(n => {
    try {
      const a = Module.findExportByName(null, n);
      if (a) {
        Interceptor.attach(a, {
          onLeave: function (rv) {
            try { Process.enumerateModules().forEach(hookModule); } catch (e) {}
          }
        });
        send('dlopen hooked: ' + n);
      }
    } catch (e) {}
  });
  if (typeof Process.setModuleLoadListener === 'function') {
    Process.setModuleLoadListener({
      onLoaded: function (m) { hookModule(m); },
      onUnloaded: function () {}
    });
    send('native module listener installed');
  } else {
    // frida 16 无模块监听,定时重扫新加载的库
    setInterval(function () { Process.enumerateModules().forEach(hookModule); }, 2000);
    send('native rescan timer installed');
  }
  send('native hooks done');
}

function doJavaHooks() {
  Java.perform(function () {
    try {
      const TMI = Java.use('com.android.org.conscrypt.TrustManagerImpl');
      const Arrays = Java.use('java.util.Arrays');
      TMI.checkTrustedRecursive.implementation = function (certs) { return Arrays.asList(certs); };
      TMI.verifyChain.implementation = function (chain) { return chain; };
      send('java: TrustManagerImpl bypassed');
    } catch (e) {}
    try {
      const CP = Java.use('okhttp3.CertificatePinner');
      CP.check.overload('java.lang.String', 'java.util.List').implementation = function () {};
      CP.check.overload('java.lang.String', '[Ljava.security.cert.Certificate;').implementation = function () {};
      send('java: okhttp pinner bypassed');
    } catch (e) {}
  });
}

let tries = 0;
(function waitJava() {
  if (typeof Java !== 'undefined' && Java.available) { doJavaHooks(); doNativeHooks(); return; }
  if (++tries > 60) { doNativeHooks(); send('Java never available, native only'); return; }
  setTimeout(waitJava, 500);
})();