package com.aibiseo.assistant;

import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.media.MediaPlayer;
import android.media.RingtoneManager;
import android.media.ToneGenerator;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;

import java.io.IOException;

/**
 * 알람 소리를 직접 낸다. 알림에 붙은 소리는 폰이 무음이면 같이 꺼지는데(삼성), 알람은 무음이어도 울려야 해서다.
 * 시계 앱처럼 '알람' 음량으로 울리고, 끄기를 누르거나 1분이 지나면 멈춘다. (방해 금지에서 알람을 막아 두면 그건 따른다)
 */
public class AlarmService extends Service {
    private static final String STOP = "stop";
    private static final long RING_MS = 60 * 1000;

    private static PowerManager.WakeLock wake;
    private static volatile boolean ringing;

    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable timeUp = () -> finish(true);
    private MediaPlayer player;
    private ToneGenerator tone;
    private AudioFocusRequest focus;
    private int code;
    private String title;

    /** 울리기 시작. 폰이 뒤에서 시작하는 걸 막으면(정확한 알람 허락이 없을 때) false */
    static boolean start(Context ctx, int code, String title) {
        // 화면이 꺼져 있을 때 소리가 나기 전에 폰이 다시 잠들지 않게
        synchronized (AlarmService.class) {
            if (wake == null) {
                wake = ctx.getApplicationContext().getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "aibiseo:alarm");
                wake.setReferenceCounted(false);
            }
            wake.acquire(RING_MS + 10 * 1000);
        }
        try {
            ctx.startForegroundService(new Intent(ctx, AlarmService.class).putExtra("code", code).putExtra("title", title));
            return true;
        } catch (IllegalStateException blocked) {
            wake.release();
            return false;
        }
    }

    static void stop(Context ctx) {
        if (ringing) ctx.stopService(new Intent(ctx, AlarmService.class));
    }

    static PendingIntent stopIntent(Context ctx) {
        return PendingIntent.getService(ctx, 2, new Intent(ctx, AlarmService.class).setAction(STOP), PendingIntent.FLAG_IMMUTABLE);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null || STOP.equals(intent.getAction())) {
            finish(false);
            return START_NOT_STICKY;
        }
        if (title != null) leaveNotice(); // 울리는 중에 다른 알람이 또 왔다: 앞의 것은 알림으로 남긴다
        code = intent.getIntExtra("code", 1);
        title = intent.getStringExtra("title");
        if (Build.VERSION.SDK_INT >= 34) startForeground(code, Notifier.ringing(this, code, title), ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
        else startForeground(code, Notifier.ringing(this, code, title));
        ringing = true;
        if (player == null && tone == null) play();
        handler.removeCallbacks(timeUp);
        handler.postDelayed(timeUp, RING_MS);
        return START_NOT_STICKY;
    }

    private void play() {
        AudioAttributes attrs = new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build();
        focus = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT).setAudioAttributes(attrs).build();
        getSystemService(AudioManager.class).requestAudioFocus(focus);
        for (int type : new int[] {RingtoneManager.TYPE_ALARM, RingtoneManager.TYPE_RINGTONE}) {
            Uri uri = RingtoneManager.getDefaultUri(type);
            MediaPlayer p = new MediaPlayer();
            try {
                p.setAudioAttributes(attrs);
                p.setDataSource(this, uri);
                p.setLooping(true);
                p.prepare();
                p.start();
                player = p;
                return;
            } catch (IOException | RuntimeException cannotPlay) {
                p.release();
            }
        }
        // 폰을 켜고 잠금을 풀기 전처럼 벨소리 파일을 못 읽을 때: 삑삑 소리라도 낸다
        try {
            tone = new ToneGenerator(AudioManager.STREAM_ALARM, ToneGenerator.MAX_VOLUME);
            tone.startTone(ToneGenerator.TONE_CDMA_ALERT_CALL_GUARD, (int) RING_MS);
        } catch (RuntimeException noAudio) {
            tone = null;
        }
    }

    /** 끄기 버튼이 없는 보통 알림으로 바꿔서 남긴다 */
    private void leaveNotice() {
        stopForeground(STOP_FOREGROUND_DETACH);
        Notifier.rang(this, code, title);
    }

    private void finish(boolean keepNotice) {
        if (keepNotice && title != null) leaveNotice();
        else stopForeground(STOP_FOREGROUND_REMOVE);
        title = null;
        stopSelf();
    }

    @Override
    public void onDestroy() {
        ringing = false;
        handler.removeCallbacks(timeUp);
        if (player != null) player.release();
        if (tone != null) tone.release();
        if (focus != null) getSystemService(AudioManager.class).abandonAudioFocusRequest(focus);
        synchronized (AlarmService.class) {
            if (wake != null && wake.isHeld()) wake.release();
        }
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
