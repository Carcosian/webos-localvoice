// Keeps the in-page voice search hook in YouTube AdFree's user script. Tested with 0.5.3.
// node ytpatch.js on|off|remove
'use strict';
var fs = require('fs');
var FILE = process.env.YT_SCRIPT || '/media/developer/apps/usr/palm/applications/youtube.leanback.v4/webOSUserScripts/userScript.js';
var FLAG = process.env.YT_FLAG || '/var/lib/webosbrew/localvoice.ytpatch';
var A = '/*localvoice-start*/\n', B = '/*localvoice-end*/\n';
var hook = [
  "document.addEventListener('webOSRelaunch', function (e) {",
  "  var t = e.detail;",
  "  if (!(t && t.localvoice && t.localvoice.youtubeSearch === true)) return;",
  "  if (location.pathname !== '/tv' || typeof t.target !== 'string') return;",
  "  var m = /(?:^|&)vq=([^&]+)/.exec(t.target);",
  "  if (!m) return;",
  "  e.stopImmediatePropagation();",
  "  location.hash = '/search?inApp=true&vq=' + m[1] + '&lv=' + Date.now();",
  "}, true);",
  ""].join('\n');
// YouTube's mic button records on the phone. The button keeps listening until the receiver
// answers with the words, which are then given to YouTube as its own speech result.
var mic = [
  "(function () {",
  "  var R = window.webkitSpeechRecognition || window.SpeechRecognition, active = null;",
  "  if (!R || !R.prototype.start) return;",
  "  function fire(target, type, extra) {",
  "    try {",
  "      var e = new Event(type);",
  "      Object.keys(extra || {}).forEach(function (k) { Object.defineProperty(e, k, {value: extra[k]}); });",
  "      target.dispatchEvent(e);",
  "    } catch (x) {}",
  "  }",
  "  function finish(me, a) {",
  "    if (active !== me) return;",
  "    active = null;",
  "    if (a && a.text) {",
  "      var one = [{transcript: a.text, confidence: 1}];",
  "      one.isFinal = true;",
  "      fire(me.r, 'speechend');",
  "      fire(me.r, 'result', {resultIndex: 0, results: [one]});",
  "    } else {",
  "      fire(me.r, 'error', {error: a && a.command ? 'aborted' : 'no-speech'});",
  "    }",
  "    fire(me.r, 'end');",
  "  }",
  "  R.prototype.start = function () {",
  "    if (active) return;",
  "    var me = active = {r: this};",
  "    this.stop = this.abort = function () { if (active === me) { active = null; setTimeout(function () { fire(me.r, 'end'); }, 0); } };",
  "    setTimeout(function () { if (active === me) { fire(me.r, 'start'); fire(me.r, 'audiostart'); } }, 0);",
  "    fetch('http://127.0.0.1:8099/ytmic').then(function (x) { return x.json(); }).then(function (a) { finish(me, a); }, function () { finish(me); });",
  "  };",
  "})();",
  ""].join('\n');
function set(on) {
  var old = fs.readFileSync(FILE, 'utf8'), s = old, end = s.indexOf(B);
  if (s.indexOf(A) === 0 && end > 0) s = s.slice(end + B.length);
  if (on) {
    if (s.indexOf('webOSRelaunch') < 0) throw new Error('unsupported YouTube script');
    s = A + hook + mic + B + s;
  }
  if (s === old) return;
  fs.writeFileSync(FILE + '.tmp', s);
  fs.chmodSync(FILE + '.tmp', fs.statSync(FILE).mode & 511);
  fs.renameSync(FILE + '.tmp', FILE);
}
// Applies the hook again if a YouTube update has replaced the script.
var seen = '';
exports.sync = function () {
  if (!fs.existsSync(FLAG)) return;
  try {
    var st = fs.statSync(FILE), now = st.size + ':' + st.mtime.getTime();
    if (now === seen) return;
    set(true);
    seen = now;
  } catch (e) {}
};
if (require.main === module) {
  var cmd = process.argv[2];
  try {
    if (cmd === 'on') { set(true); fs.writeFileSync(FLAG, ''); }
    else {
      if (cmd === 'off' && fs.existsSync(FLAG)) fs.unlinkSync(FLAG);
      if (fs.existsSync(FILE)) set(false);
    }
  } catch (e) { console.log(e.message); process.exit(1); }
}
