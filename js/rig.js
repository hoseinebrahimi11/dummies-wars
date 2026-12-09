/* Dummy rig — composes the paper-doll parts from assets/parts into an animated figure.
   Parts ship as white silhouette masks, so every unit type is tinted at load time. */
(function (global) {
  'use strict';

  var PARTS = ['body', 'head', 'face', 'hair0', 'hair1', 'arml', 'armr', 'legl', 'legr', 'short', 'sleeve'];
  var HEADS = ['h_Dummyland', 'h_North_Pole', 'h_Candy_Kingdom', 'h_Dino_Island', 'h_Robotopia',
    'h_Pirate_Republic', 'h_Brazil', 'h_Iran', 'h_Mars_United'];

  var ART = {};

  function loadImage(src) {
    return new Promise(function (res, rej) {
      var img = new Image();
      img.onload = function () { res(img); };
      img.onerror = function () { rej(new Error('Could not load ' + src)); };
      img.src = src;
    });
  }

  function loadArt() {
    var jobs = [];
    PARTS.concat(HEADS).forEach(function (name) {
      jobs.push(loadImage('assets/parts/' + name + '.png').then(function (img) { ART[name] = img; }));
    });
    return Promise.all(jobs);
  }

  var tintCache = new Map();

  // Recolour a white mask while keeping its baked shading (shoes, folds).
  function tint(name, color) {
    var key = name + '|' + color;
    var hit = tintCache.get(key);
    if (hit) return hit;
    var img = ART[name];
    var c = document.createElement('canvas');
    c.width = img.width;
    c.height = img.height;
    var g = c.getContext('2d');
    g.drawImage(img, 0, 0);
    g.globalCompositeOperation = 'multiply';
    g.fillStyle = color;
    g.fillRect(0, 0, c.width, c.height);
    g.globalCompositeOperation = 'destination-in';
    g.drawImage(img, 0, 0);
    tintCache.set(key, c);
    return c;
  }

  // Width of each part in rig units, so a baked shadow has the same softness on every part.
  var RIG_W = { body: 74, short: 34, head: 70, face: 30, hair0: 90, hair1: 90, arml: 22, armr: 22, legl: 24, legr: 24, sleeve: 26 };
  var bakeCache = new Map();

  // A part with its drop shadow baked in. Live shadowBlur on every part cost ~10ms a
  // frame in a full battle; a pre-shadowed canvas costs one plain drawImage.
  function baked(name, color) {
    // nation heads arrive as the image itself rather than a part name
    var key = (typeof name === 'string' ? name : name.src) + '|' + (color || '');
    var hit = bakeCache.get(key);
    if (hit) return hit;
    var src = typeof name !== 'string' ? name : color ? tint(name, color) : ART[name];
    if (!src) return null;
    var k = src.width / (RIG_W[name] || 124.6);
    var blur = 6 * k, off = 2.5 * k;
    var pad = Math.ceil(blur * 1.6 + off);
    var c = document.createElement('canvas');
    c.width = src.width + pad * 2;
    c.height = src.height + pad * 2;
    var g = c.getContext('2d');
    g.shadowColor = 'rgba(16,20,32,0.30)';
    g.shadowBlur = blur;
    g.shadowOffsetY = off;
    g.drawImage(src, pad, pad);
    c.padX = pad / src.width;
    c.padY = pad / src.height;
    bakeCache.set(key, c);
    return c;
  }

  // Rig proportions in "rig units" (origin at the hip centre, +y down).
  var RIG = {
    hipY: 2,
    legPivotX: 9, legPivotY: 2, legLen: 54, legW: 24,
    bodyY: -8, bodyW: 74, bodyH: 74,
    shortY: 14, shortW: 34, shortH: 24,
    sleeveW: 26, sleeveH: 20,
    headY: -74, headSize: 70,
    faceY: -64, faceW: 30, faceH: 25,
    hairY: -80, hairSize: 90,
    shoulderX: 23, shoulderY: -34, armLen: 56, armW: 22,
    meter: 162 // feet to crown, used to normalise on-screen height
  };

  // img is a baked part; (x, y, w, h) is the part's own box, the shadow margin is extra.
  function blit(ctx, img, x0, y0, w, h) {
    ctx.drawImage(img, x0 - w * img.padX, y0 - h * img.padY, w * (1 + 2 * img.padX), h * (1 + 2 * img.padY));
  }

  function drawPart(ctx, img, x, y, w, h, rot) {
    if (!img) return;
    ctx.save();
    ctx.translate(x, y);
    if (rot) ctx.rotate(rot);
    blit(ctx, img, -w / 2, -h / 2, w, h);
    ctx.restore();
  }

  // Limbs hang from their pivot. A positive angle swings the limb toward the way the
  // dummy faces (that is how every clip is authored), so the canvas turn is -rot.
  function drawLimb(ctx, img, x, y, w, h, rot) {
    if (!img) return;
    ctx.save();
    ctx.translate(x, y);
    if (rot) ctx.rotate(-rot);
    blit(ctx, img, -w / 2, 0, w, h);
    ctx.restore();
  }

  function handPos(pose, side, along) {
    var rot = (side === 'L' ? pose.armL : pose.armR) || 0;
    var sx = side === 'L' ? -RIG.shoulderX : RIG.shoulderX;
    var len = RIG.armLen * (along || 0.92);
    return {
      x: sx + Math.sin(rot) * len,
      y: RIG.shoulderY + Math.cos(rot) * len
    };
  }

  function drawWeapon(ctx, kind, pose, cfg, alpha) {
    if (!kind) return;
    var hand = handPos(pose, 'R');
    ctx.save();
    ctx.globalAlpha *= (alpha == null ? 1 : alpha);
    ctx.translate(hand.x, hand.y);
    ctx.rotate(-((pose.armR || 0) + (pose.weaponSwing || 0)));
    drawWeaponShape(ctx, kind, cfg, pose, pose.armR || 0);
    ctx.restore();
  }

  // Weapon in grip space: origin at the hand, +y runs out along the arm. `upright`
  // is the arm angle that bows and staffs cancel so they stay standing in the hand.
  function drawWeaponShape(ctx, kind, cfg, pose, upright) {
    var metal = cfg.metal || '#e5e9ef';
    var wood = cfg.wood || '#8b5a2b';
    // Local +y points away from the shoulder, so every weapon is built from the
    // grip outwards. (Drawing them on -y made the sword stick up behind the
    // dummy's head, which is why a swing read as a wave instead of a chop.)
    if (kind === 'sword') {
      ctx.fillStyle = wood;
      ctx.fillRect(-3, -14, 6, 20);
      ctx.fillStyle = '#3b2a14';
      ctx.fillRect(-10, 4, 20, 6);
      ctx.fillStyle = metal;
      ctx.strokeStyle = 'rgba(30,36,48,0.55)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(-6, 10); ctx.lineTo(6, 10); ctx.lineTo(4, 66); ctx.lineTo(0, 82); ctx.lineTo(-4, 66);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      ctx.fillRect(-1.5, 14, 2.5, 48);
    } else if (kind === 'spear') {
      ctx.fillStyle = wood;
      ctx.fillRect(-2.5, -18, 5, 82);
      ctx.fillStyle = metal;
      ctx.beginPath();
      ctx.moveTo(0, 90); ctx.lineTo(7, 66); ctx.lineTo(0, 58); ctx.lineTo(-7, 66);
      ctx.closePath(); ctx.fill();
    } else if (kind === 'bow') {
      // keep the bow standing upright in the hand instead of spinning with the arm
      ctx.rotate(upright);
      ctx.translate(4, -2);
      ctx.strokeStyle = wood;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(2, 0, 26, -Math.PI * 0.6, Math.PI * 0.6);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.75)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      var pull = (pose.bowPull || 0) * 18;
      ctx.moveTo(2 + Math.cos(-Math.PI * 0.6) * 26, Math.sin(-Math.PI * 0.6) * 26);
      ctx.lineTo(2 - pull, 0);
      ctx.lineTo(2 + Math.cos(Math.PI * 0.6) * 26, Math.sin(Math.PI * 0.6) * 26);
      ctx.stroke();
      if (pose.bowPull > 0.15) {
        ctx.strokeStyle = '#f8fafc';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(2 - pull, 0); ctx.lineTo(46, 0); ctx.stroke();
        ctx.fillStyle = '#e2e8f0';
        ctx.beginPath(); ctx.moveTo(46, 0); ctx.lineTo(38, -4); ctx.lineTo(38, 4); ctx.closePath(); ctx.fill();
      }
    } else if (kind === 'staff') {
      // a staff is carried upright; only the tip leans with the cast
      ctx.rotate(upright * 0.8);
      ctx.fillStyle = wood;
      ctx.fillRect(-2.5, -34, 5, 78);
      var glow = 6 + (pose.glow || 0) * 8;
      var rad = ctx.createRadialGradient(0, -40, 0, 0, -40, glow * 2.6);
      rad.addColorStop(0, 'rgba(255,220,120,0.95)');
      rad.addColorStop(1, 'rgba(255,180,60,0)');
      ctx.fillStyle = rad;
      ctx.beginPath(); ctx.arc(0, -40, glow * 2.6, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffd23f';
      ctx.beginPath(); ctx.arc(0, -40, glow * 0.6, 0, Math.PI * 2); ctx.fill();
    } else if (kind === 'club') {
      ctx.fillStyle = wood;
      ctx.fillRect(-5, -16, 10, 46);
      ctx.fillStyle = '#7c4a22';
      ctx.beginPath();
      ctx.ellipse(0, 46, 26, 20, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,0.18)';
      ctx.beginPath(); ctx.ellipse(-8, 44, 8, 6, 0.3, 0, Math.PI * 2); ctx.fill();
    } else if (kind === 'pick') {
      ctx.fillStyle = wood;
      ctx.fillRect(-2.5, -14, 5, 42);
      ctx.fillStyle = metal;
      ctx.strokeStyle = 'rgba(30,36,48,0.55)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-20, 22); ctx.lineTo(14, 16); ctx.lineTo(20, 30); ctx.lineTo(-14, 40);
      ctx.closePath(); ctx.fill(); ctx.stroke();
    } else {
      drawSillyWeapon(ctx, kind, wood);
    }
  }

  // Funny melee weapons, built like the real ones: from the grip outwards on +y.
  function wiggle(ctx, len, amp, speed, k) {
    var t = (global.performance ? performance.now() : Date.now()) / 1000;
    ctx.beginPath();
    for (var y = -4; y <= len; y += 4) {
      var x = Math.sin(y * k - t * speed) * amp * Math.max(0, y) / len;
      if (y === -4) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    return Math.sin(len * k - t * speed) * amp;
  }
  function drawSillyWeapon(ctx, kind, wood) {
    var out = '#2a1608';
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    if (kind === 'rope') {
      ctx.strokeStyle = out; ctx.lineWidth = 7; var ex = wiggle(ctx, 96, 14, 16, 0.09); ctx.stroke();
      ctx.strokeStyle = '#d6b07a'; ctx.lineWidth = 4; wiggle(ctx, 96, 14, 16, 0.09); ctx.stroke();
      ctx.fillStyle = '#b8894e'; ctx.beginPath(); ctx.arc(ex, 98, 5.5, 0, Math.PI * 2); ctx.fill(); ctx.lineWidth = 2; ctx.stroke();
    } else if (kind === 'snake') {
      ctx.strokeStyle = out; ctx.lineWidth = 11; var hx = wiggle(ctx, 78, 12, 10, 0.11); ctx.stroke();
      ctx.strokeStyle = '#4ade80'; ctx.lineWidth = 7; wiggle(ctx, 78, 12, 10, 0.11); ctx.stroke();
      ctx.strokeStyle = '#facc15'; ctx.lineWidth = 2; ctx.setLineDash([3, 7]); wiggle(ctx, 78, 12, 10, 0.11); ctx.stroke(); ctx.setLineDash([]);
      ctx.save(); ctx.translate(hx, 84);
      var flick = Math.sin(Date.now() / 90) > 0.2;
      if (flick) { ctx.strokeStyle = '#ef4444'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(0, 8); ctx.lineTo(0, 16); ctx.lineTo(-3, 20); ctx.moveTo(0, 16); ctx.lineTo(3, 20); ctx.stroke(); }
      ctx.fillStyle = '#22c55e'; ctx.strokeStyle = out; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(0, 0, 8, 11, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(-4, 2, 3, 0, Math.PI * 2); ctx.arc(4, 2, 3, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(-4, 3, 1.4, 0, Math.PI * 2); ctx.arc(4, 3, 1.4, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    } else if (kind === 'chicken') {
      // a rubber chicken held by its feet
      ctx.strokeStyle = '#f97316'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(-3, -6); ctx.lineTo(-3, 14); ctx.moveTo(3, -6); ctx.lineTo(3, 14); ctx.stroke();
      ctx.fillStyle = '#fde047'; ctx.strokeStyle = out; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.ellipse(0, 32, 13, 21, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.lineWidth = 7; ctx.beginPath(); ctx.moveTo(0, 48); ctx.quadraticCurveTo(6, 62, 0, 72); ctx.stroke();
      ctx.strokeStyle = '#fde047'; ctx.lineWidth = 4; ctx.stroke();
      ctx.fillStyle = '#ef4444'; ctx.beginPath(); ctx.arc(-7, 78, 4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fde047'; ctx.strokeStyle = out; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(0, 78, 8, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#f97316'; ctx.beginPath(); ctx.moveTo(4, 82); ctx.lineTo(10, 90); ctx.lineTo(-2, 86); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#111'; ctx.font = 'bold 7px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('x', 3, 79);
    } else if (kind === 'fish') {
      // a big floppy fish held by the tail
      ctx.fillStyle = '#7dd3fc'; ctx.strokeStyle = out; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(0, 8); ctx.lineTo(-11, -6); ctx.lineTo(11, -6); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(0, 42, 14, 34, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#38bdf8'; ctx.beginPath(); ctx.moveTo(13, 40); ctx.lineTo(24, 32); ctx.lineTo(13, 52); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(5, 64, 5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(6, 65, 2.2, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = out; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(-3, 72, 4, 0.3, 2.6); ctx.stroke();
    } else if (kind === 'pan') {
      ctx.fillStyle = '#3f3f46'; ctx.fillRect(-3.5, -12, 7, 44);
      ctx.fillStyle = '#27272a'; ctx.strokeStyle = '#a1a1aa'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(0, 54, 22, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.25)'; ctx.beginPath(); ctx.ellipse(-7, 46, 6, 9, 0.5, 0, Math.PI * 2); ctx.fill();
    } else if (kind === 'baguette') {
      ctx.fillStyle = '#e2a65a'; ctx.strokeStyle = out; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.ellipse(0, 40, 8, 52, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = '#f7d9a3'; ctx.lineWidth = 2.5;
      for (var b = 0; b < 5; b++) { ctx.beginPath(); ctx.moveTo(-4, 8 + b * 15); ctx.lineTo(4, 16 + b * 15); ctx.stroke(); }
    } else if (kind === 'plunger') {
      ctx.fillStyle = wood; ctx.fillRect(-2.5, -16, 5, 86);
      ctx.fillStyle = '#dc2626'; ctx.strokeStyle = out; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(-15, 90); ctx.quadraticCurveTo(-14, 66, 0, 66); ctx.quadraticCurveTo(14, 66, 15, 90); ctx.closePath(); ctx.fill(); ctx.stroke();
    } else if (kind === 'broom') {
      ctx.fillStyle = wood; ctx.fillRect(-2.5, -20, 5, 84);
      ctx.fillStyle = '#eab308'; ctx.strokeStyle = out; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(-5, 62); ctx.lineTo(5, 62); ctx.lineTo(16, 100); ctx.lineTo(-16, 100); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = '#a16207'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(-6, 70); ctx.lineTo(-10, 98); ctx.moveTo(0, 70); ctx.lineTo(0, 98); ctx.moveTo(6, 70); ctx.lineTo(10, 98); ctx.stroke();
    }
  }

  /* cfg: {x, y, scale, facing, team, teamDark, skin, hair, hairStyle, headImg, weapon, metal, wood, shield, alpha}
     pose: {bob, lean, armL, armR, legL, legR, head, flip, sway, bowPull, weaponSwing, glow} */
  function drawDummy(ctx, cfg, pose) {
    pose = pose || {};
    var scale = cfg.scale || 1;
    var alpha = cfg.alpha == null ? 1 : cfg.alpha;
    var team = cfg.team || '#2F6BFF';
    var teamDark = cfg.teamDark || '#1e44b0';
    var legL = baked('legl', teamDark);
    var legR = baked('legr', teamDark);
    var armL = baked('arml', team);
    var armR = baked('armr', team);
    var body = baked('body', team);
    var shortC = baked('short', teamDark);

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(cfg.x, cfg.y);
    ctx.scale(scale * (cfg.facing || 1), scale);
    if (pose.flip) {
      ctx.translate(0, RIG.legLen * 0.1);
      ctx.rotate(pose.flip);
      ctx.translate(0, -RIG.legLen * 0.1);
    }
    ctx.translate(pose.sway || 0, pose.bob || 0);

    // Back limbs
    drawLimb(ctx, legL, -RIG.legPivotX, RIG.legPivotY, RIG.legW, RIG.legLen, pose.legL || 0);
    drawLimb(ctx, armL, -RIG.shoulderX, RIG.shoulderY, RIG.armW, RIG.armLen, pose.armL || 0);

    // The shield rides on the off hand, so it stays put while the spear arm works.
    if (cfg.shield) {
      var lh = handPos(pose, 'L', 0.62);
      ctx.save();
      ctx.translate(lh.x, lh.y);
      ctx.rotate(-(pose.armL || 0));
      drawShield(ctx, cfg.shield);
      ctx.restore();
    }

    // Torso
    ctx.save();
    ctx.translate(0, RIG.bodyY);
    ctx.rotate(pose.lean || 0);
    ctx.translate(0, -RIG.bodyY);
    drawPart(ctx, body, 0, RIG.bodyY, RIG.bodyW, RIG.bodyH);
    drawPart(ctx, shortC, 0, RIG.shortY, RIG.shortW, RIG.shortH);
    // Head group rides the torso lean
    ctx.save();
    ctx.translate(0, RIG.headY);
    ctx.rotate(pose.head || 0);
    drawHead(ctx, cfg);
    ctx.restore();
    ctx.restore();

    // Front limbs
    drawLimb(ctx, legR, RIG.legPivotX, RIG.legPivotY, RIG.legW, RIG.legLen, pose.legR || 0);

    // Swing arc: a brief white streak that traces the weapon arm so a hit reads
    // even when a whole battle is on screen.
    if (pose.trail > 0.02 && (cfg.weapon && !/^(bow|staff|spear)$/.test(cfg.weapon))) {
      ctx.save();
      ctx.translate(RIG.shoulderX, RIG.shoulderY);
      ctx.globalAlpha *= 0.45 * pose.trail;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 14;
      ctx.lineCap = 'round';
      ctx.beginPath();
      // the streak covers the stretch of arc the arm just came through
      var a = Math.PI / 2 - pose.armR;
      ctx.arc(0, 0, RIG.armLen * 1.15, a, a + 1.4);
      ctx.stroke();
      ctx.restore();
    }

    drawWeapon(ctx, cfg.weapon, pose, cfg);
    drawLimb(ctx, armR, RIG.shoulderX, RIG.shoulderY, RIG.armW, RIG.armLen, pose.armR || 0);

    ctx.restore();
  }

  function drawShield(ctx, color) {
    ctx.fillStyle = color;
    ctx.strokeStyle = 'rgba(0,0,0,0.28)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(0, 10, 15, 21, 0, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
  }

  // Head parts around the head centre (rig point (0, headY)).
  function drawHead(ctx, cfg) {
    if (cfg.headImg) {
      drawPart(ctx, baked(cfg.headImg), 0, 0, RIG.headSize * 1.78, RIG.headSize * 1.78);
    } else {
      drawPart(ctx, baked('head', cfg.skin || '#FFD9A8'), 0, 0, RIG.headSize, RIG.headSize);
      drawPart(ctx, baked('face'), 0, RIG.faceY - RIG.headY + 2, RIG.faceW, RIG.faceH);
      drawPart(ctx, baked(cfg.hairStyle ? 'hair1' : 'hair0', cfg.hair || '#3b2a14'), 0, RIG.hairY - RIG.headY + 2, RIG.hairSize, RIG.hairSize);
    }
    if (cfg.helm) {
      ctx.fillStyle = cfg.helm;
      ctx.beginPath();
      ctx.ellipse(0, -RIG.headSize * 0.26, RIG.headSize * 0.44, RIG.headSize * 0.3, 0, Math.PI, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(-2, -RIG.headSize * 0.3, 4, RIG.headSize * 0.2);
    }
  }

  // Draws a Ragdoll (js/ragdoll.js) with the same parts. Every piece is placed from
  // two simulated points; camX shifts world x to the screen. `pose` (optional) is
  // the clip pose of a living dummy: bow pull, staff glow and the swing streak.
  function drawRagdoll(ctx, rag, cfg, camX, pose) {
    var P = rag.p, s = rag.scale, f = rag.facing;
    var team = cfg.team || '#2F6BFF';
    var teamDark = cfg.teamDark || '#1e44b0';

    function frame(x, y, ang) {
      ctx.translate(x - camX, y);
      ctx.rotate(ang);
      ctx.scale(s * f, s);
    }
    function along(from, to, k) {
      return { x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k };
    }
    function limb(img, from, to, w, h) {
      ctx.save();
      frame(from.x, from.y, Math.atan2(-(to.x - from.x), to.y - from.y));
      drawLimb(ctx, img, 0, 0, w, h, 0);
      ctx.restore();
    }

    var J = rag.joints();
    ctx.save();
    ctx.globalAlpha = cfg.alpha == null ? 1 : cfg.alpha;

    limb(baked('legl', teamDark), J.legL, P[5], RIG.legW, RIG.legLen);
    limb(baked('arml', team), J.shL, P[3], RIG.armW, RIG.armLen);
    if (cfg.shield) {
      var sh = along(J.shL, P[3], 0.62);
      ctx.save();
      frame(sh.x, sh.y, Math.atan2(-(P[3].x - J.shL.x), P[3].y - J.shL.y));
      drawShield(ctx, cfg.shield);
      ctx.restore();
    }

    ctx.save();
    frame(P[0].x, P[0].y, J.torso);
    drawPart(ctx, baked('body', team), 0, RIG.bodyY, RIG.bodyW, RIG.bodyH);
    drawPart(ctx, baked('short', teamDark), 0, RIG.shortY, RIG.shortW, RIG.shortH);
    ctx.restore();

    ctx.save();
    frame(P[2].x, P[2].y, Math.atan2(P[2].x - P[1].x, -(P[2].y - P[1].y)));
    drawHead(ctx, cfg);
    ctx.restore();

    limb(baked('legr', teamDark), J.legR, P[6], RIG.legW, RIG.legLen);
    if (pose && pose.trail > 0.02 && (cfg.weapon && !/^(bow|staff|spear)$/.test(cfg.weapon))) {
      var armA = Math.atan2((P[4].x - J.shR.x) * f, P[4].y - J.shR.y);
      ctx.save();
      ctx.translate(J.shR.x - camX, J.shR.y);
      ctx.scale(s * f, s);
      ctx.globalAlpha *= 0.45 * pose.trail;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 14;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, 0, RIG.armLen * 1.15, Math.PI / 2 - armA, Math.PI / 2 - armA + 1.4);
      ctx.stroke();
      ctx.restore();
    }
    if (cfg.weapon) {
      var gp = along(J.shR, P[4], 0.92);
      var ga = Math.atan2(-(P[4].x - J.shR.x), P[4].y - J.shR.y);
      ctx.save();
      frame(gp.x, gp.y, ga);
      if (pose && pose.weaponSwing) ctx.rotate(-pose.weaponSwing);
      // a living dummy keeps its bow and staff upright, like drawDummy does
      drawWeaponShape(ctx, cfg.weapon, cfg, pose || {}, pose ? -ga * f : 0);
      ctx.restore();
    }
    limb(baked('armr', team), J.shR, P[4], RIG.armW, RIG.armLen);
    ctx.restore();
  }

  global.drawRagdoll = drawRagdoll;
  global.RIG = RIG;
  global.ART = ART;
  global.loadArt = loadArt;
  global.tint = tint;
  global.drawDummy = drawDummy;
  global.drawWeaponShape = drawWeaponShape;
})(window);
