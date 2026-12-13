// 探针: TextView.setText 的正确调用方式
Java.perform(function () {
  Java.scheduleOnMainThread(function () {
    const out = [];
    const TextView = Java.use('android.widget.TextView');
    const ActivityThread = Java.use('android.app.ActivityThread');
    let ctx = null;
    try { ctx = ActivityThread.currentApplication(); } catch (e) {}
    out.push('ctx=' + (ctx ? 'ok' : 'null'));

    const tv = TextView.$new(ctx);

    // 1) typeof 检查 cookie 来源
    const CM = Java.use('android.webkit.CookieManager').getInstance();
    const c = CM.getCookie('https://api26-normal-lf.amemv.com/');
    out.push('cookie typeof=' + typeof c + ' len=' + (c ? c.length : 'null'));

    // 2) 直接传 JS 字符串
    try { tv.setText('hello-js-string'); out.push('setText(js) OK'); }
    catch (e) { out.push('setText(js) FAIL: ' + e.message.split('\n')[0]); }

    // 3) 指定 overload 调用
    try { tv.setText.overload('java.lang.CharSequence').call(tv, 'hello-overload'); out.push('setText(overload) OK'); }
    catch (e) { out.push('setText(overload) FAIL: ' + e.message.split('\n')[0]); }

    // 4) Java String 对象
    try { const js = Java.use('java.lang.String').$new('hello-jstring'); tv.setText(js); out.push('setText(jstring) OK'); }
    catch (e) { out.push('setText(jstring) FAIL: ' + e.message.split('\n')[0]); }

    // 5) cookie 直接传
    try { tv.setText(c); out.push('setText(cookie) OK'); }
    catch (e) { out.push('setText(cookie) FAIL: ' + e.message.split('\n')[0]); }

    // 6) setTextIsSelectable / setTextSize 检查
    try { tv.setTextIsSelectable(true); out.push('setTextIsSelectable OK'); }
    catch (e) { out.push('setTextIsSelectable FAIL: ' + e.message.split('\n')[0]); }
    try { tv.setTextSize(2, 13); out.push('setTextSize OK'); }
    catch (e) { out.push('setTextSize FAIL: ' + e.message.split('\n')[0]); }

    // 7) AlertDialog.Builder 基本可用性
    try {
      const b = Java.use('android.app.AlertDialog$Builder').$new(ctx);
      b.setTitle('t'); b.setMessage('m');
      out.push('AlertDialog.Builder OK');
    } catch (e) { out.push('AlertDialog.Builder FAIL: ' + e.message.split('\n')[0]); }

    send(out.join('\n'));
  });
});
