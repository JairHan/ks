Java.perform(function () {
  Java.scheduleOnMainThread(function () {
    try {
      const ctx = Java.use('android.app.ActivityThread').currentApplication();
      const CBM = Java.use('android.content.ClipboardManager');
      const mgr = Java.cast(ctx.getSystemService('clipboard'), CBM);
      const clip = mgr.getPrimaryClip();
      if (clip !== null && clip.getItemCount() > 0) {
        const item = clip.getItemAt(0);
        let txt = '';
        try { txt = item.getText().toString(); } catch (e) { txt = '(getText 失败: ' + e.message + ')'; }
        send('clip_len=' + txt.length + '\nhead=' + txt.substring(0, 100) + '\ntail=' + txt.substring(Math.max(0, txt.length - 80)));
      } else {
        send('clip is null/empty');
      }
    } catch (e) { send('ERR ' + e.message); }
  });
});
