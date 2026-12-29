// Keeps a voice search hook in the Jellyfin app's index.html. Written against jellyfin-webos 1.2.2.
// node jellyfinpatch.js on|off|remove
'use strict';
var fs = require('fs');
var PAGE = '/apps/usr/palm/applications/org.jellyfin.webos/index.html';
var FILE = process.env.JF_PAGE ||
  (fs.existsSync('/media/developer' + PAGE) ? '/media/developer' : '/media/cryptofs') + PAGE;
var FLAG = process.env.JF_FLAG || '/var/lib/webosbrew/localvoice.jellyfinpatch';
var A = '<!--localvoice-start-->\n', B = '<!--localvoice-end-->\n';
var BEFORE = '</head>';
// The Jellyfin app shows the server's web page in a frame, which the app's own page can reach.
// The words arrive as launch parameters. For words that named Jellyfin ("go"), the page's Search
// button is pressed until the search box is on screen, for up to 30 s.
var hook = [
  "<script>",
  "(function () {",
  "  var timer;",
  "  function shown(page, selector) {",
  "    var all = page ? page.querySelectorAll(selector) : [];",
  "    for (var i = 0; i < all.length; i++) if (all[i].getClientRects().length) return all[i];",
  "  }",
  "  function search(p) {",
  "    var v = p && p.localvoice;",
  "    if (!v || typeof v.jellyfinSearch !== 'string' || !(Date.now() - v.at < 30000)) return;",
  "    clearInterval(timer);",
  "    var tries = 0, seen = 0;",
  "    timer = setInterval(function () {",
  "      if (++tries > 300) return clearInterval(timer);",
  "      var frame = document.querySelector('#contentFrame'), page = frame && frame.contentDocument;",
  "      var box = shown(page, '.searchfields-txtSearch');",
  "      if (box) {",
  "        if (++seen < 2) return;",
  "        clearInterval(timer);",
  "        // The page may be built with React, which only notices a value set this way.",
  "        Object.getOwnPropertyDescriptor(frame.contentWindow.HTMLInputElement.prototype, 'value').set.call(box, v.jellyfinSearch);",
  "        var ev = page.createEvent('Event');",
  "        ev.initEvent('input', true, false);",
  "        box.dispatchEvent(ev);",
  "      } else if (!v.go) {",
  "        clearInterval(timer);",
  "      } else if (tries % 20 === 1) {",
  "        var button = shown(page, '.headerSearchButton');",
  "        if (button) button.click();",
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
    if (at < 0) throw new Error('unsupported Jellyfin page');
    s = s.slice(0, at) + A + hook + B + s.slice(at);
  }
  if (s === old) return;
  fs.writeFileSync(FILE + '.tmp', s);
  fs.chmodSync(FILE + '.tmp', fs.statSync(FILE).mode & 511);
  fs.renameSync(FILE + '.tmp', FILE);
}
// Applies the hook again if a Jellyfin update has replaced the page.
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
