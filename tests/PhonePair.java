package lv;
import java.net.*; import java.io.*; import java.util.*; import java.security.KeyPair;
public class PhonePair {
    static String post(String path, String body, Map<String,String> h) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL("http://127.0.0.1:8099" + path).openConnection();
        c.setDoOutput(true); if (h != null) for (String k : h.keySet()) c.setRequestProperty(k, h.get(k));
        c.getOutputStream().write(body.getBytes("UTF-8"));
        int code = c.getResponseCode();
        byte[] r = (code < 400 ? c.getInputStream() : c.getErrorStream()).readAllBytes();
        return code + "\n" + new String(r) + "\n" + c.getHeaderField("X-LV-Auth");
    }
    static String field(String json, String k) { int a = json.indexOf("\"" + k + "\":\"") + k.length() + 4; return json.substring(a, json.indexOf('"', a)).replace("\\/", "/"); }
    public static void main(String[] a) throws Exception {
        String code = a[0];
        KeyPair mine = Wire.keys();
        String pub = Base64.getEncoder().encodeToString(Wire.point(mine.getPublic()));
        String first = post("/pair/start", "{\"role\":\"phone\",\"port\":8098,\"pub\":\"" + pub + "\"}", null).split("\n")[1];
        String tvPub = field(first, "pub");
        byte[] shared = Wire.shared(mine.getPrivate(), Base64.getDecoder().decode(tvPub));
        String text = "lv1|phone|8098|" + pub + "|" + tvPub;
        String last = post("/pair/confirm", "{\"id\":\"" + field(first, "id") + "\",\"proof\":\"" + Wire.hex(Wire.mac(shared, "device|" + code + "|" + text)) + "\"}", null).split("\n")[1];
        if (!Wire.same(Wire.hex(Wire.mac(shared, "tv|" + code + "|" + text)), field(last, "proof"))) throw new Exception("no match");
        byte[] key = Wire.mac(shared, "key|" + text);
        String time = "" + System.currentTimeMillis(), nonce = UUID.randomUUID().toString().replace("-", ""), body = "{\"port\":8098}";
        Map<String,String> h = new HashMap<>();
        h.put("X-LV-Role", "phone"); h.put("X-LV-Time", time); h.put("X-LV-Nonce", nonce);
        h.put("X-LV-Auth", Wire.request(key, "dev", "POST", "/hello", time, nonce, body.getBytes()));
        String[] r = post("/hello", body, h).split("\n");
        if (!r[0].equals("200") || !Wire.same(Wire.reply(key, "tv", nonce, 200, r[1].getBytes()), r[2])) throw new Exception("hello failed");
        System.out.println("ok phone maths pairs with the TV, both ways signed");
    }
}
