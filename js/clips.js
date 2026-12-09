/* Animation clips. Durations come from the extracted Unity clip timings (60 fps):
   idle 2.667s, walk 1.667s, run 2.0s, attack 1.333s, mine 2.333s, hit 0.533s, fall 1.5s.
   Each pose(t) returns a rig pose for phase t in [0,1). */
(function (global) {
  'use strict';

  var TAU = Math.PI * 2;
  function wave(t, cycles, amp, off) {
    return Math.sin((t + (off || 0)) * TAU * (cycles || 1)) * (amp || 1);
  }
  function easeOut(k) { return 1 - Math.pow(1 - k, 3); }

  var CLIPS = {
    idle: {
      dur: 2.667,
      pose: function (t) {
        var b = Math.sin(t * TAU);
        return {
          bob: b * 1.6,
          lean: b * 0.015,
          head: b * 0.03,
          armL: 0.07 + b * 0.05,
          armR: -0.07 - b * 0.05,
          legL: 0.02,
          legR: -0.02
        };
      }
    },

    walk: {
      dur: 1.667,
      pose: function (t) {
        var s = Math.sin(t * TAU);
        var c = Math.cos(t * TAU);
        return {
          bob: Math.abs(c) * 2.2,
          lean: 0.06,
          head: -0.03,
          legL: s * 0.5,
          legR: -s * 0.5,
          armL: -s * 0.34 + 0.05,
          armR: s * 0.34 - 0.05
        };
      }
    },

    // A committed swing: rear back, snap through with a trail, then recover.
    attack: {
      dur: 1.333,
      hitAt: 0.42,
      pose: function (t) {
        var wind = 0.32, strike = 0.56;
        var arm, lean, sway, trail = 0, bob = 0;
        if (t < wind) {
          var k = t / wind;
          arm = -2.5 * easeOut(k);
          lean = -0.18 * k;
          sway = -7 * k;
          bob = -2 * k;
        } else if (t < strike) {
          // overhead chop: the arm travels from up-behind to forward-down
          var k2 = (t - wind) / (strike - wind);
          arm = -2.5 + 3.65 * k2;
          lean = -0.18 + 0.46 * k2;
          sway = -7 + 22 * k2;
          bob = -2 + 3 * k2;
          trail = k2;
        } else {
          var k3 = (t - strike) / (1 - strike);
          arm = 1.15 - 0.75 * easeOut(k3);
          lean = 0.28 - 0.28 * k3;
          sway = 15 - 15 * easeOut(k3);
          trail = Math.max(0, 1 - k3 * 2.2);
        }
        return {
          bob: bob,
          lean: lean,
          head: lean * 0.45,
          armR: arm,
          armL: -arm * 0.22 - 0.12,
          legL: -0.16,
          legR: 0.2,
          sway: sway,
          trail: trail,
          weaponSwing: arm * 0.3
        };
      }
    },

    attack2: {
      dur: 1.333,
      hitAt: 0.40,
      pose: function (t) {
        var k = t < 0.3 ? -(t / 0.3) : t < 0.5 ? -1 + 2.6 * ((t - 0.3) / 0.2) : 1.6 - 1.6 * ((t - 0.5) / 0.5);
        return {
          bob: -Math.abs(Math.sin(t * Math.PI)) * 2,
          lean: 0.05 + Math.max(0, k) * 0.2,
          armR: k * 1.2 - 0.15,
          armL: -0.15 - Math.max(0, k) * 0.4,
          legL: 0.08,
          legR: -0.08,
          sway: Math.max(0, k) * 14,
          trail: t > 0.3 && t < 0.62 ? Math.min(1, (t - 0.3) / 0.15) : Math.max(0, 1 - (t - 0.62) / 0.2),
          weaponSwing: k * 0.25
        };
      }
    },

    // First-strike specials (melee only). `lunge` in [0,1] tells the game how far
    // along the closing move the dummy is; `air` lifts the whole rig.
    jumpAtk: {
      dur: 1.0,
      hitAt: 0.6,
      pose: function (t) {
        var crouch = t < 0.18 ? t / 0.18 : 0;
        var air = t >= 0.18 && t < 0.6 ? Math.sin(((t - 0.18) / 0.42) * Math.PI) : 0;
        var land = t >= 0.6 ? Math.max(0, 1 - (t - 0.6) / 0.3) : 0;
        var arm = t < 0.45 ? -2.9 * easeOut(Math.min(1, t / 0.3)) : t < 0.62 ? -2.9 + 4.2 * ((t - 0.45) / 0.17) : 1.3 - 1.0 * ((t - 0.62) / 0.38);
        return {
          bob: crouch * 8 - air * 70 + land * 9,
          lean: t < 0.45 ? -0.2 : 0.35 * (1 - Math.max(0, (t - 0.62) / 0.38)),
          head: 0.1,
          armR: arm,
          armL: arm * 0.8,
          legL: air ? -0.6 * air : 0.3 * (crouch + land),
          legR: air ? 0.5 * air : -0.25 * (crouch + land),
          sway: t > 0.45 && t < 0.7 ? 14 : 0,
          trail: t > 0.45 && t < 0.72 ? 1 : 0,
          weaponSwing: arm * 0.3
        };
      }
    },

    dashAtk: {
      dur: 0.8,
      hitAt: 0.45,
      pose: function (t) {
        var k = t < 0.25 ? t / 0.25 : t < 0.5 ? 1 : Math.max(0, 1 - (t - 0.5) / 0.5);
        var thrust = t > 0.3 && t < 0.6 ? 1 : 0;
        return {
          bob: 4 * k,
          lean: 0.45 * k,
          head: 0.25 * k,
          armR: thrust ? 1.5 : -0.6 * k,
          armL: -0.9 * k,
          legL: 0.7 * k,
          legR: -0.6 * k,
          sway: thrust * 22,
          trail: thrust,
          weaponSwing: thrust ? 0.5 : -0.2
        };
      }
    },

    spinAtk: {
      dur: 1.0,
      hitAt: 0.5,
      pose: function (t) {
        var spin = t > 0.2 && t < 0.75 ? (t - 0.2) / 0.55 : t >= 0.75 ? 1 : 0;
        var a = -1.4 + spin * TAU;
        return {
          bob: -Math.sin(spin * Math.PI) * 10,
          lean: Math.sin(spin * TAU) * 0.25,
          head: 0.05,
          armR: a,
          armL: a + Math.PI,
          legL: 0.3 * Math.sin(spin * TAU),
          legR: -0.3 * Math.sin(spin * TAU),
          sway: Math.sin(spin * TAU) * 10,
          trail: spin > 0 && spin < 1 ? 1 : 0,
          weaponSwing: 0.4
        };
      }
    },

    upperAtk: {
      dur: 0.9,
      hitAt: 0.45,
      pose: function (t) {
        var low = t < 0.35 ? t / 0.35 : 0;
        var up = t >= 0.35 && t < 0.6 ? (t - 0.35) / 0.25 : t >= 0.6 ? Math.max(0, 1 - (t - 0.6) / 0.4) : 0;
        return {
          bob: low * 12 - up * 26,
          lean: 0.3 * low - 0.25 * up,
          head: -0.2 * up,
          armR: 1.4 * low - 3.0 * up,
          armL: -0.4,
          legL: 0.4 * low - 0.3 * up,
          legR: -0.3 * low + 0.2 * up,
          sway: up * 12,
          trail: up > 0 && t < 0.7 ? 1 : 0,
          weaponSwing: -up * 0.6
        };
      }
    },

    // Archer cycle: draw the string, hold, loose.
    shoot: {
      dur: 2.2,
      hitAt: 0.62,
      pose: function (t) {
        var pull;
        if (t < 0.45) pull = t / 0.45;
        else if (t < 0.62) pull = 1;
        else pull = Math.max(0, 1 - (t - 0.62) / 0.18);
        var release = t > 0.62 ? Math.sin(Math.min(1, (t - 0.62) / 0.2) * Math.PI) * 0.35 : 0;
        // Bow arm reaches forward, draw hand pulls back toward the face.
        return {
          bob: 0,
          lean: -0.04 - pull * 0.05,
          head: 0.02,
          armR: 1.3 - release * 0.35,
          armL: -0.3 - pull * 0.85,
          legL: -0.14,
          legR: 0.16,
          bowPull: pull
        };
      }
    },

    // Miner swing: raise, chop, reset.
    mine: {
      dur: 2.333,
      hitAt: 0.55,
      pose: function (t) {
        var arm;
        if (t < 0.35) arm = -1.9 * easeOut(t / 0.35);
        else if (t < 0.6) arm = -1.9 + 3.0 * ((t - 0.35) / 0.25);
        else arm = 1.1 - 1.1 * ((t - 0.6) / 0.4);
        return {
          bob: t > 0.35 && t < 0.65 ? 5 : 0,
          lean: 0.22,
          head: 0.30,
          armR: arm,
          armL: 0.15,
          legL: -0.12,
          legR: 0.12,
          weaponSwing: arm * 0.3
        };
      }
    },

    // Shield up: crouch behind the weapon arm (a controlled dummy holding block).
    guard: {
      dur: 1,
      pose: function (t) {
        var b = Math.sin(t * TAU) * 0.5;
        return {
          bob: 6 + b,
          lean: 0.14,
          head: 0.12,
          armR: 1.25,
          armL: 0.95,
          legL: 0.32,
          legR: -0.26
        };
      }
    },

    hit: {
      dur: 0.533,
      pose: function (t) {
        var k = Math.sin(Math.min(1, t * 1.6) * Math.PI);
        return {
          bob: -k * 2,
          lean: -k * 0.34,
          head: -k * 0.4,
          armL: -k * 0.9,
          armR: -k * 0.6,
          sway: -k * 5,
          legL: k * 0.2,
          legR: -k * 0.1
        };
      }
    },

    fall: {
      dur: 1.5,
      pose: function (t) {
        var k = easeOut(Math.min(1, t / 0.55));
        return {
          flip: k * 1.45,
          bob: k * 10,
          lean: 0.12 * k,
          head: 0.2 * k,
          armL: -0.7 * k,
          armR: 0.5 * k,
          legL: -0.35 * k,
          legR: 0.3 * k
        };
      }
    },

    dead: {
      dur: 1,
      pose: function () {
        return { flip: 1.45, bob: 10, lean: 0.12, head: 0.2, armL: -0.7, armR: 0.5, legL: -0.35, legR: 0.3 };
      }
    }
  };

  function clipPose(name, t) {
    var clip = CLIPS[name] || CLIPS.idle;
    return clip.pose(Math.max(0, Math.min(0.9999, t / clip.dur)));
  }

  global.CLIPS = CLIPS;
  global.clipPose = clipPose;
})(window);
