// ============================================================
// 抖音极速版 热补丁: 打开 App 自动弹出 Cookie 弹窗(脚本格式)
// ------------------------------------------------------------
// 功能:
//   - App 打开后自动弹出弹窗(等待主界面 MainActivity 出现)
//   - 复制内容 = 「cookie#query」, 即 抖音极速版.js 脚本账号格式
//     (DYCK1=cookie#query, ts/_rticket 脚本会自动刷新)
//     * cookie  ← 系统 CookieManager(TTNet 已同步, 含登录态)
//     * query   ← 钩 TTNet Cronet 请求构造, 抓 /luckycat/ 请求的参数串
//                 优先级: task/done/read > task/page > 其他 luckycat
//   - 点「📋 复制」→ 写入剪贴板 + Toast 提示 + 自动关闭弹窗
//   - 点「✖ 关闭」→ 直接关闭
//   - 登录态变化或抓到更优 query 时自动再弹一次
// ------------------------------------------------------------
// 用法(三选一):
//   python3 dy_popup_runner.py              # App 运行中则附加, 否则冷启动注入(推荐)
//   python3 dy_popup_runner.py --spawn      # 强制 force-stop 后冷启动注入
//   frida -U -f com.ss.android.ugc.aweme.lite -l dy_cookie_popup.js
//   frida -U -n 抖音极速版 -l dy_cookie_popup.js
// ------------------------------------------------------------
// 可在下方 CFG 调整域名/等待时长等参数。
// 注意: 本 ROM 下 frida 的 JS 字符串→CharSequence、数字→int 重载匹配不可靠,
//       所有 Java 调用均显式 overload().call() 或包成 java.lang.String。
// ============================================================

var CFG = {
  // 依次尝试读取的 Cookie 域名, 优先返回含 sessionid= 的那一份
  cookieUrls: [
    'https://api26-normal-lf.amemv.com/', // luckycat 任务接口域名(刷金币脚本用)
    'https://api.amemv.com/',
    'https://www.amemv.com/',
    'https://aweme.snssdk.com/',
  ],
  mainHint: 'MainActivity',  // 等待包含该关键字的 Activity 出现后再弹
  mainWaitMs: 25000,         // 冷启动等待主界面最长时间, 超时后挂哪个界面就弹在哪
  cookieWaitMs: 120000,      // 等 Cookie 就绪最长时间, 超时后弹"空 Cookie"提示
  queryWaitMs: 90000,        // 等 luckycat query 最长时间, 超时后弹"仅 Cookie"提示
  pollMs: 1500,              // 轮询间隔
  reshownCooldownMs: 8000,   // 重复弹窗(升级 query/登录态变化)的最小间隔
  rearmOnCookieChange: true,
};

var state = {
  startedAt: 0,
  shown: false,
  shownText: null,
  shownKey: null,
  shownWithQuery: false,
  lastShowAt: 0,
  lastAttemptAt: 0,
  dialog: null,
  topActivity: null, // onResume hook 抓到的最近一个 Activity(Java.retain)
};

var Str = null; // java.lang.String 缓存: 本 ROM 下 JS 字符串直接传 CharSequence 参数会匹配失败
var hookInstalled = false;

// ---- query 捕获(优先级: task/done/read > task/page > 其他 luckycat) ----
var queryState = { best: null, bestScore: 0, any: null };

function log(m) { send('[cookie-popup] ' + m); }

function J(s) { return Str.$new(String(s)); }

function dp(ctx, v) {
  try { return Math.round(v * ctx.getResources().getDisplayMetrics().density); }
  catch (e) { return v * 2; }
}

function noteLuckycatUrl(url) {
  const qi = url.indexOf('?');
  if (qi < 0) return;
  const path = url.substring(0, qi);
  if (path.indexOf('/luckycat/') < 0) return;
  const q = url.substring(qi + 1);
  if (!q) return;
  let score = 1;
  if (path.indexOf('task/done/read') >= 0) score = 3;
  else if (path.indexOf('task/page') >= 0) score = 2;
  if (!queryState.any) queryState.any = q;
  if (score > queryState.bestScore) {
    queryState.bestScore = score;
    queryState.best = q;
    log('query captured: ' + path.substring(path.indexOf('/luckycat/')) + ' len=' + q.length + ' score=' + score);
  }
}

// 钩 TTNet Cronet 请求构造: com.ttnet.org.chromium.net.impl.CronetUrlRequest
// $init 第 2 个参数即完整请求 URL; 类未加载时由 tick() 重试安装
function ensureRequestHook() {
  if (hookInstalled) return;
  try {
    const R = Java.use('com.ttnet.org.chromium.net.impl.CronetUrlRequest');
    R.$init.overloads.forEach(function (ov) {
      try {
        ov.implementation = function () {
          try {
            for (let i = 0; i < arguments.length; i++) {
              const a = arguments[i];
              if (typeof a === 'string' && a.indexOf('/luckycat/') > 0) noteLuckycatUrl(a);
            }
          } catch (e) {}
          return ov.apply(this, arguments);
        };
      } catch (e) {}
    });
    hookInstalled = true;
    log('hooked CronetUrlRequest.$init (query capture)');
  } catch (e) { /* 类未加载, 稍后重试 */ }
}

function currentQuery() { return queryState.best || queryState.any; }

// ---- Cookie 读取(仅主线程调用) ----
function readCookieSync() {
  let inst;
  try { inst = Java.use('android.webkit.CookieManager').getInstance(); }
  catch (e) { return null; }
  let best = null;
  for (let i = 0; i < CFG.cookieUrls.length; i++) {
    let c = null;
    try { c = inst.getCookie(CFG.cookieUrls[i]); } catch (e) {}
    if (c && c.length) {
      if (!best) best = c;
      if (c.indexOf('sessionid=') >= 0) { best = c; break; }
    }
  }
  return best || '';
}

function pickVar(c, name) {
  const m = c.match(new RegExp('(?:^|;\\s*)' + name + '=([^;]*)'));
  return m ? m[1] : '';
}

function cookieKey(c) {
  if (!c) return '';
  return ['sessionid', 'sid_guard', 'odin_tt', 'uid_tt']
    .map(function (n) { return pickVar(c, n); }).join('|');
}

// ---- 最终复制内容: 脚本账号格式 cookie#query ----
function buildCopyText(cookie, query) {
  if (!cookie) return '';
  return query ? (cookie + '#' + query) : cookie;
}

// ---- 前台 Activity 获取 ----
function actName(a) { try { return a.getClass().getName(); } catch (e) { return ''; } }

function findFocusedActivity() {
  // 附加模式兜底: 扫堆找当前持有窗口焦点的 Activity(优先主界面)
  let focusedMain = null, focusedAny = null;
  Java.choose('android.app.Activity', {
    onMatch: function (a) {
      try {
        if (!a.hasWindowFocus()) return;
        const n = actName(a);
        if (n.indexOf(CFG.mainHint) >= 0) { if (!focusedMain) focusedMain = a; }
        else if (!focusedAny) focusedAny = a;
      } catch (e) {}
    },
    onComplete: function () {},
  });
  return focusedMain || focusedAny;
}

function currentActivity() {
  if (state.topActivity) { try { return state.topActivity; } catch (e) {} }
  try { return findFocusedActivity(); } catch (e) { return null; }
}

function hookResume() {
  try {
    const A = Java.use('android.app.Activity');
    A.onResume.implementation = function () {
      try { state.topActivity = Java.retain(this); } catch (e) {}
      return this.onResume();
    };
    log('hooked Activity.onResume');
  } catch (e) { log('onResume hook failed: ' + e.message); }
}

// ---- 剪贴板 / Toast ----
function copyText(ctx, text) {
  const ClipData = Java.use('android.content.ClipData');
  const CBM = Java.use('android.content.ClipboardManager');
  const mgr = Java.cast(ctx.getSystemService('clipboard'), CBM);
  const clip = ClipData.newPlainText.overload('java.lang.CharSequence', 'java.lang.CharSequence')
    .call(ClipData, J('douyin_lite_account'), J(text));
  mgr.setPrimaryClip(clip);
}

function toast(ctx, s) {
  const T = Java.use('android.widget.Toast');
  T.makeText.overload('android.content.Context', 'java.lang.CharSequence', 'int')
    .call(T, ctx, J(s), 1).show();
}

// ---- 弹窗 ----
function makeClickListener(act) {
  const L = Java.registerClass({
    name: 'DyCookiePopupL' + (Date.now() % 10000000),
    implements: [Java.use('android.content.DialogInterface$OnClickListener')],
    methods: {
      onClick: function (dialog, which) {
        try {
          if (which === -1) { // DialogInterface.BUTTON_POSITIVE → 复制并关闭
            const text = buildCopyText(readCookieSync(), currentQuery());
            if (text) {
              copyText(act, text);
              toast(act, text.indexOf('#') >= 0
                ? '✅ 已复制脚本格式 cookie#query(' + text.length + ' 字符)'
                : '✅ 已复制 Cookie(' + text.length + ' 字符,⚠️ 未捕获 query)');
            } else {
              toast(act, '⚠️ Cookie 为空,未复制');
            }
          }
          try { dialog.dismiss(); } catch (e) {}
          state.dialog = null;
        } catch (e) { log('onClick error: ' + (e.stack || e.message)); }
      },
    },
  });
  return L.$new();
}

function showDialog(act, text, hasQuery) {
  const ctx = act;
  const tv = Java.use('android.widget.TextView').$new(ctx);
  tv.setText(J(text || '未读取到 Cookie(未登录或域名不匹配)'));
  tv.setTextIsSelectable(true); // 也可手动长按选择
  tv.setTextSize(2, 13);        // COMPLEX_UNIT_SP
  tv.setPadding.overload('int', 'int', 'int', 'int')
    .call(tv, dp(ctx, 16), dp(ctx, 8), dp(ctx, 16), dp(ctx, 8));
  try { tv.setMovementMethod(Java.use('android.text.method.ScrollingMovementMethod').getInstance()); } catch (e) {}

  const sv = Java.use('android.widget.ScrollView').$new(ctx);
  sv.addView.overload('android.view.View').call(sv, tv);

  const b = Java.use('android.app.AlertDialog$Builder').$new(ctx);
  const listener = makeClickListener(act);
  const title = hasQuery
    ? '🎵 抖音极速版 cookie#query(' + (text ? text.length : 0) + ' 字符)'
    : '🎵 抖音极速版 Cookie(' + (text ? text.length : 0) + ' 字符,未捕获 Query)';
  b.setTitle.overload('java.lang.CharSequence').call(b, J(title));
  b.setView.overload('android.view.View').call(b, sv);
  const ocl = 'android.content.DialogInterface$OnClickListener';
  b.setPositiveButton.overload('java.lang.CharSequence', ocl).call(b, J('📋 复制'), listener);
  b.setNegativeButton.overload('java.lang.CharSequence', ocl).call(b, J('✖ 关闭'), listener);
  b.setCancelable.overload('boolean').call(b, true);

  state.dialog = b.show();
  log('dialog shown, text_len=' + (text ? text.length : 0) + ' hasQuery=' + hasQuery);
}

// ---- 轮询触发 ----
function tick() {
  Java.scheduleOnMainThread(function () {
    try {
      ensureRequestHook();
      if (state.dialog) return;

      const act = currentActivity();
      if (!act) return;
      const waited = Date.now() - state.startedAt;
      const isMain = actName(act).indexOf(CFG.mainHint) >= 0;
      if (!isMain && waited <= CFG.mainWaitMs) return; // 冷启动先等主界面
      if (Date.now() - state.lastAttemptAt < 3000) return; // 失败重试节流
      state.lastAttemptAt = Date.now();

      const cookie = readCookieSync();
      const query = currentQuery();

      if (!state.shown) {
        if (!cookie && waited <= CFG.cookieWaitMs) return;   // 先等 Cookie 就绪
        if (!query && waited <= CFG.queryWaitMs) return;     // 再等 luckycat query
        const text = buildCopyText(cookie, query);
        try {
          showDialog(act, text, !!query);
          state.shown = true;
          state.shownText = text;
          state.shownKey = cookieKey(cookie);
          state.shownWithQuery = !!query;
          state.lastShowAt = Date.now();
        } catch (e) { log('showDialog failed: ' + e.message.split('\n')[0]); }
        return;
      }

      // 重新弹窗: 登录态变化 或 之前没等到 query 现在抓到了
      const key = cookieKey(cookie);
      const upgraded = !state.shownWithQuery && !!query;
      const changed = CFG.rearmOnCookieChange && key !== state.shownKey;
      if ((upgraded || changed) && cookie &&
          Date.now() - state.lastShowAt >= CFG.reshownCooldownMs) {
        const text = buildCopyText(cookie, query);
        try {
          showDialog(act, text, !!query);
          state.shownText = text;
          state.shownKey = key;
          state.shownWithQuery = !!query;
          state.lastShowAt = Date.now();
        } catch (e) { log('reshow failed: ' + e.message.split('\n')[0]); }
      }
    } catch (e) { log('tick error: ' + e.message); }
  });
}

// ---- 入口 ----
Java.perform(function () {
  Str = Java.use('java.lang.String');
  state.startedAt = Date.now();
  hookResume();
  ensureRequestHook();
  setInterval(tick, CFG.pollMs);
  log('hot patch loaded, waiting for ' + CFG.mainHint + ' + luckycat query ...');
});
