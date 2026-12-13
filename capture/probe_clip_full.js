Java.perform(function () {
  Java.scheduleOnMainThread(function () {
    try {
      const ctx = Java.use('android.app.ActivityThread').currentApplication();
      const CBM = Java.use('android.content.ClipboardManager');
      const mgr = Java.cast(ctx.getSystemService('clipboard'), CBM);
      const clip = mgr.getPrimaryClip();
      const txt = clip !== null && clip.getItemCount() > 0 ? clip.getItemAt(0).getText().toString() : '';
      send(txt);
    } catch (e) { send(''); }
  });
});
