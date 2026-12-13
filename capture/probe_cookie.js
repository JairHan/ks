// 探针: 找出抖音极速版里 Cookie 的最佳获取点
function log(m) { send('probe: ' + m); }

function tryHook(name, onHooked) {
  try {
    const C = Java.use(name);
    onHooked(C);
    log('hooked ' + name);
    return true;
  } catch (e) {
    log('miss ' + name + ' -> ' + e.message);
    return false;
  }
}

let cookieSeen = 0;
function noteCookie(where, url, value) {
  cookieSeen++;
  if (cookieSeen <= 6) {
    log(where + ' url=' + (url || '?') + ' cookie_len=' + (value ? value.length : 0) + ' head=' + (value || '').substring(0, 120));
  }
}

Java.perform(function () {
  // 1. TTNet Cronet 请求头注入点(shaded 包名)
  tryHook('com.bytedance.frameworks.baselib.network.http.cronet.impl.CronetUrlRequest$Builder', function (B) {
    B.addHeader.overload('java.lang.String', 'java.lang.String').implementation = function (n, v) {
      if (n && n.toLowerCase() === 'cookie') noteCookie('ttnet-addHeader', this.__url || '', v);
      return this.addHeader(n, v);
    };
    // 记录 URL: 构造函数第二参数通常是 url
    B.$init.overloads.forEach(function (ov) {
      try {
        ov.implementation = function () {
          for (let i = 0; i < arguments.length; i++) {
            if (typeof arguments[i] === 'string' && arguments[i].indexOf('http') === 0) { this.__url = arguments[i]; }
          }
          return ov.apply(this, arguments);
        };
      } catch (e) {}
    });
  });

  // 2. 未 shaded 的 Cronet
  tryHook('org.chromium.net.impl.CronetUrlRequest$Builder', function (B) {
    B.addHeader.overload('java.lang.String', 'java.lang.String').implementation = function (n, v) {
      if (n && n.toLowerCase() === 'cookie') noteCookie('chromium-addHeader', '', v);
      return this.addHeader(n, v);
    };
  });

  // 3. OkHttp(部分 H5/上传请求)
  tryHook('okhttp3.Request$Builder', function (B) {
    B.header.overload('java.lang.String', 'java.lang.String').implementation = function (n, v) {
      if (n && n.toLowerCase() === 'cookie') noteCookie('okhttp-header', '', v);
      return this.header(n, v);
    };
    B.addHeader.overload('java.lang.String', 'java.lang.String').implementation = function (n, v) {
      if (n && n.toLowerCase() === 'cookie') noteCookie('okhttp-addHeader', '', v);
      return this.addHeader(n, v);
    };
  });

  // 4. 系统 CookieManager 直接读
  try {
    const CM = Java.use('android.webkit.CookieManager');
    const inst = CM.getInstance();
    ['https://www.amemv.com/', 'https://api26-normal-lf.amemv.com/', 'https://www.douyin.com/', 'https://www.ixigua.com/'].forEach(function (u) {
      const c = inst.getCookie(u);
      log('webview-cookie ' + u + ' -> len=' + (c ? c.length : 0) + ' head=' + (c || '').substring(0, 120));
    });
  } catch (e) { log('webview-cookie err ' + e.message); }

  // 5. 枚举已加载的 Cookie 相关类(找 TTNet 自有 CookieStore)
  const hits = [];
  Java.enumerateLoadedClassesSync().forEach(function (n) {
    if (/cookie/i.test(n) && /bytedance|ss\.android|ttnet|frameworks/.test(n)) hits.push(n);
  });
  log('cookie-classes: ' + hits.slice(0, 40).join(' , '));
});

log('probe installed');
