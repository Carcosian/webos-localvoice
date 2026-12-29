// The My words screen: extra words for app names, saved through ctl.sh. Plain ES5.
(function () {
  'use strict';
  var APPS = ['nuvio', 'jellyfin', 'youtube'];
  var NAMES = {nuvio: 'Nuvio', jellyfin: 'Jellyfin', youtube: 'YouTube'};
  var panel = document.getElementById('words'), input = document.getElementById('wordInput');
  var app = document.getElementById('wordApp'), add = document.getElementById('wordAdd');
  var close = document.getElementById('wordClose'), note = document.getElementById('wordNote');
  var list = document.getElementById('wordList');
  var at = 0, ctl = null, closed = null;

  function show(a) {
    if (!a || typeof a.words !== 'string') { note.textContent = 'Could not read the words.'; return; }
    list.innerHTML = '';
    a.words.split(' ').forEach(function (pair) {
      var m = /^([a-z0-9]+)=(nuvio|jellyfin|youtube)$/.exec(pair);
      if (!m) return;
      var row = document.createElement('div'), words = document.createElement('span'), remove = document.createElement('button');
      words.textContent = m[1] + ' \u2192 ' + NAMES[m[2]];
      remove.className = 'ctl';
      remove.textContent = 'Remove';
      remove.addEventListener('click', function () {
        ctl('keywords remove ' + m[1], function (b) { show(b); input.focus(); });
      });
      row.appendChild(words);
      row.appendChild(remove);
      list.appendChild(row);
    });
  }
  app.addEventListener('click', function () {
    at = (at + 1) % APPS.length;
    app.textContent = 'For: ' + NAMES[APPS[at]];
  });
  add.addEventListener('click', function () {
    // A dictated word arrives with a capital and a full stop.
    var word = input.value.toLowerCase().replace(/[.,!?]/g, '').replace(/^\s+|\s+$/g, '');
    if (!/^[a-z0-9]{2,20}$/.test(word) || /^(open|search|on|for)$/.test(word)) {
      note.textContent = 'Type one word of letters or numbers, other than open, search, on or for.';
      return;
    }
    note.textContent = 'Added "' + word + '".';
    input.value = '';
    ctl('keywords add ' + word + ' ' + APPS[at], show);
  });
  input.addEventListener('keydown', function (e) {
    if (e.keyCode === 13) { input.blur(); add.focus(); }
  });
  close.addEventListener('click', function () { window.Words.close(); });
  window.Words = {
    open: function (run, done) {
      ctl = run;
      closed = done;
      note.textContent = '';
      panel.style.display = 'block';
      app.focus();
      ctl('keywords', show);
    },
    close: function () {
      panel.style.display = 'none';
      if (closed) closed();
    },
    isOpen: function () { return panel.style.display === 'block'; }
  };
})();
