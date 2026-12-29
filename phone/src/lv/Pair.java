package lv;
import android.content.Context;
import android.content.SharedPreferences;
import android.util.Base64;
import java.io.*;
import java.net.*;
import java.security.KeyPair;
import java.util.*;
import org.json.JSONObject;

/* Pairing with the TV. The key is made on both sides and never sent; it signs everything after. */
final class Pair {
    static final int TV_PORT = 8099, MY_PORT = 8098;
    static final long WINDOW = 120000;
    static final Map<String, Long> seen = new HashMap<String, Long>();

    static SharedPreferences prefs(Context c) { return c.getSharedPreferences("lv", 0); }
    static String tv(Context c) { return prefs(c).getString("tv", ""); }
    static byte[] key(Context c) {
        String k = prefs(c).getString("key", "");
        return k.length() == 64 ? Wire.unhex(k) : null;
    }
    static void forget(Context c) { prefs(c).edit().remove("key").remove("tv").commit(); }

    static byte[] drain(InputStream in) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] b = new byte[4096];
        for (int n; in != null && out.size() < 65536 && (n = in.read(b)) > 0;) out.write(b, 0, n);
        return out.toByteArray();
    }
    static HttpURLConnection open(String host, String path, byte[] body) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL("http://" + host + ":" + TV_PORT + path).openConnection();
        c.setConnectTimeout(3000); c.setReadTimeout(5000);
        c.setRequestMethod("POST");
        c.setDoOutput(true);
        c.setFixedLengthStreamingMode(body.length);
        return c;
    }
    /* Sends a signed request. The answer is only trusted as {status, text} if the TV signed it. */
    static String[] post(String host, byte[] key, String path, byte[] body, int wait) throws Exception {
        return post(host, key, path, body, wait, null);
    }
    /* Given the connection before anything is sent on it, so that the caller can drop it. */
    interface Opened { void opened(HttpURLConnection c) throws Exception; }
    static String[] post(String host, byte[] key, String path, byte[] body, int wait, Opened opened) throws Exception {
        String time = String.valueOf(System.currentTimeMillis()), nonce = UUID.randomUUID().toString().replace("-", "");
        HttpURLConnection c = open(host, path, body);
        c.setReadTimeout(wait);
        c.setRequestProperty("X-LV-Role", "phone");
        c.setRequestProperty("X-LV-Time", time);
        c.setRequestProperty("X-LV-Nonce", nonce);
        c.setRequestProperty("X-LV-Auth", Wire.request(key, "dev", "POST", path, time, nonce, body));
        if (opened != null) opened.opened(c);
        OutputStream out = c.getOutputStream();
        out.write(body); out.close();
        int code = c.getResponseCode();
        byte[] reply = drain(code < 400 ? c.getInputStream() : c.getErrorStream());
        boolean signed = Wire.same(Wire.reply(key, "tv", nonce, code, reply), c.getHeaderField("X-LV-Auth"));
        c.disconnect();
        if (code == 200 && !signed) throw new Exception("The answer was not from your TV");
        return new String[] {String.valueOf(code), new String(reply, "UTF-8")};
    }

    /* Returns null for a genuine, fresh request from the TV, otherwise why not. */
    static String refused(Context c, Map<String, String> h, String method, String path, byte[] body) throws Exception {
        byte[] key = key(c);
        String time = h.get("x-lv-time"), nonce = h.get("x-lv-nonce");
        if (key == null || time == null || nonce == null
            || !Wire.same(Wire.request(key, "tv", method, path, time, nonce, body), h.get("x-lv-auth"))) return "not paired";
        long now = System.currentTimeMillis(), sent = Long.parseLong(time);
        if (Math.abs(now - sent) > WINDOW) return "clocks differ";
        synchronized (seen) {
            for (Iterator<Long> i = seen.values().iterator(); i.hasNext();) if (i.next() < now) i.remove();
            if (seen.containsKey(nonce)) return "repeated request";
            seen.put(nonce, sent + WINDOW + 1000);
        }
        return null;
    }

    static List<String> discover() {
        List<String> found = new ArrayList<String>();
        DatagramSocket s = null;
        try {
            s = new DatagramSocket();
            s.setBroadcast(true);
            s.setSoTimeout(500);
            byte[] ask = "LOCALVOICE?".getBytes("UTF-8");
            s.send(new DatagramPacket(ask, ask.length, InetAddress.getByName("255.255.255.255"), TV_PORT));
            for (long end = System.currentTimeMillis() + 1500; System.currentTimeMillis() < end;) try {
                DatagramPacket p = new DatagramPacket(new byte[64], 64);
                s.receive(p);
                String host = p.getAddress().getHostAddress();
                if (new String(p.getData(), 0, p.getLength(), "UTF-8").equals("LOCALVOICE TV") && !found.contains(host)) found.add(host);
            } catch (SocketTimeoutException e) { }
        } catch (IOException e) {
        } finally { if (s != null) s.close(); }
        return found;
    }

    private static JSONObject ask(String host, String path, JSONObject o) throws Exception {
        byte[] body = o.toString().getBytes("UTF-8");
        HttpURLConnection c = open(host, path, body);
        OutputStream out = c.getOutputStream();
        out.write(body); out.close();
        int code = c.getResponseCode();
        JSONObject reply = new JSONObject(new String(drain(code < 400 ? c.getInputStream() : c.getErrorStream()), "UTF-8"));
        if (code != 200) throw new Exception(reply.optString("error", "The TV said " + code));
        return reply;
    }

    /* Pairs with the TV that is showing this code, and returns its address. */
    static String pair(Context c, String host, String code) throws Exception {
        if (!code.matches("\\d{6}")) throw new Exception("Type the 6 digits shown on the TV");
        if (host.isEmpty()) {
            List<String> found = discover();
            if (found.size() != 1) throw new Exception(found.isEmpty() ? "No TV found. Type its address" : "More than one TV found. Type its address");
            host = found.get(0);
        }
        KeyPair mine = Wire.keys();
        String pub = Base64.encodeToString(Wire.point(mine.getPublic()), Base64.NO_WRAP);
        JSONObject first = ask(host, "/pair/start", new JSONObject().put("role", "phone").put("port", MY_PORT).put("pub", pub));
        byte[] shared = Wire.shared(mine.getPrivate(), Base64.decode(first.getString("pub"), Base64.DEFAULT));
        String text = "lv1|phone|" + MY_PORT + "|" + pub + "|" + first.getString("pub");
        JSONObject last = ask(host, "/pair/confirm", new JSONObject().put("id", first.getString("id"))
            .put("proof", Wire.hex(Wire.mac(shared, "device|" + code + "|" + text))));
        if (!Wire.same(Wire.hex(Wire.mac(shared, "tv|" + code + "|" + text)), last.optString("proof")))
            throw new Exception("The TV's answer did not match. Not paired");
        prefs(c).edit().putString("tv", host).putString("key", Wire.hex(Wire.mac(shared, "key|" + text))).commit();
        return host;
    }

    /* Tells the TV where this phone is. True if the TV that answers holds the key. */
    static boolean hello(String host, byte[] key) {
        try { return post(host, key, "/hello", ("{\"port\":" + MY_PORT + "}").getBytes("UTF-8"), 5000)[0].equals("200"); }
        catch (Exception e) { return false; }
    }
    /* Follows a change of the TV's address. Not for the main thread. */
    static void touch(Context c) {
        byte[] key = key(c);
        String old = tv(c);
        if (key == null || hello(old, key)) return;
        for (String host : discover()) if (!host.equals(old) && hello(host, key)) {
            prefs(c).edit().putString("tv", host).commit();
            return;
        }
    }
}
