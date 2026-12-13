// 探针: 检查 CronetUrlRequest 构造签名 / 字段, 以及 TTNet 上层请求类
Java.perform(function () {
  const out = [];
  try {
    const R = Java.use('com.ttnet.org.chromium.net.impl.CronetUrlRequest');
    out.push('== CronetUrlRequest.$init overloads ==');
    R.$init.overloads.forEach(function (ov, i) {
      out.push('#' + i + ': ' + ov.argumentTypes.map(function (t) { return t.className; }).join(', '));
    });
    out.push('== fields ==');
    out.push(R.class.getDeclaredFields().map(function (f) {
      return f.getType().getName() + ' ' + f.getName();
    }).join('\n'));
  } catch (e) { out.push('R err: ' + e.message); }

  out.push('== baselib http classes(loaded, 前40个) ==');
  const names = Java.enumerateLoadedClassesSync().filter(function (n) {
    return /baselib\.network\.http/.test(n);
  });
  out.push(names.slice(0, 40).join('\n'));
  out.push('total=' + names.length);

  out.push('== ttnet chromium urlrequest 相关 ==');
  const names2 = Java.enumerateLoadedClassesSync().filter(function (n) {
    return /ttnet\.org\.chromium\.net\./.test(n) && /Request|Builder|Engine/.test(n);
  });
  out.push(names2.slice(0, 30).join('\n'));

  send(out.join('\n'));
});
