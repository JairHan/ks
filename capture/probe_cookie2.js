Java.perform(function () {
  const CM = Java.use('android.webkit.CookieManager').getInstance();
  ['https://api26-normal-lf.amemv.com/', 'https://www.amemv.com/', 'https://api.amemv.com/', 'https://aweme.snssdk.com/'].forEach(function (u) {
    const c = CM.getCookie(u);
    send(u + ' ->\n' + c);
  });
});
