// Run with: node tests/jellyfin.test.js
'use strict';
var assert = require('assert'), fs = require('fs'), path = require('path'), vm = require('vm'), os = require('os');
var html = path.join(os.tmpdir(), 'lvjf-' + process.pid + '.html');
fs.writeFileSync(html, '<head></head>');
var env = {JF_PAGE: html, JF_FLAG: html + '.flag'};
var mod = {exports: {}}, req = function () { return fs; };
req.main = mod;
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../app/service/jellyfinpatch.js'), 'utf8'),
  {require: req, module: mod, exports: mod.exports, process: {env: env, argv: [0, 0, 'on']}, console: console});
var hook = /<script>\n([\s\S]*?)<\/script>/.exec(fs.readFileSync(html, 'utf8'))[1];
fs.unlinkSync(html); fs.unlinkSync(html + '.flag');

function run(want) {
  var timers = [], searched = false;
  function some(items) { return Promise.resolve({Items: items}); }
  var win = {location: {hash: '#/home'}, ApiClient: {
    getCurrentUserId: function () { return 'u'; }, serverId: function () { return 's'; },
    getItems: function () { return some([{Id: 'show', Name: 'Severance'}]); },
    getSeasons: function () { return some([{Id: 'season2', IndexNumber: 2}]); },
    getEpisodes: function () { return some([{Id: 'ep2', IndexNumber: 2}]); }
  }};
  var document = {addEventListener: function () {}, querySelector: function () {
    return {contentWindow: win, contentDocument: {querySelectorAll: function () { searched = true; return []; }}};
  }};
  var params = JSON.stringify({localvoice: {jellyfinSearch: want.title, jellyfinEpisode: want, go: true, at: Date.now()}});
  vm.runInNewContext(hook, {document: document, window: {PalmSystem: {launchParams: params}}, Date: Date, JSON: JSON,
    String: String, Object: Object, setInterval: function (f) { timers.push(f); return timers.length; },
    clearInterval: function (n) { if (n) timers[n - 1] = null; }});
  function tick() { timers.slice().forEach(function (f) { if (f) f(); }); }
  tick();
  return new Promise(function (ok) { setTimeout(function () { tick(); ok({hash: win.location.hash, searched: searched}); }, 20); });
}
Promise.all([
  run({title: 'severance', season: 2, episode: 2}),
  run({title: 'severance', season: 2, episode: null}),
  run({title: 'severance', season: 2, episode: 9})
]).then(function (r) {
  assert.deepStrictEqual(r[0], {hash: '#/details?id=ep2&serverId=s', searched: false});
  assert.deepStrictEqual(r[1], {hash: '#/details?id=season2&serverId=s', searched: false});
  assert.deepStrictEqual(r[2], {hash: '#/home', searched: true});
  console.log('ok   the Jellyfin hook opens the episode or season, or searches');
}).catch(function (e) { console.log(e); process.exit(1); });
