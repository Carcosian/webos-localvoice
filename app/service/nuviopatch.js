// Keeps a voice search hook in Nuvio's index.html. Written against Nuvio 1.8.2.
// node nuviopatch.js on|off|remove
'use strict';
var fs = require('fs');
var FILE = process.env.NV_PAGE || '/media/developer/apps/usr/palm/applications/space.nuvio.webos/index.html';
var FLAG = process.env.NV_FLAG || '/var/lib/webosbrew/localvoice.nuviopatch';
var A = '<!--localvoice-start-->\n', B = '<!--localvoice-end-->\n';
var BEFORE = '<script src="boot-guard.js"></script>';
// Runs before Nuvio's own scripts. The words arrive as launch parameters, both when Nuvio is
// already open and when this starts it. If the search box is not on screen, the sidebar's Search
// button is pressed until it is, for up to 30 s (only for words that named Nuvio: "go"). Nuvio's own handler still brings the app forward.
var hook = [
  "<script>",
  "(function () {",
  "  var timer;",
  "  function search(p) {",
  "    var v = p && p.localvoice;",
  "    if (!v || typeof v.nuvioSearch !== 'string' || !(Date.now() - v.at < 30000)) return;",
  "    clearInterval(timer);",
  "    var tries = 0, seen = 0;",
  "    timer = setInterval(function () {",
  "      var box = document.getElementById('searchInput');",
  "      if (++tries > 300) return clearInterval(timer);",
  "      if (box && box.getClientRects().length) {",
  "        if (++seen < 2) return;",  
  "        clearInterval(timer);",
  "        box.value = v.nuvioSearch;",
  "        var ev = document.createEvent('Event');",
  "        ev.initEvent('input', true, false);",
  "        box.dispatchEvent(ev);",
  "      } else if (!v.go) {",
  "        clearInterval(timer);",
  "      } else if (tries % 20 === 1) {",
  "        var go = document.querySelector('[data-action=\"gotoSearch\"]');",
  "        if (go) go.click();",
  "      }",
  "    }, 100);",
  "  }",
  "  document.addEventListener('webOSRelaunch', function (e) { search(e.detail); }, true);",
  "  try { search(JSON.parse((window.PalmSystem || window.webOSSystem).launchParams)); } catch (e) {}",
  "})();",
  "</script>",
  ""].join('\n');
function set(on) {
  var old = fs.readFileSync(FILE, 'utf8'), s = old, start = s.indexOf(A), end = s.indexOf(B);
  if (start >= 0 && end > start) s = s.slice(0, start) + s.slice(end + B.length);
  if (on) {
    var at = s.indexOf(BEFORE);
    if (at < 0) throw new Error('unsupported Nuvio page');
    s = s.slice(0, at) + A + hook + B + s.slice(at);
  }
  if (s === old) return;
  fs.writeFileSync(FILE + '.tmp', s);
  fs.chmodSync(FILE + '.tmp', fs.statSync(FILE).mode & 511);
  fs.renameSync(FILE + '.tmp', FILE);
}
// Applies the hook again if a Nuvio update has replaced the page.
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
exports.patched = function () {
  try { return fs.readFileSync(FILE, 'utf8').indexOf(A) >= 0; } catch (e) { return false; }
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
