/* Ragdoll: a small Verlet body for the dummy rig, used for deaths, knockdowns and
   the statue collapse. Seven points carry the whole figure:
     0 hip, 1 neck, 2 head centre, 3 left hand, 4 right hand, 5 left foot, 6 right foot.
   Shoulders and leg pivots are not simulated; they ride the hip->neck torso frame,
   and each hand/foot is held at arm/leg length from its joint. drawRagdoll in
   rig.js puts the same paper-doll parts on these points. */
(function (global) {
  'use strict';

  var STEP = 1 / 120;
  var GRAVITY = 2300;          // world px/s^2: dummies are light and floaty, but not moon-light
  var AIR = 0.995;             // per-step velocity kept in the air
  var FRICTION = 0.35;         // share of sliding speed kept per grounded step
  var BOUNCE = 0.28;

  // Contact radius per point, in rig units.
  var RADIUS = [20, 16, 30, 7, 7, 8, 8];

  // A standing dummy is an active ragdoll: gravity stays on and every point is
  // sprung toward its animation pose. [spring per step, velocity kept per step].
  // The hip is stiff so the dummy stays where the game put it; head and hands are
  // loose, so they lag behind, flop and overshoot.
  // Tuned loose (Dummies Football style): stiff limbs swing floppily at the joints.
  var DRIVE_K = [0.2, 0.1, 0.06, 0.017, 0.025, 0.15, 0.15];
  var DRIVE_KEEP = [0.7, 0.9, 0.93, 0.93, 0.91, 0.72, 0.72];
  // How much of a jolt each point takes (the head wobbles most, feet stay planted).
  var JOLT = [0.3, 0.75, 1, 0.85, 0.85, 0.1, 0.1];
  // Share of the hip's sliding speed kept per step while standing (foot grip).
  var HIP_SLIDE = 0.9;
  // Share of the constraint pull on the hip that the planted feet cancel.
  var FOOT_GRIP = 0.85;

  function rot(ang, x, y) {
    var c = Math.cos(ang), s = Math.sin(ang);
    return { x: x * c - y * s, y: x * s + y * c };
  }

  function Ragdoll(scale, facing, groundY) {
    this.scale = scale;
    this.facing = facing;
    this.groundY = groundY;
    this.p = [];
    this.acc = 0;
    this.still = 0;            // seconds spent nearly motionless
    this.asleep = false;
    this.drv = null;           // {t, pt, n, swing, str} while alive and on its feet
    this.muscle = 1;           // giants are stronger
    this.dTorso = -RIG_REF().shoulderY * scale;
    this.dHead = (RIG_REF().shoulderY - RIG_REF().headY) * scale;
    this.armLen = RIG_REF().armLen * 0.92 * scale;
    this.legLen = RIG_REF().legLen * scale;
    for (var i = 0; i < 7; i++) this.p.push({ x: 0, y: 0, ox: 0, oy: 0, r: RADIUS[i] * scale });
  }

  function RIG_REF() { return global.RIG; }

  // World positions of every point for a standing rig pose at foot position (x, groundY).
  Ragdoll.posePoints = function (x, groundY, scale, facing, pose) {
    var R = RIG_REF();
    pose = pose || {};
    var f = facing, s = scale;
    var ox = x + (pose.sway || 0) * s * f;
    var oy = groundY - (R.legLen + R.legPivotY) * s + (pose.bob || 0) * s;
    var lean = pose.lean || 0;
    // torso points lean about the body centre, like drawDummy
    function torso(lx, ly) {
      var q = rot(lean, lx, ly - R.bodyY);
      return { x: ox + q.x * s * f, y: oy + (q.y + R.bodyY) * s };
    }
    // limbs hang from fixed pivots; drawDummy does not lean them with the torso
    function hang(jx, jy, ang, len) {
      return { x: ox + (jx + Math.sin(ang) * len) * s * f, y: oy + (jy + Math.cos(ang) * len) * s };
    }
    return [
      { x: ox, y: oy },
      torso(0, R.shoulderY),
      torso(0, R.headY),
      hang(-R.shoulderX, R.shoulderY, pose.armL || 0, R.armLen * 0.92),
      hang(R.shoulderX, R.shoulderY, pose.armR || 0, R.armLen * 0.92),
      hang(-R.legPivotX, R.legPivotY, pose.legL || 0, R.legLen),
      hang(R.legPivotX, R.legPivotY, pose.legR || 0, R.legLen)
    ];
  };

  Ragdoll.fromPose = function (x, groundY, scale, facing, pose) {
    var rag = new Ragdoll(scale, facing, groundY);
    var pts = Ragdoll.posePoints(x, groundY, scale, facing, pose);
    for (var i = 0; i < 7; i++) {
      rag.p[i].x = rag.p[i].ox = pts[i].x;
      rag.p[i].y = rag.p[i].oy = pts[i].y;
    }
    return rag;
  };

  var proto = Ragdoll.prototype;

  // Add velocity (px/s) to every point. `spin` (rad/s) tumbles the body about the hip.
  proto.push = function (vx, vy, spin) {
    var h = STEP, hip = this.p[0];
    for (var i = 0; i < 7; i++) {
      var q = this.p[i];
      var tx = 0, ty = 0;
      if (spin) { tx = -(q.y - hip.y) * spin; ty = (q.x - hip.x) * spin; }
      // the upper body takes a little more of the hit, so dummies fold over
      var k = i === 2 || i === 1 ? 1.15 : i >= 5 ? 0.85 : 1;
      q.ox -= (vx * k + tx) * h;
      q.oy -= (vy * k + ty) * h;
    }
    this.wake();
  };

  // Shove only the points within r of (x, y): a passing foot nudging a corpse.
  proto.nudge = function (x, y, r, vx, vy) {
    var hit = false;
    for (var i = 0; i < 7; i++) {
      var q = this.p[i];
      var dx = q.x - x, dy = q.y - y;
      if (dx * dx + dy * dy > r * r) continue;
      q.ox -= vx * STEP;
      q.oy -= vy * STEP;
      hit = true;
    }
    if (hit) this.wake();
    return hit;
  };

  // Shove the upper body only: a hit that rocks a standing dummy without felling it.
  proto.jolt = function (vx, vy) {
    for (var i = 0; i < 7; i++) {
      var q = this.p[i];
      q.ox -= vx * JOLT[i] * STEP;
      q.oy -= vy * JOLT[i] * STEP;
    }
  };

  // Set this frame's pose targets (from posePoints). `swing` stiffens the weapon
  // arm so a strike still lands where the clip aims it.
  proto.drive = function (targets, facing, swing) {
    this.facing = facing;
    if (!this.drv) this.drv = { t: targets, pt: targets, n: 1, swing: swing, str: 1 };
    var dx = targets[0].x - this.drv.pt[0].x, dy = targets[0].y - this.drv.pt[0].y;
    if (dx * dx + dy * dy > 40 * 40) {
      // the game teleported this dummy (spawn, statue exit): carry the body along
      for (var i = 0; i < 7; i++) {
        var q = this.p[i];
        q.x += dx; q.ox += dx; q.y += dy; q.oy += dy;
      }
      this.drv.pt = targets;
    }
    this.drv.t = targets;
    this.drv.swing = swing;
    this.asleep = false;
  };

  proto.wake = function () { this.asleep = false; this.still = 0; };

  proto.velocity = function () {
    var hip = this.p[0];
    return { x: (hip.x - hip.ox) / STEP, y: (hip.y - hip.oy) / STEP };
  };

  proto.joints = function () {
    var R = RIG_REF(), s = this.scale, f = this.facing;
    var hip = this.p[0], neck = this.p[1];
    var ang = Math.atan2(neck.x - hip.x, -(neck.y - hip.y));
    function at(lx, ly) {
      var q = rot(ang, lx * s * f, ly * s);
      return { x: hip.x + q.x, y: hip.y + q.y };
    }
    return {
      torso: ang,
      shL: at(-R.shoulderX, R.shoulderY),
      shR: at(R.shoulderX, R.shoulderY),
      legL: at(-R.legPivotX, R.legPivotY),
      legR: at(R.legPivotX, R.legPivotY)
    };
  };

  function stick(a, b, len, wa, stiff) {
    var dx = b.x - a.x, dy = b.y - a.y;
    var d = Math.sqrt(dx * dx + dy * dy) || 0.001;
    var diff = (d - len) / d * (stiff == null ? 1 : stiff);
    var wb = 1 - wa;
    a.x += dx * diff * wa; a.y += dy * diff * wa;
    b.x -= dx * diff * wb; b.y -= dy * diff * wb;
  }

  // Keep a hand or foot at len from a joint that is not itself simulated: limbs
  // are stiff sticks (Dummies Football style), only the joints flop.
  function tether(j, q, len) {
    var dx = q.x - j.x, dy = q.y - j.y;
    var d = Math.sqrt(dx * dx + dy * dy) || 0.001;
    q.x = j.x + dx / d * len;
    q.y = j.y + dy / d * len;
  }

  proto.solve = function () {
    var P = this.p;
    stick(P[0], P[1], this.dTorso, 0.55);
    stick(P[1], P[2], this.dHead, 0.3);
    // the soft hip-head link keeps the neck from folding flat
    stick(P[0], P[2], this.dTorso + this.dHead, 0.5, 0.25);
    var J = this.joints();
    tether(J.shL, P[3], this.armLen);
    tether(J.shR, P[4], this.armLen);
    tether(J.legL, P[5], this.legLen);
    tether(J.legR, P[6], this.legLen);
    var g = this.groundY, lo = this.minX, hi = this.maxX;
    for (var i = 0; i < 7; i++) {
      var q = P[i];
      if (q.y > g - q.r) q.y = g - q.r;
      // invisible side walls keep thrown bodies on the battlefield
      if (lo != null && q.x < lo + q.r) q.x = lo + q.r;
      if (hi != null && q.x > hi - q.r) q.x = hi - q.r;
    }
  };

  proto.substep = function () {
    var P = this.p, h2 = STEP * STEP, g = this.groundY, moved = 0;
    var drv = this.drv;
    if (drv) return this.driveStep(drv);
    for (var i = 0; i < 7; i++) {
      var q = P[i];
      var vx = (q.x - q.ox) * AIR, vy = (q.y - q.oy) * AIR;
      var grounded = q.y >= g - q.r - 0.5;
      if (grounded) {
        vx *= FRICTION;
        if (Math.abs(vx) < 0.25) vx = 0;   // a body on the ground stops instead of creeping
        if (vy > 0) vy = vy > 1.5 ? -vy * BOUNCE : 0;
      }
      q.ox = q.x; q.oy = q.y;
      q.x += vx;
      q.y += vy + GRAVITY * h2;
      moved += Math.abs(vx) + Math.abs(vy);
    }
    for (var it = 0; it < 4; it++) this.solve();
    return moved;
  };

  // Physics first: nothing is pinned to the animation. The hip only gets the
  // walk fed forward (so u.x follows the body, not the other way round) plus a leg
  // spring that holds it at standing height; every other point is a muscle pulling
  // toward its pose spot relative to where the hip really is. A big enough shove
  // tips the torso past balance() and the dummy falls over for real.
  proto.driveStep = function (drv) {
    var P = this.p, h2 = STEP * STEP, mix = drv.mix, str = drv.str;
    var a0 = drv.pt[0], b0 = drv.t[0];
    var fx = (b0.x - a0.x) / drv.n, fy = (b0.y - a0.y) / drv.n;
    var hip = P[0];
    var hvx = hip.x - hip.ox, hvy = hip.y - hip.oy;
    var hty = a0.y + (b0.y - a0.y) * mix;
    hip.ox = hip.x; hip.oy = hip.y;
    hip.x += hvx * HIP_SLIDE;
    hip.y += hvy * 0.8 + (hty - hip.y) * 0.12 * str + GRAVITY * h2;
    // the walk is a displacement of the whole body, not momentum: move every
    // point and its old spot, so the limbs do not drag the hip backwards
    for (var w = 0; w < 7; w++) {
      var pw = P[w];
      pw.x += fx * str; pw.ox += fx * str;
      pw.y += fy * str; pw.oy += fy * str;
    }
    var tx0 = a0.x + (b0.x - a0.x) * mix;
    for (var i = 1; i < 7; i++) {
      var q = P[i], a = drv.pt[i], b = drv.t[i];
      // pose spot relative to the pose hip, hung on the real hip
      var tx = hip.x + (a.x + (b.x - a.x) * mix) - tx0;
      var ty = hip.y + (a.y + (b.y - a.y) * mix) - hty;
      var keep = DRIVE_KEEP[i], k = DRIVE_K[i] * this.muscle;
      if (drv.swing && i === 4) { k = 0.16; keep = 0.8; }
      if (str < 1) k = Math.max(k, 0.05) * str;   // getting up: weak, wobbly muscles
      var vx = q.x - q.ox, vy = q.y - q.oy;
      q.ox = q.x; q.oy = q.y;
      q.x += vx * keep + (tx - q.x) * k;
      q.y += vy * keep + (ty - q.y) * k + GRAVITY * h2;
    }
    // planted feet: the body's own sag and swings barely slide the hip
    // (shoves still do, they come in as velocity)
    var hx0 = hip.x;
    this.solve();
    this.solve();
    hip.x = hx0 + (hip.x - hx0) * (1 - FOOT_GRIP * str);
    return 1;
  };

  // The game moved its foot spot by dx to match the body (u.x follows the hip):
  // shift the last targets too, so that move is not fed forward again next frame.
  proto.follow = function (dx) {
    if (!this.drv) return;
    var pt = this.drv.pt;
    for (var i = 0; i < 7; i++) pt[i] = { x: pt[i].x + dx, y: pt[i].y };
  };

  // How far the torso leans off upright (radians, signed).
  proto.tilt = function () {
    var hip = this.p[0], neck = this.p[1];
    return Math.atan2(neck.x - hip.x, -(neck.y - hip.y));
  };

  // Shove the whole standing body (knockback): it really slides, and the upper
  // body lags so the dummy may tip over.
  proto.shove = function (vx, vy) {
    for (var i = 0; i < 7; i++) {
      var q = this.p[i];
      var k = i === 0 ? 1 : i >= 5 ? 0.6 : 0.8;
      q.ox -= vx * k * STEP;
      q.oy -= (vy || 0) * k * STEP;
    }
  };

  proto.update = function (dt) {
    if (this.asleep && !this.drv) return;
    this.acc += dt;
    var moved = 0, n = 0;
    var steps = Math.floor(this.acc / STEP), drv = this.drv;
    if (drv) drv.n = Math.max(1, steps);
    while (this.acc >= STEP) {
      this.acc -= STEP;
      if (drv) drv.mix = (n + 1) / drv.n;
      moved += this.substep();
      n++;
    }
    if (drv) {
      if (n) drv.pt = drv.t;
      return;
    }
    if (n) {
      // ~0.6 px/step summed over 7 points reads as "lying still"
      if (moved / n < 1.2 && this.lowestY() >= this.groundY - 1) this.still += dt; else this.still = 0;
      if (this.still > 0.5) this.asleep = true;
    }
  };

  // Begin getting up: the muscles switch back on weak and grow (see drv.str),
  // with gravity still pulling, so the dummy really struggles to its feet.
  proto.standUp = function (targets) {
    this.drv = { t: targets, pt: targets, n: 1, swing: false, str: 0 };
    this.wake();
  };

  proto.hipX = function () { return this.p[0].x; };
  proto.lowestY = function () {
    var m = -1e9;
    for (var i = 0; i < 7; i++) m = Math.max(m, this.p[i].y + this.p[i].r);
    return m;
  };

  global.Ragdoll = Ragdoll;
})(window);
