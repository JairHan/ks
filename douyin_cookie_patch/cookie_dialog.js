/*
 * 抖音极速版 Cookie 热补丁 (Frida)
 * ================================================
 * 功能: 打开抖音极速版后自动弹出 Cookie 弹窗,
 *       点击「复制并关闭」复制到剪贴板后关闭弹窗。
 *
 * Cookie 来源:
 *   1) 运行时动态读取应用的 Keva 存储
 *      (files/keva/repo/aweme_feed_cookie_store/*.blk, 键 feed_cookie_key)
 *   2) 读取失败时回退到内置快照 (2026-12-13 抓包)
 *
 * 用法: frida -H 127.0.0.1:8888 -f com.ss.android.ugc.aweme.lite -l cookie_dialog.js
 *       或配合 douyin_cookie_patch.py 使用
 */

'use strict';

var PKG = 'com.ss.android.ugc.aweme.lite';
var KEVA_BLK = '/data/data/' + PKG + '/files/keva/repo/aweme_feed_cookie_store/aweme_feed_cookie_store.blk';
var SHOW_DELAY_MS = 2500;   // 主界面 resume 后延迟弹窗, 避开开屏广告

// 内置快照: 2026-12-13 21:31 抓包 (有效期至 2027-02-10)
var FALLBACK_COOKIES =
    'install_id=2688726127090620; ttreq=1$c8b388a5046251375b1804a3a74446785b018a23; ' +
    'odin_tt=bf3ec9d1c415634cceb2f81257b53af2a70c6317242159d59bc65c79d17fb706705212277942c3fe5d7f3bcb719162eacedfd016a3a44bf093bfc253451a4bec06159d4bfd68aadaebd47a74ae2b430a; ' +
    'store-region=cn-he; store-region-src=uid; ' +
    'uid_tt=a0c2a712a21cc7836b8a205d38460ae2; uid_tt_ss=a0c2a712a21cc7836b8a205d38460ae2; ' +
    'sid_guard=9cad1a527dd02d267c3f8d6d279980df%7C1797163493%7C5106562%7CWed%2C+10-Feb-2027+14%3A34%3A15+GMT; ' +
    'sid_tt=9cad1a527dd02d267c3f8d6d279980df; ' +
    'sessionid=9cad1a527dd02d267c3f8d6d279980df; sessionid_ss=9cad1a527dd02d267c3f8d6d279980df; ' +
    'session_tlb_tag=sttt%7C12%7CnK0aUn3QLSZ8P41tJ5mA3__________9eTUoZ0ll8Yy5S8gXNdqOnLg6DhszUdqHIQR3OzQIFsk%3D; ' +
    'is_staff_user=false; has_biz_token=false; ticket_guard_has_set_public_key=1';

var shown = false;
var lastActivity = null;
var listenerClassesRegistered = false;
var copyListener = null;
var closeListener = null;

/* ---------- Cookie 读取 ---------- */

function readKevaCookies() {
    try {
        var Paths = Java.use('java.nio.file.Paths');
        var Files = Java.use('java.nio.file.Files');
        var JString = Java.use('java.lang.String');
        var path = Paths.get(KEVA_BLK);
        var bytes = Files.readAllBytes(path);
        // ISO-8859-1: 二进制按字节 1:1 映射, 保证 indexOf/substring 偏移一致
        var content = JString.$new(bytes, 'ISO-8859-1').toString();

        // Keva blk 中 Cookie 以明文存于键 feed_cookie_key 的值里。
        // 定位策略: 找包含 sid_guard 的片段, 向前找 install_id= 起点,
        // 向后找 ticket_guard_has_set_public_key=1 终点, 取最长候选。
        var endMarker = 'ticket_guard_has_set_public_key=1';
        var best = null;
        var idx = 0;
        while (true) {
            idx = content.indexOf('sid_guard=', idx);
            if (idx === -1) break;
            var s = content.lastIndexOf('install_id=', idx);
            var e = content.indexOf(endMarker, idx);
            if (s !== -1 && e !== -1) {
                var cand = content.substring(s, e + endMarker.length);
                // 防止跨过二进制脏数据 (正常串 < 1200 字符)
                if (cand.length < 1200 && (!best || cand.length > best.length)) {
                    best = cand;
                }
            }
            idx += 10;
        }
        if (best && best.indexOf('sessionid=') !== -1) {
            return best;
        }
        return null;
    } catch (e) {
        return null;
    }
}

function getCookieText() {
    var live = readKevaCookies();
    if (live) return { text: live, source: '运行时读取 Keva 存储' };
    return { text: FALLBACK_COOKIES, source: '内置快照 (2026-12-13 抓包)' };
}

/* ---------- UI ---------- */

function registerListeners() {
    if (listenerClassesRegistered) return;
    var OnClickListener = Java.use('android.content.DialogInterface$OnClickListener');

    copyListener = Java.registerClass({
        name: 'com.hotpatch.CookieCopyListener' + Date.now(),
        implements: [OnClickListener],
        methods: {
            onClick: function (dialog, which) {
                try {
                    var activity = lastActivity;
                    var ctx = activity ? activity : Java.use('android.app.ActivityThread')
                        .currentApplication().getApplicationContext();
                    var text = getCookieText().text;
                    var ClipData = Java.use('android.content.ClipData');
                    var clip = ClipData.newPlainText('douyin_cookies', text);
                    var cm = ctx.getSystemService('clipboard'); // Context.CLIPBOARD_SERVICE
                    cm.setPrimaryClip(clip);
                    var Toast = Java.use('android.widget.Toast');
                    Toast.makeText(ctx, '已复制 Cookies 到剪贴板 (' + text.length + ' 字符)',
                        Toast.LENGTH_SHORT).show();
                } catch (e) { /* ignore */ }
                try { dialog.dismiss(); } catch (e2) {}
            }
        }
    }).$new();

    closeListener = Java.registerClass({
        name: 'com.hotpatch.CookieCloseListener' + Date.now(),
        implements: [OnClickListener],
        methods: {
            onClick: function (dialog, which) {
                try { dialog.dismiss(); } catch (e) {}
            }
        }
    }).$new();

    listenerClassesRegistered = true;
}

function showDialog(activity) {
    if (shown) return;
    shown = true;
    try {
        registerListeners();
        var data = getCookieText();
        var AlertDialog = Java.use('android.app.AlertDialog');
        var Builder = Java.use('android.app.AlertDialog$Builder');
        var builder = Builder.$new(activity);
        builder.setTitle('抖音极速版 Cookies');
        builder.setMessage(data.text + '\n\n来源: ' + data.source);
        builder.setCancelable(true);
        builder.setPositiveButton('复制并关闭', copyListener);
        builder.setNegativeButton('关闭', closeListener);
        var dialog = builder.create();
        dialog.show();
        send('[hotpatch] 弹窗已显示, cookie 来源: ' + data.source);
    } catch (e) {
        shown = false;
        send('[hotpatch] 弹窗失败: ' + e);
    }
}

function scheduleShow() {
    if (shown) return;
    setTimeout(function () {
        Java.scheduleOnMainThread(function () {
            var act = lastActivity;
            if (act === null) {
                act = findResumedActivity();
            }
            if (act !== null) {
                showDialog(act);
            } else {
                shown = false;
                send('[hotpatch] 未找到可用 Activity, 稍后将随下一次 onResume 弹出');
            }
        });
    }, SHOW_DELAY_MS);
}

/* attach 模式兜底: 反射 ActivityThread 找当前未暂停的 Activity */
function findResumedActivity() {
    try {
        var at = Java.use('android.app.ActivityThread').currentActivityThread();
        var records = at.mActivities.value; // ArrayMap<IBinder, ActivityClientRecord>
        var it = records.values().iterator();
        while (it.hasNext()) {
            var r = it.next();
            var paused = r.paused.value;
            var actField = r.activity.value;
            if (!paused && actField !== null) return actField;
        }
    } catch (e) { /* ignore */ }
    return null;
}

/* ---------- Hook ---------- */

setTimeout(function () {
    Java.perform(function () {
        var Activity = Java.use('android.app.Activity');
        Activity.onResume.overload().implementation = function () {
            var ret = this.onResume();
            try {
                if (this.getPackageName() === PKG) {
                    lastActivity = this;
                    var cls = this.getClass().getName();
                    send('[hotpatch] onResume: ' + cls);
                    if (!shown && cls.toLowerCase().indexOf('main') !== -1) {
                        scheduleShow();
                    }
                }
            } catch (e) { /* ignore */ }
            return ret;
        };
        send('[hotpatch] 已注入: Activity.onResume 钩子就绪, 等待主界面...');

        // attach 模式兜底: 6 秒内没有任何匹配的 onResume 就直接找当前 Activity 弹窗
        setTimeout(function () {
            if (shown || lastActivity !== null) return;
            Java.perform(function () {
                Java.scheduleOnMainThread(function () {
                    if (shown) return;
                    var act = findResumedActivity();
                    if (act !== null) {
                        lastActivity = act;
                        showDialog(act);
                    }
                });
            });
        }, 6000);
    });
}, 500);
