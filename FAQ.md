# FAQ

## Setup and pairing

### Pairing fails
Type the code within two minutes of choosing **Pair a device** on the TV. The clocks on the TV, PC and phone must be within two minutes of each other. If the app can't find the TV, type the TV's address.

### My first phone or PC stopped working after I paired another
The TV holds one phone and one PC. Pairing another one replaces it.

### The phone or PC says no model is loaded
Download a model in that app and load it. Each device has its own models. On the phone, also press **Start server**.

### The phone doesn't respond after I reboot it
Open the Local Voice app on the phone once, and check that its server is started. Some phones also stop background apps: allow Local Voice to run in the background in the phone's battery settings.

## Speaking

### Tapping the remote's microphone button does nothing
The default is **Hold only**. Hold the button while you speak, or switch to **Tap or hold** in the TV app.

### My words get cut off after I tap the button
Listening ends after a short pause. Raise **Quiet wait** (try 1.5 seconds), or hold the button while you speak. The TV remote and the phone each have their own Quiet wait setting.

### Long sentences get cut off
Listening stops after about 10 seconds. Say it in shorter parts.

### The TV often mishears me
The remote's microphone can be poor. Run **Set up microphone**, try another speech model, or use the paired phone as the microphone. If it keeps mishearing Nuvio, Jellyfin or YouTube, add the word it hears under **My words**.

### I don't see "Listening" or the words it heard
Turn on **Toasts** in the TV app. They are off by default.

## Spoken commands

### How do I open an app by voice?
Say "open" and then the app's name.

### How do I search by voice?
Say "search", the app's name, "for" and then what you want, such as "search Nuvio for The Lion King". This works with Nuvio, Jellyfin and YouTube. Nuvio and Jellyfin need their patch switched on. Saying only "search" and the app's name does nothing.

### A command was typed as plain text
Commands work when no text box is selected, and also in the Nuvio and Jellyfin search boxes. In other text boxes your words are typed as you said them.

### The words are something like "speaking in foreign language"
Some Whisper models write this when they can't make out the speech. Try again, check the speech language setting, or use another model.

## Apps and patches

### I switched a patch on, but nothing changed
Fully close the patched app and open it again. For Glasshouse, reboot the TV.

### Nuvio search doesn't react
Switch on the Nuvio patch, fully close Nuvio, then speak on its search screen **without** selecting the search box.

### Holding Glasshouse's Mic button doesn't work after an update
Reboot the TV once more. Glasshouse reads its page only as it starts.

### A patch stopped working after an app update
App updates can break patches. Switch the patch off and on, then reopen the app. If it still fails, report it with the app's version.

## Updates and problems

### Voice stopped working after an update
In the TV app, choose **Turn off**, then **Turn on**.

### The TV starts listening by itself, or asks me to connect to a network
LG's software can send an old mic button press again. Keep **Mic button** on **Hold only**, or try **Repeated press fix** under **Patches**. See the README for details.

### The screen freezes or goes black
Reboot the TV: unplug it for a minute. Standby is not a reboot.

### Voice stopped working after a TV firmware update
Firmware updates can remove root. Check that your TV is still rooted, and keep automatic updates off.

### I want to uninstall
Choose **Turn off** in Local Voice **before** uninstalling, then reboot the TV.

## Something else

[Report a problem](../../issues/new/choose).
