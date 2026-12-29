// Stops LG's mic button handler keeping each press and sending it again later. It changes a few
// bytes of libappLaunch.so in the running compositor's memory: subscribeService becomes the
// callService that takes no callback. No file of LG's is changed, and a reboot undoes it.
//   node pressfix.js on|off|apply|remove     exit 0 done, 2 this TV is not supported, 1 failed
// The switch is kept across reboots only once a mic press has worked with it on (confirm).
var fs = require('fs'), crypto = require('crypto');
var LIB = process.env.LIB || '/usr/lib/libappLaunch.so';
var COMP = process.env.COMP || '/usr/lib/weston/libweboscompositor.so';
var KEEP = process.env.KEEP || '/var/lib/webosbrew/localvoice.pressfix';
var TRIAL = process.env.TRIAL || '/tmp/localvoice/pressfix-trial';
var SUMS = ['f4e354a4f56b3165af9fc70a01888c7e130f0bc1b3aeff806cd4de5dfd2ad77a',
            '4f4a478a3c485eb5aa120b3a3e45c67446c26cbc9a778a3beed0c4740e662618'];
// file offset:LG's bytes:new bytes
var TABLE = '99578:d8:dc 99622:5346224649:3346524621 191442:d8:dc 191484:23462a:5b4622 191492:41:29 193380:d8:dc 193424:23462a:5b4622 193432:41:29 194650:d8:dc 194694:23462a:5b4622 194702:41:29 215388:d8:dc 215424:43462a4631:2346424629 218418:d8:dc 218462:43462a4631:2346424629 220796:d8:dc 220834:2346424631:2b46224641 221122:d8:dc 221160:2346424631:2b46224641';

function compositor() {
  if (process.env.PID) return Number(process.env.PID);
  var found = fs.readdirSync('/proc').filter(function (p) {
    if (!/^\d+$/.test(p)) return false;
    try { return fs.readFileSync('/proc/' + p + '/maps', 'utf8').indexOf('starfish-keyfilters') >= 0; } catch (e) { return false; }
  })[0];
  return Number(found || 0);
}
function supported() {
  return [LIB, COMP].every(function (f, i) {
    try { return crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex') === SUMS[i]; } catch (e) { return false; }
  });
}
// Writes want ('patched' or 'original'), or only reads with no want. Returns the state.
function memory(pid, want) {
  var inode = String(fs.statSync(LIB).ino);
  var maps = fs.readFileSync('/proc/' + pid + '/maps', 'utf8').split('\n').map(function (l) {
    var f = l.split(/\s+/), r = f[0].split('-');
    return {start: parseInt(r[0], 16), end: parseInt(r[1], 16), perms: f[1], off: parseInt(f[2], 16), inode: f[4]};
  }).filter(function (m) { return m.inode === inode && /x/.test(m.perms); });
  var sites = TABLE.split(' ').map(function (s) {
    var p = s.split(':'), off = Number(p[0]), len = p[1].length / 2;
    var m = maps.filter(function (m) { return off >= m.off && off + len <= m.off + m.end - m.start; })[0];
    if (!m) throw new Error('the library is not loaded');
    return {at: m.start + off - m.off, original: Buffer.from(p[1], 'hex'), patched: Buffer.from(p[2], 'hex')};
  });
  var mem = fs.openSync('/proc/' + pid + '/mem', want ? 'r+' : 'r');
  function read(s) { var b = Buffer.alloc(s.original.length); fs.readSync(mem, b, 0, b.length, s.at); return b; }
  function state() {
    if (sites.every(function (s) { return read(s).equals(s.original); })) return 'original';
    if (sites.every(function (s) { return read(s).equals(s.patched); })) return 'patched';
    return 'mixed';
  }
  function write(key) { sites.forEach(function (s) { fs.writeSync(mem, s[key], 0, s[key].length, s.at); }); }
  try {
    var before = state();
    if (!want || before === want) return before;
    if (before === 'mixed') throw new Error('unexpected code');
    process.kill(pid, 'SIGSTOP');
    try {
      write(want);
      if (state() !== want) throw new Error('the bytes did not change');
    } catch (e) {
      try { write(before); } catch (ignored) {}
      throw e;
    } finally {
      process.kill(pid, 'SIGCONT');
    }
    return want;
  } finally {
    fs.closeSync(mem);
  }
}
function remove(f) { try { fs.unlinkSync(f); } catch (e) {} }
// A mic press was handled: if the compositor that was patched is still there, keep the switch.
function confirm() {
  try {
    var pid = Number(fs.readFileSync(TRIAL, 'utf8'));
    if (pid === compositor() && memory(pid) === 'patched') fs.writeFileSync(KEEP, '1\n');
    remove(TRIAL);
  } catch (e) {}
}
function run(action) {
  var pid = compositor();
  // remove, for Turn off, undoes the change and leaves the switch for the next apply.
  if (action === 'off' || action === 'remove') {
    if (action === 'off') remove(KEEP);
    remove(TRIAL);
    if (supported() && pid) memory(pid, 'original');
    return 0;
  }
  if (action === 'apply' && !fs.existsSync(KEEP)) return 0;
  if (!supported()) return 2;
  if (!pid) return 1;
  // Written before the change, so a failure part way never leaves the switch kept.
  if (action === 'on' && !fs.existsSync(KEEP)) fs.writeFileSync(TRIAL, String(pid));
  try { memory(pid, 'patched'); } catch (e) { remove(TRIAL); throw e; }
  return 0;
}
exports.confirm = confirm;
exports.trial = function () { return fs.existsSync(TRIAL); };
if (require.main === module) {
  try { process.exitCode = run(process.argv[2]); } catch (e) { console.error(e.message); process.exitCode = 1; }
}
