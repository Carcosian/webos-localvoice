package lv;
import com.k2fsa.sherpa.onnx.*;
import java.io.File;
import java.util.*;

class Engine {
    static OfflineRecognizer rec;
    static String loaded = "", language = "en";
    /* The language name Qwen3-ASR is told to write in, or null to let it detect. */
    static String forced;

    static void walk(File d, List<File> out) {
        File[] a = d.listFiles();
        if (a != null) for (File f : a) if (f.isDirectory()) { if (!f.getName().equals("test_wavs")) walk(f, out); } else out.add(f);
    }
    static String pick(List<File> files, String part, String end) {
        String found = null;
        for (File f : files) {
            String n = f.getName();
            if (n.contains(part) && n.endsWith(end) && (found == null || n.contains("int8"))) found = f.getPath();
        }
        return found;
    }
    static synchronized void unload() {
        if (rec != null) rec.release();
        rec = null; loaded = "";
    }
    /* A wrong or missing file would crash the native engine, so every one is checked first. */
    static String need(String path) throws Exception {
        if (path == null) throw new Exception("This model's files are not a supported kind");
        return path;
    }
    static synchronized void load(File dir) throws Exception {
        unload();
        List<File> f = new ArrayList<File>();
        walk(dir, f);
        String name = dir.getName();
        OfflineModelConfig m = new OfflineModelConfig();
        m.setNumThreads(2);
        String[][] choices = Langs.choices(name);
        String code = choices == null ? null : choices[0][Langs.chosen(choices, language)];
        forced = null;
        if (name.contains("qwen3") && !code.isEmpty()) forced = choices[1][Langs.chosen(choices, language)];
        if (name.contains("moonshine")) {
            OfflineMoonshineModelConfig n = new OfflineMoonshineModelConfig();
            n.setEncoder(need(pick(f, "encoder", ".ort")));
            n.setMergedDecoder(need(pick(f, "decoder", ".ort")));
            m.setMoonshine(n);
            m.setTokens(need(pick(f, "tokens", ".txt")));
        } else if (name.contains("qwen3")) {
            OfflineQwen3AsrModelConfig q = new OfflineQwen3AsrModelConfig();
            q.setConvFrontend(need(pick(f, "conv_frontend", ".onnx")));
            q.setEncoder(need(pick(f, "encoder", ".onnx")));
            q.setDecoder(need(pick(f, "decoder", ".onnx")));
            q.setTokenizer(new File(need(pick(f, "vocab", ".json"))).getParent());
            m.setQwen3Asr(q);
        } else if (name.contains("sense-voice")) {
            OfflineSenseVoiceModelConfig s = new OfflineSenseVoiceModelConfig();
            s.setModel(need(pick(f, "model", ".onnx")));
            s.setUseInverseTextNormalization(true);
            if (code != null) s.setLanguage(code);
            m.setSenseVoice(s);
            m.setTokens(need(pick(f, "tokens", ".txt")));
        } else {
            String enc = need(pick(f, "encoder", ".onnx")), dec = need(pick(f, "decoder", ".onnx"));
            m.setTokens(need(pick(f, "tokens", ".txt")));
            if (name.contains("whisper")) {
                OfflineWhisperModelConfig w = new OfflineWhisperModelConfig();
                w.setEncoder(enc); w.setDecoder(dec);
                if (code != null) w.setLanguage(code);
                else if (name.contains("aishell")) w.setLanguage("zh");
                m.setWhisper(w);
            } else {
                OfflineTransducerModelConfig t = new OfflineTransducerModelConfig();
                t.setEncoder(enc); t.setDecoder(dec); t.setJoiner(need(pick(f, "joiner", ".onnx")));
                m.setTransducer(t);
                if (name.contains("nemo")) m.setModelType("nemo_transducer");
            }
        }
        OfflineRecognizerConfig c = new OfflineRecognizerConfig();
        c.setModelConfig(m);
        rec = new OfflineRecognizer(null, c);
        loaded = name;
    }
    static synchronized String transcribe(byte[] wav) throws Exception {
        if (rec == null) throw new Exception("no model loaded");
        int at = 12;
        while (at + 8 < wav.length && !new String(wav, at, 4).equals("data"))
            at += 8 + java.nio.ByteBuffer.wrap(wav, at + 4, 4).order(java.nio.ByteOrder.LITTLE_ENDIAN).getInt();
        at += 8;
        float[] s = new float[Math.max(0, (wav.length - at) / 2)];
        for (int i = 0; i < s.length; i++) s[i] = (short) ((wav[at + 2 * i] & 255) | (wav[at + 2 * i + 1] << 8)) / 32768f;
        OfflineStream st = rec.createStream();
        if (forced != null) st.setOption("language", forced);
        st.acceptWaveform(s, 16000);
        rec.decode(st);
        String text = rec.getResult(st).getText().trim();
        st.release();
        return text;
    }
}
