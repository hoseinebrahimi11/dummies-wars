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

  function drawPart(ctx, img, x, y, w, h, rot, alpha) {
    if (!img) return;
    ctx.save();
    ctx.translate(x, y);
    if (rot) ctx.rotate(rot);
    if (alpha != null) ctx.globalAlpha *= alpha;
    ctx.shadowColor = 'rgba(16,20,32,0.30)';
    ctx.shadowBlur = 6;
    ctx.shadowOffsetY = 2;
    ctx.drawImage(img, -w / 2, -h / 2, w, h);
    ctx.restore();
  }

  // Limbs hang from their pivot: rotate about the top of the sprite.
  function drawLimb(ctx, img, x, y, w, h, rot) {
    if (!img) return;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.shadowColor = 'rgba(16,20,32,0.30)';
    ctx.shadowBlur = 6;
    ctx.shadowOffsetY = 2;
    ctx.drawImage(img, -w / 2, 0, w, h);
    ctx.restore();
  }

  function handPos(pose, side) {
    var rot = side === 'L' ? pose.armL : pose.armR;
    var sx = side === 'L' ? -RIG.shoulderX : RIG.shoulderX;
    var len = RIG.armLen * 0.92;
    return {
      x: sx + Math.sin(rot) * len,
      y: RIG.shoulderY + Math.cos(rot) * len
    };
  }

  function drawWeapon(ctx, kind, pose, cfg, alpha) {
    if (!kind) return;
    var hand = handPos(pose, 'R');
    var swing = pose.weaponSwing || 0;
    var metal = cfg.metal || '#e5e9ef';
    var wood = cfg.wood || '#8b5a2b';
    ctx.save();
    ctx.globalAlpha *= (alpha == null ? 1 : alpha);
    ctx.translate(hand.x, hand.y);
    ctx.rotate(pose.armR + swing);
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
      ctx.rotate(-pose.armR);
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
      ctx.rotate(-pose.armR * 0.8);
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
    }
    ctx.restore();
  }

  /* cfg: {x, y, scale, facing, team, teamDark, skin, hair, hairStyle, headImg, weapon, metal, wood, shield, alpha}
     pose: {bob, lean, armL, armR, legL, legR, head, flip, sway, bowPull, weaponSwing, glow} */
  function drawDummy(ctx, cfg, pose) {
    pose = pose || {};
    var scale = cfg.scale || 1;
    var alpha = cfg.alpha == null ? 1 : cfg.alpha;
    var team = cfg.team || '#2F6BFF';
    var teamDark = cfg.teamDark || '#1e44b0';
    var skin = cfg.skin || '#FFD9A8';
    var hair = cfg.hair || '#3b2a14';

    var legL = tint('legl', teamDark);
    var legR = tint('legr', teamDark);
    var armL = tint('arml', team);
    var armR = tint('armr', team);
    var body = tint('body', team);
    var headC = tint('head', skin);
    var shortC = tint('short', teamDark);
    var hairC = tint(cfg.hairStyle ? 'hair1' : 'hair0', hair);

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
      var larm = pose.armL || 0;
      var lh = {
        x: -RIG.shoulderX + Math.sin(larm) * RIG.armLen * 0.62,
        y: RIG.shoulderY + Math.cos(larm) * RIG.armLen * 0.62
      };
      ctx.save();
      ctx.translate(lh.x, lh.y);
      ctx.rotate(pose.armL || 0);
      ctx.fillStyle = cfg.shield;
      ctx.strokeStyle = 'rgba(0,0,0,0.28)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(0, 10, 15, 21, 0, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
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
    if (cfg.headImg) {
      drawPart(ctx, cfg.headImg, 0, 0, RIG.headSize * 1.78, RIG.headSize * 1.78);
    } else {
      drawPart(ctx, headC, 0, 0, RIG.headSize, RIG.headSize);
      drawPart(ctx, ART.face, 0, RIG.faceY - RIG.headY + 2, RIG.faceW, RIG.faceH);
      drawPart(ctx, hairC, 0, RIG.hairY - RIG.headY + 2, RIG.hairSize, RIG.hairSize);
    }
    if (cfg.helm) {
      ctx.fillStyle = cfg.helm;
      ctx.beginPath();
      ctx.ellipse(0, -RIG.headSize * 0.26, RIG.headSize * 0.44, RIG.headSize * 0.3, 0, Math.PI, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(-2, -RIG.headSize * 0.3, 4, RIG.headSize * 0.2);
    }
    ctx.restore();
    ctx.restore();

    // Front limbs
    drawLimb(ctx, legR, RIG.legPivotX, RIG.legPivotY, RIG.legW, RIG.legLen, pose.legR || 0);

    // Swing arc: a brief white streak that traces the weapon arm so a hit reads
    // even when a whole battle is on screen.
    if (pose.trail > 0.02 && (cfg.weapon === 'sword' || cfg.weapon === 'club' || cfg.weapon === 'pick')) {
      ctx.save();
      ctx.translate(RIG.shoulderX, RIG.shoulderY);
      ctx.globalAlpha *= 0.45 * pose.trail;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 14;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, 0, RIG.armLen * 1.15, pose.armR - 1.4, pose.armR);
      ctx.stroke();
      ctx.restore();
    }

    drawWeapon(ctx, cfg.weapon, pose, cfg, alpha);
    drawLimb(ctx, armR, RIG.shoulderX, RIG.shoulderY, RIG.armW, RIG.armLen, pose.armR || 0);

    ctx.restore();
  }

  global.RIG = RIG;
  global.ART = ART;
  global.loadArt = loadArt;
  global.tint = tint;
  global.drawDummy = drawDummy;
})(window);
