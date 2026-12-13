Java.perform(function () {
  const found = [];
  Java.choose('android.app.Activity', {
    onMatch: function (a) {
      try {
        let focus = false;
        try { focus = a.hasWindowFocus(); } catch (e) {}
        found.push(a.getClass().getName() + (focus ? ' [FOCUSED]' : ''));
      } catch (e) {}
    },
    onComplete: function () { send('activities:\n' + found.join('\n')); },
  });
});
