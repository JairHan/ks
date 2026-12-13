// 探针: 从 Java 侧 CronetUrlRequest Builder/构造函数抓请求 URL
let urls = [], luckycat = [];

function tryHookBuilder() {
  try {
    const B = Java.use('com.ttnet.org.chromium.net.impl.CronetUrlRequest$Builder');
    B.$init.overloads.forEach(function (ov) {
      try {
        ov.implementation = function () {
          for (let i = 0; i < arguments.length; i++) {
            const a = arguments[i];
            if (typeof a === 'string' && a.indexOf('http') === 0) urls.push(a);
          }
          return ov.apply(this, arguments);
        };
      } catch (e) {}
    });
    send('hooked Builder.$init, overloads=' + B.$init.overloads.length);
    return true;
  } catch (e) { send('Builder miss: ' + e.message); return false; }
}

function tryHookRequest() {
  try {
    const R = Java.use('com.ttnet.org.chromium.net.impl.CronetUrlRequest');
    R.$init.overloads.forEach(function (ov) {
      try {
        ov.implementation = function () {
          for (let i = 0; i < arguments.length; i++) {
            const a = arguments[i];
            if (typeof a === 'string' && a.indexOf('http') === 0) urls.push(a);
          }
          return ov.apply(this, arguments);
        };
      } catch (e) {}
    });
    send('hooked CronetUrlRequest.$init, overloads=' + R.$init.overloads.length);
    return true;
  } catch (e) { send('Request miss: ' + e.message); return false; }
}

Java.perform(function () {
  tryHookBuilder();
  tryHookRequest();
  setInterval(function () {
    while (urls.length) {
      const u = urls.shift();
      if (u.indexOf('/luckycat/') >= 0) luckycat.push(u);
    }
    send('stats total=' + (luckycat.length) + ' luckycat=' + luckycat.length);
    if (luckycat.length) {
      const u = luckycat[luckycat.length - 1];
      send('path=' + u.split('?')[0].substring(0, 90));
      const q = u.split('?')[1] || '';
      send('query_len=' + q.length + ' head=' + q.substring(0, 120));
    }
  }, 4000);
});
