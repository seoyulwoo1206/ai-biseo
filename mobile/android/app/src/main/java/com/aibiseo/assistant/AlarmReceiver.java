package com.aibiseo.assistant;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;

import org.json.JSONException;
import org.json.JSONObject;

import java.util.Map;

/**
 * 비서한테 맞춘 알람·타이머: 앱이 꺼져 있어도 폰이 대신 울려 준다.
 * 폰을 껐다 켜면 안드로이드가 알람을 모두 잊어버려서, 맞춘 것을 따로 적어 두었다가 다시 건다 (BootReceiver).
 */
public class AlarmReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context ctx, Intent intent) {
        String action = intent.getAction();
        if (action != null && action.startsWith("alarm:")) store(ctx).edit().remove(action.substring(6)).apply();
        String title = intent.getStringExtra("title");
        if (title == null) title = "알람 시간이야! ⏰";
        int code = intent.getIntExtra("code", 1);
        if (!AlarmService.start(ctx, code, title)) Notifier.show(ctx, Notifier.CH_ALARM, code, title, "AI 비서가 알려 줘요");
    }

    private static PendingIntent pending(Context ctx, String id, String title) {
        Intent i = new Intent(ctx, AlarmReceiver.class);
        i.setAction("alarm:" + id);
        int code = code(id);
        i.putExtra("title", title);
        i.putExtra("code", code);
        return PendingIntent.getBroadcast(ctx, code, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    /** 폰을 켜고 잠금을 풀기 전에도 읽을 수 있는 저장소 (밤에 폰이 저절로 다시 켜져도 아침 알람이 울리게) */
    private static SharedPreferences store(Context ctx) {
        return ctx.createDeviceProtectedStorageContext().getSharedPreferences("alarms", Context.MODE_PRIVATE);
    }

    /** 정한 시각에 딱 맞춰 울릴 수 있는지 ('알람 및 리마인더' 허락) */
    static boolean canExact(Context ctx) {
        return Build.VERSION.SDK_INT < 31 || ctx.getSystemService(AlarmManager.class).canScheduleExactAlarms();
    }

    static void schedule(Context ctx, String id, long at, String title) {
        try {
            store(ctx).edit().putString(id, new JSONObject().put("at", at).put("title", title).toString()).apply();
        } catch (JSONException ignored) {
            // 글자와 숫자뿐이라 생기지 않는다
        }
        set(ctx, id, at, title);
    }

    /** 적어 둔 알람을 다시 건다: 폰을 다시 켰을 때, 앱을 새로 깔았을 때, 정확한 알람 허락이 바뀌었을 때 */
    static void restore(Context ctx) {
        long now = System.currentTimeMillis();
        for (Map.Entry<String, ?> e : store(ctx).getAll().entrySet()) {
            try {
                JSONObject a = new JSONObject(String.valueOf(e.getValue()));
                long at = a.getLong("at");
                String title = a.optString("title", null);
                if (at > now) {
                    set(ctx, e.getKey(), at, title);
                    continue;
                }
                store(ctx).edit().remove(e.getKey()).apply();
                // 꺼져 있는 동안 지나간 알람: 얼마 안 됐으면 지금이라도 알려 준다 (앱을 켤 때와 같은 10분)
                if (now - at < 10 * 60 * 1000) Notifier.show(ctx, Notifier.CH_ALARM, code(e.getKey()), title == null ? "알람 시간이 지났어! ⏰" : title, "폰이 꺼져 있는 동안 지나간 알람이에요");
            } catch (JSONException bad) {
                store(ctx).edit().remove(e.getKey()).apply();
            }
        }
    }

    private static int code(String id) {
        return 1000 + (id.hashCode() & 0xffff);
    }

    private static void set(Context ctx, String id, long at, String title) {
        AlarmManager am = ctx.getSystemService(AlarmManager.class);
        PendingIntent p = pending(ctx, id, title);
        if (canExact(ctx)) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, p);
        else am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, p);
    }

    static void cancel(Context ctx, String id) {
        store(ctx).edit().remove(id).apply();
        ctx.getSystemService(AlarmManager.class).cancel(pending(ctx, id, null));
    }
}
