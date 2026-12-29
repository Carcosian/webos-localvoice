# Local Voice (modified fork)
> AI assistance: this fork's changes were made with the help of AI (Claude). It has been tested on limited hardware. Use it at your own risk.

![Voice search from Glasshouse: Jellyfin, Nuvio and YouTube](images/demo.gif)

## Screenshots

<p align="center">
  <img src="images/glasshouse-control.jpg" alt="Glasshouse control tab with the Mic button" width="300">
</p>

![TV app main screen](images/tv-main.png)
![Patches screen](images/tv-patches.png)

A fork of [golololologol/webos-localvoice](https://github.com/golololologol/webos-localvoice), itself a fork of [haywirephoenix/webos-localvoice](https://github.com/haywirephoenix/webos-localvoice). It adds:

- `app/`: phone and PC recognition, saved words, and optional patches for YouTube, Nuvio, Jellyfin and Glasshouse.
- `phone/`: an Android app that records and recognises speech.
- `pc/`: a Linux recognition server (needs `python-pyqt6` (GPL), `qt6-multimedia`, `llama-server` / `whisper-server`; made for KDE and systemd).

**Security:** use on a home network you trust, and nowhere else. The TV, PC and phone only accept requests signed with a key made when you pair them, but audio and text are **not encrypted**, so others on the network can listen in. Someone actively intercepting the network at the moment of pairing could also get in. One exception to signing: Glasshouse's Mic button runs in a web browser, so the TV accepts it from the paired phone's address; someone faking that address could start the phone listening.

Something not working? See the [FAQ](FAQ.md).

## Setup

You need a rooted LG webOS TV with the Homebrew Channel. [cani.rootmy.tv](https://cani.rootmy.tv/) shows whether your model and firmware can be rooted and how. After rooting, turn off automatic firmware updates, which can remove root.

**TV**

1. Install the IPK from this repository's releases with `ares-install -d <tv> <file.ipk>`.
2. Open **Local Voice**, choose **Turn on**, then download a model in **Speech models**.

**PC** (optional, written for Arch Linux with KDE)

1. Install the requirements: `sudo pacman -S python-cryptography python-pyqt6`, plus `llama-server` or `whisper-server` for the models.
2. Run `python pc/local_voice_pc.py --install` once to add a menu entry, then open **Local Voice PC** from the menu.
3. Download and load a model.

**Phone** (optional)

1. Install the APK, allow the microphone, and download a model.
2. Press **Start server**.

**Pairing**

On the TV choose **Devices**, then **Pair a device**. Within two minutes, type the code into the PC or phone app. Repeat for the other one.

The apps find the TV by themselves; if yours does not, type the TV's address. The TV holds one PC and one phone, and pairing another replaces it. Device clocks must be within two minutes of each other.

## Microphone buttons

| | TV remote | Phone: **Speak to TV** and Glasshouse's **Mic** |
|---|---|---|
| Tap | **Hold only** (default): nothing. **Tap or hold**: listens until you pause | Listens until you pause |
| Hold | Listens until you let go | Listens until you let go |
| Longest | About 10 seconds (the TV's microphone service) | 10 seconds |
| Press again | Cancels | Cancels, also while the words are being sent or recognised |

After a tap, listening gives up if you say nothing for 5 seconds. **Quiet wait** sets how long a pause ends it, separately on the TV and the phone (0.8 seconds by default). Swiping away from a phone button also cancels.

**Glasshouse's Mic button** needs the paired phone and the Glasshouse patch on the TV's **Patches** screen. Reboot the TV after switching the patch. Glasshouse reads its page only as it starts, so after an update of Local Voice or Glasshouse changes the button, reboot once more; the TV tells you when.

## The TV listens by itself, or shows a network popup

LG's software keeps each mic button press and can send it again when Local Voice turns on or off. With **Toasts** on you may see "Listening" when you pressed nothing, or a popup asking you to connect the TV to the network.

- **Mic button: Hold only** (the default) listens only while the button is held, so a repeated press does not start listening. The popup can still appear.
- **Mic button: Tap or hold** also listens after a tap. Use it with the fix below.
- **Patches, Repeated press fix** (off by default) stops the presses being sent again. It is safe to try: it changes no files on your TV, and it will not apply unless the two LG libraries it relies on match exactly. It has been tested only on an LG C6.

After turning the fix on, press the mic button once: the switch is kept only after a press has worked with it. If you had used the button since the last reboot, then reboot once to clear those presses. Local Voice applies the fix again after each reboot; a press made before it has started can still be sent again. A press made while Local Voice's service is not running is dropped.

If the screen freezes or goes black, reboot the TV. A reboot means unplugging it for a minute, not standby. You can also reboot from the Homebrew Channel (**Settings**, then **System reboot**) or, with Glasshouse, from the remote control section of its dashboard.

Resting on a button for about 3 seconds shows its description.

## Undoing

- **A patch:** switch it off on the TV's **Patches** screen, then reopen the patched app (reboot the TV for Glasshouse).
- **Everything on the TV:** choose **Turn off** in Local Voice, which also removes all the patches. Do this **before** uninstalling the app. Then reboot the TV.
- **Leftover settings, keys and models,** after uninstalling: in a TV root shell, `rm -rf /var/lib/webosbrew/localvoice.* /media/developer/localvoice`.
- **Pairing:** **Forget** on the TV's Devices screen, and **Forget TV** in the phone app or **Forget the TV** in the PC app.

**Patches** can be switched off on the TV's Patches screen. App updates can break them.

**Tested on:** LG C6 (MR26GB remote), Oppo Reno 8T, Arch Linux with KDE. On the Oppo, open the phone app once after a reboot.

Models are downloaded separately, each under its own licence. Some are **not** openly licensed: see [THIRD-PARTY.md](THIRD-PARTY.md).

## Report a problem

Check the [FAQ](FAQ.md) first. [Open an issue](../../issues/new/choose) on this repository. Please report problems with this fork here, not to the original authors.

Give your TV model, webOS version, the app versions, what you did and what happened. A debug log helps: turn it on in the TV app, make the problem happen again, and copy `/tmp/localvoice/log.txt` from the TV before rebooting. Then turn the log off, which deletes it. The log includes the words you spoke, so remove anything private before posting it.

---

The original README follows.

# Local Voice

Speech recognition that runs on a rooted LG webOS TV. The remote's microphone button, and apps with their own such as YouTube, get their text from a model on the TV instead of LG's cloud service, with no changes to the apps. Audio is never saved or sent anywhere.

This fork adds support for newer Magic Remote audio services, faster microphone startup, and the multilingual Phonon 2.5 model. It is based on [the original Local Voice](https://github.com/haywirephoenix/webos-localvoice), which was developed on an LG BX with webOS 5.4. The microphone updates were tested on LG C3 and C4 TVs.

- Hold the remote's microphone button and speak, or press it once and speak until you pause: the words go into the selected text box, Kodi's keyboard, or a YouTube search.
- Apps with their own microphone button get the words as their speech result.
- With **Toasts** on (off by default), small pop-up messages show the status and what was heard, without closing the on-screen keyboard.
- Speech models are downloaded in the app, from a fixed list, each checked against a pinned checksum.
- Nothing about what you say or do is logged unless you turn on the debug log.
- No compatibility reports or usage data are sent.

## Install

See [Setup](#setup). The app uses the original app ID, so it reads the settings and models of an existing Local Voice.

After an update, turn Local Voice off and on again. With lifesgoodwithoutspying's **Voice** switch on, enable the Local Voice entries in its **Exceptions** tab and apply. TVs with a separate `voiceinput_hidraw` service also need a build that offers the [Magic Remote HID audio capture exception](https://github.com/lewisdoesstuff/lifesgoodwithoutspying/pull/72). See the upstream [installation notes](https://github.com/haywirephoenix/webos-localvoice/wiki/Installing).

## Speech models

[Phonon 2.5](https://huggingface.co/FermionResearch/Phonon-2.5) recognizes 25 European languages, including English, Russian and Ukrainian. Accuracy can drop when you switch languages within a phrase. The TV downloads the [converted C weights](https://huggingface.co/eschmidbauer/phonon-2.5-c) separately. They take 183 MB to download and 244 MiB on disk.

Phonon uses the faster int8 path on 64-bit ARM CPUs with dot-product instructions and a float32 path on other 64-bit ARM CPUs and ARMv7 CPUs with NEON and VFPv4. It needs about 600 MiB of available memory to start, including headroom for the TV. Moonshine tiny-en is the smallest model. Open a model's language badge with the Magic Remote or hover over it to see the supported languages.

## YouTube AdFree

The optional [YouTube AdFree 0.9.2 patch](tools/youtube-adfree-localvoice.js) lets voice searches open inside a running YouTube page. Turn on **Toasts** in Local Voice to see search feedback.

Copy the AdFree app's `webOSUserScripts/userScript.js` off the TV and keep that copy as a backup. Run `node tools/youtube-adfree-localvoice.js userScript.js userScript.patched.js` on your computer. Replace the installed AdFree copy with `userScript.patched.js` under the original name, then reopen YouTube. Repeat after an AdFree reinstall if it restores the script. The tool checks the original script's checksum before it makes a patched copy.

## Documentation

The [wiki](https://github.com/haywirephoenix/webos-localvoice/wiki) covers [using Local Voice](https://github.com/haywirephoenix/webos-localvoice/wiki/Using-Local-Voice), [speech models](https://github.com/haywirephoenix/webos-localvoice/wiki/Speech-models), [privacy and logging](https://github.com/haywirephoenix/webos-localvoice/wiki/Privacy-and-logging), [troubleshooting](https://github.com/haywirephoenix/webos-localvoice/wiki/Troubleshooting), [how it works](https://github.com/haywirephoenix/webos-localvoice/wiki/How-it-works), and [building it or using it from another app](https://github.com/haywirephoenix/webos-localvoice/wiki/For-developers).

## Build

```sh
pip install ziglang
python tools/build.py
```

Install the `patch` command before building. Pass `--no-phonon` to build an IPK with just the original speech engine. When publishing a release, pass `--sources` and attach the files in `dist/sources` to it: they are the source of the bundled GPL and LGPL libraries.

The phone app is built with `phone/build.sh` on Ubuntu or Debian. It needs the Android SDK tools and `libcommons-compress-java` from the system packages, the sherpa-onnx 1.13.0 AAR unpacked to `phone/aar/`, `kotlin-stdlib.jar` 2.0.21 in `phone/`, and your own signing key in `LV_KEY` and `LV_PASS`.

Run the tests with `node tests/detector.test.js`, `node tests/ctl.test.js`, `node tests/models.test.js`, `node tests/voiceinput.test.js` and `node tests/pair.test.js`. `python tests/pair.e2e.py` (needs python-cryptography) and `sh tests/pair.phone.sh` (needs a JDK) check the PC and phone pairing against the TV.

## Licence

MIT, see [LICENSE](LICENSE). The package includes third-party libraries, listed in [THIRD-PARTY.md](THIRD-PARTY.md). Speech models are downloaded separately.

## Thanks

Speech recognition runs on [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx), with [Parakeet](https://huggingface.co/nvidia/parakeet-tdt_ctc-110m) by NVIDIA and [Moonshine](https://github.com/moonshine-ai/moonshine) by Moonshine AI.
