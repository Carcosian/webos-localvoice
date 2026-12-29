// Pairing and request signing on the TV.
var fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto'), assert = require('assert');
var dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lv-'));
process.env.LV_DIR = process.env.LV_RUN = dir;
var auth = require('../app/service/auth');
function hmac(k, t) { return crypto.createHmac('sha256', k).update(t).digest('hex'); }
function sha(b) { return crypto.createHash('sha256').update(b || '').digest('hex'); }
function open(tries) { fs.writeFileSync(dir + '/pairing.json', JSON.stringify({code: '123456', expires: Date.now() + 60000, tries: tries || 3})); }
function pair(code) {
  var e = crypto.createECDH('prime256v1'), pub = e.generateKeys('base64');
  var a = auth.begin({role: 'phone', port: 8098, pub: pub}, 'x');
  if (a[0] !== 200) return a;
  var shared = e.computeSecret(a[1].pub, 'base64'), text = ['lv1', 'phone', 8098, pub, a[1].pub].join('|');
  var b = auth.confirm({id: a[1].id, proof: hmac(shared, 'device|' + code + '|' + text)}, 'x');
  if (b[0] === 200) {
    assert.strictEqual(b[1].proof, hmac(shared, 'tv|' + code + '|' + text));
    b.key = Buffer.from(hmac(shared, 'key|' + text), 'hex');
  }
  return b;
}
function request(k, time, body) {
  var nonce = crypto.randomBytes(16).toString('hex');
  return {method: 'POST', url: '/speech', headers: {'x-lv-role': 'phone', 'x-lv-time': String(time), 'x-lv-nonce': nonce,
    'x-lv-auth': hmac(k, ['req', 'dev', 'POST', '/speech', time, nonce, sha(body)].join('\n'))}};
}
assert.strictEqual(pair('123456')[0], 403); console.log('ok no pairing without a code');
open();
assert.strictEqual(pair('000000')[0], 403);
assert.strictEqual(pair('000001')[0], 403);
assert.strictEqual(pair('000002')[0], 403);
assert.strictEqual(pair('123456')[0], 403); console.log('ok three wrong codes end the pairing');
open();
var k = pair('123456').key;
assert(k && k.equals(auth.key('phone'))); console.log('ok both sides get the same key');
assert.strictEqual(pair('123456')[0], 403); console.log('ok a code works once');
var r = request(k, Date.now(), 'hi');
assert.strictEqual(auth.verify(r, 'hi'), null); console.log('ok a signed request');
assert.strictEqual(auth.verify(r, 'hi'), 'repeated request'); console.log('ok no replay');
assert.strictEqual(auth.verify(request(k, Date.now(), 'hi'), 'ho'), 'not paired'); console.log('ok no changed body');
assert.strictEqual(auth.verify(request(k, Date.now() - 600000, ''), ''), 'clocks differ'); console.log('ok no old request');
assert.strictEqual(auth.verify({headers: {}}, ''), 'not paired'); console.log('ok no unsigned request');
