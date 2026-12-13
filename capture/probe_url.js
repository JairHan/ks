// 探针: 验证 Cronet_UrlRequest_InitWithParams 能否抓到请求 URL
let luckycat = [], other = 0;

function hookInitWithParams() {
  const addr = Module.findExportByName(null, 'Cronet_UrlRequest_InitWithParams');
  if (!addr) { send('symbol not found'); return false; }
  Interceptor.attach(addr, {
    onEnter: function (args) {
      try {
        let url = '';
        try { url = args[2].readCString(); } catch (e) {}
        if (!url || url.indexOf('http') !== 0) {
          try { url = args[1].readCString(); } catch (e2) {}
        }
        if (!url || url.indexOf('http') !== 0) return;
        if (url.indexOf('/luckycat/') >= 0) {
          luckycat.push(url);
        } else {
          other++;
        }
      } catch (e) {}
    },
  });
  send('hooked Cronet_UrlRequest_InitWithParams @ ' + addr);
  return true;
}

hookInitWithParams();

// 兜底: 枚举 Java 侧 CronetUrlRequest 相关类名
setTimeout(function () {
  Java.perform(function () {
    const names = Java.enumerateLoadedClassesSync().filter(function (n) {
      return /CronetUrlRequest/.test(n);
    });
    send('java CronetUrlRequest classes: ' + names.slice(0, 10).join(' , '));
  });
}, 2000);

setInterval(function () {
  send('stats: luckycat=' + luckycat.length + ' other=' + other);
  if (luckycat.length) {
    const u = luckycat[luckycat.length - 1];
    send('last luckycat path=' + u.split('?')[0]);
    const q = u.split('?')[1] || '';
    send('query_len=' + q.length + ' head=' + q.substring(0, 150));
  }
}, 5000);
