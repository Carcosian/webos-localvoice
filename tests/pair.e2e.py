# Runs the TV's receiver and the PC app's own pairing and request code against each other.
# Needs node and python-cryptography. Uses ports 8098 and 8099 of this machine.
import importlib.util, json, os, subprocess, sys, tempfile, time, urllib.error, urllib.request
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent
tmp = tempfile.mkdtemp()
env = dict(os.environ, LV_DIR=tmp, LV_RUN=tmp, HOME=tmp)
os.environ["HOME"] = tmp
spec = importlib.util.spec_from_file_location("pc", ROOT / "pc/local_voice_pc.py")
pc = importlib.util.module_from_spec(spec); spec.loader.exec_module(pc)

def ctl(*a):
    return json.loads(subprocess.check_output(["node", str(ROOT / "app/service/auth.js"), *a], env=env))
tv = subprocess.Popen(["node", "-e", "require(%s)({DEVICES:[{file:''},{file:''}],address:()=>null,warn:console.log,toast:()=>{}})"
                       % json.dumps(str(ROOT / "app/service/receiver.js"))], env=env)
def ok(words, cond):
    assert cond, words
    print("ok", words)
def fails(f):
    try: f()
    except RuntimeError as e: return str(e)
def call(path, headers=None, body=None):
    try:
        with urllib.request.urlopen(urllib.request.Request("http://127.0.0.1:8098" + path, body, headers or {}), timeout=5) as r:
            return r.status
    except urllib.error.HTTPError as e:
        return e.code
try:
    time.sleep(1)
    ok("no pairing without a code on the TV", "Press Pair" in fails(lambda: pc.pair("127.0.0.1", "123456")))
    code = ctl("start")["code"]
    ok("wrong code refused", fails(lambda: pc.pair("127.0.0.1", "%06d" % ((int(code) + 1) % 1000000))) == "Wrong code")
    pc.pair("127.0.0.1", code)
    ok("paired with the right code", ctl("status")["paired"]["pc"])
    key = pc.paired()["key"]
    ok("same key on both sides", key.hex() == Path(tmp, "localvoice.pc.key").read_text().strip())
    ok("TV learned the PC's address", Path(tmp, "localvoice.pc").read_text().strip() == "127.0.0.1:8098")
    ok("key files are private", pc.PAIR.stat().st_mode & 0o77 == 0 and Path(tmp, "localvoice.pc.key").stat().st_mode & 0o77 == 0)
    ok("signed hello, signed reply", pc.hello("127.0.0.1", key))
    ok("hello with another key refused", not pc.hello("127.0.0.1", bytes(32)))
    pc.serve_tv()
    ok("unsigned health refused by PC", call("/health") == 401)
    ok("unsigned on/off refused by PC", call("/tv/off", body=b"") == 401)
    # the TV's own signing code against the PC's server
    js = """var a=require(%s),http=require('http');var s=a.sign(a.key('pc'),'GET','/health');
    var q=()=>http.get({port:8098,path:'/health',headers:s.headers},r=>{var b=[];r.on('data',d=>b.push(d));
    r.on('end',()=>{console.log(r.statusCode,s.check(r,Buffer.concat(b)));if(!q.again){q.again=1;q()}})});q()""" % json.dumps(str(ROOT / "app/service/auth.js"))
    out = subprocess.check_output(["node", "-e", js], env=env, text=True).split("\n")
    ok("PC accepts the TV's signature and signs its reply", out[0] == "503 true")
    ok("PC refuses the same request again", out[1].startswith("401"))
    ctl("forget", "pc")
    ok("forgotten PC refused by TV", not pc.hello("127.0.0.1", key))
finally:
    tv.terminate()
