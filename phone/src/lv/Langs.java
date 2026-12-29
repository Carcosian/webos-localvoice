package lv;
import java.util.*;

/* Languages are read from the model's name. An empty tag means the name does not say. */
class Langs {
    static final String KNOWN = " ar be de en es fr hr it ja ko pl pt ru th uk vi yue zh ";
    static String tag(String full) {
        String n = full.replace("sherpa-onnx-", "");
        /* Distil-Whisper is English only, and the AISHELL fine-tune is Mandarin. */
        if (n.startsWith("whisper")) return n.contains(".en") || n.contains("distil") ? "EN" : n.contains("aishell") ? "ZH" : "Multilingual";
        if (n.contains("funasr-nano")) return "31 languages";
        if (n.contains("parakeet-tdt-0.6b-redux") || n.contains("parakeet-tdt-0.6b-ultra")) return "25 languages";
        if (n.contains("multidataset")) return "EN";
        if (n.contains("qwen3")) return "Multilingual";
        if (n.contains("parakeet-tdt-0.6b-v2")) return "EN";
        if (n.contains("parakeet-tdt-0.6b-v3")) return "25 languages";
        Set<String> got = new LinkedHashSet<String>();
        for (String t : n.split("[-_]")) {
            if (KNOWN.contains(" " + t + " ")) got.add(t);
            else if (t.equals("korean")) got.add("ko");
            else if (t.equals("cantonese")) got.add("yue");
            else if (t.equals("thai")) got.add("th");
            else if (t.equals("russian") || t.equals("ru")) got.add("ru");
            else if (t.equals("gigaspeech")) got.add("en");
            else if (t.equals("wenetspeech")) got.add("zh");
        }
        if (got.size() > 3) return got.size() + " languages";
        StringBuilder s = new StringBuilder();
        for (String t : got) s.append(s.length() == 0 ? "" : ", ").append(t.toUpperCase(Locale.US));
        return s.toString();
    }
    /* The languages this model can be told to use, or null when it takes no choice. "" is automatic. */
    static String[][] choices(String name) {
        if (name.contains("whisper") && tag(name).equals("Multilingual"))
            return new String[][] {{"en", "", "bn", "hi", "ar", "zh", "ja", "ko", "es", "fr", "de", "it", "pt", "ru"},
                {"English", "Automatic", "Bengali", "Hindi", "Arabic", "Chinese", "Japanese", "Korean", "Spanish", "French", "German", "Italian", "Portuguese", "Russian"}};
        /* Qwen3-ASR has no Bengali. */
        if (name.contains("qwen3"))
            return new String[][] {{"en", "", "hi", "ar", "zh", "yue", "ja", "ko", "es", "fr", "de", "it", "pt", "ru"},
                {"English", "Automatic", "Hindi", "Arabic", "Chinese", "Cantonese", "Japanese", "Korean", "Spanish", "French", "German", "Italian", "Portuguese", "Russian"}};
        if (name.contains("sense-voice-zh-en"))
            return new String[][] {{"en", "", "zh", "ja", "ko", "yue"}, {"English", "Automatic", "Chinese", "Japanese", "Korean", "Cantonese"}};
        return null;
    }
    static int chosen(String[][] c, String code) {
        for (int i = 0; i < c[0].length; i++) if (c[0][i].equals(code)) return i;
        return 0;
    }
}
