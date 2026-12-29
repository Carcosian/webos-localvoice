package lv;
import java.math.BigInteger;
import java.security.*;
import java.security.spec.*;
import javax.crypto.*;
import javax.crypto.spec.SecretKeySpec;

/* The maths of pairing and signing. Plain Java, so that it can be tested off the phone. */
final class Wire {
    static String hex(byte[] b) {
        StringBuilder s = new StringBuilder();
        for (byte x : b) s.append(String.format("%02x", x & 255));
        return s.toString();
    }
    static byte[] unhex(String s) {
        byte[] b = new byte[s.length() / 2];
        for (int i = 0; i < b.length; i++) b[i] = (byte) Integer.parseInt(s.substring(2 * i, 2 * i + 2), 16);
        return b;
    }
    static byte[] mac(byte[] key, String text) throws Exception {
        Mac m = Mac.getInstance("HmacSHA256");
        m.init(new SecretKeySpec(key, "HmacSHA256"));
        return m.doFinal(text.getBytes("UTF-8"));
    }
    static String sha(byte[] data) throws Exception { return hex(MessageDigest.getInstance("SHA-256").digest(data)); }
    static boolean same(String a, String b) throws Exception {
        return a != null && b != null && MessageDigest.isEqual(a.getBytes("UTF-8"), b.getBytes("UTF-8"));
    }
    static String request(byte[] key, String sender, String method, String path, String time, String nonce, byte[] body) throws Exception {
        return hex(mac(key, "req\n" + sender + "\n" + method + "\n" + path + "\n" + time + "\n" + nonce + "\n" + sha(body)));
    }
    static String reply(byte[] key, String sender, String nonce, int status, byte[] body) throws Exception {
        return hex(mac(key, "res\n" + sender + "\n" + nonce + "\n" + status + "\n" + sha(body)));
    }
    static KeyPair keys() throws Exception {
        KeyPairGenerator g = KeyPairGenerator.getInstance("EC");
        g.initialize(new ECGenParameterSpec("secp256r1"));
        return g.generateKeyPair();
    }
    /* The fixed bytes that come before a P-256 point in Java's form of a public key. */
    static final String HEADER = "3059301306072a8648ce3d020106082a8648ce3d030107034200";
    static byte[] point(PublicKey k) {
        byte[] all = k.getEncoded(), point = new byte[65];
        System.arraycopy(all, all.length - 65, point, 0, 65);
        return point;
    }
    static byte[] shared(PrivateKey mine, byte[] theirPoint) throws Exception {
        PublicKey theirs = KeyFactory.getInstance("EC").generatePublic(new X509EncodedKeySpec(unhex(HEADER + hex(theirPoint))));
        KeyAgreement a = KeyAgreement.getInstance("ECDH");
        a.init(mine);
        a.doPhase(theirs, true);
        return a.generateSecret();
    }
}
