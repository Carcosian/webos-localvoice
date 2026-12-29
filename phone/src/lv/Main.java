package lv;
import android.app.*;
import android.content.*;
import android.media.*;
import android.os.*;
import android.text.*;
import android.view.*;
import android.widget.*;
import java.io.*;
import java.net.*;
import java.util.*;
import org.apache.commons.compress.archivers.tar.*;
import org.apache.commons.compress.compressors.bzip2.BZip2CompressorInputStream;
import org.json.*;

public class Main extends Activity {
    static String status = "", job = "", result = "";
    static boolean busy;
    static int tab = 0, percent = -1;
    static boolean recreating;
    TextView info, note, activity;
    Button server, notify, talk;
    static volatile boolean recording, sending, stop;
    /* The microphone button is being held: pauses do not end the phrase. */
    static volatile boolean held;
    /* One phrase, from the press until the TV answers. */
    static final class Phrase {
        volatile boolean cancelled;
        volatile java.net.HttpURLConnection upload;
    }
    static Phrase phrase;
    /* One thread, so that the TV hears "listening" and "cancelled" in the order they happened. */
    static final java.util.concurrent.ExecutorService notices = java.util.concurrent.Executors.newSingleThreadExecutor();
    static void tell(final Context app, final String path) {
        notices.execute(new Runnable() { public void run() {
            try { Pair.post(Pair.tv(app), Pair.key(app), path, new byte[0], 3000); }
            catch (Exception e) { }
        } });
    }
    static synchronized Phrase begin() {
        recording = true; stop = false; held = false; said = "Listening...";
        return phrase = new Phrase();
    }
    /* Drops the phrase being recorded or sent. False when there was none. */
    static synchronized boolean cancel() {
        if (!recording && !sending) return false;
        final Phrase p = phrase;
        p.cancelled = true;
        recording = false; sending = false; held = false; said = "Cancelled";
        new Thread() { public void run() {
            java.net.HttpURLConnection c = p.upload;
            if (c != null) c.disconnect();
        } }.start();
        return true;
    }
    static volatile String said = "";
    Boolean notifies;
    Button battery, language;
    boolean front;
    EditText search;
    ProgressBar bar;
    LinearLayout list, home;
    Button[] tabs = new Button[3];
    List<String[]> models = new ArrayList<String[]>();
    final Handler ui = new Handler();
    String shown = "";

    boolean dark() { return getSharedPreferences("lv", 0).getBoolean("dark", true); }
    int dp(int n) { return (int) (n * getResources().getDisplayMetrics().density + 0.5f); }
    int accent() { return dark() ? 0xff80cbc4 : 0xff00695c; }
    void show(int t) { tab = t; shown = ""; }
    LinearLayout column() { LinearLayout l = new LinearLayout(this); l.setOrientation(LinearLayout.VERTICAL); return l; }
    TextView text(ViewGroup to, String words, int size) {
        TextView t = new TextView(this);
        t.setText(words); t.setTextSize(size);
        to.addView(t);
        return t;
    }

    static File root(Context c) { return new File(c.getFilesDir(), "models"); }

    static List<String> ready(Context c) {
        List<String> got = new ArrayList<String>();
        File[] dirs = root(c).listFiles();
        if (dirs != null) for (File d : dirs) if (new File(d, ".done").exists()) got.add(d.getName());
        return got;
    }
    /* When the server starts: loads the last used model, or the only downloaded one. */
    static void restore(Context c) {
        if (!Engine.loaded.isEmpty()) return;
        List<String> have = ready(c);
        String last = c.getSharedPreferences("lv", 0).getString("model", "");
        if (have.contains(last)) load(c.getApplicationContext(), last);
        else if (have.size() == 1) load(c.getApplicationContext(), have.get(0));
        else if (have.size() > 1) status = "Choose a model in the Downloaded tab.";
    }
    static void load(final Context c, final String name) {
        status = "Loading " + name + "...";
        new Thread() { public void run() {
            try {
                Engine.language = c.getSharedPreferences("lv", 0).getString("language", "en");
                Engine.load(new File(root(c), name));
                c.getSharedPreferences("lv", 0).edit().putString("model", name).apply();
                status = "";
            } catch (Throwable e) { status = "Could not load: " + e.getMessage(); }
        } }.start();
    }
    Button button(ViewGroup to, String label, final Runnable r) {
        Button b = new Button(this);
        b.setText(label);
        b.setOnClickListener(new View.OnClickListener() { public void onClick(View v) { r.run(); shown = ""; } });
        to.addView(b);
        return b;
    }
    public void onCreate(Bundle s) {
        setTheme(dark() ? android.R.style.Theme_Material_NoActionBar : android.R.style.Theme_Material_Light_NoActionBar);
        super.onCreate(s);
        LinearLayout screen = column();
        screen.setPadding(dp(16), dp(8), dp(16), 0);

        LinearLayout head = new LinearLayout(this);
        head.setGravity(Gravity.CENTER_VERTICAL);
        String version = "";
        try { version = " " + getPackageManager().getPackageInfo(getPackageName(), 0).versionName; }
        catch (Exception e) { }
        text(head, "Local Voice" + version, 22).setLayoutParams(new LinearLayout.LayoutParams(0, -2, 1));
        Button theme = button(head, dark() ? "\u2600\ufe0e" : "\u263e\ufe0e", new Runnable() { public void run() {
            getSharedPreferences("lv", 0).edit().putBoolean("dark", !dark()).commit();
            recreating = true;
            recreate();
        } });
        theme.setTextSize(24);
        theme.setContentDescription(dark() ? "Use light theme" : "Use dark theme");
        theme.setBackgroundResource(android.R.drawable.list_selector_background);
        theme.setLayoutParams(new LinearLayout.LayoutParams(dp(56), dp(56)));
        screen.addView(head);

        LinearLayout nav = new LinearLayout(this);
        String[] names = {"Home", "Browse models", "Downloaded"};
        for (int i = 0; i < 3; i++) {
            final int t = i;
            tabs[i] = button(nav, names[i], new Runnable() { public void run() { show(t); } });
            tabs[i].setAllCaps(false);
            tabs[i].setBackgroundResource(android.R.drawable.list_selector_background);
            tabs[i].setLayoutParams(new LinearLayout.LayoutParams(0, -2, 1));
        }
        screen.addView(nav);

        note = text(screen, "", 14);
        bar = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        screen.addView(bar, new LinearLayout.LayoutParams(-1, -2));

        LinearLayout page = column();
        home = column();
        talk = button(home, "", new Runnable() { public void run() { speak(); } });
        talk.setTextSize(20);
        talk.setMinHeight(dp(72));
        /* Listens from the press. A tap carries on until the speaker stops, a hold until it is let go,
           and a press while listening or sending cancels. So does a swipe that started here. */
        talk.setOnTouchListener(new View.OnTouchListener() {
            boolean down, holding;
            float x, y;
            View view;
            final Runnable hold = new Runnable() { public void run() {
                if (!recording) return;
                held = holding = true;
                view.getParent().requestDisallowInterceptTouchEvent(true);
            } };
            private void end() { down = false; view.removeCallbacks(hold); view.setPressed(false); }
            private void drop() { if (cancel()) tell(getApplicationContext(), "/cancel"); shown = ""; }
            public boolean onTouch(View v, MotionEvent e) {
                int a = e.getActionMasked();
                if (a == MotionEvent.ACTION_DOWN) {
                    view = v; holding = false; x = e.getRawX(); y = e.getRawY();
                    v.setPressed(true);
                    down = !(recording || sending);
                    speak();
                    shown = "";
                    if (down) v.postDelayed(hold, 500);
                } else if (a == MotionEvent.ACTION_MOVE && down && !holding) {
                    int slop = android.view.ViewConfiguration.get(v.getContext()).getScaledTouchSlop();
                    if (Math.abs(e.getRawX() - x) > slop || Math.abs(e.getRawY() - y) > slop) { end(); drop(); }
                } else if (a == MotionEvent.ACTION_UP || a == MotionEvent.ACTION_CANCEL) {
                    v.setPressed(false);
                    if (!down) return true;
                    end();
                    if (holding) stop = true;
                    else if (a == MotionEvent.ACTION_CANCEL) drop();
                }
                return true;
            }
        });
        button(home, Pair.key(this) == null ? "Pair with the TV" : "TV: paired at " + tv(), new Runnable() { public void run() { pairing(); } });
        info = text(home, "", 16);
        language = button(home, "", new Runnable() { public void run() { pickLanguage(); } });
        server = button(home, "", new Runnable() { public void run() {
            Intent i = new Intent(Main.this, Server.class);
            if (Server.on) startService(i.setAction("stop"));
            else if (ready(Main.this).isEmpty()) new AlertDialog.Builder(Main.this).setTitle("No model yet")
                .setMessage("Download and load a model first, then start the server.").setNegativeButton("Cancel", null)
                .setPositiveButton("Browse models", new DialogInterface.OnClickListener() { public void onClick(DialogInterface x, int w) { show(1); } }).show();
            else startService(i);
        } });
        final boolean follows = Server.follows(this);
        button(home, "Follow the TV: " + (follows ? "on" : "off"), new Runnable() { public void run() {
            getSharedPreferences("lv", 0).edit().putBoolean("follow", !follows).commit();
            if (Server.on) startService(new Intent(Main.this, Server.class).setAction("refresh"));
            recreating = true;
            recreate();
        } });
        text(home, follows ? "Unloads the model while the TV is off and loads it again when the TV comes on."
            : "Keeps the model ready all the time.", 13).setAlpha(0.7f);
        notify = button(home, "", new Runnable() { public void run() {
            startActivity(new Intent("android.settings.APP_NOTIFICATION_SETTINGS")
                .putExtra("android.provider.extra.APP_PACKAGE", getPackageName()));
        } });
        text(home, "Opens Android's settings, where you can turn the notification off or on. The server keeps running either way.", 13).setAlpha(0.7f);
        battery = button(home, "", new Runnable() { public void run() { background(); } });
        text(home, "Lets the server keep working while the screen is off.", 13).setAlpha(0.7f);
        button(home, "Quiet wait: " + seconds(quietWait(this)), new Runnable() { public void run() { pickQuiet(); } });
        text(home, "How long the microphone waits in silence after you speak before it stops by itself. Shorter is faster; longer allows pauses. Only changes the phone's microphone function, including Glasshouse Mic.", 13).setAlpha(0.7f);
        button(home, "Mic test (4 seconds)", new Runnable() { public void run() { test(); } });
        text(home, "Activity", 18).setPadding(0, dp(16), 0, dp(4));
        activity = text(home, "", 14);
        page.addView(home);
        search = new EditText(this);
        search.setHint("Search, e.g. parakeet, moonshine, whisper");
        search.setSingleLine();
        search.addTextChangedListener(new TextWatcher() {
            public void afterTextChanged(Editable e) { shown = ""; }
            public void beforeTextChanged(CharSequence a, int b, int c, int d) { }
            public void onTextChanged(CharSequence a, int b, int c, int d) { }
        });
        page.addView(search);
        list = column();
        page.addView(list);
        ScrollView scroll = new ScrollView(this);
        scroll.addView(page);
        screen.addView(scroll, new LinearLayout.LayoutParams(-1, 0, 1));
        setContentView(screen);
        tick.run();
        /* First run: there is nothing to do until the phone is paired. */
        if (s == null && Pair.key(this) == null) pairing();
    }
    /* Gets a new model list each time the app is opened, but not for a theme change. */
    public void onStart() {
        super.onStart();
        fetch(!recreating);
        recreating = false;
    }
    public void onResume() {
        super.onResume();
        front = true;
        /* A server that Android started by itself gets only silence from the microphone. Starting it
           again while the app is on screen restores it. */
        if (Server.on && Server.micBlocked) {
            Server.micBlocked = false;
            stopService(new Intent(this, Server.class));
            startService(new Intent(this, Server.class));
            Server.note("Microphone restored for the TV");
        } else if (!Server.on && getSharedPreferences("lv", 0).getBoolean("enabled", false) && !ready(this).isEmpty()) {
            /* The phone did not start it after a restart, or closed it. Stop server turns this off. */
            startService(new Intent(this, Server.class));
        }
    }
    public void onPause() { front = false; stop = true; super.onPause(); }
    void pickLanguage() {
        final String name = Engine.loaded;
        final String[][] c = Langs.choices(name);
        if (c == null) return;
        new AlertDialog.Builder(this).setTitle("Speech language")
            .setItems(c[1], new DialogInterface.OnClickListener() { public void onClick(DialogInterface d, int w) {
                getSharedPreferences("lv", 0).edit().putString("language", c[0][w]).commit();
                load(getApplicationContext(), name);
            } }).show();
    }
    boolean exempt() { return ((PowerManager) getSystemService(POWER_SERVICE)).isIgnoringBatteryOptimizations(getPackageName()); }
    /* Android's own pop-up first, if it is still needed, and then the phone's switches. */
    void background() {
        if (!exempt()) try {
            startActivityForResult(new Intent("android.settings.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS",
                android.net.Uri.parse("package:" + getPackageName())), 2);
            return;
        } catch (ActivityNotFoundException e) { }
        switches();
    }
    protected void onActivityResult(int request, int code, Intent data) { if (request == 2) switches(); }
    void switches() {
        new AlertDialog.Builder(this).setTitle("Allow it in the background")
            .setMessage("Some phones also stop apps with switches of their own, which an app cannot turn on itself.\n\n"
                + "Tap Open settings, then Battery usage, and turn on:\n\n\u2022 Allow background activity\n\u2022 Allow auto-launch\n\n"
                + "The names can differ a little between phones."
                + (exempt() ? "" : "\n\nAndroid's battery permission is still not allowed. Tap Background battery on Home to be asked again."))
            .setNegativeButton("Later", null)
            .setPositiveButton("Open settings", new DialogInterface.OnClickListener() { public void onClick(DialogInterface d, int w) {
                startActivity(new Intent("android.settings.APPLICATION_DETAILS_SETTINGS", android.net.Uri.parse("package:" + getPackageName())));
            } }).show();
    }
    public void onBackPressed() { if (tab != 0) show(0); else super.onBackPressed(); }
    final Runnable tick = new Runnable() { public void run() {
        ActivityManager.MemoryInfo mem = new ActivityManager.MemoryInfo();
        ((ActivityManager) getSystemService(ACTIVITY_SERVICE)).getMemoryInfo(mem);
        String ip = "?";
        try {
            for (NetworkInterface n : Collections.list(NetworkInterface.getNetworkInterfaces()))
                if (n.getName().startsWith("wlan")) for (InetAddress a : Collections.list(n.getInetAddresses()))
                    if (a instanceof Inet4Address) ip = a.getHostAddress();
        } catch (Exception e) { }
        info.setText("Loaded: " + (Engine.loaded.isEmpty() ? "nothing" : Engine.loaded)
            + "\nServer: " + (!Server.on ? "off" : (Server.resting ? "waiting for the TV at " : "on at ") + ip + ":8098")
            + "\nFree memory: " + (mem.availMem >> 20) + " MB\n" + said + "\n" + result);
        String seen = Server.log.isEmpty() ? "Nothing yet. Start the server, then use the TV remote's mic." : Server.log;
        if (!seen.contentEquals(activity.getText())) activity.setText(seen);
        server.setText(Server.on ? "Stop server" : "Start server");
        String[][] choices = Langs.choices(Engine.loaded);
        language.setVisibility(choices == null ? View.GONE : View.VISIBLE);
        if (choices != null) language.setText("Speech language: " + choices[1][Langs.chosen(choices, Engine.language)]);
        talk.setText(recording || sending ? "\u2715 Cancel" : "\ud83c\udfa4 Speak to TV");
        /* Called by name because the build's Android library is older than this method (Android 7). */
        boolean allowed = true;
        try { allowed = (Boolean) NotificationManager.class.getMethod("areNotificationsEnabled").invoke(getSystemService(NOTIFICATION_SERVICE)); }
        catch (Exception e) { }
        notify.setText("Notification: " + (allowed ? "on" : "off"));
        /* Posts it again once it is allowed again. */
        if (allowed && Boolean.FALSE.equals(notifies) && Server.on) startService(new Intent(Main.this, Server.class).setAction("show"));
        notifies = allowed;
        battery.setText("Background battery: " + (exempt() ? "allowed" : "not allowed"));
        /* Asks by itself only once, the first time the server is seen running. */
        if (front && Server.on && !getSharedPreferences("lv", 0).getBoolean("asked", false)) {
            getSharedPreferences("lv", 0).edit().putBoolean("asked", true).apply();
            background();
        }
        note.setText((status + " " + job).trim());
        note.setVisibility(note.length() == 0 ? View.GONE : View.VISIBLE);
        bar.setVisibility(percent < 0 ? View.GONE : View.VISIBLE);
        bar.setProgress(Math.max(0, percent));
        for (int i = 0; i < 3; i++) {
            tabs[i].setTextColor(i == tab ? accent() : 0xff888888);
            tabs[i].setTypeface(null, i == tab ? 1 : 0);
        }
        home.setVisibility(tab == 0 ? View.VISIBLE : View.GONE);
        search.setVisibility(tab == 1 ? View.VISIBLE : View.GONE);
        String now = tab + Engine.loaded + busy + models.size() + search.getText();
        if (!now.equals(shown)) { shown = now; draw(mem.availMem); }
        ui.postDelayed(this, 300);
    } };
    public void onDestroy() { ui.removeCallbacks(tick); super.onDestroy(); }

    static long bytes(File f) {
        File[] a = f.listFiles();
        if (a == null) return f.length();
        long n = 0;
        for (File c : a) n += bytes(c);
        return n;
    }
    /* One box per model, with its languages in the top right corner. */
    LinearLayout box;
    TextView title(String name, String detail) {
        box = column();
        box.setPadding(dp(12), dp(10), dp(12), dp(10));
        android.graphics.drawable.GradientDrawable edge = new android.graphics.drawable.GradientDrawable();
        edge.setStroke(dp(1), 0x55888888);
        edge.setCornerRadius(dp(8));
        box.setBackground(edge);
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(-1, -2);
        p.topMargin = dp(10);
        list.addView(box, p);
        LinearLayout row = new LinearLayout(this);
        box.addView(row);
        TextView t = text(row, name.replace("sherpa-onnx-", ""), 16);
        t.setLayoutParams(new LinearLayout.LayoutParams(0, -2, 1));
        String tag = Langs.tag(name);
        if (!tag.isEmpty()) {
            TextView g = text(row, tag, 11);
            g.setTextColor(accent());
            g.setPadding(dp(8), 0, 0, 0);
        }
        if (name.contains("moonshine") && !tag.equals("EN")) detail += ". Non-commercial licence";
        text(box, detail, 13).setAlpha(0.7f);
        return t;
    }
    void draw(long free) {
        list.removeAllViews();
        if (tab == 1) browse(free);
        if (tab == 2) downloaded();
    }
    void browse(long free) {
        String q = search.getText().toString().toLowerCase().trim();
        for (final String[] m : models) {
            final String name = m[0];
            if (!name.toLowerCase().contains(q)) continue;
            final long size = Long.parseLong(m[1]);
            boolean have = new File(root(this), name + "/.done").exists();
            title(name, (size >> 20) + " MB download"
                + (have ? " (downloaded)" : size * 3 / 2 > free ? ". May be too large for free memory." : ""));
            if (!have && !busy) button(box, "Download", new Runnable() { public void run() { download(name, m[2], size); } });
        }
        if (list.getChildCount() == 0) text(list, models.isEmpty() ? "No model list yet. Connect to the internet, then open the app again." : "No models match your search.", 15);
    }
    void downloaded() {
        File[] dirs = root(this).listFiles();
        if (dirs != null) Arrays.sort(dirs);
        if (dirs != null) for (final File dir : dirs) {
            final String name = dir.getName();
            if (!new File(dir, ".done").exists()) continue;
            final boolean on = name.equals(Engine.loaded);
            TextView t = title(name, (bytes(dir) >> 20) + " MB on phone" + (on ? ". Loaded now." : ""));
            if (on) { t.setTextColor(accent()); t.setTypeface(null, 1); }
            LinearLayout row = new LinearLayout(this);
            box.addView(row);
            button(row, on ? "Unload" : "Load", new Runnable() { public void run() {
                if (on) {
                    new Thread() { public void run() { Engine.unload(); } }.start();
                } else load(getApplicationContext(), name);
            } });
            button(row, "Delete", new Runnable() { public void run() {
                new AlertDialog.Builder(Main.this).setMessage("Delete " + name + "?").setNegativeButton("Cancel", null)
                    .setPositiveButton("Delete", new DialogInterface.OnClickListener() { public void onClick(DialogInterface d, int w) {
                        if (name.equals(Engine.loaded)) Engine.unload();
                        remove(dir); shown = "";
                    } }).show();
            } });
        }
        if (list.getChildCount() == 0) text(list, "No models downloaded yet. Get one from Browse models.", 15);
    }
    static void remove(File f) {
        File[] a = f.listFiles();
        if (a != null) for (File c : a) remove(c);
        f.delete();
    }
    static boolean usable(String n) {
        if (!n.endsWith(".tar.bz2")) return false;
        if (n.replace("non-streaming", "").contains("streaming")) return false;
        for (String bad : new String[] { "transducer-en-de-es-fr", "transducer-be-de-en", "stt_pt_fastconformer", "-ctc", "_ctc", "paraformer", "rk35", "rknn", "qnn", "ascend", "axera", "axcl", "fire-red", "kws", "punct"})
            if (n.contains(bad)) return false;
        /* Only the current Moonshine packages: the older ones use a different set of files. */
        if (n.contains("moonshine")) return n.contains("quantized") && n.contains("-en-");
        for (String ok : new String[] {"whisper", "qwen3", "sense-voice", "zipformer", "parakeet", "transducer"})
            if (n.contains(ok)) return true;
        return false;
    }
    void fetch(final boolean fresh) {
        final File cache = new File(getFilesDir(), "list.json"), next = new File(getFilesDir(), "list.new");
        new Thread() { public void run() {
            synchronized (Main.class) {
                if (cache.exists()) try { read(cache); } catch (Exception e) { cache.delete(); }
                if (!fresh && cache.exists()) return;
                try {
                    copy("https://api.github.com/repos/k2-fsa/sherpa-onnx/releases/tags/asr-models", next, 0);
                    read(next);
                    next.renameTo(cache);
                } catch (Exception e) {
                    next.delete();
                    if (!cache.exists() && !busy) status = "Model list failed: " + e.getMessage();
                }
            }
        } }.start();
    }
    void read(File from) throws Exception {
        byte[] b = new byte[(int) from.length()];
        DataInputStream in = new DataInputStream(new FileInputStream(from));
        in.readFully(b); in.close();
        JSONArray a = new JSONObject(new String(b, "UTF-8")).getJSONArray("assets");
        final List<String[]> got = new ArrayList<String[]>();
        for (int i = 0; i < a.length(); i++) {
            JSONObject o = a.getJSONObject(i);
            String n = o.getString("name");
            if (usable(n)) got.add(new String[] {n.substring(0, n.length() - 8), "" + o.getLong("size"), o.getString("browser_download_url")});
        }
        ui.post(new Runnable() { public void run() { models = got; shown = ""; } });
    }
    static void copy(String url, File to, long total) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setConnectTimeout(20000); c.setReadTimeout(60000);
        InputStream in = c.getInputStream();
        OutputStream out = new FileOutputStream(to);
        byte[] b = new byte[1 << 16];
        long got = 0;
        for (int n; (n = in.read(b)) > 0;) {
            out.write(b, 0, n);
            got += n;
            if (total > 0) { percent = (int) (got * 100 / total); job = percent + "% (" + (got >> 20) + " of " + (total >> 20) + " MB)"; }
        }
        in.close(); out.close();
        if (total > 0 && got != total) throw new IOException("download was cut short");
    }
    void download(final String name, final String url, final long size) {
        if (getFilesDir().getUsableSpace() < size * 3) { status = "Not enough storage for this model"; return; }
        busy = true;
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        final File dir = new File(root(this), name), tar = new File(getCacheDir(), "model.tar.bz2");
        new Thread() { public void run() {
            try {
                remove(dir); dir.mkdirs();
                status = "Downloading";
                copy(url, tar, size);
                status = "Unpacking"; job = "0%"; percent = 0;
                final long packed = tar.length();
                final long[] read = {0};
                InputStream counted = new FilterInputStream(new FileInputStream(tar)) {
                    public int read() throws IOException { int c = super.read(); if (c >= 0) read[0]++; return c; }
                    public int read(byte[] x, int o, int l) throws IOException { int n = super.read(x, o, l); if (n > 0) read[0] += n; return n; }
                };
                TarArchiveInputStream in = new TarArchiveInputStream(new BZip2CompressorInputStream(new BufferedInputStream(counted)));
                byte[] b = new byte[1 << 16];
                for (TarArchiveEntry e; (e = in.getNextTarEntry()) != null;) {
                    File f = new File(dir, e.getName());
                    if (!f.getCanonicalPath().startsWith(dir.getCanonicalPath() + "/") || !e.isFile()) continue;
                    f.getParentFile().mkdirs();
                    OutputStream out = new FileOutputStream(f);
                    for (int n; (n = in.read(b)) > 0;) {
                        out.write(b, 0, n);
                        percent = (int) Math.min(99, read[0] * 100 / Math.max(1, packed)); job = percent + "%";
                    }
                    out.close();
                }
                in.close();
                new File(dir, ".done").createNewFile();
                status = "Downloaded. Load it from the Downloaded tab.";
            } catch (Exception e) { remove(dir); status = "Failed: " + e.getMessage(); }
            tar.delete(); job = ""; percent = -1; busy = false;
        } }.start();
    }
    String tv() { return Pair.tv(this); }
    /* Pairs with the TV, which finds it on the home network unless an address is typed. */
    void pairing() {
        LinearLayout box = column();
        box.setPadding(dp(20), 0, dp(20), 0);
        text(box, "On the TV open Local Voice, then Devices, then Pair a device. Only use this on a home network you trust.", 14);
        final EditText code = new EditText(this);
        code.setSingleLine();
        code.setHint("Code shown on the TV");
        code.setInputType(InputType.TYPE_CLASS_NUMBER);
        box.addView(code);
        final EditText host = new EditText(this);
        host.setSingleLine();
        host.setHint("TV address (optional)");
        text(box, "Leave the address empty to find the TV automatically.", 14);
        box.addView(host);
        AlertDialog.Builder d = new AlertDialog.Builder(this).setTitle("Pair with the TV").setView(box).setNegativeButton("Cancel", null)
            .setPositiveButton("Pair", new DialogInterface.OnClickListener() { public void onClick(DialogInterface x, int w) {
                final String typed = host.getText().toString().trim(), digits = code.getText().toString().trim();
                said = "Pairing...";
                new Thread() { public void run() {
                    try { said = "Paired with the TV at " + Pair.pair(getApplicationContext(), typed, digits); }
                    catch (Exception e) { said = "Not paired: " + e.getMessage(); }
                    ui.post(new Runnable() { public void run() {
                        Toast.makeText(Main.this, said, Toast.LENGTH_LONG).show();
                        recreating = true;
                        recreate();
                    } });
                } }.start();
            } });
        if (Pair.key(this) != null) d.setNeutralButton("Forget TV", new DialogInterface.OnClickListener() { public void onClick(DialogInterface x, int w) {
            Pair.forget(Main.this);
            recreating = true;
            recreate();
        } });
        d.show();
    }
    /* Records until the speaker pauses or the button is let go, then sends it to the TV.
       Pressed again while that is going on, it cancels. */
    void speak() {
        if (cancel()) { tell(getApplicationContext(), "/cancel"); return; }
        if (checkSelfPermission("android.permission.RECORD_AUDIO") != 0) {
            requestPermissions(new String[] {"android.permission.RECORD_AUDIO"}, 1);
            return;
        }
        if (Pair.key(this) == null) { pairing(); return; }
        final String host = tv();
        final Context app = getApplicationContext();
        final Phrase p = begin();
        /* Lets the TV show that the phone is listening. */
        tell(app, "/listening");
        new Thread() { public void run() { listen(app, host, p); } }.start();
    }
    /* In tenths of a second. */
    static int quietWait(Context c) { return c.getSharedPreferences("lv", 0).getInt("quiet", 8); }
    static String seconds(int tenths) { return tenths / 10 + "." + tenths % 10 + " s"; }
    void pickQuiet() {
        final int[] waits = {5, 8, 10, 12, 15, 20, 25, 30};
        String[] names = new String[waits.length];
        for (int i = 0; i < waits.length; i++) names[i] = seconds(waits[i]);
        new android.app.AlertDialog.Builder(this).setTitle("Quiet wait").setItems(names, new android.content.DialogInterface.OnClickListener() {
            public void onClick(android.content.DialogInterface d, int i) {
                getSharedPreferences("lv", 0).edit().putInt("quiet", waits[i]).commit();
                recreating = true;
                recreate();
            }
        }).show();
    }
    /* The caller has set recording. Leaves the outcome in said. */
    static void listen(Context app, String host, Phrase p) {
        AudioRecord r = null;
        try {
                r = new AudioRecord(MediaRecorder.AudioSource.VOICE_RECOGNITION, 16000, 16, 2, 64000);
                r.startRecording();
                ByteArrayOutputStream pcm = new ByteArrayOutputStream();
                byte[] b = new byte[3200];  /* 0.1 s */
                int noise = Integer.MAX_VALUE, quiet = 0, loud = 0, peak = 0;
                for (int i = 0; i < 100 && !stop && !p.cancelled; i++) {
                    int n = r.read(b, 0, b.length);
                    if (n <= 0) throw new Exception("The microphone gave no sound");
                    pcm.write(b, 0, n);
                    long sum = 0;
                    for (int k = 0; k + 1 < n; k += 2) sum += Math.abs((short) ((b[k] & 255) | (b[k + 1] << 8)));
                    int mean = (int) (sum / Math.max(1, n / 2));
                    peak = Math.max(peak, mean);
                    noise = Math.min(noise, Math.max(mean, 50));
                    if (mean > Math.max(500, Math.min(noise * 3, 2000))) { loud++; quiet = 0; } else quiet++;
                    if (!held && loud > 1 && quiet >= quietWait(app)) break;  /* the quiet after speech that the person chose */
                    if (!held && loud == 0 && i >= 50) break;     /* nothing said for 5 s */
                }
                synchronized (Main.class) {
                    if (p.cancelled) return;
                    recording = false;
                }
                if (pcm.size() < 3200) { said = "Cancelled"; return; }
                if (peak == 0) { said = "Android blocked the microphone (only silence)"; return; }
                if (loud == 0 && (!stop || held)) { said = "Nothing heard"; return; }
                synchronized (Main.class) {
                    if (p.cancelled) return;
                    sending = true; said = "Sending...";
                }
                String result = send(app, host, pcm.toByteArray(), p);
                synchronized (Main.class) { if (!p.cancelled) said = result; }
        } catch (Exception e) { synchronized (Main.class) { if (!p.cancelled) said = "Could not send: " + e.getMessage(); } }
        finally {
            /* A cancelled phrase leaves these to whichever came after it. */
            synchronized (Main.class) { if (phrase == p) { recording = false; sending = false; } }
            if (r != null) r.release();
        }
    }
    static String send(Context app, String host, byte[] pcm, Phrase p) throws Exception {
        byte[] key = Pair.key(app);
        if (key == null) return "Pair with the TV first";
        java.nio.ByteBuffer w = java.nio.ByteBuffer.allocate(44 + pcm.length).order(java.nio.ByteOrder.LITTLE_ENDIAN);
        w.put("RIFF".getBytes()).putInt(36 + pcm.length).put("WAVEfmt ".getBytes()).putInt(16)
            .putShort((short) 1).putShort((short) 1).putInt(16000).putInt(32000).putShort((short) 2).putShort((short) 16)
            .put("data".getBytes()).putInt(pcm.length).put(pcm);
        String[] r;
        final Phrase phrase = p;
        try {
            r = Pair.post(host, key, "/speech", w.array(), 40000, new Pair.Opened() {
                public void opened(java.net.HttpURLConnection c) throws IOException {
                    phrase.upload = c;
                    if (phrase.cancelled) throw new IOException("cancelled");
                }
            });
        }
        catch (IOException e) { if (!p.cancelled) Pair.touch(app); throw e; }  /* the TV's address may have changed */
        JSONObject o = new JSONObject(r[1]);
        return r[0].equals("200") ? "Sent to TV: " + o.getString("text") : o.optString("error", "The TV said " + r[0]);
    }
    void test() {
        if (checkSelfPermission("android.permission.RECORD_AUDIO") != 0) {
            requestPermissions(new String[] {"android.permission.RECORD_AUDIO"}, 1);
            return;
        }
        result = "Speak now...";
        new Thread() { public void run() {
            try {
                AudioRecord r = new AudioRecord(MediaRecorder.AudioSource.VOICE_RECOGNITION, 16000, 16, 2, 64000);
                byte[] wav = new byte[44 + 128000];
                System.arraycopy("data".getBytes(), 0, wav, 36, 4);
                System.arraycopy(new byte[] {0, (byte) 244, 1, 0}, 0, wav, 40, 4);
                wav[16] = 16;
                System.arraycopy("fmt ".getBytes(), 0, wav, 12, 4);
                r.startRecording();
                for (int at = 44, n; at < wav.length && (n = r.read(wav, at, wav.length - at)) > 0;) at += n;
                r.release();
                result = "Working...";
                long t = System.currentTimeMillis();
                String text = Engine.transcribe(wav);
                result = "Heard: " + text + " (" + (System.currentTimeMillis() - t) + " ms)";
            } catch (Exception e) { result = "Test failed: " + e.getMessage(); }
        } }.start();
    }
}
