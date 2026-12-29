// The Devices page: shows the pairing code and forgets paired devices. Plain ES5.
(function () {
  'use strict';
  function el(id) { return document.getElementById(id); }
  var page = el('devices'), code = el('pairCode'), note = el('pairNote');
  var start = el('pairStart'), pc = el('forgetPc'), phone = el('forgetPhone');
  var run, done, timer = null, pairing = false;

  function show(a) {
    if (!a || !a.ok) return void (note.textContent = 'Could not read the paired devices.');
    pc.disabled = !a.paired.pc;
    phone.disabled = !a.paired.phone;
    var list = (a.paired.pc ? 'PC: paired.' : 'PC: not paired.') + ' ' + (a.paired.phone ? 'Phone: paired.' : 'Phone: not paired.');
    code.textContent = a.code;
    if (a.code) note.textContent = 'In the PC or phone app, choose Pair and type this code. ' + a.seconds + ' seconds left.';
    else {
      note.textContent = pairing && a.done ? 'The ' + (a.done === 'pc' ? 'PC' : 'phone') + ' is paired. ' + list :
        pairing ? 'The code has ended. ' + list : list;
      pairing = false;
      clearInterval(timer);
    }
  }
  function ask(command) { run('pair ' + command, function (a) { if (page.style.display === 'block') show(a); }); }
  function close() {
    clearInterval(timer);
    if (pairing) run('pair stop', function () {});
    pairing = false;
    page.style.display = 'none';
    done();
  }
  start.addEventListener('click', function () {
    run('status', function (a) {
      if (!a || !a.running) return void (note.textContent = 'Turn Local Voice on first, then pair.');
      pairing = true;
      clearInterval(timer);
      ask('start');
      timer = setInterval(function () { ask('status'); }, 2000);
    });
  });
  pc.addEventListener('click', function () { ask('forget pc'); });
  phone.addEventListener('click', function () { ask('forget phone'); });
  el('pairClose').addEventListener('click', close);
  window.Pair = {
    isOpen: function () { return page.style.display === 'block'; },
    close: close,
    open: function (ctl, closed) {
      run = ctl;
      done = closed;
      page.style.display = 'block';
      code.textContent = note.textContent = '';
      start.focus();
      ask('status');
    }
  };
})();
