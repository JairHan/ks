// 探针: 枚举 CronetUrlRequest / UploadDataStream 的方法, 找 body 注入点
Java.perform(function () {
  const out = [];
  try {
    const R = Java.use('com.ttnet.org.chromium.net.impl.CronetUrlRequest');
    out.push('== CronetUrlRequest methods ==');
    R.class.getDeclaredMethods().forEach(function (m) {
      const n = m.getName();
      if (/upload|start|body/i.test(n)) out.push(n + ' -> ' + m.toGenericString());
    });
  } catch (e) { out.push('R err ' + e.message); }

  const names = Java.enumerateLoadedClassesSync().filter(function (n) {
    return /UploadDataStream|UploadDataProvider/.test(n) && /ttnet|chromium/.test(n);
  });
  out.push('== upload classes ==');
  out.push(names.join('\n'));
  names.slice(0, 6).forEach(function (cn) {
    try {
      const C = Java.use(cn);
      C.$init.overloads.forEach(function (ov, i) {
        out.push(cn + '.$init#' + i + '(' + ov.argumentTypes.map(function (t) { return t.className; }).join(', ') + ')');
      });
    } catch (e) {}
  });
  send(out.join('\n'));
});
