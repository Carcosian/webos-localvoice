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
  // A named season or episode is looked up in the library with the page's own signed-in client,
  // and its details page is opened. done(false) means the title should be searched for instead.
  "  var asked = 0;",
  "  function plain(s) { return String(s).toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '').replace(/^the/, ''); }",
  "  function episode(w, done) {",
  "    var mine = asked, tries = 0;",
  "    var wait = setInterval(function () {",
  "      if (mine !== asked) return clearInterval(wait);",
  "      var frame = document.querySelector('#contentFrame'), win = frame && frame.contentWindow;",
  "      var api = win && win.ApiClient, user = api && api.getCurrentUserId();",
  "      if (!user) {",
  "        if (++tries > 300) clearInterval(wait);",
  "        return;",
  "      }",
  "      clearInterval(wait);",
  "      function numbered(r, n) { return (r.Items || []).filter(function (i) { return i.IndexNumber === n; })[0]; }",
  "      function open(item) {",
  "        if (mine !== asked) return;",
  "        if (!item) return done(false);",
  "        var bang = win.location.hash.indexOf('#!') === 0 ? '!' : '';",
  "        win.location.hash = '#' + bang + '/details?id=' + item.Id + '&serverId=' + api.serverId();",
  "      }",
  "      api.getItems(user, {IncludeItemTypes: 'Series', Recursive: true, SearchTerm: w.title, Limit: 20}).then(function (r) {",
  "        var all = r.Items || [];",
  "        var show = all.filter(function (i) { return plain(i.Name) === plain(w.title); })[0] || (all.length === 1 && all[0]);",
  "        if (!show) return open();",
  "        if (w.episode === null) {",
  "          return api.getSeasons(show.Id, {userId: user}).then(function (s) { open(numbered(s, w.season)); });",
  "        }",
  "        return api.getEpisodes(show.Id, {userId: user, season: w.season}).then(function (e) { open(numbered(e, w.episode)); });",
  "      }).then(null, function () { open(); });",
  "    }, 100);",
  "  }",
  "  function search(p) {",
  "    var v = p && p.localvoice;",
  "    if (!v || typeof v.jellyfinSearch !== 'string' || !(Date.now() - v.at < 30000)) return;",
  "    clearInterval(timer);",
  "    asked++;",
  "    if (!v.jellyfinEpisode) return type(v);",
  "    episode(v.jellyfinEpisode, function (found) { if (!found) type(v); });",
  "  }",
  "  function type(v) {",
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
