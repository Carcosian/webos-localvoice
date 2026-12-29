// Pairing with the PC and phone, and signing of everything sent between them and the TV.
// The shared key comes from an ECDH exchange confirmed with the code on the TV, so it is never sent.
// Nothing is encrypted. Runs on node 8.
// node auth.js start|status|stop|forget pc|forget phone
'use strict';
var fs = require('fs'), path = require('path'), crypto = require('crypto');
var DIR = process.env.LV_DIR || '/var/lib/webosbrew';
var RUN = process.env.LV_RUN || '/tmp/localvoice';
var CODE = RUN + '/pairing.json';
var ROLES = ['pc', 'phone'];
var CODE_LIFE = 120000, TRIES = 3, WINDOW = 120000;
var sessions = {}, seen = {};

function file(role, ext) { return path.join(DIR, 'localvoice.' + role + (ext || '')); }
function read(name) { try { return JSON.parse(fs.readFileSync(name, 'utf8')); } catch (e) { return null; } }
function write(name, text) {
  fs.writeFileSync(name + '.tmp', text, {mode: 384});  // 0600
  fs.renameSync(name + '.tmp', name);
}
function drop(name) { try { fs.unlinkSync(name); } catch (e) {} }
function hmac(key, text) { return crypto.createHmac('sha256', key).update(text).digest('hex'); }
function sha(data) { return crypto.createHash('sha256').update(data || '').digest('hex'); }
function same(a, b) {
  a = Buffer.from(String(a || '')); b = Buffer.from(String(b || ''));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
function key(role) {
  if (ROLES.indexOf(role) < 0) return null;
  try {
    var k = fs.readFileSync(file(role, '.key'), 'utf8').trim();
    return /^[0-9a-f]{64}$/.test(k) ? Buffer.from(k, 'hex') : null;
  } catch (e) { return null; }
}

// Headers for a request from the TV. check() tells whether a reply really answers it.
function sign(k, method, url, body) {
  var time = String(Date.now()), nonce = crypto.randomBytes(16).toString('hex');
  return {
    headers: {'X-LV-Time': time, 'X-LV-Nonce': nonce,
      'X-LV-Auth': hmac(k, ['req', 'tv', method, url, time, nonce, sha(body)].join('\n'))},
    check: function (res, reply) { return same(res.headers['x-lv-auth'], hmac(k, ['res', 'dev', nonce, res.statusCode, sha(reply)].join('\n'))); }
  };
}
// Returns null for a genuine, fresh request from a paired device, otherwise why not.
function verify(req, body) {
  var h = req.headers, k = key(h['x-lv-role']), time = h['x-lv-time'], nonce = String(h['x-lv-nonce'] || ''), now = Date.now();
  if (!k) return 'not paired';
  if (!/^[0-9a-f]{32}$/.test(nonce) ||
      !same(h['x-lv-auth'], hmac(k, ['req', 'dev', req.method, req.url, time, nonce, sha(body)].join('\n')))) return 'not paired';
  if (!(Math.abs(now - time) <= WINDOW)) return 'clocks differ';
  Object.keys(seen).forEach(function (n) { if (seen[n] < now) delete seen[n]; });
  if (seen[nonce]) return 'repeated request';
  seen[nonce] = +time + WINDOW + 1000;
  return null;
}
function replyAuth(req, status, body) {
  var k = key(req.headers['x-lv-role']);
  return k ? hmac(k, ['res', 'tv', req.headers['x-lv-nonce'], status, sha(body)].join('\n')) : '';
}

// Where a paired device can be reached. The port is kept unless a new one is given.
function seenAt(role, from, port) {
  var old = '';
  try { old = fs.readFileSync(file(role), 'utf8').trim(); } catch (e) {}
  var now = from + ':' + (port > 0 && port < 65536 ? port : +old.split(':')[1] || 8098);
  if (now !== old) write(file(role), now + '\n');
}

function code() {
  var c = read(CODE);
  return c && c.expires > Date.now() && c.tries > 0 ? c : null;
}
// The two steps of pairing, as asked over the network. Each returns [status, reply].
function begin(o, from) {
  if (!code()) return [403, {error: 'Press Pair a device on the TV first'}];
  if (!o || ROLES.indexOf(o.role) < 0 || typeof o.pub !== 'string' || !(o.port > 0 && o.port < 65536)) return [400, {error: 'Bad request'}];
  var ecdh = crypto.createECDH('prime256v1'), tvPub = ecdh.generateKeys('base64'), shared;
  try { shared = ecdh.computeSecret(o.pub, 'base64'); } catch (e) { return [400, {error: 'Bad key'}]; }
  var id = crypto.randomBytes(16).toString('hex');
  Object.keys(sessions).slice(0, -3).forEach(function (s) { delete sessions[s]; });
  sessions[id] = {role: o.role, port: o.port, from: from, shared: shared, text: ['lv1', o.role, o.port, o.pub, tvPub].join('|')};
  return [200, {id: id, pub: tvPub}];
}
function confirm(o, from) {
  var c = code(), s = o && sessions[o.id];
  if (!c) return [403, {error: 'The code has expired. Start again on the TV'}];
  if (!s || s.from !== from) return [400, {error: 'Start pairing again'}];
  delete sessions[o.id];
  if (!same(o.proof, hmac(s.shared, 'device|' + c.code + '|' + s.text))) {
    c.tries--;
    write(CODE, JSON.stringify(c));
    return [403, {error: c.tries > 0 ? 'Wrong code' : 'Too many wrong codes. Start again on the TV'}];
  }
  write(file(s.role, '.key'), hmac(s.shared, 'key|' + s.text) + '\n');
  seenAt(s.role, from, s.port);
  var proof = hmac(s.shared, 'tv|' + c.code + '|' + s.text);
  c.tries = 0;
  c.done = s.role;
  write(CODE, JSON.stringify(c));
  return [200, {proof: proof}];
}

function status() {
  var c = read(CODE), live = code();
  return {ok: true, code: live ? live.code : '', seconds: live ? Math.round((live.expires - Date.now()) / 1000) : 0,
    done: c && c.done || '', paired: {pc: !!key('pc'), phone: !!key('phone')}};
}
exports.key = key;
exports.sign = sign;
exports.verify = verify;
exports.replyAuth = replyAuth;
exports.seenAt = seenAt;
exports.begin = begin;
exports.confirm = confirm;

if (require.main === module) {
  var cmd = process.argv[2], role = process.argv[3];
  if (cmd === 'start') {
    try { fs.mkdirSync(RUN); } catch (e) {}
    var n;
    do { n = crypto.randomBytes(4).readUInt32BE(0); } while (n >= 4294000000);  // no favoured digits
    write(CODE, JSON.stringify({code: ('00000' + n % 1000000).slice(-6), expires: Date.now() + CODE_LIFE, tries: TRIES}));
  } else if (cmd === 'stop') drop(CODE);
  else if (cmd === 'forget' && ROLES.indexOf(role) >= 0) { drop(file(role, '.key')); drop(file(role)); }
  console.log(JSON.stringify(status()));
}
