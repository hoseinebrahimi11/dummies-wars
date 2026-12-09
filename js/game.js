/* Battle logic: economy, army, combat, AI, camera and rendering. */
(function () {
  'use strict';

  var VW = 1600, VH = 900, GROUND = 650;
  var WORLD_W = 3800;
  var PLAYER_X = 300, ENEMY_X = WORLD_W - 270;
  // Mines sit in front of each statue, as in Stick War: two gold piles and a
  // diamond crystal further out (offsets from the statue, mirrored for the enemy).
  var MINES = [{ off: 190, gem: false }, { off: 320, gem: false }, { off: 470, gem: true }];
  var TOWER_X = PLAYER_X - 150, TOWER_H = 150, TOWER_REACH = 900;
  var POP_CAP = 20;
  // Four depth lanes, back to front: dummies walk on their own line and step
  // sideways round a blocked friend instead of piling up behind it.
  var LANES = [GROUND - 150, GROUND - 100, GROUND - 50, GROUND];
  var FIELD_TOP = GROUND - 180, FIELD_MID = (LANES[0] + LANES[3]) / 2;
  var MELEE_SPECIAL = 0.5;
  var MELEE_DY = 58;   // a sword reaches one lane up or down (lanes are 50px apart)
  function clampLane(y) { return clamp(y, LANES[0], LANES[3]); }
  var SPEED = 2.5;           // units cross the field at a playable pace
  var DEPOSIT = 18;          // gold per miner trip
  var TRAIN = { miner: 1.7, sword: 1.9, archer: 2.2, spear: 2.6, mage: 3.4, giant: 4.5 };
  var STRIDE = 104;          // world px covered by one full walk cycle at scale 1
  var ICON = { miner: '⛏️', sword: '⚔️', archer: '🏹', spear: '🛡️', mage: '🔮', giant: '🪵' };

  var MANA_MAX = 100;
  var MANA_REGEN = 3.4;
  var SPELLS = {
    volley: { name: 'Arrow Volley', cost: 45, cd: 13, icon: '🏹', r: 130, tip: 'Rain arrows on a spot' },
    freeze: { name: 'Cold Snap', cost: 35, cd: 16, icon: '❄️', r: 170, tip: 'Freeze enemies in an area' },
    mend: { name: 'Mend', cost: 40, cd: 18, icon: '✚', r: 190, tip: 'Heal your army, repair your statue' },
    blast: { name: 'Dummy Blast', cost: 50, cd: 20, icon: '💥', r: 150, tip: 'Blow enemies sky-high' }
  };
  var STANCES = [
    { key: 'attack', name: 'ATTACK', icon: '⚔️', tip: 'March on the enemy statue (Z)' },
    { key: 'defend', name: 'DEFEND', icon: '🛡️', tip: 'Hold the middle and intercept (X)' },
    { key: 'retreat', name: 'RETREAT', icon: '🏰', tip: 'Everyone hides in the statue; every 3 inside send an archer to the tower (C)' },
    { key: 'stop', name: 'STOP', icon: '✋', tip: 'Halt the army where it stands (B)' }
  ];
  var UPGRADES = [
    { key: 'mine', name: 'Sharp Picks', tip: '+4 gold per mining trip', cost: [200, 350, 550] },
    { key: 'blades', name: 'Honed Blades', tip: '+12% damage from every dummy', cost: [200, 350, 550] },
    { key: 'armor', name: 'Dummy Armor', tip: '-8% damage taken', cost: [200, 350, 550] }
  ];
  // where a defensive stance parks the army
  var LINE_DEFEND = PLAYER_X + 700;   // default spot of the draggable rally flag
  var LINE_E_DEFEND = ENEMY_X - 700;
  var BODY_W = 52;   // a dummy's width at scale 1 (that big head)
  var RANGED_BACK = 130;               // archers and mages stand this far behind the line
  var CRIT = 0.15;
  var COMIC = ['BONK!', 'POW!', 'WHAM!', 'BOING!', 'SMACK!', 'KAPOW!'];
  var QUIPS = ['Ow!', 'Nooo!', 'Mama!', 'Ouch!', 'Why me?!', 'Bye!', 'Ack!'];
  // a dummy under direct control hits harder and swings faster, like Stick War
  var CTRL_DMG = 1.6, CTRL_ATK = 0.7, CTRL_SPEED = 1.25;

  var LEVELS = [
    { name: 'Dummyland', head: 'h_Dummyland', sky: ['#7fc9ff', '#e8f8ff'], hill: '#8ec46a', hill2: '#63a94d', ground: '#63b84a', ground2: '#3f8a2e', rate: 8.0, mult: 0.80, statue: 2400, pool: ['sword', 'sword', 'archer'] },
    { name: 'North Pole', head: 'h_North_Pole', sky: ['#a9d8ff', '#f4fbff'], hill: '#dbeafe', hill2: '#b6d5ef', ground: '#eaf5ff', ground2: '#c6dced', rate: 9.0, mult: 0.85, statue: 2600, pool: ['sword', 'archer', 'spear'] },
    { name: 'Candy Kingdom', head: 'h_Candy_Kingdom', sky: ['#ffc8e4', '#fff2fa'], hill: '#f8b8d6', hill2: '#e78bb4', ground: '#ffd9ec', ground2: '#f0aacb', rate: 10.0, mult: 0.90, statue: 2800, pool: ['sword', 'archer', 'spear', 'mage'] },
    { name: 'Dino Island', head: 'h_Dino_Island', sky: ['#9fe0cf', '#f0fff9'], hill: '#6fc28a', hill2: '#4c9c66', ground: '#5fae74', ground2: '#3d7d51', rate: 11.0, mult: 0.95, statue: 3000, pool: ['sword', 'archer', 'spear', 'giant'] },
    { name: 'Robotopia', head: 'h_Robotopia', sky: ['#8fa9c9', '#e6eef7'], hill: '#9fb0c4', hill2: '#7b8da3', ground: '#8a99ab', ground2: '#64717f', rate: 12.0, mult: 1.00, statue: 3200, pool: ['sword', 'spear', 'mage', 'giant'] },
    { name: 'Pirate Republic', head: 'h_Pirate_Republic', sky: ['#9ed3e8', '#f2fbff'], hill: '#e6c893', hill2: '#c9a86a', ground: '#e0c187', ground2: '#b99a5f', rate: 13.0, mult: 1.10, statue: 3400, pool: ['sword', 'archer', 'spear', 'mage'] },
    { name: 'Brazil', head: 'h_Brazil', sky: ['#7bd3a4', '#eafff2'], hill: '#5cb877', hill2: '#3f9257', ground: '#54ad6c', ground2: '#377d47', rate: 14.0, mult: 1.15, statue: 3600, pool: ['sword', 'archer', 'spear', 'mage', 'giant'] },
    { name: 'Iran', head: 'h_Iran', sky: ['#f3d9a4', '#fff8ea'], hill: '#d9b87f', hill2: '#b9945c', ground: '#d6b177', ground2: '#a88652', rate: 15.0, mult: 1.20, statue: 3800, pool: ['sword', 'archer', 'spear', 'mage', 'giant'] },
    { name: 'Mars United', head: 'h_Mars_United', sky: ['#c97b5a', '#2a1a2e'], hill: '#a85a44', hill2: '#834230', ground: '#8e4b39', ground2: '#5f2f24', rate: 17.0, mult: 1.30, statue: 4200, pool: ['sword', 'archer', 'spear', 'mage', 'giant'] }
  ];

  var S = {
    state: 'menu', level: 0, cleared: {},
    t: 0, cam: 0, camManual: 0,
    gold: 0, enemyGold: 0,
    units: [], shots: [], fx: [], queue: [], enemyQueue: [],
    pStatue: null, eStatue: null,
    player: TEAMS.player, enemy: TEAMS.enemy,
    mult: 1, rate: 6, pool: [], enemyHead: null,
    drag: null, hintT: 0,
    stance: 'attack', pointer: null, arming: null,
    mana: 40,
    spells: { volley: { cd: 0 }, freeze: { cd: 0 }, mend: { cd: 0 }, blast: { cd: 0 } },
    upg: { mine: 0, blades: 0, armor: 0 },
    auto: {},
    ctrl: null, pad: {}, eStance: 'defend', eWave: 4,
    diamonds: 0, inside: [], tower: [], rallyX: 1000, hitStop: 0
  };

  var canvas, ctx, dpr = 1, view = { scale: 1, ox: 0, oy: 0 };
  var el = {};

  /* ---------------------------------------------------------------- utils */
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function approach(v, target, dt) { return v + (target - v) * Math.min(1, dt * 10); }
  function sfx(name) { if (window.SFX) SFX.play(name); }

  // Walk outward from the gate until there is a clear patch of ground, so a new
  // dummy never materialises inside its neighbour (and never gets shoved backwards).
  function freeSpawnX(side, baseX, dir, laneY) {
    for (var i = 0; i < 16; i++) {
      var cand = baseX + dir * i * 26;
      var clear = true;
      for (var j = 0; j < S.units.length; j++) {
        var o = S.units[j];
        if (o.dead || o.side !== side) continue;
        if (laneY != null && Math.abs(o.y - laneY) > 30) continue;
        if (Math.abs(o.x - cand) < 54) { clear = false; break; }
      }
      if (clear) return cand;
    }
    return baseX;
  }

  function makeUnit(side, key, silent) {
    var def = UNITS[key];
    var m = side === 'enemy' ? S.mult : 1;
    var hp = Math.round(def.hp * m);
    var lane = key === 'miner' ? LANES[0] : quietLane(side);
    var x = side === 'player'
      ? freeSpawnX('player', PLAYER_X + 56, 1, lane)
      : freeSpawnX('enemy', ENEMY_X - 56, -1, lane);
    var u = {
      side: side, key: key, def: def,
      x: x, y: lane, laneY: lane, engaged: false, calmT: 0, special: null,
      hp: hp, maxHp: hp, dmg: def.dmg * m,
      speed: def.speed * SPEED, scale: def.scale,
      facing: side === 'player' ? 1 : -1,
      state: key === 'miner' ? 'toMine' : 'march',
      clip: 'walk', clipT: rnd(0, 0.6), hitDone: false,
      atkCd: rnd(0.2, 0.7), animT: rnd(0, 1), walkPhase: Math.random(), stun: 0,
      mineT: 0, carry: 0, dead: false, deathT: 0,
      flash: 0, dustT: 0, order: Math.random(),
      slow: 0
    };
    if (key === 'miner') {
      // every third digger works the diamond crystal, the rest share the gold piles
      var n = S.units.concat(S.inside).filter(function (o) { return o.side === side && o.key === 'miner' && !o.dead; }).length;
      u.mine = n % 3 === 2 ? 2 : n % 3 === 0 ? 0 : 1;
    }
    S.units.push(u);
    if (!silent) puff(x, lane, 8, side === 'player' ? '#cfe6ff' : '#ffd3cf');
    if (!silent && side === 'player') sfx('spawn');
    return u;
  }

  // The fighting lane with the fewest dummies of this side, so the army fans out.
  function quietLane(side) {
    var best = LANES[3], bn = 1e9;
    for (var i = LANES.length - 1; i >= 0; i--) {
      var n = 0;
      S.units.forEach(function (o) { if (!o.dead && o.side === side && o.key !== 'miner' && Math.abs(o.laneY - LANES[i]) < 10) n++; });
      if (n < bn) { bn = n; best = LANES[i]; }
    }
    return best;
  }

  function isSwing(clip) {
    return clip === 'attack' || clip === 'attack2' || clip === 'shoot' || clip === 'jumpAtk' ||
      clip === 'dashAtk' || clip === 'spinAtk' || clip === 'upperAtk';
  }
  function isSpecial(clip) { return clip === 'jumpAtk' || clip === 'dashAtk' || clip === 'spinAtk' || clip === 'upperAtk'; }

  function alive(u) { return !u.dead; }

  function puff(x, y, n, color) {
    for (var i = 0; i < n; i++) {
      S.fx.push({
        kind: 'dust', x: x + rnd(-10, 10), y: y - rnd(0, 8),
        vx: rnd(-40, 40), vy: rnd(-60, -10), life: rnd(0.28, 0.6), t: 0,
        color: color || '#e8e0cf', r: rnd(4, 10)
      });
    }
  }

  function spark(x, y, color) {
    for (var i = 0; i < 7; i++) {
      S.fx.push({
        kind: 'spark', x: x, y: y, vx: rnd(-180, 180), vy: rnd(-220, -40),
        life: rnd(0.18, 0.4), t: 0, color: color || '#ffd23f', r: rnd(2, 4)
      });
    }
  }

  function floatText(x, y, text, color) {
    S.fx.push({ kind: 'text', x: x, y: y, vy: -46, life: 0.85, t: 0, text: text, color: color || '#ffe9b0' });
  }

  /* -------------------------------------------------------------- economy */
  function spend(n) {
    if (S.gold < n) return false;
    S.gold -= n;
    return true;
  }

  function popCount() {
    return S.units.filter(function (u) { return u.side === 'player' && !u.dead; }).length + S.queue.length + S.inside.length;
  }

  function canQueue(key) {
    if (S.state !== 'play') return false;
    var pop = popCount();
    if (pop >= POP_CAP) return false;
    if (key === 'miner') {
      var miners = S.units.concat(S.inside).filter(function (u) { return u.side === 'player' && u.key === 'miner' && !u.dead; }).length;
      if (miners + countQueued('miner') >= UNITS.miner.limit) return false;
    }
    return true;
  }

  function queueUnit(key, silent) {
    var def = UNITS[key];
    if (S.state !== 'play') return;
    if (!canQueue(key)) {
      if (!silent) {
        var pop = popCount();
        showHint(pop >= POP_CAP ? 'Population full — ' + POP_CAP + ' dummies max' : 'Digger limit reached');
      }
      return;
    }
    if ((def.gem || 0) > S.diamonds) { if (!silent) showHint(def.name + ' needs ' + def.gem + ' 💎 — dig the crystal!'); return; }
    if (!spend(def.cost)) { if (!silent) showHint('Not enough gold for ' + def.name); return; }
    S.diamonds -= def.gem || 0;
    S.queue.push({ key: key, t: 0, dur: TRAIN[key] });
    qsign = '!';
    syncQueueStrip();
  }

  // Right-click a unit button: keep training it while there is gold and room.
  function autoTrain() {
    for (var i = 0; i < UNIT_ORDER.length; i++) {
      var k = UNIT_ORDER[i];
      if (!S.auto[k]) continue;
      if (S.queue.length >= 3) return;
      if (S.gold < UNITS[k].cost || (UNITS[k].gem || 0) > S.diamonds || !canQueue(k)) continue;
      queueUnit(k, true);
    }
  }

  function countQueued(key) {
    return S.queue.filter(function (q) { return q.key === key; }).length;
  }

  /* ---------------------------------------------------------------- units */
  function clipDur(name) { return (CLIPS[name] || CLIPS.idle).dur; }

  // Upgrades are battle-only modifiers, applied when damage is dealt or taken.
  function dmgOf(u) { return u.dmg * (1 + (u.side === 'player' ? 0.12 * S.upg.blades : 0)) * (u === S.ctrl ? CTRL_DMG : 1); }
  function armorOf(u) { return Math.min(0.6, (u.def.armor || 0) + (u.side === 'player' ? 0.08 * S.upg.armor : 0)); }
  function spd(u) { return u.speed * (u.slow > 0 ? 0.45 : 1); }

  function setClip(u, name) { u.clip = name; u.clipT = 0; u.hitDone = false; }

  function nearestFoe(u) {
    var best = null, bd = 1e9;
    for (var i = 0; i < S.units.length; i++) {
      var o = S.units[i];
      if (o.dead || o.side === u.side) continue;
      // other lanes count a little further away, so dummies prefer the foe in front of them
      var d = Math.abs(o.x - u.x) + Math.abs(o.y - u.y) * 0.8;
      if (d < bd) { bd = d; best = o; }
    }
    return best;
  }

  function foeStatue(u) { return u.side === 'player' ? S.eStatue : S.pStatue; }

  function tryAttack(u, target, dist, special) {
    var def = u.def;
    if (u.atkCd > 0) return;
    if (u.stun > 0) return;
    setClip(u, special || (def.ranged ? 'shoot' : (Math.random() < 0.35 ? 'attack2' : 'attack')));
    u.atkCd = def.atk * (u.slow > 0 ? 2 : 1) + (special ? 0.4 : 0);
    u.target = target;
    u.facing = target ? (target.x > u.x ? 1 : -1) : u.facing;
    if (special) {
      u.special = { fromX: u.x, fromY: u.y, toX: target.x - u.facing * (BODY_W * 0.5 * (u.scale + target.scale)), toY: target.y };
      sfx('whoosh');
    }
  }

  function pickSpecial(u) {
    if (u.key === 'giant') return Math.random() < 0.7 ? 'jumpAtk' : 'spinAtk';
    if (u.key === 'spear') return Math.random() < 0.6 ? 'dashAtk' : (Math.random() < 0.5 ? 'jumpAtk' : 'upperAtk');
    var all = ['jumpAtk', 'dashAtk', 'spinAtk', 'upperAtk'];
    return all[Math.floor(Math.random() * all.length)];
  }

  // The closing move of a special: slide toward the foe until the blow lands.
  function specialLunge(u) {
    var sp = u.special;
    if (!sp) return;
    var clip = CLIPS[u.clip];
    var k = clamp(u.clipT / (clip.dur * clip.hitAt), 0, 1);
    if (u.clip === 'jumpAtk') k = k < 0.3 ? 0 : (k - 0.3) / 0.7;
    if (u.clip === 'spinAtk') k *= 0.5;
    var e = 1 - Math.pow(1 - k, 2);
    if (u.target && !u.target.dead && u.target.def) { sp.toX = u.target.x - u.facing * (BODY_W * 0.5 * (u.scale + u.target.scale)); sp.toY = u.target.y; }
    var nx = sp.fromX + (sp.toX - sp.fromX) * e;
    // never lunge backwards (the foe may have stepped in already)
    if ((nx - u.x) * u.facing > 0) u.x = nx;
    u.y = clampLane(sp.fromY + (sp.toY - sp.fromY) * e);
    if (k >= 1) u.special = null;
  }

  function applyHit(u) {
    var def = u.def;
    // a controlled swing lands on whatever is in front of it when the blow falls
    if (u === S.ctrl && !def.ranged) u.target = ctrlTarget(u);
    var target = u.target;
    if (!target) return;
    if (target.dead || target.hp <= 0) { u.target = null; return; }
    var dist = Math.abs(target.x - u.x);
    // Statues are wide, so their attack range is measured from the statue's rim.
    var reach = target.def ? def.range * 1.35 + 26 : 340;
    var special = isSpecial(u.clip) ? u.clip : null;
    if (special) reach += 60;

    if (def.ranged) {
      launchShot(u, target);
      return;
    }
    if (dist > reach) return;
    // a melee blow reaches the foe's lane and the lanes just above and below it
    if (target.def && Math.abs(target.y - u.y) > MELEE_DY + 6) return;

    // Statues are plain hp boxes: no rig, no hit reaction.
    if (!target.def) {
      target.hp -= dmgOf(u);
      spark(target.x, GROUND - 100, '#fff0b8');
      shake(3);
      if (target.hp <= 0) endBattle(target === S.eStatue);
      return;
    }

    var dmg = dmgOf(u);
    var dir = target.x >= u.x ? 1 : -1;
    if (special) { specialHit(u, target, special, dmg, dir); return; }
    var kick = meleeKick(u, dir);
    if (Math.random() < CRIT && !(target.guardT > 0 || target.blocking)) {
      // a crit sends the poor dummy flying, cartoon style
      dmg *= 1.5;
      kick = { vx: kick.vx * 2.1, vy: -760 - Math.random() * 300, spin: dir * rnd(5, 10), down: 2 };
      comicHit(target.x, target.y - 110 * target.scale);
    }
    hitUnit(target, dmg, u, kick);
    if (def.aoe) {
      S.units.forEach(function (o) {
        if (o === target || o.dead || o.side === u.side) return;
        var d2 = o.x >= u.x ? 1 : -1;
        if (Math.abs(o.x - target.x) <= def.aoe && Math.abs(o.y - target.y) < 60) hitUnit(o, dmg * 0.6, u, { vx: 480 * d2, vy: -520, spin: 4 * d2, down: 1 });
      });
      puff(target.x, target.y, 6, u.side === 'player' ? '#cfe6ff' : '#ffd3cf');
      shake(6);
    }
  }

  // The four first-strike specials: each hits harder than a plain swing and
  // throws foes around in its own way.
  function specialHit(u, target, special, dmg, dir) {
    var col = u.side === 'player' ? '#cfe6ff' : '#ffd3cf';
    if (special === 'jumpAtk') {
      // slam: the target is floored and anyone close is bounced away
      hitUnit(target, dmg * 1.8, u, { vx: 380 * dir, vy: -620, spin: 4 * dir, down: 1 });
      S.units.forEach(function (o) {
        if (o === target || o.dead || o.side === u.side) return;
        if (Math.abs(o.x - u.x) < 90 && Math.abs(o.y - u.y) < 55) {
          var d2 = o.x >= u.x ? 1 : -1;
          hitUnit(o, dmg * 0.6, u, { vx: 300 * d2, vy: -420, spin: 2 * d2, down: 1 });
        }
      });
      puff(u.x + dir * 20, u.y, 16, '#d8d0be');
      S.fx.push({ kind: 'boom', x: u.x + dir * 20, y: u.y - 10, life: 0.4, t: 0, r: 80 });
      floatText(u.x, u.y - 150 * u.scale, 'SLAM!', '#ffd23f');
      shake(9);
    } else if (special === 'dashAtk') {
      hitUnit(target, dmg * 1.6, u, { vx: 820 * dir, vy: -360, spin: 3 * dir, down: 1 });
      puff(u.x, u.y, 8, col);
      floatText(u.x, u.y - 150 * u.scale, 'DASH!', '#8ff3ff');
      shake(6);
    } else if (special === 'spinAtk') {
      // hits everyone round the spinner, on both sides
      S.units.forEach(function (o) {
        if (o.dead || o.side === u.side) return;
        if (Math.abs(o.x - u.x) < 80 + 30 * u.scale && Math.abs(o.y - u.y) < 50) {
          var d2 = o.x >= u.x ? 1 : -1;
          hitUnit(o, dmg * (o === target ? 1.5 : 1.1), u, { vx: 520 * d2, vy: -460, spin: 5 * d2, down: 1 });
        }
      });
      floatText(u.x, u.y - 150 * u.scale, 'SPIN!', '#ff9cf0');
      shake(6);
    } else {
      hitUnit(target, dmg * 1.6, u, { vx: 160 * dir, vy: -900, spin: 7 * dir, down: 2 });
      comicHit(target.x, target.y - 120 * target.scale);
      floatText(u.x, u.y - 150 * u.scale, 'UPPERCUT!', '#ff8f6b');
      shake(7);
    }
    sfx('hit');
  }

  // How hard each melee weapon shoves. Giant clubs knock dummies off their feet.
  function meleeKick(u, dir) {
    if (u.key === 'giant') return { vx: 700 * dir, vy: -680, spin: 6 * dir, down: 1 };
    if (u.key === 'spear') return Math.random() < 0.25 ? { vx: 460 * dir, vy: -420, spin: 3 * dir, down: 1 } : { vx: 400 * dir, vy: -300 };
    return { vx: 320 * dir, vy: -300 };
  }

  // The rig pose a unit is showing right now (shared by drawing and ragdoll spawn).
  function poseOf(u) {
    var pose = u.clip === 'walk' ? clipPose('walk', (u.walkPhase % 1) * CLIPS.walk.dur) : clipPose(u.clip, u.clipT);
    if (u.hopT > 0 && (u.clip === 'idle' || u.clip === 'walk')) {
      // a cheeky victory hop with both arms up after a kill
      var k = Math.sin((1 - u.hopT / 0.5) * Math.PI);
      pose.bob = (pose.bob || 0) - k * 26;
      pose.armL = -2.7 * k + (pose.armL || 0) * (1 - k);
      pose.armR = -2.7 * k + (pose.armR || 0) * (1 - k);
      pose.legL = 0.35 * k; pose.legR = -0.35 * k;
    }
    return pose;
  }

  // Every living dummy owns one body (u.body) for its whole life: an active ragdoll
  // while standing, a limp one (u.rag) once knocked down or dead.
  function makeRag(u) {
    if (u.body) return u.body;
    var rag = Ragdoll.fromPose(u.x, u.y, u.scale, u.facing, poseOf(u));
    rag.groundY = u.y + 6;
    rag.minX = 10;
    rag.maxX = WORLD_W - 10;
    return rag;
  }

  // Knock a living dummy flat. It lies there until updateRagdolls stands it up.
  function knock(u, kick) {
    if (!u.rag) u.rag = makeRag(u);
    u.rag.pull = null;
    u.rag.drv = null;
    u.rag.push(kick.vx, kick.vy, kick.spin || 0);
    u.downT = 0;
    u.kbv = 0;
    u.hitDone = true;
    u.special = null;
    sfx('boing');
    if (Math.random() < 0.4) sfx('squeak');
    if (Math.abs(kick.vx) > 500) sfx('whoosh');
  }

  function hitUnit(t, raw, from, kick) {
    if (t.dead) return;
    var dir0 = from && from.x != null ? (from.x >= t.x ? 1 : -1) : 0;
    var swing0 = isSwing(t.clip);
    // AI swordsmen and shield dummies throw a guard up now and then
    if (!t.blocking && t !== S.ctrl && !t.rag && !swing0 && dir0 === t.facing && t.stun <= 0 && from && from.def &&
        (t.key === 'sword' || t.key === 'spear') && (t.clip === 'guard' || Math.random() < (t.key === 'spear' ? 0.4 : 0.22))) {
      if (t.clip !== 'guard') setClip(t, 'guard');
      t.guardT = 0.45;
      floatText(t.x, t.y - 130 * t.scale, 'BLOCK!', '#e0f2ff');
    }
    if ((t.blocking || t.guardT > 0) && dir0 === t.facing) {
      // shield up and facing the blow: most of it glances off, nobody falls over
      raw *= t.key === 'spear' ? 0.12 : 0.45;
      kick = kick ? { vx: kick.vx * 0.25, vy: 0 } : null;
      spark(t.x + t.facing * 20 * t.scale, t.y - 70 * t.scale, '#ffffff');
      sfx('block');
      if (t.body) t.body.jolt(-t.facing * 160, -20);
      t.hp -= raw * (1 - armorOf(t));
      if (t.hp > 0) { if (kick) t.kbv = (t.kbv || 0) + kick.vx * 0.35 / t.scale; return; }
      killUnit(t, { vx: -t.facing * 220, vy: -260 });
      return;
    }
    t.hp -= raw * (1 - armorOf(t));
    t.flash = 0.16;
    sfx('hit');
    var dir = from && from.x != null ? (t.x >= from.x ? 1 : -1) : -t.facing;
    if (t.hp <= 0) {
      spark(t.x, t.y - 70 * t.scale, from && from.side === 'player' ? '#ffe9b0' : '#ff9c8f');
      killUnit(t, kick || { vx: 220 * dir, vy: -260 });
      if (from && from.def && !from.dead && !from.rag && Math.random() < 0.5) from.hopT = 0.5;
      return;
    }
    if (kick) {
      if (kick.down && (t.key !== 'giant' || kick.down === 2)) knock(t, kick);
      else if (t.rag) t.rag.push(kick.vx * 0.5, kick.vy * 0.5, 0);
      else t.kbv = (t.kbv || 0) + kick.vx * 0.35 / t.scale;
    }
    // every hit rocks the standing body: the head snaps back, the arms fly
    if (!t.rag && t.body) t.body.jolt(kick ? kick.vx * 1.5 : 300 * dir, kick ? Math.min(0, kick.vy) * 0.4 : -80);
    if (t.rag) {
      spark(t.rag.p[1].x, t.rag.p[1].y, from && from.side === 'player' ? '#ffe9b0' : '#ff9c8f');
      return;
    }
    // A flinch must not cancel a swing that is already in the air: otherwise the
    // dummy that gets tapped first can never finish an attack, and every 1v1 turns
    // into a coin flip decided by who was hit 0.2s earlier.
    var swinging = isSwing(t.clip);
    if (!swinging && t.state !== 'mining' && t.hp > 0) {
      setClip(t, 'hit');
      t.stun = 0.28;
    } else if (swinging) {
      t.stun = Math.min(t.stun, 0.05);
    }
    spark(t.x, t.y - 70 * t.scale, from && from.side === 'player' ? '#ffe9b0' : '#ff9c8f');
  }

  // Death hands the body to the ragdoll: a killing blow always sends it flying a bit.
  function killUnit(t, kick) {
    kick = kick || { vx: 220 * -t.facing, vy: -260 };
    var dir = kick.vx >= 0 ? 1 : -1;
    t.dead = true;
    t.hp = 0;
    t.state = 'dead';
    t.special = null;
    t.deathT = 0;
    if (!t.rag) t.rag = makeRag(t);
    t.rag.pull = null;
    t.rag.drv = null;
    t.rag.push(kick.vx * 1.2, Math.max(-1150, kick.vy * 1.2 - 100), (kick.spin || 0) + dir * 3);
    t.rag.bowl = 2;
    if (t.def.weapon) {
      // the weapon goes flying, spinning end over end
      var hand = t.rag.p[4] || t.rag.p[1];
      S.fx.push({ kind: 'prop', weapon: t.def.weapon, x: hand.x, y: hand.y, vx: kick.vx * 0.6 + rnd(-80, 80), vy: Math.min(-260, kick.vy * 0.8) - rnd(100, 260),
        spin: rnd(-14, 14), rot: 0, life: 3.2, t: 0, scale: t.scale, rest: false, gy: t.y });
      t.dropped = true;
    }
    puff(t.x, t.y, 10, '#d8d0be');
    sfx('thud');
    if (Math.random() < 0.35) {
      floatText(t.x, t.y - 140 * t.scale, QUIPS[Math.floor(Math.random() * QUIPS.length)], '#ffffff');
      sfx(Math.random() < 0.5 ? 'wah' : 'squeak');
    }
    if (Math.abs(kick.vx) > 500) sfx('whoosh');
  }

  // Comic-book crit: the word, a burst of stars, a tiny freeze and a big shake.
  function comicHit(x, y) {
    S.fx.push({ kind: 'comic', x: x, y: y, life: 0.75, t: 0, text: COMIC[Math.floor(Math.random() * COMIC.length)], rot: rnd(-0.3, 0.3) });
    for (var i = 0; i < 8; i++) {
      var a = Math.random() * Math.PI * 2, sp = rnd(160, 380);
      S.fx.push({ kind: 'star', x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 120, life: rnd(0.45, 0.8), t: 0, r: rnd(6, 11), color: ['#FFD23F', '#ffffff', '#ff8fd1', '#7fe3ff'][i % 4] });
    }
    S.hitStop = Math.max(S.hitStop || 0, 0.07);
    shake(7);
    sfx('bonk');
  }

  // Shove every lying body near x (corpses and knocked-down dummies alike).
  function pushBodies(x, r, power, lift) {
    S.units.forEach(function (u) {
      if (!u.rag) return;
      var dx = u.rag.hipX() - x;
      if (Math.abs(dx) > r) return;
      var k = 1 - Math.abs(dx) / r * 0.6;
      var d = dx >= 0 ? 1 : -1;
      u.rag.push(d * power * k, -lift * k, d * 4 * k);
    });
  }

  function launchShot(u, target, fromY) {
    var fromX = u.x + u.facing * 26;
    fromY = fromY || (u.y || GROUND) - 96 * u.scale;
    var gy = target.y != null ? target.y : (target.air && u.y) || GROUND;
    var tx = target.x, ty = gy - 70 * (target.scale || 0.62);
    var kind = u.key === 'mage' ? 'fire' : 'arrow';
    var speed = kind === 'fire' ? 470 : 780;
    var dx = tx - fromX, dy = ty - fromY;
    var dist = Math.max(60, Math.abs(dx));
    var time = dist / speed;
    var g = kind === 'fire' ? 220 : 320;
    var vx = dx / time;
    var vy = dy / time - 0.5 * g * time;
    S.shots.push({
      kind: kind, side: u.side, x: fromX, y: fromY, vx: vx, vy: vy, g: g,
      dmg: dmgOf(u), aoe: u.def.aoe || 0, life: 3.5, t: 0, spin: 0, gy: gy
    });
    if (u.key === 'archer') S.fx.push({ kind: 'dust', x: fromX, y: fromY, vx: 0, vy: 0, life: 0.15, t: 0, r: 6, color: '#fff' });
    sfx('shoot');
  }

  // Walk a dummy toward a ground position. Dummies move as a loose crowd: they
  // only wait behind a comrade who is standing still right in front of them.
  function walkTo(u, tx, dt) {
    var dir = tx > u.x ? 1 : -1;
    var left = Math.abs(tx - u.x);
    if (left < 2) return false;
    for (var j = 0; j < S.units.length; j++) {
      var o = S.units[j];
      if (o === u || o.dead || o.rag || o.side !== u.side || o.key === 'miner') continue;
      if (o.moved && o.facing === dir) continue;
      // melee may squeeze past its own archers to take the front
      if (o.def.ranged && !u.def.ranged) continue;
      var gap = (o.x - u.x) * dir;
      if (gap > 0 && gap < BODY_W * (u.scale + o.scale) * 0.5 && Math.abs(o.y - u.y) < 26) return sidestep(u, o, dt);
    }
    u.moved = true;
    var mv = Math.min(spd(u) * dt, left);
    u.x += dir * mv;
    u.y = towardLane(u, dt);
    var step0 = Math.floor(u.walkPhase * 2);
    u.walkPhase += mv / (STRIDE * u.scale);
    u.facing = dir;
    if (u.key === 'giant' && Math.floor(u.walkPhase * 2) !== step0) {
      // the ground trembles under a Big Dummy
      puff(u.x + dir * 14, u.y, 4, '#d8d0be');
      if (Math.abs(u.x - S.cam - VW / 2) < VW / 2) shake(1.6);
      sfx('thud');
    }
    // feet scuff the bodies they walk over
    for (var c = 0; c < S.units.length; c++) {
      var b = S.units[c];
      if (!b.dead || !b.rag || Math.abs(b.rag.hipX() - u.x) > 60 || Math.abs(b.rag.groundY - 6 - u.y) > 30) continue;
      b.rag.nudge(u.x + dir * 12, b.rag.groundY - 6, 22 * u.scale, dir * 140, -90);
    }
    if (!isSwing(u.clip) && u.clip !== 'hit') setClip(u, 'walk');
    return true;
  }

  function nearestLane(y) {
    var best = LANES[0];
    for (var i = 1; i < LANES.length; i++) if (Math.abs(LANES[i] - y) < Math.abs(best - y)) best = LANES[i];
    return best;
  }

  // Ease the dummy's ground line back onto its home lane.
  function towardLane(u, dt) {
    var d = u.laneY - u.y;
    if (Math.abs(d) < 0.5) return u.laneY;
    return u.y + Math.sign(d) * Math.min(Math.abs(d), 70 * dt);
  }

  function laneFree(u, laneY) {
    for (var j = 0; j < S.units.length; j++) {
      var o = S.units[j];
      if (o === u || o.dead || o.side !== u.side || o.key === 'miner') continue;
      if (Math.abs(o.y - laneY) < 26 && Math.abs(o.x - u.x) < BODY_W * (u.scale + o.scale) * 0.55) return false;
    }
    return true;
  }

  // Up to three dummies can fight one foe at once: on its lane and on the lanes
  // just above and below. Take the nearest of those no friend is already holding.
  function attackLane(u, target) {
    var ti = LANES.indexOf(nearestLane(target.y));
    var best = null, bd = 1e9;
    for (var k = -1; k <= 1; k++) {
      var li = ti + k;
      if (li < 0 || li >= LANES.length || !slotFree(u, LANES[li], target)) continue;
      var d = Math.abs(LANES[li] - u.y) + (k ? 10 : 0);
      if (d < bd) { bd = d; best = LANES[li]; }
    }
    return best == null ? LANES[ti] : best;
  }

  // Is a friend already standing between this dummy and the foe on that lane?
  function slotFree(u, laneY, target) {
    var dir = target.x > u.x ? 1 : -1, mine = Math.abs(target.x - u.x);
    for (var j = 0; j < S.units.length; j++) {
      var o = S.units[j];
      if (o === u || o.dead || o.rag || o.side !== u.side || o.key === 'miner' || o.def.ranged) continue;
      if (Math.abs(o.laneY - laneY) > 10 && Math.abs(o.y - laneY) > 20) continue;
      if ((o.x - u.x) * dir > 0 && Math.abs(target.x - o.x) < mine) return false;
    }
    return true;
  }

  // Blocked by a friend standing still: step up or down onto a clear lane.
  function sidestep(u, o, dt) {
    if (u.key === 'miner') return false;
    var li = 0, bd = 1e9;
    for (var i = 0; i < LANES.length; i++) { var d = Math.abs(LANES[i] - u.laneY); if (d < bd) { bd = d; li = i; } }
    var pref = o.y <= u.y ? [1, -1] : [-1, 1];
    var goal = null;
    for (var s = 1; s < LANES.length && goal == null; s++) {
      for (var k = 0; k < 2; k++) {
        var lj = li + pref[k] * s;
        if (lj >= 0 && lj < LANES.length && laneFree(u, LANES[lj])) { goal = LANES[lj]; break; }
      }
    }
    if (goal == null) return false;
    u.laneY = goal;
    u.y = towardLane({ laneY: goal, y: u.y }, dt * 1.6);
    u.moved = true;
    u.walkPhase += 70 * dt / (STRIDE * u.scale);
    if (!isSwing(u.clip) && u.clip !== 'hit') setClip(u, 'walk');
    return true;
  }

  /* ---------------------------------------------------------------- update */
  function updateUnits(dt) {
    var i, u;

    for (i = 0; i < S.units.length; i++) {
      u = S.units[i];
      u.flash = Math.max(0, u.flash - dt);
      u.atkCd = Math.max(0, u.atkCd - dt);
      u.stun = Math.max(0, u.stun - dt);
      u.slow = Math.max(0, u.slow - dt);
      u.hopT = Math.max(0, (u.hopT || 0) - dt);
      u.guardT = Math.max(0, (u.guardT || 0) - dt);
      u.clipT += dt;
      u.moved = false;

      if (u.dead) {
        u.deathT += dt;
        continue;
      }
      if (u.rag) continue;           // knocked down: the ragdoll owns this dummy
      if (u.kbv) {
        u.x += u.kbv * dt;
        u.kbv *= Math.pow(0.002, dt);
        if (Math.abs(u.kbv) < 4) u.kbv = 0;
      }
      if (u.walkPhase == null) u.walkPhase = Math.random();

      if (isSwing(u.clip)) {
        var clip = CLIPS[u.clip];
        if (u.special && !u.hitDone) specialLunge(u);
        if (!u.hitDone && u.clipT >= clip.dur * clip.hitAt) {
          u.hitDone = true;
          u.special = null;
          // the swing carries the body through: a little lunge into the blow
          if (u.body && u.clip !== 'shoot') u.body.jolt(u.facing * (isSpecial(u.clip) ? 420 : 260), 40);
          applyHit(u);
        }
        if (u.clipT >= clip.dur) setClip(u, 'idle');
      } else if (u.clip === 'hit') {
        if (u.clipT >= CLIPS.hit.dur) setClip(u, 'idle');
      }

      if (u.clip === 'idle' && !u.rag && !u.dead && u.key !== 'miner' && Math.random() < dt * 0.06) u.hopT = 0.5;
      if (u === S.ctrl) { updateControlled(u, dt); continue; }
      if (u.clip === 'guard') {
        // an AI guard is a short flinch behind the shield, then back to work
        if (u.guardT <= 0) setClip(u, 'idle');
        else continue;
      }
      if (u.side === 'player' && S.stance === 'retreat') { goHome(u, dt); continue; }
      if (u.key === 'miner') { updateMiner(u, dt); continue; }

      var foe = nearestFoe(u);
      var statue = foeStatue(u);

      if (isSwing(u.clip)) continue;  // mid-swing or mid-special: let it play out

      // How far a dummy will leave its post to chase. Attack roams the map;
      // the defensive stances only step out to meet what comes near them.
      // The enemy plays by the same stances: it holds a line until its wave is ready.
      var stance = u.side === 'player' ? S.stance : S.eStance;
      var leash = stance === 'attack' ? 1e9
        : stance === 'defend' ? (u.def.ranged ? 120 : 430)
          : stance === 'stop' ? 70 : 90;
      var chasing = foe && Math.abs(foe.x - u.x) <= u.def.range + leash;
      var target = chasing ? foe : null;

      // A fight "ends" once no foe has been close for a couple of seconds; the
      // next one starts fresh, so the first blow may be a special again.
      if (target && Math.abs(target.x - u.x) < u.def.range + 220) u.calmT = 0;
      else if ((u.calmT += dt) > 2) u.engaged = false;

      if (!target && stance !== 'attack') {
        // Hold the line: walk to the stance's post, then stand there.
        var back = u.def.ranged ? RANGED_BACK : 0;
        var holdX = stance === 'defend' ? (u.side === 'player' ? S.rallyX - back : LINE_E_DEFEND + back)
          : u.x;
        if (Math.abs(u.x - holdX) > 12) walkTo(u, holdX, dt);
        else if (u.clip === 'walk') setClip(u, 'idle');
        continue;
      }
      if (!target) target = statue;

      // A statue is a wide object: the army forms a line at its base. Units stop
      // walking 122px out, but everything within 320px is close enough to swing,
      // otherwise only the front dummy could ever damage it.
      var stopReach = target === statue ? Math.max(122, u.def.range) : u.def.range + 20;
      var hitReach = target === statue ? Math.max(stopReach, 320) : stopReach;
      var dist = Math.abs(target.x - u.x);
      u.facing = target.x > u.x ? 1 : -1;
      // Melee lines up on the foe's lane before swinging; shooters hit any lane.
      var dy = target.def ? target.y - u.y : 0;
      if (target.def && !u.def.ranged && dist < stopReach + 260) {
        u.laneY = attackLane(u, target);
        dy = u.laneY - u.y;
        if (Math.abs(dy) > 1) u.y = clampLane(u.y + Math.sign(dy) * Math.min(Math.abs(dy), spd(u) * 0.8 * dt));
        dy = target.y - u.y;
        if (!u.engaged && dist < stopReach + 150 && dist > stopReach - 20 && Math.abs(dy) < 70 && u.atkCd <= 0 && u.stun <= 0) {
          // first contact: maybe open with a jump slam, dash, spin or uppercut
          u.engaged = true;
          if (Math.random() < MELEE_SPECIAL) { tryAttack(u, target, dist, pickSpecial(u)); continue; }
        }
      }

      // Close in until the standing distance. Swings are allowed inside hitReach
      // while standing still, or when a comrade blocks the way (that is how the
      // back ranks reach a statue) — never while the dummy is still walking in.
      // The two thresholds overlap by 6px on purpose: a gap between "too far to
      // hit" and "close enough to stop" makes the whole army freeze one pixel
      // out of reach of whatever is in front of it.
      var stepped = false;
      if (dist > stopReach + 6) {
        var dest = target.x + (target.x > u.x ? -stopReach : stopReach);
        if (u.def.ranged) {
          // archers and mages shoot over the front rank, never walk ahead of it
          var fm = frontMelee(u.side), fdir = u.side === 'player' ? 1 : -1;
          if (fm !== null && (dest - (fm - fdir * 70)) * fdir > 0) dest = fm - fdir * 70;
        }
        if ((dest - u.x) * fdir_(u) > 0 || !u.def.ranged) stepped = walkTo(u, dest, dt);
        if (!stepped && u.clip === 'walk') setClip(u, 'idle');
      } else if (u.clip === 'walk') {
        setClip(u, 'idle');
      }
      if (dist <= hitReach + 6 && !stepped && u.atkCd <= 0 && u.stun <= 0 && (u.def.ranged || Math.abs(dy) < MELEE_DY)) {
        if (target.def && !u.def.ranged) u.engaged = true;
        u.target = target;
        tryAttack(u, target, dist);
      }
    }

    // Hard spacing pass: two dummies on one side never share the same patch of
    // ground. The one that is busy fighting keeps its footing, the other gives way.
    for (i = 0; i < S.units.length; i++) {
      u = S.units[i];
      if (u.dead || u.rag || u.key === 'miner') continue;
      for (var k = i + 1; k < S.units.length; k++) {
        var v = S.units[k];
        if (v.dead || v.rag || v.side !== u.side || v.key === 'miner') continue;
        // shoulder to shoulder, never inside each other
        var gapNeeded = BODY_W * (u.def.scale + v.def.scale) * 0.5 + 2;
        var dx = v.x - u.x;
        if (Math.abs(dx) >= gapNeeded || Math.abs(v.y - u.y) > 28) continue;
        var overlap = gapNeeded - Math.abs(dx);
        var sgn = (dx || (v.order - u.order) || 1) > 0 ? 1 : -1;
        var uBusy = isSwing(u.clip) || u.clip === 'hit';
        var vBusy = isSwing(v.clip) || v.clip === 'hit';
        var maxshove = Math.max(3, overlap * 0.35);
        if (u.def.ranged !== v.def.ranged) {
          // a shooter always steps back behind a melee friend
          var sh = u.def.ranged ? u : v;
          sh.x -= (sh.side === 'player' ? 1 : -1) * Math.min(overlap, 4);
          continue;
        }
        if (uBusy && !vBusy) v.x += Math.min(overlap, maxshove) * sgn;
        else if (vBusy && !uBusy) u.x -= Math.min(overlap, maxshove) * sgn;
        else {
          var half = Math.min(overlap * 0.5, maxshove * 0.5);
          u.x -= half * sgn; v.x += half * sgn;
        }
      }
    }
    for (i = 0; i < S.units.length; i++) {
      u = S.units[i];
      if (!u.rag) u.x = clamp(u.x, 60, WORLD_W - 60);
    }
    // bodies fade out and leave the field; until now they piled up forever
    if (S.units.some(function (o) { return o.dead && o.deathT > 6; })) {
      S.units = S.units.filter(function (o) { return !(o.dead && o.deathT > 6); });
    }
  }

  // Steps every ragdoll, lets fast bodies bowl over the dummies they fly into,
  // and stands knocked-down dummies back up once they settle.
  function updateRagdolls(dt) {
    for (var i = 0; i < S.units.length; i++) {
      var u = S.units[i], rag = u.rag;
      if (!rag) {
        if (u.dead) continue;
        if (!u.body) u.body = makeRag(u);
        var swing = isSwing(u.clip) && u.clip !== 'shoot';
        u.body.groundY = u.y + 6;
        u.body.drive(Ragdoll.posePoints(u.x, u.y, u.scale, u.facing, poseOf(u)), u.facing, swing);
        u.body.update(dt);
        continue;
      }
      rag.update(dt);
      u.x = clamp(rag.hipX(), 20, WORLD_W - 20);

      if (rag.bowl > 0 && S.state === 'play') {
        var v = rag.velocity();
        if (Math.abs(v.x) > 520 && rag.p[0].y > rag.groundY - 146) {
          for (var j = 0; j < S.units.length; j++) {
            var o = S.units[j];
            if (o === u || o.dead || o.rag || o.side !== u.side || o.key === 'giant') continue;
            if (Math.abs(o.y - (rag.groundY - 6)) > 30) continue;
            if (Math.abs(o.x - u.x) > 26 * o.scale + 14) continue;
            var d = v.x > 0 ? 1 : -1;
            hitUnit(o, 6, { side: u.side === 'player' ? 'enemy' : 'player' }, { vx: v.x * 0.6, vy: -320, spin: d * 4, down: 1 });
            rag.push(-v.x * 0.25, 0, 0);
            rag.bowl--;
            break;
          }
        }
      }

      if (u.dead) continue;
      u.downT += dt;
      if (rag.pull) {
        u.riseT += dt;
        if (u.riseT > 0.35) {
          u.rag = null;
          rag.pull = null;
          u.facing = rag.facing;
          setClip(u, 'idle');
          u.stun = 0.15;
        }
      } else if ((u.downT > 0.9 && (rag.asleep || rag.still > 0.25)) || u.downT > 2.5) {
        u.x = clamp(u.x, 60, WORLD_W - 60);
        rag.standUp(u.x, clipPose('idle', 0));
        u.riseT = 0;
      }
    }
  }

  // Diggers shuttle between a mine in front of their statue and the statue.
  // Diamond diggers bring gems for the big units; the enemy sells its gems for gold.
  function updateMiner(u, dt) {
    var enemy = u.side === 'enemy';
    var dir = enemy ? -1 : 1;                 // statue -> mines
    var m = MINES[u.mine || 0];
    var base = enemy ? ENEMY_X : PLAYER_X;
    var mineX = base + dir * (m.off - 52 - (u.order - 0.5) * 34);
    var homeX = base + dir * 42;
    var step;
    if (u.state === 'toMine') {
      if (Math.abs(u.x - mineX) < 6) {
        u.state = 'mining';
        u.mineT = 0;
        setClip(u, 'mine');
      } else {
        u.facing = mineX > u.x ? 1 : -1;
        step = Math.min(spd(u) * dt, Math.abs(mineX - u.x));
        u.x += u.facing * step;
        u.walkPhase += step / (STRIDE * u.scale);
        setClip(u, 'walk');
      }
    } else if (u.state === 'mining') {
      u.mineT += dt;
      u.facing = dir;
      var dur = CLIPS.mine.dur * (m.gem ? 1.4 : 1);
      if (u.clip !== 'mine' && u.clip !== 'hit') setClip(u, 'mine');
      if (u.clip === 'mine' && u.clipT >= CLIPS.mine.dur) setClip(u, 'mine');
      if (u.clip === 'mine' && u.clipT > CLIPS.mine.dur * 0.55 && u.clipT < CLIPS.mine.dur * 0.62) {
        spark(u.x + dir * 30, u.y - 12, m.gem ? '#8ff3ff' : '#ffd23f');
      }
      if (u.mineT >= dur) {
        u.gem = m.gem && !enemy;
        u.carry = m.gem ? (enemy ? Math.round(DEPOSIT * 1.5 * S.mult) : 1) : enemy ? Math.round(DEPOSIT * S.mult) : DEPOSIT + 4 * S.upg.mine;
        u.state = 'toBase';
        setClip(u, 'walk');
      }
    } else if (u.state === 'toBase') {
      if ((u.x - homeX) * dir <= 0) {
        if (enemy) S.enemyGold += u.carry;
        else if (u.gem) {
          S.diamonds += u.carry;
          floatText(u.x, u.y - 120, '+' + u.carry + ' 💎', '#8ff3ff');
          sfx('pop');
        } else {
          S.gold += u.carry;
          floatText(u.x, u.y - 120, '+' + u.carry, '#FFD23F');
          sfx('coin');
        }
        u.carry = 0;
        u.gem = false;
        u.state = 'toMine';
        setClip(u, 'idle');
      } else {
        u.facing = -dir;
        step = spd(u) * dt;
        u.x -= dir * step;
        u.walkPhase += step / (STRIDE * u.scale);
        setClip(u, 'walk');
      }
    } else {
      u.state = 'toMine';
    }
    if (u.stun > 0 && u.clip === 'hit' && u.clipT > CLIPS.hit.dur) setClip(u, 'idle');
  }

  // Retreat: run for the statue and step inside it. They wait there, healing,
  // until the stance changes; every three inside man one archer on the tower.
  function goHome(u, dt) {
    if (Math.abs(u.x - PLAYER_X) < 26) { u.goIn = true; return; }
    var dir = PLAYER_X > u.x ? 1 : -1;
    var step = Math.min(spd(u) * 1.2 * dt, Math.abs(PLAYER_X - u.x));
    u.x += dir * step;
    u.facing = dir;
    u.walkPhase += step / (STRIDE * u.scale);
    if (u.clip !== 'hit') setClip(u, 'walk');
  }

  function enterStatue() {
    var went = false;
    S.units = S.units.filter(function (u) {
      if (!u.goIn) return true;
      u.goIn = false;
      if (u.dead || u.rag || S.stance !== 'retreat') return true;
      u.body = null;
      u.carry = 0;
      u.kbv = 0;
      if (S.ctrl === u) releaseControl(true);
      S.inside.push(u);
      went = true;
      return false;
    });
    if (went) {
      puff(PLAYER_X, GROUND, 4, '#cfe6ff');
      sfx('pop');
    }
  }

  function leaveStatue() {
    if (!S.inside.length) return;
    S.inside.forEach(function (u) {
      u.y = u.laneY = u.key === 'miner' ? LANES[0] : quietLane('player');
      u.x = freeSpawnX('player', PLAYER_X + 56, 1, u.y);
      u.engaged = false;
      u.special = null;
      u.state = u.key === 'miner' ? 'toMine' : 'march';
      u.facing = 1;
      u.stun = 0;
      u.atkCd = rnd(0.1, 0.5);
      setClip(u, 'walk');
      S.units.push(u);
    });
    S.inside = [];
    puff(PLAYER_X + 40, GROUND, 12, '#cfe6ff');
    sfx('pop');
  }

  // Tower archers: one per three dummies hiding in the statue (max 6).
  function towerCount() { return Math.min(6, Math.floor(S.inside.length / 3)); }

  function updateTower(dt) {
    S.inside.forEach(function (u) { u.hp = Math.min(u.maxHp, u.hp + u.maxHp * 0.04 * dt); });
    var n = towerCount();
    while (S.tower.length < n) {
      S.tower.push({ cd: rnd(0.3, 0.9), clipT: 9, target: null });
      puff(TOWER_X, GROUND - TOWER_H, 6, '#cfe6ff');
      sfx('pop');
    }
    if (S.tower.length > n) S.tower.length = n;
    S.tower.forEach(function (a, i) {
      a.cd -= dt;
      a.clipT += dt;
      if (a.clipT >= CLIPS.shoot.dur * CLIPS.shoot.hitAt && a.target && !a.fired) {
        a.fired = true;
        if (!a.target.dead) {
          var ax = towerSlot(i);
          launchShot({ x: ax, facing: 1, scale: 0.86, key: 'archer', side: 'player', def: UNITS.archer, dmg: UNITS.archer.dmg }, a.target, GROUND - TOWER_H - 80);
        }
      }
      if (a.cd > 0) return;
      var best = null, bd = TOWER_REACH;
      S.units.forEach(function (o) {
        if (o.dead || o.side !== 'enemy') return;
        var d = o.x - PLAYER_X;
        if (d >= -60 && d < bd) { bd = d; best = o; }
      });
      if (!best) return;
      a.target = best;
      a.clipT = 0;
      a.fired = false;
      a.cd = UNITS.archer.atk * 0.9;
    });
  }

  function towerSlot(i) { return TOWER_X - 62 + i * 25; }

  /* -------------------------------------------------------- direct control */
  // Take the reins of one dummy: it leaves the army AI and follows the keys or
  // the on-screen pad, hitting harder than any dummy left to itself.
  function takeControl(u) {
    if (S.state !== 'play') return;
    if (!u || u.dead || u.side !== 'player' || u.key === 'miner') return;
    if (S.ctrl === u) return;
    S.ctrl = u;
    u.special = null;
    S.pad = {};
    S.camManual = 0;
    sfx('spawn');
    document.body.classList.add('ctrl');
    var touch = S.touch || (window.matchMedia && matchMedia('(pointer:coarse)').matches);
    showHint(touch ? 'You control the ' + u.def.name + '! ◀ ▶ move · ⚔ attack · 🛡 block'
      : 'You control the ' + u.def.name + '! A/D move · Space or click attack · S block · F release');
  }

  function releaseControl(silent) {
    if (!S.ctrl) return;
    S.ctrl.blocking = false;
    S.ctrl = null;
    S.pad = {};
    document.body.classList.remove('ctrl');
    if (!silent) showHint('Back to commanding the army');
  }

  // F / the 🎮 button: control the dummy at the front.
  function toggleControl() {
    if (S.ctrl) { releaseControl(); return; }
    var pick = null;
    S.units.forEach(function (u) {
      if (u.dead || u.rag || u.side !== 'player' || u.key === 'miner') return;
      if (!pick || u.x > pick.x) pick = u;
    });
    if (pick) takeControl(pick);
    else showHint('Train a fighter first, then take control of it');
  }

  // The nearest enemy (or the statue) in front of a controlled dummy, within reach.
  function ctrlTarget(u) {
    var reach = u.def.ranged ? u.def.range * 1.25 : u.def.range * 1.35 + 30 * u.scale;
    var best = null, bd = 1e9;
    for (var i = 0; i < S.units.length; i++) {
      var o = S.units[i];
      if (o.dead || o.side === u.side) continue;
      var d = (o.x - u.x) * u.facing;
      if (d < -12 || d > reach) continue;
      if (!u.def.ranged && Math.abs(o.y - u.y) > 40) continue;
      if (Math.abs(d) < bd) { bd = Math.abs(d); best = o; }
    }
    if (best) return best;
    var st = foeStatue(u);
    if ((st.x - u.x) * u.facing > -12 && Math.abs(st.x - u.x) < (u.def.ranged ? u.def.range * 1.25 : 140)) return st;
    return null;
  }

  function padMove() {
    var m = 0;
    if (S.pad.left || keys.a || keys.A || keys.ArrowLeft) m -= 1;
    if (S.pad.right || keys.d || keys.D || keys.ArrowRight) m += 1;
    return m;
  }

  function updateControlled(u, dt) {
    var busy = isSwing(u.clip);
    // the controlled dummy drifts onto the lane of the nearest foe ahead of it
    var ahead = null, ad = 320;
    S.units.forEach(function (o) {
      if (o.dead || o.side === u.side) return;
      var d = (o.x - u.x) * u.facing;
      if (d > -20 && d < ad) { ad = d; ahead = o; }
    });
    if (ahead) {
      u.laneY = nearestLane(ahead.y);
      var cdy = ahead.y - u.y;
      if (Math.abs(cdy) > 0.5) u.y = clampLane(u.y + Math.sign(cdy) * Math.min(Math.abs(cdy), 160 * dt));
    }
    var wantBlock = !!(S.pad.block || keys.s || keys.S || keys.ArrowDown);
    var wantAtk = !!(S.pad.atk || keys[' '] || keys.j || keys.J || keys.k || keys.K || S.mouseAtk);
    var mv = padMove();
    u.blocking = wantBlock && !busy && u.stun <= 0 && !u.def.ranged;

    if (u.blocking) {
      if (u.clip !== 'guard' && u.clip !== 'hit') setClip(u, 'guard');
      if (mv) u.facing = mv;
    } else if (u.clip === 'guard') setClip(u, 'idle');

    if (mv && !u.blocking && !busy && u.stun <= 0) {
      u.facing = mv;
      var step = spd(u) * CTRL_SPEED * dt;
      u.x = clamp(u.x + mv * step, 60, WORLD_W - 60);
      u.walkPhase += step / (STRIDE * u.scale);
      for (var c = 0; c < S.units.length; c++) {
        var b = S.units[c];
        if (!b.dead || !b.rag || Math.abs(b.rag.hipX() - u.x) > 60 || Math.abs(b.rag.groundY - 6 - u.y) > 30) continue;
        b.rag.nudge(u.x + mv * 12, b.rag.groundY - 6, 22 * u.scale, mv * 140, -90);
      }
      if (u.clip !== 'hit') setClip(u, 'walk');
    } else if (u.clip === 'walk') setClip(u, 'idle');

    if (wantAtk && !u.blocking && !busy && u.atkCd <= 0 && u.stun <= 0) {
      var t = ctrlTarget(u);
      if (u.def.ranged && !t) {
        // nothing in front: loose the shot anyway, it lands where it lands
        t = { x: u.x + u.facing * u.def.range, hp: 1, def: {}, scale: 0.62, air: true };
      }
      setClip(u, u.def.ranged ? 'shoot' : (Math.random() < 0.35 ? 'attack2' : 'attack'));
      // speed the clip up so a controlled dummy feels snappy
      u.atkCd = u.def.atk * CTRL_ATK * (u.slow > 0 ? 2 : 1);
      u.clipT = clipDur(u.clip) * (1 - CTRL_ATK) * 0.5;
      u.target = t;
    }
  }

  function updateShots(dt) {
    for (var i = S.shots.length - 1; i >= 0; i--) {
      var p = S.shots[i];
      p.t += dt;
      p.vy += p.g * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.spin += dt * 12;
      p.life -= dt;

      var hit = false;
      for (var j = 0; j < S.units.length; j++) {
        var u = S.units[j];
        if (u.dead || u.side === p.side) continue;
        if (Math.abs(u.y - (p.gy || GROUND)) > 30) continue;   // flying over another lane
        if (Math.abs(p.x - u.x) < 20 && p.y > u.y - 118 * u.scale && p.y < u.y + 12) {
          damage(p, u.x, u.y);
          hit = true;
          break;
        }
      }

      var statue = p.side === 'player' ? S.eStatue : S.pStatue;
      if (!hit && Math.abs(p.x - statue.x) < 34 && p.y > GROUND - 240 && p.y < GROUND + 10) {
        damage(p, statue.x, GROUND - 120);
        hit = true;
      }

      var gy = p.gy || GROUND;
      if (!hit && (p.y >= gy || p.life <= 0 || p.x < 0 || p.x > WORLD_W)) {
        if (p.kind === 'arrow' && p.y >= gy) S.fx.push({ kind: 'stuck', x: p.x, y: gy + 2, rot: Math.atan2(p.vy, p.vx), life: 3, t: 0 });
        damage(p, p.x, gy);
      }
    }
  }

  function damage(p, x, y) {
    var i = S.shots.indexOf(p);
    if (i >= 0) S.shots.splice(i, 1);

    var victims = [];
    var gy = p.gy || GROUND;
    if (p.aoe) {
      S.units.forEach(function (u) {
        if (u.dead || u.side === p.side) return;
        if (Math.abs(u.x - x) <= p.aoe && Math.abs(u.y - gy) < 70) victims.push(u);
      });
      S.fx.push({ kind: 'boom', x: x, y: Math.min(y, gy - 20), life: 0.35, t: 0, r: p.aoe });
      shake(5);
      sfx('boom');
      pushBodies(x, p.aoe, 380, 420);
    } else {
      S.units.forEach(function (u) {
        if (u.dead || u.side === p.side) return;
        if (Math.abs(u.x - x) < 24 && Math.abs(u.y - gy) < 30) victims.push(u);
      });
    }

    if (victims.length) {
      victims.forEach(function (u) {
        var kick;
        if (p.aoe) {
          var dx = u.x - x, d = (dx || p.vx) >= 0 ? 1 : -1;
          kick = { vx: d * Math.max(160, 560 - Math.abs(dx) * 3), vy: -600, spin: d * 5, down: 1 };
        } else {
          kick = { vx: (p.vx >= 0 ? 1 : -1) * 260, vy: -120 };
        }
        hitUnit(u, p.dmg, { side: p.side, x: u.x - (p.vx >= 0 ? 1 : -1) * 60 }, kick);
      });
    } else {
      var statue = p.side === 'player' ? S.eStatue : S.pStatue;
      if (Math.abs(statue.x - x) < 60) {
        statue.hp -= p.dmg;
        spark(statue.x, GROUND - 90, '#fff0b8');
        if (statue.hp <= 0) endBattle(statue === S.eStatue);
      } else {
        puff(x, Math.min(y, gy), 4, '#e8e0cf');
      }
    }
  }

  /* ---------------------------------------------------------------- spells */
  function volley(wx) {
    for (var i = 0; i < 20; i++) {
      var gy = LANES[i % LANES.length];
      S.fx.push({
        kind: 'rain', x: clamp(wx + rnd(-130, 130), 40, WORLD_W - 40), gy: gy,
        y: gy - 520 - rnd(0, 220), vy: 1020, dmg: 16, life: 3, t: 0
      });
    }
    showHint('Arrow volley!');
  }

  function freezeAt(wx) {
    var n = 0;
    S.units.forEach(function (u) {
      if (u.dead || u.side !== 'enemy') return;
      if (Math.abs(u.x - wx) <= 170) { u.slow = 4.2; u.atkCd += 0.6; n++; }
    });
    S.fx.push({ kind: 'frost', x: wx, y: FIELD_MID - 50, life: 0.55, t: 0, r: 170 });
    showHint(n ? 'Frozen — ' + n + ' ' + (n === 1 ? 'dummy' : 'dummies') : 'Cold snap (nothing in range)');
  }

  function mendAt(wx) {
    var n = 0;
    S.units.forEach(function (u) {
      if (u.dead || u.side !== 'player') return;
      if (Math.abs(u.x - wx) > 190) return;
      u.hp = Math.min(u.maxHp, u.hp + 80);
      floatText(u.x, u.y - 110 * u.scale, '+80', '#5ce06a');
      n++;
    });
    if (S.pStatue && Math.abs(wx - S.pStatue.x) < 420) {
      S.pStatue.hp = Math.min(S.pStatue.max, S.pStatue.hp + 300);
      floatText(S.pStatue.x, GROUND - 210, '+300', '#5ce06a');
    }
    puff(wx, FIELD_MID, 10, '#a7f3a0');
    if (!n) showHint('Mended your statue');
  }

  // Dummy Blast: the ragdoll showcase. Everything near the blast goes flying, even giants.
  function blastAt(wx) {
    var n = 0;
    S.units.forEach(function (u) {
      if (u.dead || u.side !== 'enemy') return;
      var dx = u.x - wx;
      if (Math.abs(dx) > SPELLS.blast.r) return;
      var d = dx >= 0 ? 1 : -1, k = 1 - Math.abs(dx) / SPELLS.blast.r * 0.5;
      hitUnit(u, 34, { side: 'player', x: wx }, { vx: d * 620 * k, vy: -900 * k, spin: d * 7, down: 2 });
      n++;
    });
    pushBodies(wx, SPELLS.blast.r, 600, 900);
    S.fx.push({ kind: 'boom', x: wx, y: FIELD_MID - 30, life: 0.5, t: 0, r: SPELLS.blast.r });
    puff(wx, FIELD_MID, 16, '#ffcf8a');
    shake(12);
    sfx('boom');
    showHint(n ? 'BOOM! ' + n + ' ' + (n === 1 ? 'dummy' : 'dummies') + ' airborne' : 'Boom (nothing in range)');
  }

  function castSpell(kind, wx) {
    var sp = SPELLS[kind];
    if (!sp || S.state !== 'play') return false;
    if (S.spells[kind].cd > 0) { showHint(sp.name + ' is recharging'); return false; }
    if (S.mana < sp.cost) { showHint('Not enough mana for ' + sp.name); return false; }
    S.mana -= sp.cost;
    S.spells[kind].cd = sp.cd;
    sfx('spell');
    if (kind === 'volley') volley(wx);
    else if (kind === 'freeze') freezeAt(wx);
    else if (kind === 'blast') blastAt(wx);
    else mendAt(wx);
    return true;
  }

  function armSpell(kind) {
    if (S.state !== 'play') return;
    S.arming = S.arming === kind ? null : kind;
    if (S.arming) showHint('Tap the field to cast ' + SPELLS[kind].name);
  }

  /* --------------------------------------------------------------- stances */
  function setStance(key) {
    if (S.state !== 'play') return;
    var was = S.stance;
    S.stance = key;
    if (was === 'retreat' && key !== 'retreat') leaveStatue();
    var st = STANCES.filter(function (s) { return s.key === key; })[0];
    showHint(st.name + ' — ' + st.tip.replace(/\s*\(.*\)$/, ''));
  }

  // The enemy plays the same game: diggers fund it, it holds its line until a
  // wave is ready, then marches. Kill its diggers and its army dries up.
  function updateAI(dt) {
    if (S.state !== 'play') return;
    S.enemyGold += S.rate * 0.3 * dt;   // a small tribute; the diggers carry the rest

    var miners = 0, fighters = 0, threat = 0;
    S.units.forEach(function (u) {
      if (u.dead) return;
      if (u.side === 'enemy') { if (u.key === 'miner') miners++; else fighters++; }
      else if (u.key !== 'miner' && u.x > LINE_E_DEFEND - 300) threat++;
    });

    if (S.eStance === 'defend' && (fighters >= S.eWave || (S.t > 120 && fighters >= 3 && !threat))) {
      S.eStance = 'attack';
      showHint('The enemy army is marching!');
    } else if (S.eStance === 'attack' && fighters <= Math.max(1, Math.floor(S.eWave / 4))) {
      S.eStance = 'defend';
      S.eWave = Math.min(14, S.eWave + 1);
    }

    // The enemy pays training time too; otherwise it teleports a fresh dummy onto
    // the front line the moment it can afford one, and the player can never mass.
    if (S.enemyQueue.length) {
      var job = S.enemyQueue[0];
      job.t += dt;
      if (job.t >= job.dur) {
        S.enemyQueue.shift();
        makeUnit('enemy', job.key);
      }
      return;
    }

    // replace fallen diggers first: they are the whole economy
    var minerGoal = Math.min(5, 2 + Math.floor(S.level / 3));
    if (miners < minerGoal && S.enemyGold >= UNITS.miner.cost && !(threat && fighters < 2)) {
      S.enemyGold -= UNITS.miner.cost;
      S.enemyQueue.push({ key: 'miner', t: 0, dur: TRAIN.miner * 1.15 });
      return;
    }

    // Its army also grows a little bigger each nation.
    if (fighters >= Math.min(POP_CAP - miners, 8 + S.level)) return;

    // Decide the next dummy first, then save up for it. Buying whatever is
    // affordable right now only ever bought the cheapest swordsman.
    if (!S.eNext || S.pool.indexOf(S.eNext) < 0) {
      var options = S.pool, roster = {};
      S.units.forEach(function (o) { if (o.side === 'enemy' && !o.dead) roster[o.key] = (roster[o.key] || 0) + 1; });
      // a mixed army: cheaper units a bit more often, kinds it already has less often
      var weights = options.map(function (k) { return 1 / Math.sqrt(UNITS[k].cost / 100) / (1 + (roster[k] || 0) * 0.6); });
      var total = weights.reduce(function (a, b) { return a + b; }, 0);
      var r = Math.random() * total;
      S.eNext = options[0];
      for (var i = 0; i < options.length; i++) {
        r -= weights[i];
        if (r <= 0) { S.eNext = options[i]; break; }
      }
    }
    var pick = S.eNext;
    if (UNITS[pick].cost > S.enemyGold) return;
    S.eNext = null;
    S.enemyGold -= UNITS[pick].cost;
    S.enemyQueue.push({ key: pick, t: 0, dur: TRAIN[pick] * 1.15 });
  }

  function updateQueue(dt) {
    if (!S.queue.length) return;
    var q = S.queue[0];
    q.t += dt;
    if (q.t >= q.dur) {
      S.queue.shift();
      makeUnit('player', q.key);
    }
    var btn = el.buttons && el.buttons[q.key];
    if (btn) btn.querySelector('.qfill').style.width = Math.min(100, (q.t / q.dur) * 100) + '%';
  }

  function updateFx(dt) {
    for (var i = S.fx.length - 1; i >= 0; i--) {
      var f = S.fx[i];
      f.t += dt;
      if (f.kind === 'rain') {
        // falling arrow from the volley spell
        f.y += f.vy * dt;
        if (f.y >= f.gy - 6) {
          for (var r = 0; r < S.units.length; r++) {
            var v = S.units[r];
            if (v.dead || v.side !== 'enemy') continue;
            if (Math.abs(v.x - f.x) < 34 && Math.abs(v.y - f.gy) < 30) { hitUnit(v, f.dmg, { side: 'player' }, { vx: rnd(-60, 60), vy: 160 }); spark(v.x, v.y - 60, '#e0f2ff'); }
          }
          puff(f.x, f.gy, 3, '#ffe9b0');
          S.fx.splice(i, 1);
        }
        continue;
      }
      if (f.kind === 'text') { f.y += f.vy * dt; f.vy *= 0.96; }
      else if (f.kind === 'comic' || f.kind === 'stuck') { /* stays put */ }
      else if (f.kind === 'prop') {
        if (!f.rest) {
          f.vy += 1400 * dt;
          f.x += f.vx * dt;
          f.y += f.vy * dt;
          f.rot += f.spin * dt;
          if (f.y >= (f.gy || GROUND) - 4) {
            f.y = (f.gy || GROUND) - 4;
            if (Math.abs(f.vy) < 180) { f.rest = true; f.rot = Math.round(f.rot / Math.PI) * Math.PI + 0.08; }
            else { f.vy *= -0.35; f.vx *= 0.6; f.spin *= 0.5; sfx('block'); }
          }
        }
      }
      else if (f.kind !== 'boom') { f.x += (f.vx || 0) * dt; f.y += (f.vy || 0) * dt; f.vy = (f.vy || 0) + (f.kind === 'spark' || f.kind === 'star' ? 700 : 60) * dt; }
      if (f.t >= f.life) S.fx.splice(i, 1);
    }
  }

  var shakeAmt = 0;
  function shake(n) { shakeAmt = Math.min(14, shakeAmt + n); }

  function updateCamera(dt) {
    if (S.state === 'win' || S.state === 'lose') {
      var st = S.state === 'win' ? S.eStatue : S.pStatue;
      var fx = st.rag ? st.rag.hipX() : st.x;
      S.cam = approach(S.cam, clamp(fx - VW / 2, 0, WORLD_W - VW), dt * 0.4);
      return;
    }
    if (S.ctrl) {
      // ride along with the controlled dummy, looking ahead of it
      S.camManual = 0;
      S.cam = approach(S.cam, clamp(S.ctrl.x + S.ctrl.facing * 180 - VW / 2, 0, WORLD_W - VW), dt * 0.6);
      return;
    }
    // no auto-follow: the camera stays where the player puts it (drag, keys, mini map)
    S.cam = clamp(S.cam, 0, WORLD_W - VW);
  }

  // The mini map: the whole battlefield in one strip. Click or drag on it to move the camera.
  var mini = document.getElementById('mini');
  var mctx = mini.getContext('2d');
  function drawMini() {
    var r = mini.getBoundingClientRect();
    if (!r.width) return;
    var w = Math.round(r.width * dpr), h = Math.round(r.height * dpr);
    if (mini.width !== w || mini.height !== h) { mini.width = w; mini.height = h; }
    var k = w / WORLD_W, gy = h * 0.72;
    mctx.setTransform(1, 0, 0, 1, 0, 0);
    mctx.clearRect(0, 0, w, h);
    mctx.fillStyle = 'rgba(80,150,70,0.85)';
    mctx.fillRect(0, gy, w, h - gy);
    MINES.forEach(function (m) {
      mctx.fillStyle = m.gem ? '#a78bfa' : '#facc15';
      [PLAYER_X + m.off, ENEMY_X - m.off].forEach(function (x) { mctx.fillRect(x * k - 2 * dpr, gy - 3 * dpr, 4 * dpr, 3 * dpr); });
    });
    [[S.pStatue, '#2F6BFF'], [S.eStatue, '#E8262B']].forEach(function (p) {
      if (!p[0]) return;
      var x = (p[0].rag ? p[0].rag.hipX() : p[0].x) * k;
      mctx.fillStyle = p[1];
      mctx.fillRect(x - 4 * dpr, gy - h * 0.55, 8 * dpr, h * 0.55);
    });
    if (S.state === 'play') {
      mctx.fillStyle = '#FFD23F';
      mctx.fillRect(S.rallyX * k - dpr, gy - h * 0.5, 2 * dpr, h * 0.5);
    }
    S.units.forEach(function (u) {
      if (u.dead) return;
      var x = (u.rag ? u.rag.hipX() : u.x) * k;
      var sz = Math.max(2 * dpr, h * (u.key === 'miner' ? 0.08 : u.key === 'giant' ? 0.18 : 0.12));
      mctx.fillStyle = u.side === 'player' ? (u === S.ctrl ? '#FFD23F' : '#7ab4ff') : '#ff6b6b';
      mctx.fillRect(x - sz / 2, gy - sz - (u.key === 'miner' ? 0 : h * 0.04), sz, sz);
    });
    mctx.strokeStyle = 'rgba(255,255,255,0.95)';
    mctx.lineWidth = 1.5 * dpr;
    mctx.strokeRect(S.cam * k + dpr, dpr, VW * k - 2 * dpr, h - 2 * dpr);
  }
  function miniJump(e) {
    var r = mini.getBoundingClientRect();
    S.cam = clamp((e.clientX - r.left) / r.width * WORLD_W - VW / 2, 0, WORLD_W - VW);
  }
  mini.addEventListener('pointerdown', function (e) {
    e.preventDefault(); e.stopPropagation();
    if (S.ctrl) return;
    mini.setPointerCapture(e.pointerId);
    mini.dragging = true;
    miniJump(e);
  });
  mini.addEventListener('pointermove', function (e) { if (mini.dragging) miniJump(e); });
  mini.addEventListener('pointerup', function () { mini.dragging = false; });
  mini.addEventListener('pointercancel', function () { mini.dragging = false; });

  /* -------------------------------------------------------------- rendering */
  function drawSky(lv) {
    var g = ctx.createLinearGradient(0, 0, 0, GROUND);
    g.addColorStop(0, lv.sky[0]);
    g.addColorStop(1, lv.sky[1]);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, VW, VH);

    // sun
    var sunX = VW * 0.76, sunY = VH * 0.16;
    var sg = ctx.createRadialGradient(sunX, sunY, 0, sunX, sunY, 190);
    sg.addColorStop(0, 'rgba(255,247,214,0.85)');
    sg.addColorStop(1, 'rgba(255,247,214,0)');
    ctx.fillStyle = sg;
    ctx.beginPath(); ctx.arc(sunX, sunY, 190, 0, Math.PI * 2); ctx.fill();
  }

  function drawParallax(lv) {
    var off = S.cam;
    ctx.save();
    // far hills
    ctx.fillStyle = lv.hill;
    ctx.beginPath();
    var HB = FIELD_TOP;
    ctx.moveTo(-200, HB);
    var x = -200;
    while (x < VW + 400) {
      var px = x - off * 0.25;
      ctx.quadraticCurveTo(px + 190, HB - 190 - Math.sin(x * 0.004) * 55, px + 380, HB - 30);
      x += 380;
    }
    ctx.lineTo(VW + 400, HB);
    ctx.closePath();
    ctx.fill();
    // near hills
    ctx.fillStyle = lv.hill2;
    ctx.beginPath();
    ctx.moveTo(-200, HB);
    x = -200;
    while (x < VW + 400) {
      var px2 = x - off * 0.45;
      ctx.quadraticCurveTo(px2 + 150, HB - 100 - Math.cos(x * 0.006) * 36, px2 + 300, HB - 6);
      x += 300;
    }
    ctx.lineTo(VW + 400, HB);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawGround(lv) {
    var g = ctx.createLinearGradient(0, FIELD_TOP - 20, 0, VH);
    g.addColorStop(0, lv.ground);
    g.addColorStop(1, lv.ground2);
    ctx.fillStyle = g;
    ctx.fillRect(0, FIELD_TOP - 10, VW, VH - FIELD_TOP + 10);

    // grass lip
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.fillRect(0, FIELD_TOP - 10, VW, 6);

    // faint lane lines, so the four rows read at a glance
    ctx.fillStyle = 'rgba(0,0,0,0.06)';
    for (var l = 0; l < LANES.length; l++) ctx.fillRect(0, LANES[l] + 8, VW, 3);
    ctx.fillStyle = 'rgba(255,255,255,0.05)';
    for (l = 0; l < LANES.length; l++) ctx.fillRect(0, LANES[l] + 11, VW, 2);

    // stones / texture
    ctx.fillStyle = 'rgba(0,0,0,0.07)';
    var start = Math.floor(S.cam / 90) * 90;
    for (var x = start; x < S.cam + VW + 90; x += 90) {
      var sx = x - S.cam;
      ctx.beginPath();
      ctx.ellipse(sx + (x % 180 ? 24 : 58), FIELD_TOP + 16 + (x % 4) * 46, 22, 6, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawMine(wx, flip) {
    var x = wx - S.cam;
    if (x < -120 || x > VW + 120) return;
    ctx.save();
    ctx.translate(x, LANES[0] - 16);
    if (flip) ctx.scale(-1, 1);
    // rock pile
    ctx.fillStyle = '#6b7280';
    ctx.beginPath();
    ctx.moveTo(-70, 0); ctx.lineTo(-46, -66); ctx.lineTo(-10, -96); ctx.lineTo(26, -70);
    ctx.lineTo(52, -30); ctx.lineTo(66, 0);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#8b95a3';
    ctx.beginPath();
    ctx.moveTo(-40, -58); ctx.lineTo(-8, -88); ctx.lineTo(18, -60); ctx.lineTo(-14, -34);
    ctx.closePath(); ctx.fill();
    // gold veins
    var g = ctx.createLinearGradient(0, -90, 0, 0);
    g.addColorStop(0, '#ffe680'); g.addColorStop(1, '#e0a91b');
    ctx.fillStyle = g;
    [[-18, -60], [8, -46], [-2, -24], [26, -30]].forEach(function (p) {
      ctx.beginPath();
      ctx.ellipse(p[0], p[1], 9, 6, 0.4, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.fillRect(-70, -8, 136, 8);
    ctx.restore();
  }

  // A blue-violet crystal cluster: the diamond mine.
  function drawCrystal(wx, flip) {
    var x = wx - S.cam;
    if (x < -120 || x > VW + 120) return;
    ctx.save();
    ctx.translate(x, LANES[0] - 16);
    if (flip) ctx.scale(-1, 1);
    ctx.fillStyle = '#5b6372';
    ctx.beginPath();
    ctx.moveTo(-64, 0); ctx.lineTo(-44, -30); ctx.lineTo(-6, -40); ctx.lineTo(40, -28); ctx.lineTo(62, 0);
    ctx.closePath(); ctx.fill();
    var glow = 0.5 + 0.5 * Math.sin(S.t * 3 + wx);
    ctx.shadowColor = 'rgba(140,240,255,' + (0.5 + glow * 0.4) + ')';
    ctx.shadowBlur = 14;
    [[-30, -28, 16, 58, -0.25], [0, -34, 22, 86, 0.02], [28, -26, 15, 54, 0.3], [-10, -24, 10, 36, -0.5]].forEach(function (c, i) {
      ctx.save();
      ctx.translate(c[0], c[1]);
      ctx.rotate(c[4]);
      var g = ctx.createLinearGradient(-c[2], 0, c[2], 0);
      g.addColorStop(0, i % 2 ? '#b48cff' : '#8ff3ff');
      g.addColorStop(1, i % 2 ? '#6a3df0' : '#2aa8e0');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(0, -c[3]); ctx.lineTo(c[2] * 0.5, -c[3] * 0.8); ctx.lineTo(c[2] * 0.5, 0); ctx.lineTo(-c[2] * 0.5, 0); ctx.lineTo(-c[2] * 0.5, -c[3] * 0.8);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.fillRect(-c[2] * 0.3, -c[3] * 0.75, c[2] * 0.18, c[3] * 0.6);
      ctx.restore();
    });
    ctx.restore();
  }

  // Wooden tower beside the statue; its archers are the dummies hiding inside.
  function drawTower() {
    if (!S.tower || !S.tower.length || !S.pStatue || S.pStatue.rag) return;
    var x = TOWER_X - S.cam, top = GROUND - TOWER_H;
    ctx.save();
    ctx.fillStyle = '#7a4a22';
    ctx.strokeStyle = '#4a2c12';
    ctx.lineWidth = 3;
    [-70, -30, 30, 76].forEach(function (lx) { ctx.fillRect(x + lx - 5, top, 10, TOWER_H); });
    ctx.beginPath();
    ctx.moveTo(x - 70, top + 20); ctx.lineTo(x + 76, GROUND - 10);
    ctx.moveTo(x + 76, top + 20); ctx.lineTo(x - 70, GROUND - 10);
    ctx.stroke();
    ctx.fillStyle = '#a0662f';
    ctx.fillRect(x - 86, top - 8, 180, 16);
    ctx.strokeRect(x - 86, top - 8, 180, 16);
    ctx.restore();
    S.tower.forEach(function (a, i) {
      var shoot = a.clipT < CLIPS.shoot.dur;
      drawDummy(ctx, {
        x: towerSlot(i) - S.cam, y: top - 8 - (RIG.legLen + RIG.legPivotY) * 0.86, scale: 0.86, facing: 1,
        team: S.player.body, teamDark: S.player.dark, skin: S.player.skin, hair: S.player.hair, hairStyle: 1,
        weapon: 'bow', metal: S.player.metal, wood: '#8b5a2b'
      }, shoot ? clipPose('shoot', a.clipT) : clipPose('idle', S.t + i));
    });
  }

  // The defend line: a flag the player can drag to move where the army holds.
  function drawRally() {
    var x = S.rallyX - S.cam;
    if (x < -40 || x > VW + 40) return;
    var on = S.stance === 'defend';
    ctx.save();
    ctx.globalAlpha = on ? 0.9 : 0.35;
    ctx.strokeStyle = 'rgba(255,255,255,0.8)';
    ctx.setLineDash([10, 10]);
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x, GROUND - 4); ctx.lineTo(x, GROUND - 230); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#5a3a1c';
    ctx.fillRect(x - 2.5, GROUND - 150, 5, 150);
    var wv = Math.sin(S.t * 6) * 5;
    ctx.fillStyle = S.player.body;
    ctx.beginPath();
    ctx.moveTo(x + 2, GROUND - 150);
    ctx.quadraticCurveTo(x + 26, GROUND - 156 + wv, x + 50, GROUND - 146);
    ctx.quadraticCurveTo(x + 26, GROUND - 128 - wv, x + 2, GROUND - 118);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = '700 15px Fredoka, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('⇔', x, GROUND - 160);
    ctx.restore();
  }

  function statuePose(side) { return { lean: side === 'player' ? 0.04 : -0.04, armR: 0.26, armL: -0.22, head: 0 }; }

  function drawStatue(statue, side, headImg) {
    var team = side === 'player' ? S.player : S.enemy;
    var x = statue.x - S.cam;
    var dmg = 1 - statue.hp / statue.max;

    ctx.save();
    ctx.translate(x, GROUND + 4);
    // pedestal
    ctx.fillStyle = '#9aa3ad';
    ctx.beginPath();
    ctx.moveTo(-58, 0); ctx.lineTo(58, 0); ctx.lineTo(44, -36); ctx.lineTo(-44, -36);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#b6bec7';
    ctx.fillRect(-50, -44, 100, 10);
    ctx.restore();

    var cfg = {
      x: x, y: GROUND - (RIG.legLen + RIG.legPivotY) * 1.9, scale: 1.9, facing: side === 'player' ? 1 : -1,
      team: '#b9c2cc', teamDark: '#8f99a4', skin: '#cbd3da', hair: '#7f8994',
      weapon: null, metal: '#c3ccd6', wood: '#8f7d68',
      headImg: null, alpha: 1
    };
    var pose = statuePose(side);
    if (statue.rag) drawRagdoll(ctx, statue.rag, cfg, S.cam);
    else drawDummy(ctx, cfg, pose);

    // cracks
    if (dmg > 0.25 && !statue.rag) {
      ctx.save();
      ctx.strokeStyle = 'rgba(40,44,52,0.55)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(x - 10, GROUND - 150); ctx.lineTo(x + 4, GROUND - 120); ctx.lineTo(x - 12, GROUND - 96);
      if (dmg > 0.55) { ctx.moveTo(x + 18, GROUND - 160); ctx.lineTo(x + 6, GROUND - 128); ctx.lineTo(x + 24, GROUND - 104); }
      if (dmg > 0.75) { ctx.moveTo(x - 30, GROUND - 120); ctx.lineTo(x - 16, GROUND - 108); }
      ctx.stroke();
      ctx.restore();
    }

    // pole + banner beside the statue
    ctx.save();
    ctx.translate(x + (side === 'player' ? -104 : 104), GROUND - 330);
    ctx.fillStyle = '#5b4a34';
    ctx.fillRect(-3, 0, 6, 120);
    var dir = side === 'player' ? 1 : -1;
    ctx.fillStyle = team.body;
    ctx.beginPath();
    ctx.moveTo(0, 6);
    ctx.lineTo(62 * dir, 16);
    ctx.lineTo(58 * dir, 52);
    ctx.lineTo(0, 44);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.beginPath();
    ctx.arc(34 * dir, 30, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawUnit(u) {
    var team = u.side === 'player' ? S.player : S.enemy;
    var pose = poseOf(u);
    var rag = u.rag;

    // shadow (a flying body's shadow shrinks with height)
    var fade = u.dead ? 1 - clamp((u.deathT - 4.6) / 1.4, 0, 1) : 1;
    var gy = rag ? rag.groundY - 6 : u.y;
    var sh = rag ? clamp(1 - (gy - rag.p[0].y - 20 * u.scale) / 400, 0.3, 1) : 1;
    ctx.save();
    ctx.globalAlpha = 0.22 * fade * sh;
    ctx.fillStyle = '#000';
    ctx.beginPath();
    ctx.ellipse((rag ? rag.hipX() : u.x) - S.cam, gy + 2,
      (rag ? 34 : 22) * u.scale * sh, 6 * u.scale, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    var cfg = {
      x: u.x - S.cam, y: u.y - (RIG.legLen + RIG.legPivotY) * u.scale, scale: u.scale, facing: u.facing,
      team: u.flash > 0 ? '#ffffff' : team.body,
      teamDark: u.flash > 0 ? '#ffd3cf' : team.dark,
      skin: team.skin, hair: team.hair, hairStyle: u.def.hairStyle || 0,
      weapon: u.dropped ? null : u.def.weapon,
      shield: u.def.weapon === 'spear' ? (u.side === 'player' ? '#dbeafe' : '#fde2e2') : null,
      headImg: u.side === 'enemy' ? S.enemyHead : null,
      metal: team.metal, wood: '#8b5a2b',
      alpha: fade
    };
    if (rag) {
      drawRagdoll(ctx, rag, cfg, S.cam);
      if (!u.dead) {
        var hx = rag.p[2].x - S.cam, hy = rag.p[2].y - 26 * u.scale;
        ctx.save();
        for (var di = 0; di < 3; di++) {
          var da = S.t * 5 + di * Math.PI * 2 / 3;
          ctx.save();
          ctx.translate(hx + Math.cos(da) * 20 * u.scale, hy + Math.sin(da) * 6 * u.scale);
          ctx.rotate(da);
          starPath(6);
          ctx.fillStyle = '#ffe14d';
          ctx.fill();
          ctx.restore();
        }
        ctx.restore();
      }
      return;
    }
    if (u.body) drawRagdoll(ctx, u.body, cfg, S.cam, pose);
    else drawDummy(ctx, cfg, pose);

    if (u.slow > 0 && !u.dead) {
      ctx.save();
      ctx.globalAlpha = 0.3;
      ctx.fillStyle = '#7fd8ff';
      ctx.beginPath();
      ctx.ellipse(u.x - S.cam, u.y - 62 * u.scale, 24 * u.scale, 60 * u.scale, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // health bar
    if (!u.dead && u.hp < u.maxHp) {
      var w = 38 * u.scale + 10, h = 5;
      // the bar rides the wobbling head
      var hx = u.body ? u.body.p[2].x : u.x;
      var bx = hx - S.cam - w / 2, by = u.y - 132 * u.scale;
      ctx.fillStyle = 'rgba(10,14,24,0.65)';
      ctx.fillRect(bx - 1, by - 1, w + 2, h + 2);
      ctx.fillStyle = u.side === 'player' ? '#5ce06a' : '#ff6b5e';
      ctx.fillRect(bx, by, w * Math.max(0, u.hp / u.maxHp), h);
    }

    // the controlled dummy wears a bobbing crown, like the Stick War arrow
    if (u === S.ctrl && !u.dead) {
      var head = u.body ? u.body.p[2] : { x: u.x, y: u.y - 110 * u.scale };
      var cx = head.x - S.cam, cy = head.y - 40 * u.scale - 10 + Math.sin(S.t * 6) * 4;
      ctx.save();
      ctx.fillStyle = '#FFD23F';
      ctx.strokeStyle = '#7a4b00';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(cx - 15, cy + 8); ctx.lineTo(cx - 17, cy - 8); ctx.lineTo(cx - 7, cy);
      ctx.lineTo(cx, cy - 12); ctx.lineTo(cx + 7, cy); ctx.lineTo(cx + 17, cy - 8); ctx.lineTo(cx + 15, cy + 8);
      ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.restore();
      ctx.save();
      ctx.strokeStyle = 'rgba(92,224,106,0.9)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(u.x - S.cam, u.y + 3, 30 * u.scale, 9 * u.scale, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // carried gold
    if (u.carry) {
      ctx.save();
      ctx.fillStyle = '#FFD23F';
      ctx.beginPath();
      ctx.arc(u.x - S.cam + u.facing * 16, u.y - 92 * u.scale, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  function drawShots() {
    S.shots.forEach(function (p) {
      var x = p.x - S.cam, y = p.y;
      ctx.save();
      if (p.kind === 'arrow') {
        ctx.translate(x, y);
        ctx.rotate(Math.atan2(p.vy, p.vx));
        ctx.strokeStyle = '#f8fafc';
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(-16, 0); ctx.lineTo(10, 0); ctx.stroke();
        ctx.fillStyle = '#cbd5e1';
        ctx.beginPath(); ctx.moveTo(16, 0); ctx.lineTo(6, -4); ctx.lineTo(6, 4); ctx.closePath(); ctx.fill();
      } else {
        var r = ctx.createRadialGradient(x, y, 0, x, y, 16);
        r.addColorStop(0, 'rgba(255,240,180,1)');
        r.addColorStop(0.5, 'rgba(255,150,50,0.9)');
        r.addColorStop(1, 'rgba(255,80,0,0)');
        ctx.fillStyle = r;
        ctx.beginPath(); ctx.arc(x, y, 16, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    });
  }

  // A dropped weapon, drawn lying along +x around its grip.
  function drawProp(w) {
    ctx.lineCap = 'round';
    if (w === 'sword') {
      ctx.strokeStyle = '#e5e7eb'; ctx.lineWidth = 6;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(46, 0); ctx.stroke();
      ctx.strokeStyle = '#8b5a2b'; ctx.lineWidth = 6;
      ctx.beginPath(); ctx.moveTo(-12, 0); ctx.lineTo(0, 0); ctx.stroke();
      ctx.strokeStyle = '#facc15'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(0, -8); ctx.lineTo(0, 8); ctx.stroke();
    } else if (w === 'spear' || w === 'staff') {
      ctx.strokeStyle = '#8b5a2b'; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(-30, 0); ctx.lineTo(50, 0); ctx.stroke();
      ctx.fillStyle = w === 'spear' ? '#e5e7eb' : '#a855f7';
      ctx.beginPath();
      if (w === 'spear') { ctx.moveTo(66, 0); ctx.lineTo(50, -6); ctx.lineTo(50, 6); ctx.closePath(); }
      else ctx.arc(54, 0, 8, 0, Math.PI * 2);
      ctx.fill();
    } else if (w === 'club') {
      ctx.strokeStyle = '#7a4a22'; ctx.lineWidth = 8;
      ctx.beginPath(); ctx.moveTo(-14, 0); ctx.lineTo(20, 0); ctx.stroke();
      ctx.fillStyle = '#8b5a2b';
      ctx.beginPath(); ctx.ellipse(36, 0, 22, 12, 0, 0, Math.PI * 2); ctx.fill();
    } else if (w === 'bow') {
      ctx.strokeStyle = '#8b5a2b'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(0, 0, 26, -1.2, 1.2); ctx.stroke();
      ctx.strokeStyle = '#f1f5f9'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(Math.cos(-1.2) * 26, Math.sin(-1.2) * 26); ctx.lineTo(Math.cos(1.2) * 26, Math.sin(1.2) * 26); ctx.stroke();
    } else if (w === 'pick') {
      ctx.strokeStyle = '#8b5a2b'; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(-10, 0); ctx.lineTo(34, 0); ctx.stroke();
      ctx.strokeStyle = '#9ca3af'; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(34, -16); ctx.quadraticCurveTo(42, 0, 34, 16); ctx.stroke();
    }
  }

  function fdir_(u) { return u.side === 'player' ? 1 : -1; }
  // The most forward melee dummy of a side, or null when it has none on the field.
  function frontMelee(side) {
    var best = null, dir = side === 'player' ? 1 : -1;
    for (var i = 0; i < S.units.length; i++) {
      var o = S.units[i];
      if (o.side !== side || o.dead || o.rag || o.def.ranged || o.key === 'miner' || o.inside) continue;
      if (best === null || (o.x - best) * dir > 0) best = o.x;
    }
    return best;
  }

  function starPath(r) {
    ctx.beginPath();
    for (var i = 0; i < 10; i++) {
      var rr = i % 2 ? r * 0.45 : r, a = -Math.PI / 2 + i * Math.PI / 5;
      ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
    }
    ctx.closePath();
  }

  function drawFx() {
    S.fx.forEach(function (f) {
      var a = 1 - f.t / f.life;
      ctx.save();
      ctx.globalAlpha = Math.max(0, a);
      if (f.kind === 'text') {
        ctx.fillStyle = f.color;
        ctx.font = '700 26px Fredoka, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(f.text, f.x - S.cam, f.y);
      } else if (f.kind === 'comic') {
        var kc = f.t / f.life;
        var sc = kc < 0.15 ? 0.4 + kc / 0.15 * 0.9 : 1.3 - Math.min(0.3, (kc - 0.15) * 1.2);
        ctx.globalAlpha = kc > 0.7 ? 1 - (kc - 0.7) / 0.3 : 1;
        ctx.translate(f.x - S.cam, f.y - kc * 20);
        ctx.rotate(f.rot);
        ctx.scale(sc, sc);
        ctx.font = '900 44px Fredoka, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineJoin = 'round';
        ctx.lineWidth = 9;
        ctx.strokeStyle = '#2a1608';
        ctx.strokeText(f.text, 0, 0);
        ctx.fillStyle = '#ffd23f';
        ctx.fillText(f.text, 0, 0);
      } else if (f.kind === 'stuck') {
        ctx.globalAlpha = Math.min(1, a * 3);
        ctx.translate(f.x - S.cam, f.y);
        ctx.rotate(f.rot);
        ctx.strokeStyle = '#f8fafc';
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(-22, 0); ctx.lineTo(0, 0); ctx.stroke();
        ctx.fillStyle = '#ef4444';
        ctx.fillRect(-24, -3, 7, 6);
      } else if (f.kind === 'prop') {
        ctx.globalAlpha = Math.min(1, a * 4);
        ctx.translate(f.x - S.cam, f.y);
        ctx.rotate(f.rot);
        ctx.scale(f.scale, f.scale);
        drawProp(f.weapon);
      } else if (f.kind === 'star') {
        ctx.translate(f.x - S.cam, f.y);
        ctx.rotate(f.t * 9);
        starPath(f.r);
        ctx.fillStyle = f.color;
        ctx.fill();
      } else if (f.kind === 'frost') {
        var kf = f.t / f.life;
        ctx.strokeStyle = 'rgba(150,225,255,' + (1 - kf) + ')';
        ctx.lineWidth = 8 * (1 - kf) + 2;
        ctx.beginPath();
        ctx.arc(f.x - S.cam, f.y, f.r * (0.35 + kf * 0.75), 0, Math.PI * 2);
        ctx.stroke();
        var gf = ctx.createRadialGradient(f.x - S.cam, f.y, 0, f.x - S.cam, f.y, f.r);
        gf.addColorStop(0, 'rgba(190,240,255,' + (0.45 * (1 - kf)) + ')');
        gf.addColorStop(1, 'rgba(120,200,255,0)');
        ctx.fillStyle = gf;
        ctx.beginPath(); ctx.arc(f.x - S.cam, f.y, f.r, 0, Math.PI * 2); ctx.fill();
      } else if (f.kind === 'boom') {
        var k = f.t / f.life;
        ctx.strokeStyle = 'rgba(255,190,80,' + (1 - k) + ')';
        ctx.lineWidth = 6 * (1 - k) + 1;
        ctx.beginPath();
        ctx.arc(f.x - S.cam, f.y, f.r * (0.4 + k), 0, Math.PI * 2);
        ctx.stroke();
        var g = ctx.createRadialGradient(f.x - S.cam, f.y, 0, f.x - S.cam, f.y, f.r);
        g.addColorStop(0, 'rgba(255,230,150,' + (0.6 * (1 - k)) + ')');
        g.addColorStop(1, 'rgba(255,120,20,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(f.x - S.cam, f.y, f.r, 0, Math.PI * 2); ctx.fill();
      } else {
        ctx.fillStyle = f.color;
        ctx.beginPath();
        ctx.arc(f.x - S.cam, f.y, f.r * (f.kind === 'dust' ? (1 + f.t * 2) : 1), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    });
  }

  function render() {
    var lv = LEVELS[S.level];
    var sx = 0, sy = 0;
    if (shakeAmt > 0.2) { sx = rnd(-shakeAmt, shakeAmt); sy = rnd(-shakeAmt, shakeAmt) * 0.5; }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // letterbox bars continue the stage colours instead of a dark frame
    var bg = ctx.createLinearGradient(0, 0, 0, canvas.height / dpr);
    bg.addColorStop(0, lv.sky[0]);
    bg.addColorStop(0.7, lv.sky[1]);
    bg.addColorStop(1, lv.ground2);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, canvas.width / dpr, canvas.height / dpr);

    ctx.save();
    ctx.translate(view.ox + sx, view.oy + sy);
    ctx.scale(view.scale, view.scale);
    ctx.beginPath();
    ctx.rect(0, 0, VW, VH);
    ctx.clip();

    drawSky(lv);
    drawParallax(lv);
    drawGround(lv);
    MINES.forEach(function (m) {
      if (m.gem) { drawCrystal(PLAYER_X + m.off, false); drawCrystal(ENEMY_X - m.off, true); }
      else { drawMine(PLAYER_X + m.off, false); drawMine(ENEMY_X - m.off, true); }
    });
    if (S.state === 'play') drawRally();

    if (S.pStatue && S.eStatue) {
      // back rows walk behind the statues, front rows in front of them
      var order = S.units.slice().sort(function (a, b) { return (a.y - b.y) || (a.order - b.order); });
      order.forEach(function (u) { if (u.y < GROUND - 25) drawUnit(u); });
      drawStatue(S.pStatue, 'player');
      drawStatue(S.eStatue, 'enemy');
      drawTower();
      order.forEach(function (u) { if (u.y >= GROUND - 25) drawUnit(u); });
    }

    drawShots();
    drawFx();

    ctx.restore();

    // screen-space overlay: the spell target ring
    if (S.arming && S.pointer) {
      var apx = view.ox + (S.pointer.x - S.cam) * view.scale;
      var apy = view.oy + S.pointer.y * view.scale;
      ctx.save();
      ctx.strokeStyle = S.arming === 'freeze' ? 'rgba(150,225,255,0.9)' : S.arming === 'mend' ? 'rgba(140,240,150,0.9)' : S.arming === 'blast' ? 'rgba(255,130,50,0.95)' : 'rgba(255,210,63,0.9)';
      ctx.setLineDash([8, 8]);
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(apx, apy, SPELLS[S.arming].r * view.scale, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    drawMini();
    syncHud();
  }

  /* ------------------------------------------------------------------- HUD */
  function syncHud() {
    if (!el.gold) return;
    el.gold.textContent = Math.floor(S.gold);
    var pop = popCount();
    if (el.gems) el.gems.textContent = S.diamonds;
    el.pops.textContent = pop + '/' + POP_CAP;

    if (!S.pStatue || !S.eStatue) return;
    var p = Math.max(0, S.pStatue.hp / S.pStatue.max);
    var e = Math.max(0, S.eStatue.hp / S.eStatue.max);
    el.pHp.style.width = (p * 100) + '%';
    el.eHp.style.width = (e * 100) + '%';
    el.pHpT.textContent = Math.ceil(p * 100) + '%';
    el.eHpT.textContent = Math.ceil(e * 100) + '%';

    if (el.mFill) {
      el.mFill.style.width = (S.mana / MANA_MAX * 100) + '%';
      el.manaN.textContent = Math.floor(S.mana);
    }

    var mine = 0, theirs = 0, counts = {};
    S.units.forEach(function (u) {
      if (u.dead) return;
      if (u.side === 'player') { mine++; counts[u.key] = (counts[u.key] || 0) + 1; }
      else theirs++;
    });
    if (el.army) el.army.textContent = '⚔ ' + mine + ' : ' + theirs;

    if (el.buttons) {
      UNIT_ORDER.forEach(function (k) {
        var btn = el.buttons[k];
        if (!btn) return;
        btn.classList.toggle('no', S.gold < UNITS[k].cost || (UNITS[k].gem || 0) > S.diamonds);
        btn.classList.toggle('queue', S.queue.length && S.queue[0].key === k);
        var c = btn.querySelector('.badge');
        if (c) c.textContent = counts[k] || 0;
        var a = btn.querySelector('.auto');
        if (a) a.style.display = S.auto[k] ? '' : 'none';
      });
    }

    if (el.ctrlBtn) el.ctrlBtn.classList.toggle('on', !!S.ctrl);
    if (el.stanceBtn) {
      for (var sk in el.stanceBtn) el.stanceBtn[sk].classList.toggle('on', S.stance === sk);
    }
    if (el.spellBtn) {
      for (var pk in el.spellBtn) {
        var sb = el.spellBtn[pk], st = S.spells[pk];
        sb.classList.toggle('cd', st.cd > 0 || S.mana < SPELLS[pk].cost);
        sb.classList.toggle('on', S.arming === pk);
        var ct = sb.querySelector('.cdt');
        if (ct) {
          if (st.cd > 0) { ct.style.display = ''; ct.textContent = Math.ceil(st.cd); }
          else ct.style.display = 'none';
        }
      }
    }
    syncQueueStrip();
  }

  var qsign = '';
  function syncQueueStrip() {
    if (!el.qstrip) return;
    var sig = S.queue.map(function (q) { return q.key; }).join(',');
    if (sig !== qsign) {
      qsign = sig;
      el.qstrip.innerHTML = '';
      S.queue.forEach(function (q, i) {
        var d = document.createElement('button');
        d.className = 'qi';
        d.innerHTML = '<span>' + ICON[q.key] + '</span><i class="qf"></i>';
        d.title = 'Cancel ' + UNITS[q.key].name + ' (refund ' + UNITS[q.key].cost + ')';
        d.addEventListener('click', function () { cancelQueue(i); });
        el.qstrip.appendChild(d);
      });
    }
    var kids = el.qstrip.children;
    for (var i = 0; i < kids.length && i < S.queue.length; i++) {
      var bar = kids[i].querySelector('.qf');
      if (bar) bar.style.width = Math.min(100, (S.queue[i].t / S.queue[i].dur) * 100) + '%';
    }
  }

  function cancelQueue(i) {
    var q = S.queue[i];
    if (!q) return;
    S.queue.splice(i, 1);
    S.gold += UNITS[q.key].cost;
    S.diamonds += UNITS[q.key].gem || 0;
    qsign = '!';
    syncQueueStrip();
    showHint('Order cancelled — gold refunded');
  }

  function syncBar() {
    if (!el.bar) return;
    el.bar.innerHTML = '';
    el.buttons = {};
    UNIT_ORDER.forEach(function (k) {
      var def = UNITS[k];
      var b = document.createElement('button');
      b.className = 'u';
      b.title = def.tip;
      b.setAttribute('aria-label', 'Train ' + def.name + ' for ' + def.cost + ' gold');
      b.innerHTML = '<span class="key">' + def.hotkey + '</span>' +
        '<span class="nm">' + def.name + '</span>' +
        '<span class="cost"><i class="coin"></i>' + def.cost + (def.gem ? ' +' + def.gem + '💎' : '') + '</span>' +
        '<span class="qfill"></span>' +
        '<span class="badge">0</span>' +
        '<span class="auto" style="display:none">AUTO</span>';
      // little portrait of the unit, drawn from the same rig
      var thumb = document.createElement('canvas');
      thumb.className = 'ic';
      thumb.width = 48;
      thumb.height = 52;
      var g = thumb.getContext('2d');
      drawDummy(g, {
        x: 24, y: 50, scale: 0.29, facing: 1,
        team: TEAMS.player.body, teamDark: TEAMS.player.dark,
        skin: TEAMS.player.skin, hair: TEAMS.player.hair,
        weapon: def.weapon, metal: TEAMS.player.metal, wood: '#8b5a2b'
      }, k === 'miner' ? { lean: 0.2, armR: 0.4 } : { armR: -0.35, armL: 0.1 });
      b.insertBefore(thumb, b.querySelector('.nm'));
      b.addEventListener('click', function () { queueUnit(k); });
      b.addEventListener('contextmenu', function (ev) { ev.preventDefault(); toggleAuto(k); });
      el.bar.appendChild(b);
      el.buttons[k] = b;
    });
  }

  function toggleAuto(k) {
    S.auto[k] = !S.auto[k];
    showHint(S.auto[k] ? 'Auto-training ' + UNITS[k].name + ' — right-click again to stop' : 'Stopped auto-training ' + UNITS[k].name);
  }

  // Stance lines, spell buttons and the forge button live in one command panel.
  function buildCmd() {
    if (!el.cmd) return;
    el.cmd.innerHTML = '';
    el.stanceBtn = {};
    el.spellBtn = {};
    STANCES.forEach(function (s) {
      var b = document.createElement('button');
      b.className = 'cbtn';
      b.innerHTML = '<span class="ci">' + s.icon + '</span><span class="cl">' + s.name + '</span>';
      b.title = s.tip;
      b.addEventListener('click', function () { setStance(s.key); });
      el.cmd.appendChild(b);
      el.stanceBtn[s.key] = b;
    });
    var cb = document.createElement('button');
    cb.className = 'cbtn';
    cb.innerHTML = '<span class="ci">🎮</span><span class="cl">CONTROL</span>';
    cb.title = 'Take direct control of a dummy (F, or double-click one)';
    cb.addEventListener('click', toggleControl);
    el.cmd.appendChild(cb);
    el.ctrlBtn = cb;
    var sep = document.createElement('span');
    sep.className = 'cmdsep';
    el.cmd.appendChild(sep);
    Object.keys(SPELLS).forEach(function (k) {
      var sp = SPELLS[k];
      var b = document.createElement('button');
      b.className = 'cbtn';
      b.innerHTML = '<span class="ci">' + sp.icon + '</span><span class="cl">' + sp.cost + '</span><span class="cdt" style="display:none"></span>';
      b.title = sp.name + ' — ' + sp.tip + ' (' + sp.cost + ' mana)';
      b.addEventListener('click', function () { armSpell(k); });
      el.cmd.appendChild(b);
      el.spellBtn[k] = b;
    });
    var sep2 = document.createElement('span');
    sep2.className = 'cmdsep';
    el.cmd.appendChild(sep2);
    var fb = document.createElement('button');
    fb.className = 'cbtn small';
    fb.innerHTML = '<span class="ci">⚒️</span><span class="cl">FORGE</span>';
    fb.title = 'Spend gold on upgrades (G)';
    fb.addEventListener('click', toggleShop);
    el.cmd.appendChild(fb);
  }

  function toggleShop() {
    if (!el.shop) return;
    var open = el.shop.style.display === 'none';
    el.shop.style.display = open ? '' : 'none';
    if (open) renderShop();
  }

  function renderShop() {
    if (!el.upRow) return;
    el.upRow.innerHTML = '';
    UPGRADES.forEach(function (up) {
      var lvl = S.upg[up.key];
      var maxed = lvl >= up.cost.length;
      var cost = maxed ? 0 : up.cost[lvl];
      var b = document.createElement('button');
      b.className = 'up' + (maxed ? ' max' : (S.gold < cost ? ' no' : ''));
      var pips = '';
      for (var i = 0; i < up.cost.length; i++) pips += '<span class="pip' + (i < lvl ? ' f' : '') + '"></span>';
      b.innerHTML = '<b>' + up.name + '</b><small>' + up.tip + '</small>' +
        '<div class="pips">' + pips + '</div>' +
        '<small>' + (maxed ? 'MAXED' : '<i class="coin"></i>' + cost + ' • level ' + (lvl + 1) + '/3') + '</small>';
      b.disabled = maxed;
      b.addEventListener('click', function () { buyUpgrade(up.key); });
      el.upRow.appendChild(b);
    });
  }

  function buyUpgrade(key) {
    var up = UPGRADES.filter(function (u) { return u.key === key; })[0];
    var lvl = S.upg[key];
    if (lvl >= up.cost.length) return;
    var cost = up.cost[lvl];
    if (S.gold < cost) { showHint('Need ' + cost + ' gold for ' + up.name); return; }
    S.gold -= cost;
    S.upg[key] = lvl + 1;
    showHint(up.name + ' → level ' + S.upg[key]);
    renderShop();
  }

  /* ----------------------------------------------------------------- input */
  function screenToWorld(cx, cy) {
    var r = canvas.getBoundingClientRect();
    var sx = cx - r.left, sy = cy - r.top;
    return { sx: sx, sy: sy, x: (sx - view.ox) / view.scale + S.cam, y: (sy - view.oy) / view.scale };
  }

  function unitAt(wx, wy) {
    var best = null, bd = 1e9;
    S.units.forEach(function (u) {
      if (u.dead || u.rag || u.side !== 'player' || u.key === 'miner') return;
      var d = Math.abs(u.x - wx);
      // the body spans from the feet (u.y) up about 130px
      if (wy != null && (wy > u.y + 20 || wy < u.y - 140 * u.scale)) return;
      if (d < 34 * u.scale * 1.7 && d < bd) { bd = d; best = u; }
    });
    return best;
  }

  function showHint(text) {
    if (!el.hint) return;
    el.hint.textContent = text;
    el.hint.classList.add('show');
    S.hintT = 2.2;
  }

  /* ---------------------------------------------------------------- battle */
  function startBattle(levelIndex) {
    S.starts = (S.starts || 0) + 1;
    S.level = levelIndex;
    var lv = LEVELS[levelIndex];
    S.state = 'play';
    S.t = 0;
    S.gold = 380;
    S.enemyGold = 40;
    S.eNext = null;
    S.rate = lv.rate;
    S.mult = lv.mult;
    S.pool = lv.pool;
    S.units = [];
    S.shots = [];
    S.fx = [];
    S.queue = [];
    S.enemyQueue = [];
    S.cam = 0;
    S.camManual = 0;
    S.stance = 'defend';
    S.arming = null;
    S.mana = 40;
    S.endT = 0;
    S.spells = { volley: { cd: 0 }, freeze: { cd: 0 }, mend: { cd: 0 }, blast: { cd: 0 } };
    S.upg = { mine: 0, blades: 0, armor: 0 };
    S.auto = {};
    S.ctrl = null;
    S.pad = {};
    S.mouseAtk = false;
    S.eStance = 'defend';
    S.eWave = 4 + Math.floor(S.level / 2);
    S.diamonds = 0;
    S.inside = [];
    S.tower = [];
    S.rallyX = LINE_DEFEND;
    S.hitStop = 0;
    document.body.classList.remove('ctrl');
    qsign = '';
    S.pStatue = { x: PLAYER_X, hp: lv.statue, max: lv.statue };
    S.eStatue = { x: ENEMY_X, hp: lv.statue, max: lv.statue };
    S.enemyHead = ART[lv.head] || null;

    for (var i = 0; i < 3; i++) makeUnit('player', 'miner', true);
    makeUnit('player', 'sword', true);
    for (var em = 0; em < 2 + Math.floor(levelIndex / 3); em++) makeUnit('enemy', 'miner', true);
    makeUnit('enemy', 'sword', true);
    el.menu.style.display = 'none';
    el.over.style.display = 'none';
    if (el.shop) el.shop.style.display = 'none';
    el.dock.classList.add('show');
    syncBar();
    buildCmd();
    showHint('Build diggers for gold, then an army. Press 🎮 to fight with one yourself!');
    document.body.classList.add('playing');
  }

  // The statue topples as a giant stone ragdoll and the losing army is flung
  // into the air; the result card waits until the show is over.
  function endBattle(win) {
    if (S.state !== 'play') return;
    S.state = win ? 'win' : 'lose';
    if (win) S.cleared[S.level] = true;
    releaseControl(true);
    S.arming = null;
    el.dock.classList.remove('show');
    if (el.shop) el.shop.style.display = 'none';

    var side = win ? 'enemy' : 'player';
    var st = win ? S.eStatue : S.pStatue;
    var away = win ? 1 : -1;
    st.hp = 0;
    st.rag = Ragdoll.fromPose(st.x, GROUND, 1.9, win ? -1 : 1, statuePose(side));
    st.rag.groundY = GROUND + 4;
    st.rag.minX = 10;
    st.rag.maxX = WORLD_W - 10;
    // the statue tips back toward the attackers, so the fall stays on screen
    st.rag.push(-away * 260, -360, -away * 2.4);
    S.fx.push({ kind: 'boom', x: st.x, y: GROUND - 120, life: 0.6, t: 0, r: 220 });
    puff(st.x, GROUND, 24, '#c9ced6');
    S.units.forEach(function (u) {
      if (u.dead || u.side !== side) return;
      var d = (u.x - st.x) * away >= 0 ? 1 : -1;
      killUnit(u, { vx: away * rnd(200, 520) + d * 80, vy: rnd(-900, -500), spin: rnd(-8, 8) });
    });
    shake(14);
    sfx('boom');
    S.endT = 1.8;
  }

  function showOver() {
    var win = S.state === 'win';
    el.oT.textContent = win ? 'VICTORY!' : 'DEFEAT';
    el.oS.innerHTML = win
      ? 'The ' + LEVELS[S.level].name + ' dummy is rubble. Your horde grows.'
      : 'Your statue is scrap. Build more diggers, then more swords, and try again.';
    el.oNext.style.display = win && S.level < LEVELS.length - 1 ? '' : 'none';
    el.over.style.display = '';
    renderNations();
    sfx(win ? 'win' : 'lose');
  }

  function renderNations() {
    var host = el.nations;
    host.innerHTML = '';
    LEVELS.forEach(function (lv, i) {
      var d = document.createElement('button');
      d.className = 'nat' + (i === S.level ? ' on' : '') + (S.cleared[i] ? ' done' : '');
      d.innerHTML = '<img alt="' + lv.name + '" src="assets/parts/' + lv.head + '.png"><small>' + lv.name + '</small>';
      d.addEventListener('click', function () {
        S.level = i;
        Array.prototype.forEach.call(host.children, function (c, j) { c.classList.toggle('on', j === i); });
      });
      host.appendChild(d);
    });
  }

  /* --------------------------------------------------------------- input */
  // Held arrow/A/D keys scroll smoothly; the old handler moved 13px per key repeat.
  var PAN_KEYS = { a: -1, ArrowLeft: -1, d: 1, ArrowRight: 1 };
  var CTRL_KEYS = { ' ': 1, j: 1, J: 1, k: 1, K: 1, s: 1, S: 1, ArrowDown: 1, A: 1, D: 1 };
  var keys = {};

  function bindInput() {
    window.addEventListener('keyup', function (e) { delete keys[e.key]; });
    window.addEventListener('blur', function () { keys = {}; });
    el.play.addEventListener('click', function () { startBattle(S.level); });
    el.oMenu.addEventListener('click', function () {
      S.state = 'menu';
      el.over.style.display = 'none';
      el.menu.style.display = '';
      el.dock.classList.remove('show');
    });
    el.oNext.addEventListener('click', function () { startBattle(Math.min(LEVELS.length - 1, S.level + 1)); });

    window.addEventListener('keydown', function (e) {
      if (e.key >= '1' && e.key <= '6') {
        var k = UNIT_ORDER[parseInt(e.key, 10) - 1];
        if (k) queueUnit(k);
      }
      if (PAN_KEYS[e.key] || CTRL_KEYS[e.key]) keys[e.key] = true;
      if (e.key === 'f' || e.key === 'F') toggleControl();
      var stKey = { z: 'attack', x: 'defend', c: 'retreat', v: 'retreat', b: 'stop' }[e.key];
      if (stKey) setStance(stKey);
      if (e.key === 'q') armSpell('volley');
      if (e.key === 'w') armSpell('freeze');
      if (e.key === 'e') armSpell('mend');
      if (e.key === 'r') armSpell('blast');
      if (e.key === 'g') toggleShop();
      if (e.key === 'Escape') {
        releaseControl();
        S.arming = null;
        if (el.shop) el.shop.style.display = 'none';
      }
    });

    // Mouse: drag (either button) scrolls, double-click a dummy to take control of it.
    var ptr = null;
    canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });

    canvas.addEventListener('pointerdown', function (e) {
      var p = screenToWorld(e.clientX, e.clientY);
      S.pointer = { x: p.x, y: p.y };
      if (S.state !== 'play') return;
      if (!S.ctrl && !S.arming && e.button !== 2 && Math.abs(p.x - S.rallyX) < 40 && p.y > GROUND - 240 && p.y < GROUND + 20) {
        ptr = { mode: 'rally', cx: e.clientX, cy: e.clientY, moved: false, wx: p.x };
        if (S.stance !== 'defend') setStance('defend');
        if (!S.rallyHelp) { S.rallyHelp = true; showHint('Drag the flag: your army holds the line there'); }
        canvas.setPointerCapture(e.pointerId);
        return;
      }
      // Touch: drag to scroll, double-tap a dummy to take control of it.
      if (e.pointerType === 'touch') {
        S.touch = true;
        var th = unitAt(p.x, p.y);
        if (th && S.lastTap && S.lastTap.u === th && performance.now() - S.lastTap.t < 380) {
          takeControl(th);
          S.lastTap = null;
          return;
        }
        S.lastTap = th ? { u: th, t: performance.now() } : null;
        if (S.arming) {
          if (castSpell(S.arming, p.x)) S.arming = null;
          return;
        }
        if (!S.touchHelp) { S.touchHelp = true; showHint('Drag to scroll, double-tap a dummy to control it'); }
        ptr = { mode: 'pan', cx: e.clientX, cy: e.clientY, moved: false, wx: p.x, button: 0, touch: true };
        canvas.setPointerCapture(e.pointerId);
        return;
      }
      if (e.button === 2) {
        ptr = { mode: 'pan', cx: e.clientX, cy: e.clientY, moved: false, wx: p.x, button: 2 };
        canvas.setPointerCapture(e.pointerId);
        return;
      }
      if (S.arming) {
        if (castSpell(S.arming, p.x)) S.arming = null;
        return;
      }
      if (S.ctrl) {
        // controlling: left click swings (hold to keep swinging)
        S.mouseAtk = true;
        ptr = { mode: 'atk', cx: e.clientX, cy: e.clientY, moved: false, wx: p.x, button: 0 };
        canvas.setPointerCapture(e.pointerId);
        return;
      }
      var hit = unitAt(p.x, p.y);
      if (hit && e.detail >= 2) { takeControl(hit); return; }
      ptr = { mode: 'pan', cx: e.clientX, cy: e.clientY, moved: false, wx: p.x, button: 0 };
      canvas.setPointerCapture(e.pointerId);
    });

    canvas.addEventListener('pointermove', function (e) {
      var p = screenToWorld(e.clientX, e.clientY);
      S.pointer = { x: p.x, y: p.y };
      if (!ptr) return;
      if (Math.abs(e.clientX - ptr.cx) > 5 || Math.abs(e.clientY - ptr.cy) > 5) ptr.moved = true;
      if (ptr.mode === 'rally') {
        S.rallyX = clamp(p.x, PLAYER_X + 200, WORLD_W * 0.6);
      } else if (ptr.mode === 'pan') {
        var ddx = e.clientX - ptr.cx;
        ptr.cx = e.clientX;
        ptr.cy = e.clientY;
        S.cam = clamp(S.cam - ddx / view.scale, 0, WORLD_W - VW);
        S.camManual = 3;
      }
    });

    canvas.addEventListener('pointerup', function () {
      S.mouseAtk = false;
      if (!ptr) return;
      ptr = null;
    });
    canvas.addEventListener('pointercancel', function () { ptr = null; S.mouseAtk = false; });
    bindPad();

    window.addEventListener('keydown', function (e) {
      if (e.key === 'a' || e.key === 'ArrowLeft' || e.key === 'd' || e.key === 'ArrowRight') e.preventDefault();
      if (S.ctrl && (e.key === ' ' || e.key === 'ArrowDown' || e.key === 'ArrowUp')) e.preventDefault();
    });
  }

  // On-screen pad for direct control (touch screens): hold to move, attack, block.
  function bindPad() {
    var pad = document.getElementById('pad');
    if (!pad) return;
    Array.prototype.forEach.call(pad.querySelectorAll('[data-pad]'), function (b) {
      var k = b.getAttribute('data-pad');
      function on(ev) {
        ev.preventDefault();
        if (k === 'exit') { releaseControl(); return; }
        S.pad[k] = true;
        b.classList.add('down');
        if (b.setPointerCapture && ev.pointerId != null) { try { b.setPointerCapture(ev.pointerId); } catch (e) { /* gone */ } }
      }
      function off() { S.pad[k] = false; b.classList.remove('down'); }
      b.addEventListener('pointerdown', on);
      b.addEventListener('pointerup', off);
      b.addEventListener('pointercancel', off);
      b.addEventListener('lostpointercapture', off);
      b.addEventListener('contextmenu', function (ev) { ev.preventDefault(); });
    });
  }

  function resize() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    var w = document.getElementById('stage').clientWidth;
    var h = document.getElementById('stage').clientHeight;
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
    canvas.style.width = w + 'px';
    canvas.style.height = h + 'px';
    var scale = Math.min(w / VW, h / VH);
    view.scale = scale;
    view.ox = (w - VW * scale) / 2;
    view.oy = (h - VH * scale) / 2;
    if (el.dock) document.documentElement.style.setProperty('--dockh', (el.dock.offsetHeight || 140) + 'px');
  }

  // Re-fit, then draw once: a resized canvas is blank until the next frame,
  // and the loop may be frozen.
  function refit() {
    resize();
    if (S.pStatue || S.state === 'menu') render();
  }

  // Stop the clock in place while the player is away; any return carries on.
  var frozen = false;
  function freeze() { frozen = true; keys = {}; S.pad = {}; S.mouseAtk = false; }
  function thaw() {
    if (document.hidden) return;
    if (frozen) { frozen = false; last = 0; }
  }

  /* ------------------------------------------------------------------ loop */
  var last = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    if (frozen) { last = 0; return; }
    var dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
    last = now;
    // a slow frame is split into small steps so fast bodies do not tunnel
    if (S.hitStop > 0) { S.hitStop -= dt; dt *= 0.15; }
    while (dt > 0) {
      var h = Math.min(dt, 1 / 30);
      tick(h);
      dt -= h;
    }
    render();
  }

  function tick(dt) {
    if (S.state !== 'play' && S.state !== 'win' && S.state !== 'lose') return;
    var pan = 0;
    for (var pk in keys) pan += PAN_KEYS[pk] || 0;
    if (pan && S.state === 'play' && !S.ctrl) { S.cam += clamp(pan, -1, 1) * 900 * dt; S.camManual = 3; }
    if (S.state === 'play') {
      S.t += dt;
      S.mana = Math.min(MANA_MAX, S.mana + MANA_REGEN * dt);
      for (var sk2 in S.spells) {
        if (S.spells[sk2].cd > 0) S.spells[sk2].cd = Math.max(0, S.spells[sk2].cd - dt);
      }
      autoTrain();
      updateQueue(dt);
      updateAI(dt);
      updateUnits(dt);
      enterStatue();
      updateTower(dt);
      updateShots(dt);
      if (S.ctrl && S.ctrl.dead) { releaseControl(true); showHint('Your dummy fell! Press 🎮 to take another'); }
    } else if (S.endT > 0) {
      S.endT -= dt;
      if (S.endT <= 0) showOver();
    }
    updateRagdolls(dt);
    var stones = [S.pStatue, S.eStatue];
    for (var si = 0; si < 2; si++) if (stones[si] && stones[si].rag) stones[si].rag.update(dt);
    updateFx(dt);
    updateCamera(dt);
    shakeAmt *= Math.pow(0.001, dt);
    S.cam = clamp(S.cam, 0, WORLD_W - VW);
    if (S.hintT > 0) { S.hintT -= dt; if (S.hintT <= 0) el.hint.classList.remove('show'); }
  }

  // Debug/verification hook: lets a test harness advance the battle deterministically.
  window.__dummiesSiege = {
    state: S,
    tick: function (dt, draw) { tick(dt); if (draw !== false) render(); },
    start: startBattle,
    queue: queueUnit,
    stance: setStance,
    cast: castSpell,
    upgrade: buyUpgrade,
    control: function (u) { if (u) takeControl(u); else toggleControl(); return S.ctrl; },
    release: releaseControl,
    end: endBattle
  };

  /* ------------------------------------------------------------------ boot */
  function boot() {
    canvas = document.getElementById('c');
    ctx = canvas.getContext('2d');
    el = {
      gold: document.getElementById('gold'),
      pops: document.getElementById('pops'),
      gems: document.getElementById('gems'),
      pHp: document.getElementById('pHp'),
      eHp: document.getElementById('eHp'),
      pHpT: document.getElementById('pHpT'),
      eHpT: document.getElementById('eHpT'),
      bar: document.getElementById('bar'),
      dock: document.getElementById('dock'),
      cmd: document.getElementById('cmd'),
      qstrip: document.getElementById('qstrip'),
      shop: document.getElementById('shop'),
      upRow: document.getElementById('upRow'),
      shopClose: document.getElementById('shopClose'),
      manaN: document.getElementById('manaN'),
      mFill: document.getElementById('mFill'),
      army: document.getElementById('army'),
      hint: document.getElementById('hint'),
      menu: document.getElementById('menu'),
      over: document.getElementById('over'),
      oT: document.getElementById('oT'),
      oS: document.getElementById('oS'),
      oNext: document.getElementById('oNext'),
      oMenu: document.getElementById('oMenu'),
      nations: document.getElementById('nations'),
      play: document.getElementById('play')
    };

    loadArt().then(function () {
      renderNations();
      buildCmd();
      syncBar();
      bindInput();
      if (el.shopClose) el.shopClose.addEventListener('click', function () { el.shop.style.display = 'none'; });
      resize();
      window.addEventListener('resize', refit);
      window.addEventListener('orientationchange', function () { setTimeout(refit, 120); });
      if (window.visualViewport) window.visualViewport.addEventListener('resize', refit);
      document.addEventListener('visibilitychange', function () { if (document.hidden) freeze(); else thaw(); });
      window.addEventListener('blur', freeze);
      window.addEventListener('pagehide', freeze);
      document.addEventListener('freeze', freeze);
      window.addEventListener('focus', thaw);
      window.addEventListener('pageshow', thaw);
      document.addEventListener('pointerdown', thaw, true);
      document.addEventListener('keydown', thaw, true);
      requestAnimationFrame(frame);
    }).catch(function (err) {
      el.nations.innerHTML = '<p style="color:#b91c1c">' + err.message + '</p>';
      console.error(err);
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
