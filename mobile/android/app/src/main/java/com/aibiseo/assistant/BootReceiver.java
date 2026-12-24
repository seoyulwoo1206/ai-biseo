package com.aibiseo.assistant;

import android.app.AlarmManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.provider.Settings;

/**
 * 폰을 켜면: 남은 알람을 다시 걸고, '폰 켤 때 캐릭터 띄우기'를 켜 둔 경우 캐릭터를 다시 띄운다.
 * 앱을 새 버전으로 바꾸거나 정확한 알람을 허락했을 때도 알람을 다시 건다.
 */
public class BootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context ctx, Intent intent) {
        String action = intent.getAction();
        boolean boot = Intent.ACTION_BOOT_COMPLETED.equals(action);
        if (boot
                || Intent.ACTION_LOCKED_BOOT_COMPLETED.equals(action)
                || Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)
                || AlarmManager.ACTION_SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED.equals(action)) {
            AlarmReceiver.restore(ctx);
        }
        if (!boot) return;
        if (Prefs.autoStart(ctx) && Settings.canDrawOverlays(ctx)) OverlayService.start(ctx);
    }
}
