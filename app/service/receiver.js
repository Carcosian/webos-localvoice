// Takes speech recorded on the phone and treats it like the remote's mic button: recognised by
// the PC, phone or TV in the usual order, then typed or searched on the TV.
'use strict';
var http = require('http'), dgram = require('dgram');
var auth = require('./auth'), Detector = require('./detector');
var PORT = 8099;
var MAX = 1024 * 1024;  // about 30 s of 16 kHz 16-bit audio

module.exports = function (tv) {
  var busy = false, count = 0, waiting = null, early = null;
  var dropSpeech = null;  // drops the phrase being recognised
  // Checks the PC and phone while the phrase is still being spoken.
  function prepare() { early = {at: Date.now(), checks: early && Date.now() - early.at < 20000 ? early.checks : tv.DEVICES.map(tv.checkDevice)}; }
  // Answers YouTube's mic button, if it is waiting.
  function answer(o) {
    var w = waiting;
    if (!w) return;
    waiting = null;
    clearTimeout(w.timer);
    w.reply(200, o);
  }
  // The phone's press was cancelled: nothing of it is typed, and nothing waits for it.
  function cancelled() {
    early = null;
    if (dropSpeech) dropSpeech();
    answer({});
    tv.toast('Cancelled');
  }
  var server = http.createServer(function (req, res) {
    var signed = false;  // replies to a paired device are signed, so it knows they are the TV's
    function reply(code, o) {
      var body = JSON.stringify(o);
      var head = {'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body), Connection: 'close'};
      if (signed) head['X-LV-Auth'] = auth.replyAuth(req, code, body);
      res.writeHead(code, head);
      res.end(body);
    }
    // Calls back with the whole body, up to max bytes.
    function collect(max, cb) {
      var parts = [], size = 0;
      req.on('data', function (d) {
        size += d.length;
        if (size <= max) parts.push(d);
        else if (!res.finished) reply(413, {error: 'Too long'});
      });
      req.on('end', function () { if (!res.finished) cb(Buffer.concat(parts)); });
    }
    function askPhone(heard) {
      var k = auth.key('phone');
      if (!k) { tv.toast('No phone is paired'); return reply(502, {error: 'No phone'}); }
      var signing = auth.sign(k, 'POST', '/mic');
      signing.headers['Content-Length'] = 0;
      var ask = http.request({host: phone.host, port: phone.port, method: 'POST', path: '/mic', agent: false,
        headers: signing.headers}, function (r) {
        var body = [];
        r.on('data', function (d) { body.push(d); });
        r.on('end', function () {
        var all = Buffer.concat(body), ok = r.statusCode === 200 && signing.check(r, all);
        if (ok && wasCancelled(all)) {
          cancelled();
          if (!res.finished) reply(200, heard ? {} : {ok: true});
          return;
        }
        if (ok) prepare();
        tv.toast(ok ? 'Listening' : 'The phone could not start listening');
        if (res.finished) return;
        if (ok && heard) return heard();
        reply(ok ? 200 : 502, {ok: ok});
        });
      });
      ask.on('error', function () { if (!res.finished) { tv.toast('Start server once: open Local Voice on the phone'); reply(502, {error: 'Phone not reached'}); } });
      ask.setTimeout(3000, function () { ask.abort(); });
      ask.end();
    }
    function wasCancelled(body) {
      try { return JSON.parse(body.toString()).cancelled === true; } catch (e) { return false; }
    }
    // Passes on that the Mic button is being held, has been let go, or was swiped.
    function tellPhone(url) {
      var k = auth.key('phone');
      if (!k) return reply(502, {error: 'No phone'});
      var signing = auth.sign(k, 'POST', url);
      signing.headers['Content-Length'] = 0;
      var ask = http.request({host: phone.host, port: phone.port, method: 'POST', path: url, agent: false,
        headers: signing.headers}, function (r) {
        var body = [];
        r.on('data', function (d) { body.push(d); });
        r.on('end', function () {
          var all = Buffer.concat(body), ok = r.statusCode === 200 && signing.check(r, all);
          if (ok && wasCancelled(all)) cancelled();
          if (!res.finished) reply(ok ? 200 : 502, {ok: ok});
        });
      });
      ask.on('error', function () { if (!res.finished) reply(502, {error: 'Phone not reached'}); });
      ask.setTimeout(3000, function () { ask.abort(); });
      ask.end();
    }
    var from = String(req.socket.remoteAddress).replace('::ffff:', '');
    var phone = tv.address(tv.DEVICES[1]);
    // Pairing is open to anyone, but only while the TV is showing a code. Not to web pages.
    if (req.method === 'POST' && (req.url === '/pair/start' || req.url === '/pair/confirm')) {
      if (req.headers.origin) return reply(403, {error: 'Not allowed'});
      return collect(2048, function (body) {
        var o = null;
        try { o = JSON.parse(body.toString()); } catch (e) {}
        var out = (req.url === '/pair/start' ? auth.begin : auth.confirm)(o, from);
        if (req.url === '/pair/confirm' && out[0] === 200) tv.toast('Device paired');
        reply(out[0], out[1]);
      });
    }
    // YouTube's own mic button, from its page on this TV only.
    if (req.method === 'GET' && req.url === '/ytmic') {
      if (from !== '127.0.0.1' || req.headers.origin !== 'https://www.youtube.com') return reply(403, {error: 'Not allowed'});
      res.setHeader('Access-Control-Allow-Origin', req.headers.origin);
      if (!phone) { tv.toast('No phone is set up'); return reply(502, {error: 'No phone'}); }
      return askPhone(function () {
        answer({command: true});
        waiting = {reply: reply, timer: setTimeout(function () { answer({}); }, 25000)};
      });
    }
    // The mic button on Glasshouse's remote: asks Local Voice on the phone to record. Only
    // Glasshouse's own page on this TV may ask, so the page's address must match the TV's.
    if (req.method === 'POST' && ['/mic', '/mic/hold', '/mic/release', '/mic/cancel'].indexOf(req.url) >= 0) {
      var origin = String(req.headers.origin || '');
      var at = /^http:\/\/([^\/:]+)(:\d+)?$/.exec(origin);
      // A web page cannot sign, so this one request is accepted by address: the paired phone's
      // or the TV's own. It can only start the phone listening.
      if (from !== '127.0.0.1' && (!phone || from !== phone.host)) return reply(403, {error: 'Not allowed'});
      if (!phone || !at || at[1] !== String(req.headers.host).split(':')[0]) return reply(403, {error: 'Not allowed'});
      res.setHeader('Access-Control-Allow-Origin', origin);
      return req.url === '/mic' ? askPhone() : tellPhone(req.url);
    }
    // Everything else must be signed by a paired device: /hello from either, the rest from the phone.
    if (req.method !== 'POST' || ['/hello', '/listening', '/cancel', '/speech'].indexOf(req.url) < 0) return reply(404, {error: 'Not found'});
    collect(MAX, function (wav) {
      var why = auth.verify(req, wav), role = req.headers['x-lv-role'];
      if (why) return reply(401, {error: why});
      signed = true;
      if (req.url === '/hello') {
        var o = null;
        try { o = JSON.parse(wav.toString()); } catch (e) {}
        auth.seenAt(role, from, o && o.port);
        return reply(200, {ok: true});
      }
      if (role !== 'phone') return reply(403, {error: 'Only the phone may do this'});
      auth.seenAt('phone', from);
      // The phone's Speak to TV button has started recording.
      if (req.url === '/listening') {
        prepare();
        tv.toast('Listening');
        return reply(200, {ok: true});
      }
      if (req.url === '/cancel') {
        cancelled();
        return reply(200, {ok: true});
      }
      speech(wav);
    });
    function speech(wav) {
      if (!tv.ready()) return reply(503, {error: 'Local Voice is not ready on the TV'});
      if (busy) return reply(409, {error: 'The TV is still working on the last phrase'});
      if (wav.length < 3244 || wav.toString('ascii', 0, 4) !== 'RIFF') return reply(400, {error: 'No audio'});
      busy = true;
      var s = {id: 'phone-mic ' + (++count), closed: false,
        checks: early && Date.now() - early.at < 20000 ? early.checks : tv.DEVICES.map(tv.checkDevice)};
      early = null;  // each check answers one phrase
      function done(code, o) {
        if (s.closed) return;
        s.closed = true;
        busy = false;
        dropSpeech = null;
        if (code !== 200) answer({});
        reply(code, o);
      }
      dropSpeech = function () { done(200, {cancelled: true}); };
      res.on('close', function () { if (!s.closed) { s.closed = true; busy = false; dropSpeech = null; } });
      var all = wav.slice(44, 44 + ((wav.length - 44) & ~1));
      var pcm = tv.louder(Detector.trim(all)), t = Date.now();
      tv.log(s.id + ' got ' + (all.length / 32000).toFixed(2) + ' s of audio, ' + (pcm.length / 32000).toFixed(2) + ' s after trimming');
      tv.recognise(s, pcm, function (err, text) {
        if (s.closed) return;  // cancelled, or the phone has gone
        tv.log(s.id + ' decoded in ' + (Date.now() - t) + 'ms' + (err ? ': ' + err.message : ''));
        var clean = tv.unrepeat(String(text || '').trim().replace(/[.?!,]+$/, ''));
        if (err || !clean) return done(503, {error: err ? 'Recognition failed: ' + err.message : 'Nothing recognised'});
        // Searched by the TV as usual. YouTube's button also gets the words, unless they were
        // a command for another app.
        if (waiting) answer(tv.youtubeWords(clean));
        tv.deliver(clean);
        done(200, {text: clean});
      });
    }
  });
  // Lets the PC and phone apps find this TV on the home network.
  var udp = dgram.createSocket({type: 'udp4', reuseAddr: true});
  udp.on('error', function (e) { tv.warn('discovery: ' + e.message); });
  udp.on('message', function (m, peer) {
    if (String(m) === 'LOCALVOICE?') udp.send(Buffer.from('LOCALVOICE TV'), peer.port, peer.address);
  });
  udp.bind(PORT);
  server.on('error', function (e) { tv.warn('phone mic receiver: ' + e.message); });
  server.listen(PORT);
  return server;
};
