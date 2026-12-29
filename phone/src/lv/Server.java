package lv;
import android.app.*;
import android.content.Context;
import android.content.Intent;
import android.net.wifi.WifiManager;
import android.os.*;
import java.io.*;
import java.net.*;
import org.json.JSONObject;

public class Server extends Service {
    static boolean on;
    /* True when the server was started with the app out of sight, after a restart or an update. */
    static volatile boolean micBlocked;
    /* Resting: still listening for the TV, but with no model loaded and nothing kept awake. */
    static volatile boolean resting;
    /* The TV says it is on every 3 minutes. */
    static final long QUIET = 8 * 60000;
    static boolean follows(Context c) { return c.getSharedPreferences("lv", 0).getBoolean("follow", true); }
    final Handler main = new Handler(Looper.getMainLooper());
    final Runnable silence = new Runnable() { public void run() { rest("No word from the TV"); } };
    static volatile String log = "";
    /* Newest first, the last 50 lines, kept in memory only. */
    static synchronized void note(String words) {
        String[] lines = (new java.text.SimpleDateFormat("HH:mm:ss", java.util.Locale.US).format(new java.util.Date())
            + "  " + words.replace('\n', ' ') + "\n" + log).split("\n");
        StringBuilder s = new StringBuilder();
        for (int i = 0; i < lines.length && i < 50; i++) s.append(lines[i]).append('\n');
        log = s.toString();
    }
    ServerSocket socket;
    PowerManager.WakeLock wake;
    WifiManager.WifiLock wifi;
    public IBinder onBind(Intent i) { return null; }

    public int onStartCommand(Intent i, int flags, int id) {
        String action = i == null || i.getAction() == null ? "" : i.getAction();
        if (action.equals("stop")) {
            getSharedPreferences("lv", 0).edit().putBoolean("enabled", false).commit();
            if (on) note("Server stopped");
            on = false;
            stopForeground(true);
            stopSelf();
            return START_NOT_STICKY;
        }
        if (socket != null) {
            if (action.equals("refresh")) {
                if (!follows(this)) wakeUp();
                else if (!resting) heard();
            }
            notice();
            return START_STICKY;
        }
        resting = action.equals("boot") && follows(this);
        micBlocked = i == null || action.equals("boot");
        notice();
        wake = ((PowerManager) getSystemService(POWER_SERVICE)).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "lv");
        wake.setReferenceCounted(false);
        wifi = ((WifiManager) getApplicationContext().getSystemService(WIFI_SERVICE)).createWifiLock(3, "lv");
        wifi.setReferenceCounted(false);
        try {
            socket = new ServerSocket();
            socket.setReuseAddress(true);
            socket.bind(new InetSocketAddress(8098));
        } catch (IOException e) { socket = null; stopSelf(); return START_NOT_STICKY; }
        on = true;
        getSharedPreferences("lv", 0).edit().putBoolean("enabled", true).apply();
        note(resting ? "Server started, waiting for the TV" : "Server started");
        if (!resting) {
            wake.acquire();
            wifi.acquire();
            Main.restore(this);
            heard();
        }
        final ServerSocket mine = socket;
        /* So the TV follows a change of this phone's address. */
        new Thread() { public void run() {
            while (!mine.isClosed()) {
                Pair.touch(getApplicationContext());
                try { Thread.sleep(60000); } catch (InterruptedException e) { return; }
            }
        } }.start();
        new Thread() { public void run() {
            while (!mine.isClosed()) try {
                final Socket c = mine.accept();
                new Thread() { public void run() { handle(c); } }.start();
            } catch (IOException e) { }
        } }.start();
        return START_STICKY;
    }
    /* Posted on every start and change, so a swiped-away notification comes back. */
    void notice() {
        startForeground(1, new Notification.Builder(this).setSmallIcon(android.R.drawable.ic_btn_speak_now)
            .setContentTitle(resting ? "Local Voice waiting for the TV" : "Local Voice server running").setContentText(micBlocked ? "Tap once so the TV can use the mic" : "Port 8098")
            .setOngoing(true)
            .setContentIntent(PendingIntent.getActivity(this, 0, new Intent(this, Main.class), 67108864))
            .setDeleteIntent(PendingIntent.getService(this, 0, new Intent(this, Server.class).setAction("show"), 67108864))
            .addAction(new Notification.Action.Builder(android.R.drawable.ic_menu_close_clear_cancel, "Stop server",
                PendingIntent.getService(this, 0, new Intent(this, Server.class).setAction("stop"), 67108864)).build())
            .build());
    }
    /* Restarts the wait for the next word from the TV. */
    void heard() {
        main.removeCallbacks(silence);
        if (follows(this)) main.postDelayed(silence, QUIET);
    }
    void wakeUp() {
        if (!on) return;
        heard();
        if (!resting) return;
        resting = false;
        wake.acquire();
        wifi.acquire();
        note("TV is on, loading the model");
        Main.restore(this);
        notice();
    }
    void rest(String why) {
        main.removeCallbacks(silence);
        if (!on || resting || !follows(this)) return;
        resting = true;
        note(why + ", model unloaded");
        new Thread() { public void run() {
            synchronized (Engine.class) { if (resting) Engine.unload(); }
        } }.start();
        if (wake.isHeld()) wake.release();
        if (wifi.isHeld()) wifi.release();
        notice();
    }
    void toast(String words) { android.widget.Toast.makeText(this, words, android.widget.Toast.LENGTH_LONG).show(); }
    /* Records for the TV while another app is on screen. A second request cancels. */
    void mic() {
        /* A press while the last one is still recording or sending cancels it. */
        if (Main.cancel()) { Main.tell(getApplicationContext(), "/cancel"); toast("Cancelled"); return; }
        if (checkSelfPermission("android.permission.RECORD_AUDIO") != 0) { toast("Open Local Voice and allow the microphone"); return; }
        final String tv = Pair.tv(this);
        if (Pair.key(this) == null) { toast("Pair with the TV first"); return; }
        final android.content.Context app = getApplicationContext();
        final Main.Phrase p = Main.begin();
        toast("Listening...");
        new Thread() { public void run() {
            Main.listen(app, tv, p);
            if (p.cancelled) return;
            final String result = Main.said;
            /* A successful send is not logged: only what went wrong. */
            if (!result.startsWith("Sent to TV")) note("Mic for the TV: " + result);
            main.post(new Runnable() { public void run() { toast(result); } });
        } }.start();
    }
    static String line(InputStream in) throws IOException {
        StringBuilder s = new StringBuilder();
        for (int c; (c = in.read()) >= 0 && c != '\n' && s.length() < 4000;) if (c != '\r') s.append((char) c);
        return s.toString();
    }
    void handle(Socket c) {
        try {
            c.setSoTimeout(5000);
            DataInputStream in = new DataInputStream(new BufferedInputStream(c.getInputStream()));
            String first = line(in), h;
            int n = 0, code = 200;
            java.util.Map<String, String> headers = new java.util.HashMap<String, String>();
            while (!(h = line(in)).isEmpty()) {
                int at = h.indexOf(':');
                if (at > 0) headers.put(h.substring(0, at).toLowerCase(java.util.Locale.US), h.substring(at + 1).trim());
            }
            if (headers.containsKey("content-length")) n = Integer.parseInt(headers.get("content-length"));
            if (n < 0 || n > 5000000) return;
            byte[] b = new byte[n];
            in.readFully(b);
            String[] parts = first.split(" ");
            if (parts.length < 2) return;
            String method = parts[0], path = parts[1];
            JSONObject o = new JSONObject();
            String from = c.getInetAddress().getHostAddress().replace("::ffff:", ""), nonce = null;
            try {
                String why = Pair.refused(this, headers, method, path, b);
                if (why == null) nonce = headers.get("x-lv-nonce");
                /* Unsigned: only the microphone, asked for by this phone itself. */
                if (why != null && !(path.equals("/mic") && from.equals("127.0.0.1"))) {
                    code = 401; o.put("error", why);
                } else {
                    final boolean off = path.equals("/tv/off");
                    /* Anything else from the TV means that it is on. */
                    main.post(new Runnable() { public void run() { if (off) rest("TV is off"); else wakeUp(); } });
                    if (off || path.equals("/tv/on")) {
                        o.put("ok", true);
                    } else if ((path.equals("/mic") || path.equals("/mic/cancel")) && method.equals("POST")) {
                        /* The TV is told in the answer, so that it can say so. */
                        boolean cancelled = Main.cancel();
                        if (cancelled) {
                            if (why != null) Main.tell(getApplicationContext(), "/cancel");
                            main.post(new Runnable() { public void run() { toast("Cancelled"); } });
                        } else if (path.equals("/mic")) main.post(new Runnable() { public void run() { mic(); } });
                        o.put("ok", true);
                        o.put("cancelled", cancelled);
                    } else if ((path.equals("/mic/hold") || path.equals("/mic/release")) && method.equals("POST")) {
                        /* Posted, so that they run after the press that started the microphone. */
                        final boolean hold = path.equals("/mic/hold");
                        main.post(new Runnable() { public void run() {
                            if (hold) { if (Main.recording) Main.held = true; }
                            else if (Main.held) Main.stop = true;
                        } });
                        o.put("ok", true);
                    } else if (path.equals("/transcribe") && n > 0) {
                        long t = System.currentTimeMillis();
                        o.put("text", Engine.transcribe(b));
                        o.put("ms", System.currentTimeMillis() - t);
                        o.put("model", Engine.loaded);
                        note("Answered by phone (" + o.getString("model").replace("sherpa-onnx-", "").replaceAll("-int8|-20\\d\\d-\\d\\d-\\d\\d", "") + ") in " + o.getLong("ms") + " ms: \"" + o.getString("text") + "\"");
                    } else {
                        boolean ready = !resting && !Engine.loaded.isEmpty();
                        o.put("ready", ready);
                        if (!ready) code = 503;
                        note(from + (ready ? " checked: phone ready" : " checked: no model loaded"));
                    }
                }
            } catch (Exception e) { o.put("error", e.getMessage()); code = 503; note(from + " got an error: " + e.getMessage()); }
            byte[] body = o.toString().getBytes("UTF-8");
            c.getOutputStream().write(("HTTP/1.1 " + code + " OK\r\nContent-Type: application/json\r\nConnection: close\r\nContent-Length: " + body.length + "\r\n"
                + (nonce == null ? "" : "X-LV-Auth: " + Wire.reply(Pair.key(this), "dev", nonce, code, body) + "\r\n") + "\r\n").getBytes());
            c.getOutputStream().write(body);
        } catch (Exception e) {
        } finally { try { c.close(); } catch (IOException e) { } }
    }
    public void onDestroy() {
        if (on) note("Server stopped");
        on = false;
        resting = false;
        main.removeCallbacks(silence);
        try { if (socket != null) socket.close(); } catch (IOException e) { }
        if (wake != null && wake.isHeld()) wake.release();
        if (wifi != null && wifi.isHeld()) wifi.release();
    }
}
