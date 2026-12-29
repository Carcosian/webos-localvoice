// Keeps the Mic button on Glasshouse's remote. Runs on node 8.
// node glasshouse.js on|off|remove
'use strict';
var fs = require('fs');
var FILE = process.env.GH_PAGE || '/var/lib/tvweb/assets/ui.html';
var FLAG = process.env.GH_FLAG || '/var/lib/webosbrew/localvoice.glasshousepatch';
var WIDE = 'class="rp-key rp-wide" id="rp-mute"', HALF = 'class="rp-key" id="rp-mute"';
// The button's handlers, written into Glasshouse's page as text: single quotes only. The press is
// sent at once. Holding for 500 ms adds a hold, and letting go then sends a release. A swipe cancels as soon as
// it moves, unless it is already a hold, as on the phone app's own button.
function down(event) {
  var b = this, label = b.querySelector('span'), h = b.lv = {x: event.clientX, y: event.clientY};
  function send(path) {
    return fetch('http://' + location.hostname + ':8099/' + path, {method: 'POST'}).then(function (r) { if (!r.ok) throw r.status; });
  }
  function after(path) { h.sent.then(function () { return send(path); }).catch(function () {}); }
  b.setPointerCapture(event.pointerId);
  h.sent = send('mic');
  h.sent.catch(function (e) {
    label.textContent = e === 502 ? 'Start server once' : 'No phone';
    setTimeout(function () { label.textContent = 'Mic'; }, 4000);
  });
  h.timer = setTimeout(function () { h.held = h.sent.then(function () { return send('mic/hold'); }); }, 500);
  h.move = function (e) {
    if (h.held || (Math.abs(e.clientX - h.x) <= 20 && Math.abs(e.clientY - h.y) <= 20)) return;
    b.lv = null;
    clearTimeout(h.timer);
    after('mic/cancel');
  };
  h.end = function (lifted, e) {
    b.lv = null;
    clearTimeout(h.timer);
    if (h.held) h.held.then(function () { return send('mic/release'); }).catch(function () {});
    else if (!lifted || Math.abs(e.clientX - h.x) > 20 || Math.abs(e.clientY - h.y) > 20) after('mic/cancel');
  };
}
var BUTTON = '\n            <button type="button" class="rp-key" id="rp-phone-mic" style="touch-action:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none" oncontextmenu="return false" onpointerdown="(' + down + ').call(this,event)" onpointermove="if(this.lv)this.lv.move(event)" onpointerup="if(this.lv)this.lv.end(true,event)" onpointercancel="if(this.lv)this.lv.end(false)"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3z"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg><span>Mic</span></button>';
function set(on) {
  var page = fs.readFileSync(FILE, 'utf8'), has = page.indexOf('id="rp-phone-mic"') >= 0;
  var OLD = /\n *<button type="button" class="rp-key" id="rp-phone-mic"[\s\S]*?<\/button>/;
  if (on === has && (!on || page.indexOf(BUTTON) >= 0)) return;
  if (on && has) {  // an earlier version of the button
    if (!OLD.test(page)) throw new Error('unknown Mic button');
    page = page.replace(OLD, function () { return BUTTON; });
  } else if (on) {
    if (page.split(WIDE).length !== 2) throw new Error('unsupported Glasshouse page');
    var end = page.indexOf('</button>', page.indexOf(WIDE));
    if (end < 0) throw new Error('unsupported Glasshouse page');
    end += '</button>'.length;
    page = (page.slice(0, end) + BUTTON + page.slice(end)).replace(WIDE, HALF);
  } else {
    if (!OLD.test(page)) throw new Error('unknown Mic button');
    page = page.replace(OLD, '').replace(HALF, WIDE);
  }
  fs.writeFileSync(FILE + '.tmp', page);
  fs.chmodSync(FILE + '.tmp', fs.statSync(FILE).mode & 511);
  fs.renameSync(FILE + '.tmp', FILE);
  askForReboot();
}
// Glasshouse reads its page only as it starts, so a change shows after a reboot.
function askForReboot() {
  require('child_process').execFile('luna-send', ['-n', '1', '-f', 'luna://com.webos.notification/createToast',
    JSON.stringify({sourceId: 'com.haywire.localvoice', message: 'Reboot to update the Mic button', noaction: true})],
    {timeout: 8000}, function () {});
}
// Adds the button again if a Glasshouse update has replaced the page.
exports.sync = function () {
  if (!fs.existsSync(FLAG)) return;
  try { set(true); } catch (e) {}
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
