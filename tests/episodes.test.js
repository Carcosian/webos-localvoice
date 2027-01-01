// Run with: node tests/episodes.test.js
'use strict';
var assert = require('assert'), fs = require('fs'), path = require('path'), vm = require('vm');
var episodes = require('../app/service/episodes');

function is(text, title, season, episode) {
  assert.deepStrictEqual(episodes.parse(text), {title: title, season: season, episode: episode}, text);
}
is('Severance season 2 episode 2', 'Severance', 2, 2);
is('Severance, season two, episode two.', 'Severance', 2, 2);
is('Severance Season to Episode too', 'Severance', 2, 2);
is('severance s2e5', 'severance', 2, 5);
is('Severance S02 E05', 'Severance', 2, 5);
is('The Office season 3 and episode twenty-one', 'The Office', 3, 21);
is('The Office season 3 episode twenty one', 'The Office', 3, 21);
is('season 1 episode 4 of Dark', 'Dark', 1, 4);
is('episode 4 of season 1 of Dark', 'Dark', 1, 4);
is('Dark episode fourteen season 1', 'Dark', 1, 14);
is('Severance season 2', 'Severance', 2, null);
is('Severance episode 1', 'Severance', 1, 1);
is("The Queen's Gambit episode one.", "The Queen's Gambit", 1, 1);
is('episode 3 of Severance', 'Severance', 1, 3);
is('Star Wars episode 1', 'Star Wars', 1, 1);
['Severance', 'The Four Seasons', 'season 2 episode 2', 'Episodes', 'Apollo 13', 'episode 2'].forEach(function (t) {
  assert.strictEqual(episodes.parse(t), null, t);
});
var body = JSON.stringify({metas: [{id: 'tt1', name: 'Severance Pay'}, {id: 'tt2', name: 'Severance'}]});
assert.strictEqual(episodes.pick(body, 'severance').id, 'tt2');
assert.strictEqual(episodes.pick(body, 'severence').id, 'tt1');
assert.strictEqual(episodes.pick('<html>', 'x'), null);
console.log('ok   season and episode phrases, and choosing the show');

// The hook, run against a stand-in for Nuvio's show page that opens on season 1.
var html = path.join(require('os').tmpdir(), 'lvnv-' + process.pid + '.html');
fs.writeFileSync(html, '<script src="boot-guard.js"></script>');
process.env.NV_PAGE = html;
process.env.NV_FLAG = html + '.flag';
process.argv[2] = 'on';
var patch = fs.readFileSync(path.join(__dirname, '../app/service/nuviopatch.js'), 'utf8');
var mod = {exports: {}}, req = function () { return fs; };
req.main = mod;
vm.runInNewContext(patch, {require: req, module: mod, exports: mod.exports, process: process, console: console});
var hook = /<script>\n([\s\S]*?)<\/script>/.exec(fs.readFileSync(html, 'utf8'))[1];
fs.unlinkSync(html); fs.unlinkSync(html + '.flag');

function run(want) {
  var season = 1, tick, done = false, opened = [];
  function node(attrs, click, selected) {
    return {getAttribute: function (n) { return attrs[n]; }, getClientRects: function () { return [1]; },
      classList: {contains: function () { return selected; }}, click: click};
  }
  var document = {
    addEventListener: function () {},
    querySelectorAll: function () {
      return [1, 2, 3].map(function (e) {
        var id = 'tt2:' + season + ':' + e;
        return node({'data-video-id': id}, function () { opened.push(id); });
      });
    },
    querySelector: function (q) {
      var n = Number(/data-season="(\d+)"/.exec(q)[1]);
      return node({}, function () { season = n; }, n === season);
    }
  };
  var params = JSON.stringify({localvoice: {nuvioEpisode: want, at: Date.now()}});
  vm.runInNewContext(hook, {document: document, window: {PalmSystem: {launchParams: params}}, Date: Date, JSON: JSON,
    String: String, Number: Number, setInterval: function (f) { tick = f; return 1; }, clearInterval: function () { if (tick) done = true; }});
  done = false;
  for (var i = 0; i < 300 && !done; i++) tick();
  return {season: season, opened: opened};
}
assert.deepStrictEqual(run({id: 'tt2', season: 2, episode: 2}), {season: 2, opened: ['tt2:2:2']});
assert.deepStrictEqual(run({id: 'tt2', season: 2, episode: null}), {season: 2, opened: []});
assert.deepStrictEqual(run({id: 'tt9', season: 2, episode: 2}), {season: 1, opened: []});
console.log('ok   the Nuvio hook picks the season and presses the episode');
