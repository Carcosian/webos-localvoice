// Understands "Severance season 2 episode 2" and finds the show's id, which Nuvio's title link needs.
'use strict';
var SMALL = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten',
  'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
var TENS = ['twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
// What a speech model may write for a number. Only read right after "season" or "episode".
var ALIKE = {to: 2, too: 2, for: 4};
var N = '(\\d{1,4}|(?:' + TENS.join('|') + ')(?:[ -](?:' + SMALL.slice(1, 10).join('|') + '))?|' +
  SMALL.slice().reverse().join('|') + '|too|to|for)\\b';
var GAP = '[\\s,.:;-]*';
var S = '\\b(?:season' + GAP + '(?:number )?|s ?(?=\\d))' + N;
var E = '\\b(?:episode' + GAP + '(?:number )?|e ?(?=\\d))' + N;

function number(word) {
  var w = word.toLowerCase();
  if (/^\d+$/.test(w)) return parseInt(w, 10);
  if (ALIKE[w]) return ALIKE[w];
  var parts = w.split(/[ -]/), tens = TENS.indexOf(parts[0]);
  if (tens < 0) return SMALL.indexOf(w);
  return 20 + 10 * tens + (parts[1] ? SMALL.indexOf(parts[1]) : 0);
}
var AND = GAP + '(?:and |of )?';
var FORMS = [
  // [pattern, title, season, episode]
  ['^(.+?)' + AND + S + AND + E + '$', 1, 2, 3],
  ['^(.+?)' + AND + E + AND + S + '$', 1, 3, 2],
  ['^' + S + AND + E + ' (?:of|from) (.+)$', 3, 1, 2],
  ['^' + E + AND + S + ' (?:of|from) (.+)$', 3, 2, 1],
  ['^(.+?)' + AND + S + '$', 1, 2, 0],
  // An episode with no season named means season 1.
  ['^(.+?)' + AND + E + '$', 1, 0, 2],
  ['^' + E + ' (?:of|from) (.+)$', 2, 0, 1]
];

// {title, season, episode} with episode null for a season alone, or null for anything else.
exports.parse = function (text) {
  // "S2E2" is spaced out first, so each half is matched on its own.
  var said = String(text).replace(/\b(s\d{1,2})(e\d{1,4})\b/i, '$1 $2').replace(/[\s.!?,]+$/, '');
  for (var i = 0; i < FORMS.length; i++) {
    var f = FORMS[i], m = new RegExp(f[0], 'i').exec(said);
    if (!m) continue;
    var title = m[f[1]].replace(/^[\s,.:;-]+|[\s,.:;-]+$/g, '');
    // A season said on its own is not a show's name.
    if (!f[2] && new RegExp(S, 'i').test(title)) continue;
    if (title) return {title: title, season: f[2] ? number(m[f[2]]) : 1, episode: f[3] ? number(m[f[3]]) : null};
  }
  return null;
};

exports.url = function (title) {
  return 'https://v3-cinemeta.strem.io/catalog/series/top/search=' + encodeURIComponent(title) + '.json';
};

function plain(name) { return String(name).toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '').replace(/^the/, ''); }

// The first show of exactly that name, or else the catalog's first answer.
exports.pick = function (body, title) {
  var metas = [];
  try { metas = JSON.parse(body).metas || []; } catch (e) {}
  metas = metas.filter(function (m) { return m && /^tt\d+$/.test(m.id); });
  var exact = metas.filter(function (m) { return plain(m.name) === plain(title); });
  var found = exact[0] || metas[0];
  return found ? {id: found.id, name: found.name || title} : null;
};
