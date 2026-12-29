#!/usr/bin/env python3
"""Local Voice PC add-on: download, load and test speech models. Needs llama-server and/or whisper-server."""
import array, base64, configparser, hashlib, hmac, io, importlib.util, json, os, shutil, signal, socket, subprocess, sys, threading, time, urllib.error, urllib.request, uuid, wave
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

VERSION = "1.0.0"
ROOT = Path.home() / ".local/share/local-voice-pc"
CONF = ROOT / "config.json"
ADMIN_PORT, TV_PORT = 8095, 8098
# The usual ports of the two engines. Another free one is used if these cannot be.
ENGINE_PORTS = {"llama-server": 8097, "whisper-server": 8197}
ENGINE = ""  # address of the running engine
HF = "https://huggingface.co"

# Names for models downloaded by earlier versions, which saved no details beside the files.
KNOWN = {"qwen3-asr-1.7b": {"name": "Qwen3-ASR 1.7B", "engine": "llama-server"},
         "whisper-turbo": {"name": "Whisper large-v3-turbo", "engine": "whisper-server"},
         "whisper-large": {"name": "Whisper large-v3", "engine": "whisper-server"},
         "whisper-small": {"name": "Whisper small.en", "engine": "whisper-server"}}
OLD_IDS = {"ggml-large-v3-turbo.bin": "whisper-turbo", "ggml-large-v3.bin": "whisper-large", "ggml-small.en.bin": "whisper-small"}

lock = threading.RLock()
proc, loaded, state = None, "", "No model loaded"
jobs = {}
catalog, catalog_note, fetching = {}, "", threading.Lock()
activity = []
BOOT = uuid.uuid4().hex  # tells an open page that the app has been restarted

# Icon from the Local Voice project, MIT licence, copyright (c) 2026 haywirephoenix.
ICON = base64.b64decode(
    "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"
    "y0qnxSUPzwAAAABJRU5ErkJggg==")

def icon():
    """Saves the icon where the desktop entry and notifications can read it."""
    path = ROOT / "icon.png"
    ROOT.mkdir(parents=True, exist_ok=True)
    path.write_bytes(ICON)
    return str(path)

def note(words):
    """Newest first, the last 50 lines, kept in memory only."""
    activity.insert(0, time.strftime("%H:%M:%S  ") + " ".join(words.split()))
    del activity[50:]

def conf():
    try:
        return json.loads(CONF.read_text())
    except Exception:
        return {"model": ""}

def save(**kw):
    ROOT.mkdir(parents=True, exist_ok=True)
    CONF.write_text(json.dumps({**conf(), **kw}))

def folder(mid):
    return ROOT / "models" / mid

def installed(mid):
    return (folder(mid) / ".complete").exists()

def have():
    try:
        return sorted(d.name for d in (ROOT / "models").iterdir() if (d / ".complete").exists())
    except OSError:
        return []

def meta(mid):
    try:
        return json.loads((folder(mid) / "model.json").read_text())
    except Exception:
        return KNOWN.get(mid) or catalog.get(mid) or {"name": mid, "engine": "whisper-server"}

def get_json(url):
    with urllib.request.urlopen(url, timeout=30) as r:
        return json.load(r)

def tree(repo):
    return {f["path"]: f["size"] for f in get_json(f"{HF}/api/models/{repo}/tree/main")
            if f.get("type", "file") == "file" and "/" not in f["path"]}

def entry(name, engine, repo, files, sizes):
    return {"name": name, "engine": engine, "repo": repo, "files": files, "size": sum(sizes[f] for f in files)}

def whisper_models():
    repo, got = "ggerganov/whisper.cpp", {}
    sizes = tree(repo)
    for f in sizes:
        if f.startswith("ggml-") and f.endswith(".bin") and "encoder" not in f:
            short = f[5:-4]
            got[OLD_IDS.get(f, "whisper-" + short)] = entry("Whisper " + short, "whisper-server", repo, [f], sizes)
    return got

def qwen_models():
    got = {}
    for r in get_json(f"{HF}/api/models?author=ggml-org&search=Qwen3-ASR"):
        repo = r["id"]
        sizes = tree(repo)
        ggufs = [f for f in sizes if f.lower().endswith(".gguf") and "-of-" not in f]
        extra = [f for f in ggufs if f.startswith("mmproj")]
        for f in ggufs:
            if f in extra or not extra:
                continue
            quant = f[:-5].split("-")[-1].lower()
            mm = sorted(extra, key=lambda m: (not m.lower().endswith(quant + ".gguf"), "bf16" not in m.lower(), sizes[m]))[0]
            mid = f[:-5].lower()
            if mid.startswith("qwen3-asr-1.7b") and quant == "bf16":
                mid = "qwen3-asr-1.7b"
            got[mid] = entry(f[:-5], "llama-server", repo, [f, mm], sizes)
    return got

def refresh():
    """Gets the model list from Hugging Face, keeping the saved one if that fails."""
    global catalog, catalog_note
    if not fetching.acquire(blocking=False):
        return
    try:
        if not catalog:
            try:
                catalog = json.loads((ROOT / "catalog.json").read_text())
            except Exception:
                catalog_note = "Getting the model list..."
        got, errors = {}, []
        for source in (qwen_models, whisper_models):
            try:
                got.update(source())
            except Exception as e:
                errors.append(str(e))
        # A source that failed keeps what was listed before.
        catalog = {**catalog, **got} if errors else got
        catalog_note = f"Could not refresh the whole list: {errors[0]}" if errors else ""
        if errors:
            note(catalog_note)
        ROOT.mkdir(parents=True, exist_ok=True)
        (ROOT / "catalog.json").write_text(json.dumps(catalog))
    finally:
        fetching.release()

def download(mid):
    m, d = catalog[mid], folder(mid)
    try:
        d.mkdir(parents=True, exist_ok=True)
        total, done = m["size"], 0
        if shutil.disk_usage(d).free < total:
            raise RuntimeError("not enough disk space")
        note(f"Downloading {m['name']}")
        for name in m["files"]:
            with urllib.request.urlopen(f"{HF}/{m['repo']}/resolve/main/{name}", timeout=60) as r, open(d / name, "wb") as out:
                want, got = int(r.headers.get("Content-Length", 0)), 0
                while chunk := r.read(1 << 20):
                    out.write(chunk)
                    got += len(chunk)
                    jobs[mid] = {"text": f"{(done + got) >> 20} MB of {total >> 20} MB", "percent": min(100, (done + got) * 100 // max(1, total))}
            if want and got != want:
                raise RuntimeError("download was cut short")
            done += got
        (d / "model.json").write_text(json.dumps({"name": m["name"], "engine": m["engine"]}))
        (d / ".complete").touch()
        jobs.pop(mid, None)
        note(f"Downloaded {m['name']}")
    except Exception as e:
        shutil.rmtree(d, ignore_errors=True)
        jobs[mid] = {"text": f"Failed: {e}", "failed": True}
        note(f"Download of {m['name']} failed: {e}")

QUIET = 8 * 60  # the TV says it is on every 3 minutes
resting, last_tv = False, 0.0  # last_tv stays 0 until the TV has sent a signal
awake_proc, popup = None, False
extras_lock = threading.RLock()

def flag(key):
    return bool(conf().get(key, False))

def show_popup(closing=False):
    """A two-second notification when the server starts and when it stops."""
    global popup
    with extras_lock:
        if not flag("notify"):
            popup = False
            return
        if popup != closing or not shutil.which("notify-send"):
            return  # nothing has changed since the last one
        title = "Local Voice PC server stopped" if closing else "Local Voice PC server running"
        words = "The TV cannot use this PC until you start it again." if closing else state
        subprocess.run(["notify-send", "-t", "2000", "-h", "int:transient:1", "-a", "Local Voice PC", "-i", icon(),
                        title, words], capture_output=True, timeout=5)
        popup = not closing

def keep_awake(on):
    """Holds off sleep, through KDE's own tool too where there is one."""
    global awake_proc
    with extras_lock:
        if awake_proc and awake_proc.poll() is not None:
            awake_proc = None
        if on and not awake_proc:
            cmd = []
            if shutil.which("kde-inhibit"):
                cmd += ["kde-inhibit", "--power"]
            if shutil.which("systemd-inhibit"):
                cmd += ["systemd-inhibit", "--what=sleep:idle", "--who=Local Voice PC", "--why=Waiting for the TV"]
            if cmd:
                awake_proc = subprocess.Popen([*cmd, "sleep", "infinity"], start_new_session=True,
                                              stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        elif not on and awake_proc:
            try:
                os.killpg(awake_proc.pid, signal.SIGTERM)
                awake_proc.wait(5)
            except (OSError, subprocess.TimeoutExpired):
                pass
            awake_proc = None

# --- pairing with the TV ---
# The shared key comes from an ECDH exchange confirmed with the code on the TV, so it is never sent.
# Every request and reply is signed with it. Nothing is encrypted.
PAIR = ROOT / "pair.json"
TV_PAIR_PORT, WINDOW = 8099, 120
seen = {}  # nonces of recent requests, so that none is accepted twice
seen_lock = threading.Lock()

def paired():
    try:
        d = json.loads(PAIR.read_text())
        return {"tv": d["tv"], "key": bytes.fromhex(d["key"])}
    except Exception:
        return None

def keep_pair(tv, key):
    ROOT.mkdir(parents=True, exist_ok=True)
    tmp = PAIR.with_suffix(".tmp")
    with os.fdopen(os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w") as f:
        json.dump({"tv": tv, "key": key.hex()}, f)
    os.replace(tmp, PAIR)

def mac(key, *parts):
    return hmac.new(key, "\n".join(str(x) for x in parts).encode(), hashlib.sha256).hexdigest()

def sha(data):
    return hashlib.sha256(data).hexdigest()

def check_request(headers, method, path, body):
    """Returns None for a genuine, fresh request from the TV, otherwise why not."""
    p, now = paired(), time.time()
    if not p:
        return "not paired"
    t, nonce = headers.get("X-LV-Time", ""), headers.get("X-LV-Nonce", "")
    good = mac(p["key"], "req", "tv", method, path, t, nonce, sha(body))
    if not hmac.compare_digest(good.encode(), headers.get("X-LV-Auth", "").encode()):
        return "not paired"
    if not t.isdigit() or abs(now - int(t) / 1000) > WINDOW:
        return "clocks differ"
    with seen_lock:
        for n in [n for n, until in seen.items() if until < now]:
            del seen[n]
        if nonce in seen:
            return "repeated request"
        seen[nonce] = int(t) / 1000 + WINDOW + 1

def discover():
    """The addresses of the TVs that answer on this network."""
    found = []
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as c:
            c.setsockopt(socket.SOL_SOCKET, socket.SO_BROADCAST, 1)
            c.settimeout(0.5)
            c.sendto(b"LOCALVOICE?", ("255.255.255.255", TV_PAIR_PORT))
            end = time.time() + 1.5
            while time.time() < end:
                try:
                    data, peer = c.recvfrom(64)
                except socket.timeout:
                    continue
                if data == b"LOCALVOICE TV" and peer[0] not in found:
                    found.append(peer[0])
    except OSError:
        pass
    return found

def post_tv(host, path, data, headers=None):
    req = urllib.request.Request(f"http://{host}:{TV_PAIR_PORT}{path}", data, headers or {})
    with urllib.request.urlopen(req, timeout=5) as r:
        return r.status, r.headers, r.read(65536)

def pair(host, code):
    """Pairs with the TV that is showing this code."""
    try:
        from cryptography.hazmat.primitives import serialization
        from cryptography.hazmat.primitives.asymmetric import ec
    except ImportError:
        raise RuntimeError("Pairing needs python-cryptography: sudo pacman -S python-cryptography")
    code = "".join(code.split())
    if len(code) != 6 or not code.isdigit():
        raise RuntimeError("Type the 6 digits shown on the TV")
    hosts = [host] if host else discover()
    if len(hosts) != 1:
        raise RuntimeError("No TV found. Type its address" if not hosts else "More than one TV found. Type its address")
    host = hosts[0]
    mine = ec.generate_private_key(ec.SECP256R1())
    pub = base64.b64encode(mine.public_key().public_bytes(serialization.Encoding.X962,
                                                          serialization.PublicFormat.UncompressedPoint)).decode()
    try:
        first = json.loads(post_tv(host, "/pair/start", json.dumps({"role": "pc", "port": TV_PORT, "pub": pub}).encode())[2])
        theirs = ec.EllipticCurvePublicKey.from_encoded_point(ec.SECP256R1(), base64.b64decode(first["pub"]))
        shared = mine.exchange(ec.ECDH(), theirs)
        text = f"lv1|pc|{TV_PORT}|{pub}|{first['pub']}"
        proof = mac(shared, f"device|{code}|{text}")
        last = json.loads(post_tv(host, "/pair/confirm", json.dumps({"id": first["id"], "proof": proof}).encode())[2])
    except urllib.error.HTTPError as e:
        try:
            raise RuntimeError(json.loads(e.read())["error"])
        except (ValueError, KeyError):
            raise RuntimeError(f"The TV said {e.code}")
    except OSError:
        raise RuntimeError(f"Could not reach the TV at {host}")
    if not hmac.compare_digest(mac(shared, f"tv|{code}|{text}"), str(last.get("proof"))):
        raise RuntimeError("The TV's answer did not match. Not paired")
    keep_pair(host, bytes.fromhex(mac(shared, f"key|{text}")))
    note(f"Paired with the TV at {host}")

def hello(host, key):
    """Tells the TV where this PC is. True if the TV that answers holds the key."""
    body = json.dumps({"port": TV_PORT}).encode()
    t, nonce = str(int(time.time() * 1000)), uuid.uuid4().hex
    try:
        status, headers, reply = post_tv(host, "/hello", body, {"X-LV-Role": "pc", "X-LV-Time": t, "X-LV-Nonce": nonce,
                                         "X-LV-Auth": mac(key, "req", "dev", "POST", "/hello", t, nonce, sha(body))})
    except OSError:
        return False
    return hmac.compare_digest(mac(key, "res", "tv", nonce, status, sha(reply)), headers.get("X-LV-Auth", ""))

def keep_in_touch():
    """Once a minute, so the TV follows a change of this PC's address, and this PC one of the TV's."""
    while True:
        p = paired()
        if p and tv_server and not hello(p["tv"], p["key"]):
            for host in discover():
                if host != p["tv"] and hello(host, p["key"]):
                    keep_pair(host, p["key"])
                    note(f"The TV is now at {host}")
                    break
        time.sleep(60)

tv_server = None  # None while the server is stopped
power_lock = threading.Lock()

def serve_tv():
    global tv_server
    tv_server = ThreadingHTTPServer(("0.0.0.0", TV_PORT), TV)
    threading.Thread(target=tv_server.serve_forever, daemon=True).start()

def start_server():
    global state
    with power_lock:
        if tv_server:
            return
        serve_tv()  # raises if the port is taken, leaving the server stopped
        save(stopped=False)
    note("Server started")
    state = "Ready" if loaded else "No model loaded"
    mid = conf()["model"]
    if not loaded and mid in have():
        threading.Thread(target=load, args=(mid,), daemon=True).start()
    apply_extras()

def stop_server():
    """Stops answering the TV and frees the model. Stays stopped until Start is pressed."""
    global tv_server, resting, last_tv, state
    with power_lock:
        if not tv_server:
            return
        tv_server.shutdown()
        tv_server.server_close()
        tv_server = None
        save(stopped=True)
    resting, last_tv = False, 0.0
    unload()
    state = "Server stopped"
    note(state)
    apply_extras()

def apply_extras():
    try:
        keep_awake(flag("awake") and not resting and bool(tv_server))
        show_popup(closing=not tv_server)
    except Exception as e:
        note(f"Could not apply a setting: {e}")

def rest(why):
    global resting, state
    if resting or not flag("follow"):
        return
    resting = True
    note(f"{why}, model unloaded")
    unload()
    state = "Waiting for the TV"
    apply_extras()

def wake_up():
    global resting, state
    if not resting:
        return
    resting = False
    note("TV is on, loading the model")
    mid = conf()["model"]
    state = "No model loaded"
    if mid in have():
        threading.Thread(target=load, args=(mid,), daemon=True).start()
    apply_extras()

def heard(off=False, signalled=False):
    """Called for every request from the TV."""
    global last_tv
    with extras_lock:
        # Silence only means something once the TV has sent an on or off signal.
        if signalled or last_tv:
            last_tv = time.time()
        if off:
            rest("TV is off")
        else:
            wake_up()

def watch():
    while True:
        time.sleep(10)
        with extras_lock:
            if last_tv and time.time() - last_tv > QUIET:
                rest("No word from the TV")
        if flag("awake") and not resting and tv_server:
            keep_awake(True)

def unload():
    global proc, loaded, state
    with lock:
        if proc:
            proc.terminate()
            try:
                proc.wait(10)
            except subprocess.TimeoutExpired:
                proc.kill()
        if loaded:
            note(f"Unloaded {meta(loaded)['name']}")
        proc, loaded, state = None, "", "No model loaded"

LANGUAGES = {"en": "English", "auto": "Automatic", "bn": "Bengali", "hi": "Hindi", "ar": "Arabic", "zh": "Chinese", "ja": "Japanese",
             "ko": "Korean", "es": "Spanish", "fr": "French", "de": "German", "it": "Italian", "pt": "Portuguese", "ru": "Russian"}

def tag(name):
    """Languages, read from the model's name. Empty when the name does not say."""
    n = name.lower()
    if "qwen3" in n:
        return "Multilingual"
    if "whisper" in n:
        return "EN" if ".en" in n else "" if "distil" in n else "Multilingual"
    return ""

def languages(mid):
    """The choices for a model, or None when it takes no choice."""
    m = meta(mid)
    if tag(m["name"]) != "Multilingual":
        return None
    if m["engine"] == "whisper-server":
        return LANGUAGES
    # Qwen3-ASR has no Bengali.
    return {k: v for k, v in LANGUAGES.items() if k != "bn"} if "qwen3" in m["name"].lower() else None

def language(mid):
    """The saved language if this model has it, otherwise English."""
    lang = conf().get("language", "en")
    return lang if lang in (languages(mid) or {}) else "en"

def free_port(want=0):
    """The wanted port if nothing holds it, otherwise any free one."""
    for port in (want, 0):
        try:
            with socket.socket() as c:
                # A recently closed connection does not count as taken. A running server does.
                c.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
                c.bind(("127.0.0.1", port))
                return c.getsockname()[1]
        except OSError:
            if not port:
                raise

def engine_error():
    """The line of the engine's log that best says what went wrong."""
    try:
        lines = [x.strip() for x in (ROOT / "engine.log").read_text(errors="replace").splitlines() if x.strip()]
    except OSError:
        return ""
    bad = [x for x in lines if any(w in x.lower() for w in ("error", "fail", "couldn't"))]
    return (bad or lines or [""])[-1][:300]

def command(mid, port):
    m, d = meta(mid), folder(mid)
    files = [p for p in d.iterdir() if p.name not in (".complete", "model.json")]
    net = ["--host", "127.0.0.1", "--port", str(port)]
    if m["engine"] == "llama-server":
        mm = next(p for p in files if p.name.startswith("mmproj"))
        main = next(p for p in files if not p.name.startswith("mmproj"))
        return ["llama-server", "-m", str(main), "--mmproj", str(mm), "-ngl", "99", *net]
    return ["whisper-server", "-m", str(files[0]), "-l", language(mid), *net]

def ready():
    try:
        urllib.request.urlopen(ENGINE + "/health", timeout=1)
        return True
    except urllib.error.HTTPError as e:
        return e.code == 404
    except Exception:
        return False

def start_engine(mid, port):
    global proc, ENGINE
    ENGINE = f"http://127.0.0.1:{port}"
    ROOT.mkdir(parents=True, exist_ok=True)
    with open(ROOT / "engine.log", "wb") as log:
        proc = subprocess.Popen(command(mid, port), stdout=log, stderr=log)
    return proc

def load(mid):
    global proc, loaded, state, resting
    with lock:
        resting = False
        unload()
        try:
            want = ENGINE_PORTS[meta(mid)["engine"]]
            port = free_port(want)
            p = start_engine(mid, port)
        except Exception as e:
            state = f"Could not start: {e}"
            note(state)
            return
        state = f"Loading {meta(mid)['name']}..."
        note(state)
    retried = False
    for _ in range(600):
        time.sleep(0.5)
        with lock:
            if proc is not p:
                return
            if p.poll() is not None:
                why = engine_error()
                if "couldn't bind" in why and not retried:
                    retried = True
                    note(f"Port {port} was refused, trying another")
                    try:
                        port = free_port()
                        p = start_engine(mid, port)
                        continue
                    except Exception as e:
                        why = str(e)
                state = f"Could not load {meta(mid)['name']}: {why or 'the engine stopped'} (see {ROOT / 'engine.log'})"
                proc = None
                note(state)
                return
            if ready():
                loaded, state = mid, "Ready"
                save(model=mid)
                note(f"Loaded {meta(mid)['name']}")
                threading.Thread(target=apply_extras, daemon=True).start()
                return
    unload()
    note(f"Gave up loading {meta(mid)['name']}")

def transcribe(wav):
    mid = loaded
    if not mid:
        raise RuntimeError("no model loaded")
    if meta(mid)["engine"] == "llama-server":
        audio = {"type": "input_audio", "input_audio": {"data": base64.b64encode(wav).decode(), "format": "wav"}}
        request = {"messages": [{"role": "user", "content": [audio]}]}
        lang = language(mid) if languages(mid) else "auto"
        if lang != "auto":
            # Starts the answer the way Qwen's own toolkit does when a language is forced.
            request["messages"].append({"role": "assistant", "content": f"language {LANGUAGES[lang]}<asr_text>"})
            request.update(continue_final_message=True, add_generation_prompt=False, reasoning_format="auto")
        body = json.dumps(request).encode()
        url, kind = "/v1/chat/completions", "application/json"
    else:
        b = uuid.uuid4().hex
        body = b"".join(f'--{b}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode()
                        for k, v in (("response_format", "json"),))
        body += (f'--{b}\r\nContent-Disposition: form-data; name="file"; filename="a.wav"\r\n'
                 "Content-Type: audio/wav\r\n\r\n").encode() + wav + f"\r\n--{b}--\r\n".encode()
        url, kind = "/inference", f"multipart/form-data; boundary={b}"
    start = time.time()
    with urllib.request.urlopen(urllib.request.Request(ENGINE + url, body, {"Content-Type": kind}), timeout=60) as r:
        out = json.load(r)
    text = out["choices"][0]["message"]["content"] if "choices" in out else out["text"]
    return {"text": text.split("<asr_text>")[-1].strip(), "ms": round((time.time() - start) * 1000), "model": mid}

UNIT = Path.home() / ".config/systemd/user/local-voice-pc.service"

def autostart(on):
    if on:
        UNIT.parent.mkdir(parents=True, exist_ok=True)
        UNIT.write_text(f'[Unit]\nDescription=Local Voice PC add-on\n[Service]\nExecStart="{sys.executable}" "{Path(__file__).resolve()}"\nRestart=on-failure\n[Install]\nWantedBy=default.target\n')
    subprocess.run(["systemctl", "--user", "daemon-reload"], check=True)
    subprocess.run(["systemctl", "--user", "enable" if on else "disable", UNIT.name], check=True)

def address():
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.connect(("10.255.255.255", 9))  # nothing is sent; this only picks the network card
            return s.getsockname()[0]
    except OSError:
        return "?"

def row(mid, m):
    size = sum(p.stat().st_size for p in folder(mid).iterdir()) if installed(mid) else m.get("size", 0)
    return {"id": mid, "name": m["name"], "engine": m["engine"], "installed": installed(mid), "mb": size >> 20,
            "missing": not shutil.which(m["engine"]), "tag": tag(m["name"]), "job": jobs.get(mid)}

def status():
    listed = dict(catalog)
    return {"boot": BOOT, "state": state, "loaded": loaded, "loadedName": meta(loaded)["name"] if loaded else "",
            "address": f"{address()}:{TV_PORT}", "on": bool(tv_server),
            "tv": (paired() or {}).get("tv", ""),
            "languages": languages(loaded) if loaded else None, "language": language(loaded) if loaded else "en",
            "follow": flag("follow"), "notify": flag("notify"), "awake": flag("awake"),
            "canNotify": bool(shutil.which("notify-send")), "canAwake": bool(shutil.which("systemd-inhibit") or shutil.which("kde-inhibit")),
            "tvSeen": bool(last_tv), "autostart": (UNIT.parent / "default.target.wants" / UNIT.name).exists(), "activity": activity,
            "note": catalog_note, "catalog": [row(k, m) for k, m in listed.items()],
            "models": [row(k, meta(k)) for k in have()]}

class Base(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def send(self, data, code=200, kind="application/json"):
        body = data.encode() if isinstance(data, str) else json.dumps(data).encode()
        self.send_response(code)
        self.send_header("Content-Type", kind + "; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def body(self):
        n = int(self.headers.get("Content-Length", 0))
        if n > 5_000_000:
            raise RuntimeError("recording too large")
        return self.rfile.read(n)

class Admin(Base):
    def local(self):
        return self.headers.get("Host", "").split(":")[0] in ("127.0.0.1", "localhost")

    def do_GET(self):
        if not self.local():
            return self.send({"error": "forbidden"}, 403)
        if self.path != "/api/status":
            return self.send({"error": "not found"}, 404)
        self.send(status())

    def do_POST(self):
        if not self.local() or self.headers.get("X-LV") != "1":
            return self.send({"error": "forbidden"}, 403)
        try:
            data, a = self.body(), self.path.rsplit("/", 1)[-1]
            if a == "test":
                return self.send(transcribe(data))
            arg = data.decode()
            if a == "quit":
                begin_quit()
                self.send({"ok": True})
                return threading.Thread(target=self.server.shutdown, daemon=True).start()
            if a == "start":
                start_server()
            elif a == "stop":
                stop_server()
            elif a == "refresh":
                threading.Thread(target=refresh, daemon=True).start()
            elif a in ("follow", "notify", "awake"):
                save(**{a: arg == "1"})
                if a == "follow" and arg != "1":
                    wake_up()
                apply_extras()
            elif a == "language" and arg in LANGUAGES:
                save(language=arg)
                # Qwen takes it with each request; Whisper takes it when it starts.
                if loaded and languages(loaded) and meta(loaded)["engine"] == "whisper-server":
                    threading.Thread(target=load, args=(loaded,), daemon=True).start()
            elif a == "pair":
                asked = json.loads(arg)
                pair(asked.get("tv", "").strip(), asked.get("code", ""))
            elif a == "unpair":
                PAIR.unlink(missing_ok=True)
                note("Forgot the TV")
            elif a == "autostart":
                autostart(arg == "1")
            elif a == "unload":
                unload()
                save(model="")
                apply_extras()
            elif arg not in catalog and arg not in have():
                raise RuntimeError("unknown model")
            elif a == "download" and arg in catalog and not installed(arg):
                if not jobs.get(arg, {"failed": True}).get("failed"):
                    raise RuntimeError("already downloading")
                jobs[arg] = {"text": "starting", "percent": 0}
                threading.Thread(target=download, args=(arg,), daemon=True).start()
            elif a == "load" and installed(arg):
                threading.Thread(target=load, args=(arg,), daemon=True).start()
            elif a == "delete" and installed(arg):
                if loaded == arg:
                    unload()
                note(f"Deleted {meta(arg)['name']}")
                shutil.rmtree(folder(arg), ignore_errors=True)
            self.send({"ok": True})
        except Exception as e:
            self.send({"error": str(e)})

class TV(Base):
    """The only part reachable from the network. Answers the paired TV and nothing else."""
    nonce = None

    def who(self):
        return self.client_address[0]

    def send(self, data, code=200, kind="application/json"):
        body = json.dumps(data).encode()
        self.send_response(code)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(body)))
        p = paired()
        if self.nonce and p:
            self.send_header("X-LV-Auth", mac(p["key"], "res", "dev", self.nonce, code, sha(body)))
        self.end_headers()
        self.wfile.write(body)

    def signed(self, body):
        why = check_request(self.headers, self.command, self.path, body)
        if why:
            self.send({"error": why}, 401)
            return False
        self.nonce = self.headers["X-LV-Nonce"]
        return True

    def do_GET(self):
        if not self.signed(b""):
            return
        heard()
        note(f"{self.who()} checked: PC ready" if loaded else f"{self.who()} checked: no model loaded")
        self.send({"ready": bool(loaded)}, 200 if loaded else 503)

    def do_POST(self):
        try:
            data = self.body()
        except (RuntimeError, ValueError) as e:
            return self.send({"error": str(e)}, 413)
        if not self.signed(data):
            return
        if self.path in ("/tv/on", "/tv/off"):
            heard(off=self.path == "/tv/off", signalled=True)
            return self.send({"ok": True})
        heard()
        if self.path != "/transcribe":
            return self.send({"error": "not found"}, 404)
        try:
            out = transcribe(data)
            note(f'Answered by PC ({meta(loaded)["name"]}) in {out["ms"]} ms: "{out["text"]}"')
            self.send(out)
        except Exception as e:
            note(f"{self.who()} got an error: {e}")
            self.send({"error": str(e)}, 503)

def install():
    """Adds an app menu entry and a desktop icon that start the add-on and open its page."""
    entry = (f"[Desktop Entry]\nType=Application\nCategories=Utility;\nName=Local Voice PC\nIcon={icon()}\n"
             f'Exec="{sys.executable}" "{Path(__file__).resolve()}" --open\nTerminal=false\n')
    try:
        desk = subprocess.run(["xdg-user-dir", "DESKTOP"], capture_output=True, text=True).stdout.strip()
    except OSError:
        desk = ""
    for d in (Path.home() / ".local/share/applications", Path(desk) if desk else Path.home() / "Desktop"):
        d.mkdir(parents=True, exist_ok=True)
        f = d / "local-voice-pc.desktop"
        f.write_text(entry)
        f.chmod(0o755)
        print("Added", f)
    # KDE keeps its own copy of the start menu, so ask it to read the entries again.
    tool = shutil.which("kbuildsycoca6") or shutil.which("kbuildsycoca5")
    if tool:
        subprocess.run([tool], capture_output=True, timeout=60)
        print("Refreshed the KDE menu")

def desktop_env():
    """What the desktop has told systemd, for a start at login that came before the desktop."""
    try:
        out = subprocess.run(["systemctl", "--user", "show-environment"], capture_output=True, text=True, timeout=5).stdout
    except (OSError, subprocess.TimeoutExpired):
        return {}
    keys = ("DISPLAY", "WAYLAND_DISPLAY", "XAUTHORITY", "XDG_CURRENT_DESKTOP", "DBUS_SESSION_BUS_ADDRESS")
    return dict(line.split("=", 1) for line in out.splitlines() if line.split("=", 1)[0] in keys)

def breeze_dark():
    """True if the Plasma panel is Breeze Dark. A global theme writes its choices to kdedefaults."""
    base = Path(os.environ.get("XDG_CONFIG_HOME") or Path.home() / ".config")
    def read(name, group, key):
        for path in (base / name, base / "kdedefaults" / name):
            c = configparser.ConfigParser(strict=False, interpolation=None)
            try:
                c.read(path)
            except (configparser.Error, OSError, UnicodeError):
                continue
            if c.has_option(group, key):
                return c.get(group, key)
        return ""
    style = read("plasmarc", "Theme", "name")
    if style in ("", "default"):  # the Breeze style follows the colour scheme
        return read("kdeglobals", "General", "ColorScheme") == "BreezeDark"
    return style == "breeze-dark"

def light_icon():
    """The bars of the icon in off-white, without the white tile behind them."""
    from PyQt6.QtCore import QRect, QRectF
    from PyQt6.QtGui import QColor, QIcon, QImage, QPainter, QPen, QPixmap
    src = QImage.fromData(ICON)
    out = QImage(src.size(), QImage.Format.Format_ARGB32)
    out.fill(0)
    xs, ys = [], []
    for y in range(src.height()):
        for x in range(src.width()):
            c = src.pixelColor(x, y)
            alpha = (255 - c.lightness()) * c.alpha() // 255
            if alpha > 8:
                out.setPixelColor(x, y, QColor(252, 252, 252, alpha))
                xs.append(x)
                ys.append(y)
    side = max(max(xs) - min(xs), max(ys) - min(ys)) + 1
    cut = QRect((min(xs) + max(xs) + 1 - side) // 2, (min(ys) + max(ys) + 1 - side) // 2, side, side)
    size, edge = 768, 36  # the same thickness as the dark border on the regular icon
    bars = out.copy(cut)
    full = QImage(size, size, QImage.Format.Format_ARGB32_Premultiplied)
    full.fill(0)
    paint = QPainter(full)
    paint.setRenderHint(QPainter.RenderHint.Antialiasing)
    paint.setRenderHint(QPainter.RenderHint.SmoothPixmapTransform)
    wide = int(size * (max(xs) - min(xs) + 1) / tile_width(src))
    paint.drawImage(QRect((size - wide) // 2, (size - wide) // 2, wide, wide), bars)
    paint.setPen(QPen(QColor(252, 252, 252), edge))
    round_ = size * 0.23
    paint.drawRoundedRect(QRectF(edge / 2, edge / 2, size - edge, size - edge), round_, round_)
    paint.end()
    return QIcon(QPixmap.fromImage(full))

def tile_width(src):
    """How wide the white tile is, so both tray icons draw the bars at the same size."""
    xs = [x for x in range(src.width()) if src.pixelColor(x, src.height() // 2).alpha() > 8]
    return xs[-1] - xs[0] + 1

def bordered_icon():
    """The regular icon with a thin dark border round its white tile, for the tray."""
    from PyQt6.QtCore import QRect, Qt
    from PyQt6.QtGui import QColor, QIcon, QImage, QPainter, QPixmap
    src = QImage.fromData(ICON).convertToFormat(QImage.Format.Format_ARGB32_Premultiplied)
    xs = [x for x in range(src.width()) if any(src.pixelColor(x, y).alpha() > 8 for y in range(src.height()))]
    ys = [y for y in range(src.height()) if any(src.pixelColor(x, y).alpha() > 8 for x in range(src.width()))]
    size, edge = 768, 36
    tile = src.copy(QRect(xs[0], ys[0], xs[-1] - xs[0] + 1, ys[-1] - ys[0] + 1)).scaled(
        size, size, Qt.AspectRatioMode.IgnoreAspectRatio, Qt.TransformationMode.SmoothTransformation)
    ring = tile.copy()
    paint = QPainter(ring)
    paint.setRenderHint(QPainter.RenderHint.SmoothPixmapTransform)
    paint.setCompositionMode(QPainter.CompositionMode.CompositionMode_SourceIn)
    paint.fillRect(ring.rect(), QColor(35, 38, 41))
    paint.setCompositionMode(QPainter.CompositionMode.CompositionMode_DestinationOut)
    paint.drawImage(QRect(edge, edge, size - 2 * edge, size - 2 * edge), tile)
    paint.end()
    paint = QPainter(tile)
    paint.drawImage(0, 0, ring)
    paint.end()
    return QIcon(QPixmap.fromImage(tile))

CLOSING, SOCKET = ROOT / "closing", ROOT / "window.sock"

def begin_quit():
    """Records that this instance is closing and tells the window to close now."""
    try:
        ROOT.mkdir(parents=True, exist_ok=True)
        CLOSING.write_text(str(os.getpid()))
        with socket.socket(socket.AF_UNIX) as c:
            c.settimeout(1)
            c.connect(str(SOCKET))
            c.sendall(b"quit")
    except OSError:
        pass  # no window is open

def still_closing():
    try:
        pid = int(CLOSING.read_text())
        return Path(__file__).name.encode() in Path(f"/proc/{pid}/cmdline").read_bytes()
    except (OSError, ValueError):
        return False

def warn_closing():
    words = "Another instance of Local Voice PC is still closing. Please try opening it again in a few seconds."
    print(words)
    try:
        from PyQt6.QtWidgets import QApplication, QMessageBox
        app = QApplication([sys.argv[0]])
        app.setDesktopFileName("local-voice-pc")
        QMessageBox.warning(None, "Local Voice PC", words)
    except ImportError:
        if shutil.which("notify-send"):
            subprocess.run(["notify-send", "-a", "Local Voice PC", "Local Voice PC", words], timeout=5)

def open_page():
    """Opens the app window. A second start brings the open one forward."""
    if importlib.util.find_spec("PyQt6"):
        subprocess.Popen([sys.executable, str(Path(__file__).resolve()), "--window"])
    else:
        print("The window needs PyQt6: sudo pacman -S python-pyqt6")

def wav16k(raw, kind, channels, rate):
    """Turns recorded samples into the 16 kHz mono WAV that the engines expect."""
    code, zero, full = {"UInt8": ("B", 128, 128), "Int16": ("h", 0, 32768),
                        "Int32": ("i", 0, 2147483648), "Float": ("f", 0, 1)}[kind]
    size = array.array(code).itemsize
    a = array.array(code, raw[:len(raw) - len(raw) % (size * channels)])
    mono = [(sum(a[i:i + channels]) / channels - zero) / full for i in range(0, len(a), channels)]
    out = array.array("h")
    for i in range(len(mono) * 16000 // rate):
        x = i * rate / 16000
        j = int(x)
        v = mono[j] + (mono[min(j + 1, len(mono) - 1)] - mono[j]) * (x - j)
        out.append(int(max(-1, min(1, v)) * 32767))
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(16000)
        w.writeframes(out.tobytes())
    return buf.getvalue()

def window():
    """The one app window. It talks to the running add-on and follows the system theme."""
    if not (os.environ.get("WAYLAND_DISPLAY") or os.environ.get("DISPLAY")):
        os.environ.update(desktop_env())
    from PyQt6.QtCore import QBuffer, QEvent, QIODevice, QObject, Qt, QTimer, pyqtSignal
    from PyQt6.QtGui import QIcon
    from PyQt6.QtNetwork import QLocalServer, QLocalSocket
    from PyQt6.QtWidgets import (QApplication, QCheckBox, QComboBox, QDialog, QDialogButtonBox, QFrame, QHBoxLayout, QLabel,
                                 QLineEdit, QMessageBox, QPlainTextEdit, QProgressBar, QPushButton,
                                 QScrollArea, QTabWidget, QVBoxLayout, QWidget)
    # Lets the desktop give focus to the window that is already open.
    token = os.environ.pop("XDG_ACTIVATION_TOKEN", "")
    app = QApplication([sys.argv[0]])
    app.setApplicationName("Local Voice PC")
    app.setDesktopFileName("local-voice-pc")
    name = str(SOCKET)
    other = QLocalSocket()
    other.connectToServer(name)
    if other.waitForConnected(500):
        other.write((token or "-").encode())
        other.waitForBytesWritten(500)
        other.waitForDisconnected(1000)
        return
    QLocalServer.removeServer(name)
    single = QLocalServer()
    single.listen(name)
    base = f"http://127.0.0.1:{ADMIN_PORT}/api/"

    class Bridge(QObject):
        done = pyqtSignal(object)
    bridge = Bridge()
    bridge.done.connect(lambda f: f())

    def call(path, body, ok, fail=None):
        """Asks the add-on in the background, so the window never freezes."""
        def work():
            try:
                req = urllib.request.Request(base + path, body, {"X-LV": "1"})
                with urllib.request.urlopen(req, timeout=180 if path == "test" else 30) as r:
                    j = json.load(r)
                if "error" in j:
                    raise RuntimeError(j["error"])
                bridge.done.emit(lambda: ok(j))
            except Exception as e:
                words = str(e)
                if fail:
                    bridge.done.emit(lambda: fail(words))
        threading.Thread(target=work, daemon=True).start()

    view = QWidget()
    view.setWindowTitle("Local Voice PC " + VERSION)
    view.setWindowIcon(QIcon(icon()))

    def warn(words):
        QMessageBox.warning(view, "Local Voice PC", words)

    def act(action, value=""):
        call(action, value.encode(), lambda j: update(), warn)

    def label(text="", layout=None, small=False):
        w = QLabel(text)
        w.setTextFormat(Qt.TextFormat.PlainText)
        w.setWordWrap(True)
        if small:
            f = w.font()
            f.setPointSizeF(f.pointSizeF() * 0.9)
            w.setFont(f)
        if layout is not None:
            layout.addWidget(w)
        return w

    def button(text, layout, action):
        b = QPushButton(text)
        b.clicked.connect(lambda _=False: action())
        layout.addWidget(b, 0, Qt.AlignmentFlag.AlignLeft)
        return b

    def heading(text, layout):
        w = label(text, layout)
        w.setStyleSheet("font-weight: bold; font-size: 13pt; margin-top: 10px;")

    def page():
        area, inner = QScrollArea(), QWidget()
        area.setWidgetResizable(True)
        area.setFrameShape(QFrame.Shape.NoFrame)
        area.setWidget(inner)
        layout = QVBoxLayout(inner)
        layout.setAlignment(Qt.AlignmentFlag.AlignTop)
        return area, layout

    top = QVBoxLayout(view)
    state_label = label("Connecting...", top)
    tabs = QTabWidget()
    top.addWidget(tabs)
    s, drawn = {}, {}

    area, home = page()
    tabs.addTab(area, "Home")
    power = button("Stop server", home, lambda: act("stop" if s.get("on", True) else "start"))
    server = label("", home)
    heading("TV", home)
    tv_label = label("", home)

    def pair_dialog():
        d = QDialog(view)
        d.setWindowTitle("Pair with the TV")
        box = QVBoxLayout(d)
        hint = QLabel("On the TV open Local Voice, then Devices, then Pair a device.")
        hint.setWordWrap(True)
        box.addWidget(hint)
        code, address = QLineEdit(), QLineEdit()
        code.setPlaceholderText("Code shown on the TV")
        code.setMaxLength(7)
        address.setPlaceholderText("TV address (optional)")
        box.addWidget(code)
        box.addWidget(address)
        keys = QDialogButtonBox(QDialogButtonBox.StandardButton.Ok | QDialogButtonBox.StandardButton.Cancel)
        keys.button(QDialogButtonBox.StandardButton.Ok).setText("Pair")
        if s.get("tv"):
            forget = keys.addButton("Forget the TV", QDialogButtonBox.ButtonRole.DestructiveRole)
            forget.clicked.connect(lambda: (act("unpair"), d.reject()))
        keys.accepted.connect(d.accept)
        keys.rejected.connect(d.reject)
        box.addWidget(keys)
        d.setMinimumWidth(360)
        if d.exec():
            act("pair", json.dumps({"tv": address.text(), "code": code.text()}))

    pair_button = button("Pair with TV", home, lambda: pair_dialog())
    heading("Test", home)
    record_button = button("Record 4 seconds", home, lambda: record())
    result = label("", home)
    result.setTextInteractionFlags(Qt.TextInteractionFlag.TextSelectableByMouse)
    lang_row = QWidget()
    line = QHBoxLayout(lang_row)
    line.setContentsMargins(0, 0, 0, 0)
    line.addWidget(QLabel("Speech language"))
    lang = QComboBox()
    lang.activated.connect(lambda i: act("language", lang.itemData(i)))
    line.addWidget(lang)
    line.addStretch()
    home.addWidget(lang_row)
    lang_row.hide()

    def check_box(text, action, layout):
        box = QCheckBox(text)
        box.clicked.connect(lambda on: act(action, "1" if on else "0"))
        layout.addWidget(box)
        return box

    boxes = {"autostart": check_box("Start when I log in", "autostart", home)}
    heading("Laptop settings", home)
    hints = {}
    for key, text in (("follow", "Follow the TV"), ("notify", "Notification when the server starts"),
                      ("awake", "Keep awake in the background")):
        boxes[key] = check_box(text, key, home)
        hints[key] = label("", home, small=True)
    button("Quit Local Voice PC", home, lambda: call("quit", b"", lambda j: app.quit(), warn))
    heading("Activity", home)
    log = QPlainTextEdit()
    log.setReadOnly(True)
    log.setMinimumHeight(160)
    home.addWidget(log)

    browse = QWidget()
    column = QVBoxLayout(browse)
    search = QLineEdit()
    search.setPlaceholderText("Search, e.g. qwen3, turbo, small.en")
    search.setClearButtonEnabled(True)
    column.addWidget(search)
    list_note = label("", column, small=True)
    area, all_list = page()
    column.addWidget(area)
    tabs.addTab(browse, "Browse models")
    area, mine_list = page()
    tabs.addTab(area, "Downloaded")

    def dark():
        return view.palette().window().color().lightness() < 128

    def card(m, mine):
        frame = QFrame()
        # Drawn here because KDE's style leaves plain frames invisible.
        frame.setObjectName("card")
        frame.setStyleSheet("QFrame#card { border: 1px solid rgba(128, 128, 128, 0.6); border-radius: 8px; }")
        row_ = QHBoxLayout(frame)
        text = QVBoxLayout()
        row_.addLayout(text, 1)
        now = s["loaded"] == m["id"]
        title = label(m["name"], text)
        if now:
            title.setStyleSheet("font-weight: bold;")
        job = m.get("job")
        info = [f"{m['mb']} MB" + (" on this PC" if mine else "") if m["mb"] else "",
                "Loaded now" if now else "", "Downloaded" if not mine and m["installed"] else "",
                job["text"] if job else "", f"{m['engine']} not installed" if m["missing"] else ""]
        label(" · ".join(x for x in info if x), text, small=True)
        busy = job and not job.get("failed")
        if busy:
            bar = QProgressBar()
            bar.setValue(int(job["percent"]))
            text.addWidget(bar)
        side = QVBoxLayout()
        row_.addLayout(side)
        if m.get("tag"):
            tag_label = label(m["tag"], side, small=True)
            tag_label.setWordWrap(False)
            tag_label.setStyleSheet(f"color: {'#2ecc71' if dark() else '#1b7a3a'}; font-weight: bold;")

        def add(words, action):
            def go():
                if action == "delete" and QMessageBox.question(
                        view, "Delete model", f"Delete {m['name']}?") != QMessageBox.StandardButton.Yes:
                    return
                act(action, m["id"])
            button(words, side, go)

        if mine:
            if now:
                add("Unload", "unload")
            elif not m["missing"]:
                add("Load", "load")
            add("Delete", "delete")
        elif not m["installed"] and not busy:
            add("Download", "download")
        return frame

    def fill(key, layout, rows, mine, empty):
        """Rebuilds a list only when something in it has changed."""
        now = json.dumps([rows, s["loaded"], empty, dark()])
        if drawn.get(key) == now:
            return
        drawn[key] = now
        while layout.count():
            old = layout.takeAt(0).widget()
            old.hide()
            old.deleteLater()
        for m in rows:
            layout.addWidget(card(m, mine))
        if not rows:
            label(empty, layout)

    def draw():
        if not s:
            return
        q = search.text().lower().strip()
        fill("all", all_list, [m for m in s["catalog"] if q in m["name"].lower()], False,
             "No models match your search." if s["catalog"] else
             "No model list yet. Connect to the internet, then reopen this window.")
        fill("mine", mine_list, s["models"], True,
             "No models downloaded yet. Get one from Browse models.")
    search.textChanged.connect(lambda _t: draw())

    def show(n):
        s.clear()
        s.update(n)
        state_label.setText("Ready: " + n["loadedName"] if n["loaded"] and n["state"] == "Ready" else n["state"])
        server.setText("Loaded: " + (n["loadedName"] or "nothing") +
                       (" · Server on at " + n["address"] if n["on"] else " · Server stopped"))
        power.setText("Stop server" if n["on"] else "Start server")
        tv_label.setText("Paired with the TV at " + n["tv"] if n["tv"] else "Not paired")
        pair_button.setText("Change" if n["tv"] else "Pair with TV")
        for key, box in boxes.items():
            box.setChecked(n[key])
        hints["follow"].setText("Unloads the model while the TV is off and loads it again when the TV comes on." +
                                ("" if n["tvSeen"] else " The TV has not sent an on or off signal here yet, so nothing is unloaded."))
        hints["notify"].setText("Shows a short desktop notification." if n["canNotify"] else "Needs notify-send (package libnotify).")
        hints["awake"].setText("Stops the laptop going to sleep on its own, which uses more battery." if n["canAwake"] else "No tool found to hold off sleep.")
        list_note.setText(n["note"])
        choices = n["languages"]
        lang_row.setVisible(bool(choices))
        if choices and not lang.view().isVisible():
            if [lang.itemData(i) for i in range(lang.count())] != list(choices):
                lang.clear()
                for k, v in choices.items():
                    lang.addItem(v, k)
            lang.setCurrentIndex(lang.findData(n["language"]))
        text = "\n".join(n["activity"]) or "Nothing yet. Use the TV remote's mic."
        if log.toPlainText() != text:
            log.setPlainText(text)
        draw()

    missed, asking = [0], [False]

    def update():
        """Refreshes the window, and closes it once the app has quit."""
        if asking[0]:
            return
        asking[0] = True

        def ok(n):
            asking[0], missed[0] = False, 0
            show(n)

        def fail(_words):
            asking[0] = False
            missed[0] += 1
            if missed[0] >= 2:
                app.quit()
        call("status", None, ok, fail)

    recording = []

    def record():
        try:
            from PyQt6.QtMultimedia import QAudioFormat, QAudioSource, QMediaDevices
        except ImportError:
            return result.setText("The test needs Qt Multimedia: sudo pacman -S qt6-multimedia")
        device = QMediaDevices.defaultAudioInput()
        if device.isNull():
            return result.setText("No microphone found.")
        fmt = QAudioFormat()
        fmt.setSampleRate(16000)
        fmt.setChannelCount(1)
        fmt.setSampleFormat(QAudioFormat.SampleFormat.Int16)
        if not device.isFormatSupported(fmt):
            fmt = device.preferredFormat()
        source, buf = QAudioSource(device, fmt), QBuffer()
        buf.open(QIODevice.OpenModeFlag.WriteOnly)
        recording[:] = [source, buf]
        record_button.setEnabled(False)
        result.setText("Speak now...")
        source.start(buf)

        def finish(words):
            record_button.setEnabled(True)
            result.setText(words)

        def stop():
            source.stop()
            raw = bytes(buf.data())
            if not raw:
                return finish("No sound came from the microphone.")
            try:
                data = wav16k(raw, fmt.sampleFormat().name, fmt.channelCount(), fmt.sampleRate())
            except Exception as e:
                return finish(f"Could not use the recording: {e}")
            result.setText("Working...")
            call("test", data, lambda j: finish(f"“{j['text']}” ({j['ms']} ms)"), finish)
        QTimer.singleShot(4000, stop)

    # Its own file, so this process never writes over the server's settings.
    size_file = ROOT / "window.json"
    try:
        last = json.loads(size_file.read_text())
        view.resize(int(last["width"]), int(last["height"]))
    except Exception:
        last = {}
        view.resize(760, 860)

    def keep_size():
        big = view.isMaximized()
        size = view.normalGeometry().size() if big else view.size()
        if size.isEmpty():
            size = view.size()
        size_file.write_text(json.dumps({"width": size.width(), "height": size.height(), "maximized": big}))

    # Saved shortly after each change, because quitting may end this process without warning.
    later = QTimer()
    later.setSingleShot(True)
    later.timeout.connect(keep_size)

    class Watch(QObject):
        def eventFilter(self, obj, event):
            if event.type() in (QEvent.Type.Resize, QEvent.Type.WindowStateChange):
                later.start(300)
            elif event.type() == QEvent.Type.Close:
                keep_size()
            return False
    watcher = Watch()
    view.installEventFilter(watcher)

    def forward():
        client = single.nextPendingConnection()
        client.waitForReadyRead(500)
        sent = bytes(client.readAll()).decode()
        if sent == "quit":
            keep_size()
            return app.quit()
        if sent not in ("", "-"):
            os.environ["XDG_ACTIVATION_TOKEN"] = sent
        view.setWindowState(view.windowState() & ~Qt.WindowState.WindowMinimized)
        view.show()
        view.raise_()
        view.activateWindow()
        client.disconnectFromServer()
    single.newConnection.connect(forward)

    timer = QTimer()
    timer.timeout.connect(update)
    timer.start(1000)
    call("refresh", b"", lambda j: None)
    update()
    if last.get("maximized"):
        view.showMaximized()
    else:
        view.show()
    app.exec()

def tray():
    """The system tray icon. A process of its own, so a desktop problem cannot stop the server."""
    parent = os.getppid()
    while not (os.environ.get("WAYLAND_DISPLAY") or os.environ.get("DISPLAY")):
        time.sleep(3)
        if os.getppid() != parent:
            return
        os.environ.update(desktop_env())
    from PyQt6.QtCore import QTimer
    from PyQt6.QtGui import QIcon
    from PyQt6.QtWidgets import QApplication, QMenu, QSystemTrayIcon
    app = QApplication([sys.argv[0]])
    app.setApplicationName("Local Voice PC")
    app.setDesktopFileName("local-voice-pc")
    app.setQuitOnLastWindowClosed(False)
    page, on = f"http://127.0.0.1:{ADMIN_PORT}", [True]

    def send(action):
        send_only(action)
        check()

    def send_only(action):
        try:
            urllib.request.urlopen(urllib.request.Request(f"{page}/api/{action}", b"", {"X-LV": "1"}), timeout=30).close()
        except Exception:
            pass
        check()

    normal, light, dark = bordered_icon(), light_icon(), [breeze_dark()]
    icon_ = QSystemTrayIcon(light if dark[0] else normal)
    menu = QMenu()
    menu.addAction("Open").triggered.connect(lambda: open_page())
    power = menu.addAction("Stop server")
    power.triggered.connect(lambda: send("stop" if on[0] else "start"))
    menu.addSeparator()
    menu.addAction("Quit").triggered.connect(lambda: quit_now())
    icon_.setContextMenu(menu)
    icon_.activated.connect(lambda why: why == QSystemTrayIcon.ActivationReason.Trigger and open_page())

    def quit_now():
        """The icon goes at once; the server finishes closing on its own."""
        timer.stop()
        icon_.hide()
        app.processEvents()
        send_only("quit")
        app.quit()

    def check():
        if os.getppid() != parent:
            return app.quit()
        if breeze_dark() != dark[0]:
            dark[0] = not dark[0]
            icon_.setIcon(light if dark[0] else normal)
        try:
            with urllib.request.urlopen(page + "/api/status", timeout=3) as r:
                on[0] = json.load(r)["on"]
        except Exception:
            return
        power.setText("Stop server" if on[0] else "Start server")
        icon_.setToolTip("Local Voice PC: server " + ("on" if on[0] else "stopped"))
        if not icon_.isVisible() and QSystemTrayIcon.isSystemTrayAvailable():
            icon_.show()

    timer = QTimer()
    timer.timeout.connect(check)
    timer.start(2000)
    check()
    app.exec()

def running():
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{ADMIN_PORT}/api/status", timeout=3) as r:
            return "models" in json.load(r)
    except Exception:
        return False

if __name__ == "__main__":
    if "--tray" in sys.argv:
        sys.exit(tray())
    if "--window" in sys.argv:
        sys.exit(window())
    page = f"http://127.0.0.1:{ADMIN_PORT}"
    if "--install" in sys.argv:
        sys.exit(install())
    if still_closing():
        sys.exit(warn_closing())
    if running():
        if "--open" in sys.argv:
            open_page()
        sys.exit(print("Already running"))
    admin = ThreadingHTTPServer(("127.0.0.1", ADMIN_PORT), Admin)
    if conf().get("stopped"):
        state = "Server stopped"
        note(state)
    else:
        serve_tv()
        note("Server started")
    threading.Thread(target=watch, daemon=True).start()
    threading.Thread(target=keep_in_touch, daemon=True).start()
    threading.Thread(target=apply_extras, daemon=True).start()
    threading.Thread(target=refresh, daemon=True).start()
    if tv_server and conf()["model"] in have():
        threading.Thread(target=load, args=(conf()["model"],), daemon=True).start()
    icon_proc = None
    if importlib.util.find_spec("PyQt6"):
        icon_proc = subprocess.Popen([sys.executable, str(Path(__file__).resolve()), "--tray"])
    else:
        note("No tray icon: install python-pyqt6 to get one")
    print(f"Local Voice PC is running (TV port {TV_PORT})")
    if "--open" in sys.argv:
        threading.Thread(target=open_page, daemon=True).start()
    signal.signal(signal.SIGTERM, lambda *a: sys.exit(0))
    try:
        admin.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        if icon_proc:
            icon_proc.terminate()
        begin_quit()
        unload()
        keep_awake(False)
        CLOSING.unlink(missing_ok=True)
