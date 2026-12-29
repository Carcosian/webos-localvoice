package lv;
import android.content.*;

/* Starts the server again after a phone restart or an app update, if it was running. */
public class Boot extends BroadcastReceiver {
    public void onReceive(Context c, Intent i) {
        if (c.getSharedPreferences("lv", 0).getBoolean("enabled", false))
            c.startService(new Intent(c, Server.class).setAction("boot"));
    }
}
