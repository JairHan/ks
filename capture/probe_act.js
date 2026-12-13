Java.perform(function () {
  try {
    const act = Java.use('android.app.ActivityThread').currentActivity();
    send('currentActivity -> ' + (act ? act.getClass().getName() : 'null'));
  } catch (e) {
    send('currentActivity ERR: ' + e.message);
  }
});
