/* Synthesised sound effects (no audio files). One AudioContext, unlocked from the
   first tap/click/key, silenced while the page is hidden. */
(function (global) {
  'use strict';

  var ac = null, master = null, noiseBuf = null;
  var muted = false;
  var lastAt = {};
  try { muted = localStorage.getItem('dw_mute') === '1'; } catch (e) { /* storage blocked */ }

  function ensure() {
    if (ac) return ac;
    var AC = global.AudioContext || global.webkitAudioContext;
    if (!AC) return null;
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) { /* not supported */ }
    ac = new AC();
    master = ac.createGain();
    master.gain.value = muted ? 0 : 0.55;
    master.connect(ac.destination);
    noiseBuf = ac.createBuffer(1, ac.sampleRate * 0.6, ac.sampleRate);
    var d = noiseBuf.getChannelData(0);
    for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return ac;
  }

  function resume() {
    if (document.hidden) return;
    if (!ensure()) return;
    if (ac.state !== 'running') ac.resume().catch(function () {});
    master.gain.value = muted ? 0 : 0.55;
  }

  // iOS only starts audio from the end of a gesture; Android is fine on the down.
  ['touchend', 'click', 'keydown'].forEach(function (ev) {
    document.addEventListener(ev, resume, true);
  });
  ['touchstart', 'pointerdown'].forEach(function (ev) {
    document.addEventListener(ev, function () { if (ac) resume(); }, true);
  });
  function hush() {
    if (!ac) return;
    master.gain.value = 0;
    ac.suspend().catch(function () {});
  }
  document.addEventListener('visibilitychange', function () { if (document.hidden) hush(); else resume(); });
  global.addEventListener('pagehide', hush);
  global.addEventListener('blur', hush);
  global.addEventListener('focus', resume);

  function ready(name, gap) {
    if (muted || !ac || ac.state !== 'running') return false;
    var now = ac.currentTime;
    if (lastAt[name] && now - lastAt[name] < gap) return false;
    lastAt[name] = now;
    return true;
  }

  function env(g, t, a, peak, dur) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  }

  function tone(type, f0, f1, dur, vol, at) {
    var t = ac.currentTime + (at || 0);
    var o = ac.createOscillator(), g = ac.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    env(g, t, 0.005, vol, dur);
    o.connect(g); g.connect(master);
    o.start(t); o.stop(t + dur + 0.02);
  }

  function noise(freq, q, dur, vol, at) {
    var t = ac.currentTime + (at || 0);
    var s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    s.buffer = noiseBuf;
    f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
    env(g, t, 0.004, vol, dur);
    s.connect(f); f.connect(g); g.connect(master);
    s.start(t, Math.random() * 0.3); s.stop(t + dur + 0.02);
  }

  // a cartoon voice: a buzzy pitch slide through a mouth-shaped filter
  function voice(f0, f1, f2, dur, vol) {
    var t = ac.currentTime;
    var o = ac.createOscillator(), f = ac.createBiquadFilter(), g = ac.createGain();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f1, t + dur * 0.35);
    o.frequency.exponentialRampToValueAtTime(f2, t + dur);
    f.type = 'bandpass'; f.Q.value = 4;
    f.frequency.setValueAtTime(700, t);
    f.frequency.linearRampToValueAtTime(1500, t + dur * 0.4);
    f.frequency.linearRampToValueAtTime(900, t + dur);
    env(g, t, 0.01, vol, dur);
    o.connect(f); f.connect(g); g.connect(master);
    o.start(t); o.stop(t + dur + 0.02);
  }

  // a wobbly low buzz: the enemy blowing a raspberry
  function raspberry() {
    var t = ac.currentTime, dur = 0.55;
    var o = ac.createOscillator(), lfo = ac.createOscillator(), lg = ac.createGain(), f = ac.createBiquadFilter(), g = ac.createGain();
    o.type = 'sawtooth'; o.frequency.value = 95;
    lfo.frequency.value = 28; lg.gain.value = 40;
    lfo.connect(lg); lg.connect(o.frequency);
    f.type = 'lowpass'; f.frequency.value = 900;
    env(g, t, 0.02, 0.22, dur);
    o.connect(f); f.connect(g); g.connect(master);
    o.start(t); lfo.start(t); o.stop(t + dur + 0.02); lfo.stop(t + dur + 0.02);
  }

  var SOUNDS = {
    hit: function () { noise(900 + Math.random() * 500, 1.2, 0.09, 0.35); tone('triangle', 220, 120, 0.08, 0.18); },
    thud: function () { tone('sine', 140, 50, 0.16, 0.5); noise(300, 0.8, 0.12, 0.25); },
    boing: function () { var b = 180 + Math.random() * 60; tone('sine', b, b * 3.2, 0.22, 0.28); },
    boom: function () { tone('sine', 110, 32, 0.5, 0.7); noise(220, 0.6, 0.45, 0.5); },
    shoot: function () { noise(2400, 3, 0.07, 0.15); },
    block: function () { tone('square', 1400, 900, 0.07, 0.12); noise(5200, 4, 0.05, 0.18); },
    bonk: function () { tone('triangle', 800, 400, 0.08, 0.35); tone('sine', 300, 120, 0.2, 0.3); },
    squeak: function () { tone('sine', 1200, 2200, 0.12, 0.15); tone('sine', 2200, 1400, 0.1, 0.12, 0.1); },
    whoosh: function () { noise(1200, 0.7, 0.35, 0.25); },
    wah: function () { tone('sawtooth', 300, 220, 0.25, 0.1); tone('sawtooth', 220, 150, 0.35, 0.1, 0.22); },
    pop: function () { tone('sine', 600, 1400, 0.06, 0.2); },
    coin: function () { tone('square', 990, 990, 0.06, 0.08); tone('square', 1320, 1320, 0.12, 0.08, 0.06); },
    spawn: function () { tone('triangle', 330, 660, 0.12, 0.15); },
    spell: function () { tone('sawtooth', 300, 1200, 0.3, 0.12); noise(3000, 2, 0.3, 0.12); },
    // dummy voices and cartoon noises
    yelp: function () { var b = 380 + Math.random() * 260; voice(b, b * 1.9, b * 0.8, 0.32, 0.16); },
    hey: function () { var b = 220 + Math.random() * 60; voice(b, b * 1.4, b * 1.1, 0.25, 0.14); },
    taunt: function () { raspberry(); },
    trip: function () { tone('sine', 900, 260, 0.35, 0.18); tone('triangle', 160, 80, 0.12, 0.3, 0.33); },
    slide: function () { tone('sine', 500, 1600, 0.4, 0.14); },
    slip: function () { tone('sine', 1500, 300, 0.45, 0.16); noise(4000, 2, 0.15, 0.1); },
    honk: function () { tone('square', 330, 300, 0.13, 0.12); tone('square', 262, 250, 0.2, 0.12, 0.15); },
    whistle: function () { tone('sine', 2200, 600, 1.1, 0.1); },
    // funny weapons and junk ammo
    squawk: function () { var b = 700 + Math.random() * 200; voice(b, b * 1.6, b * 0.7, 0.28, 0.16); voice(b * 1.2, b * 1.8, b, 0.18, 0.1); },
    slap: function () { noise(2600, 1.5, 0.06, 0.45); tone('sine', 260, 90, 0.08, 0.25); },
    clang: function () { tone('triangle', 1250, 1180, 0.45, 0.2); tone('square', 1870, 1800, 0.25, 0.06); tone('sine', 300, 120, 0.15, 0.3); },
    hiss: function () { noise(6500, 2, 0.45, 0.14); },
    crack: function () { noise(3200, 2.5, 0.04, 0.5); tone('square', 1800, 600, 0.05, 0.12); },
    splat: function () { noise(500, 0.8, 0.18, 0.4); tone('sine', 200, 60, 0.15, 0.25); },
    crunch: function () { noise(1800, 1, 0.04, 0.3); noise(1400, 1, 0.04, 0.3, 0.05); noise(2000, 1, 0.05, 0.25, 0.1); },
    plop: function () { tone('sine', 180, 520, 0.09, 0.3); tone('sine', 520, 300, 0.06, 0.15, 0.08); },
    win: function () { [523, 659, 784, 1047].forEach(function (f, i) { tone('triangle', f, f, 0.22, 0.25, i * 0.13); }); },
    lose: function () { [392, 330, 262, 196].forEach(function (f, i) { tone('triangle', f, f * 0.98, 0.3, 0.25, i * 0.18); }); }
  };
  // the minimum gap between two plays of one sound, so a big brawl is not a wall of noise
  var GAP = { hit: 0.05, thud: 0.07, boing: 0.06, boom: 0.12, shoot: 0.08, block: 0.07, coin: 0.12, bonk: 0.1, squeak: 0.15, whoosh: 0.12, wah: 0.25, pop: 0.08, spawn: 0.1, spell: 0.1, win: 1, lose: 1,
    yelp: 0.12, hey: 0.4, taunt: 0.8, trip: 0.2, slide: 0.15, slip: 0.15, honk: 0.3, whistle: 1,
    squawk: 0.15, slap: 0.08, clang: 0.12, hiss: 0.3, crack: 0.08, splat: 0.1, crunch: 0.1, plop: 0.1 };

  global.SFX = {
    play: function (name) {
      if (!ready(name, GAP[name] || 0.05)) return;
      SOUNDS[name]();
    },
    isMuted: function () { return muted; },
    toggle: function () {
      muted = !muted;
      try { localStorage.setItem('dw_mute', muted ? '1' : '0'); } catch (e) { /* storage blocked */ }
      if (master) master.gain.value = muted ? 0 : 0.55;
      resume();
      return muted;
    }
  };
})(window);
