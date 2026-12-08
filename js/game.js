/* Battle logic: economy, army, combat, AI, camera and rendering. */
(function () {
  'use strict';

  var VW = 1600, VH = 900, GROUND = 650;
  var WORLD_W = 2600;
  var MINE_X = 120, PLAYER_X = 300, ENEMY_X = 2330;
  var POP_CAP = 20;
  var SPEED = 2.2;           // units cross the field at a playable pace
  var DEPOSIT = 18;          // gold per miner trip
  var TRAIN = { miner: 1.7, sword: 1.9, archer: 2.2, spear: 2.6, mage: 3.4, giant: 4.5 };
  var STRIDE = 104;          // world px covered by one full walk cycle at scale 1
  var ICON = { miner: '⛏️', sword: '⚔️', archer: '🏹', spear: '🛡️', mage: '🔮', giant: '🪵' };

  var MANA_MAX = 100;
  var MANA_REGEN = 3.4;
  var SPELLS = {
    volley: { name: 'Arrow Volley', cost: 45, cd: 13, icon: '🏹', r: 130, tip: 'Rain arrows on a spot' },
    freeze: { name: 'Cold Snap', cost: 35, cd: 16, icon: '❄️', r: 170, tip: 'Freeze enemies in an area' },
    mend: { name: 'Mend', cost: 40, cd: 18, icon: '✚', r: 190, tip: 'Heal your army, repair your statue' }
  };
  var STANCES = [
    { key: 'attack', name: 'ATTACK', icon: '⚔️', tip: 'March on the enemy statue (Z)' },
    { key: 'defend', name: 'DEFEND', icon: '🛡️', tip: 'Hold the middle and intercept (X)' },
    { key: 'garrison', name: 'GARRISON', icon: '🏰', tip: 'Fall back behind your statue (C)' },
    { key: 'retreat', name: 'RETREAT', icon: '↩️', tip: 'Run home and regroup (V)' },
    { key: 'stop', name: 'STOP', icon: '✋', tip: 'Halt the army where it stands (B)' }
  ];
  var UPGRADES = [
    { key: 'mine', name: 'Sharp Picks', tip: '+4 gold per mining trip', cost: [200, 350, 550] },
    { key: 'blades', name: 'Honed Blades', tip: '+12% damage from every dummy', cost: [200, 350, 550] },
    { key: 'armor', name: 'Dummy Armor', tip: '-8% damage taken', cost: [200, 350, 550] }
  ];
  // where a defensive stance parks the army
  var LINE_DEFEND = PLAYER_X + 470;
  var LINE_GARRISON = PLAYER_X - 44;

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
    stance: 'attack', sel: [], marquee: null, pointer: null, arming: null,
    mana: 40,
    spells: { volley: { cd: 0 }, freeze: { cd: 0 }, mend: { cd: 0 } },
    upg: { mine: 0, blades: 0, armor: 0 },
    auto: {}
  };

  var canvas, ctx, dpr = 1, view = { scale: 1, ox: 0, oy: 0 };
  var el = {};

  /* ---------------------------------------------------------------- utils */
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function approach(v, target, dt) { return v + (target - v) * Math.min(1, dt * 10); }

  // Walk outward from the gate until there is a clear patch of ground, so a new
  // dummy never materialises inside its neighbour (and never gets shoved backwards).
  function freeSpawnX(side, baseX, dir) {
    for (var i = 0; i < 16; i++) {
      var cand = baseX + dir * i * 26;
      var clear = true;
      for (var j = 0; j < S.units.length; j++) {
        var o = S.units[j];
        if (o.dead || o.side !== side) continue;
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
    var x = side === 'player'
      ? freeSpawnX('player', PLAYER_X + 56, 1)
      : freeSpawnX('enemy', ENEMY_X - 56, -1);
    var u = {
      side: side, key: key, def: def,
      x: x, y: GROUND + rnd(-2, 6),
      hp: hp, maxHp: hp, dmg: def.dmg * m,
      speed: def.speed * SPEED, scale: def.scale,
      facing: side === 'player' ? 1 : -1,
      state: key === 'miner' ? 'toMine' : 'march',
      clip: 'walk', clipT: rnd(0, 0.6), hitDone: false,
      atkCd: rnd(0.2, 0.7), animT: rnd(0, 1), walkPhase: Math.random(), stun: 0,
      mineT: 0, carry: 0, dead: false, deathT: 0,
      flash: 0, dustT: 0, order: Math.random(),
      cmd: null, slow: 0, sel: false
    };
    if (key === 'miner' && side === 'player') u.state = 'toMine';
    if (key === 'miner' && side === 'enemy') u.state = 'march';
    S.units.push(u);
    if (!silent) puff(x, GROUND, 8, side === 'player' ? '#cfe6ff' : '#ffd3cf');
    return u;
  }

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

  function canQueue(key) {
    if (S.state !== 'play') return false;
    var pop = S.units.filter(function (u) { return u.side === 'player' && !u.dead; }).length + S.queue.length;
    if (pop >= POP_CAP) return false;
    if (key === 'miner') {
      var miners = S.units.filter(function (u) { return u.side === 'player' && u.key === 'miner' && !u.dead; }).length;
      if (miners + countQueued('miner') >= UNITS.miner.limit) return false;
    }
    return true;
  }

  function queueUnit(key, silent) {
    var def = UNITS[key];
    if (S.state !== 'play') return;
    if (!canQueue(key)) {
      if (!silent) {
        var pop = S.units.filter(function (u) { return u.side === 'player' && !u.dead; }).length + S.queue.length;
        showHint(pop >= POP_CAP ? 'Population full — ' + POP_CAP + ' dummies max' : 'Digger limit reached');
      }
      return;
    }
    if (!spend(def.cost)) { if (!silent) showHint('Not enough gold for ' + def.name); return; }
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
      if (S.gold < UNITS[k].cost || !canQueue(k)) continue;
      queueUnit(k, true);
    }
  }

  function countQueued(key) {
    return S.queue.filter(function (q) { return q.key === key; }).length;
  }

  /* ---------------------------------------------------------------- units */
  function clipDur(name) { return (CLIPS[name] || CLIPS.idle).dur; }

  // Upgrades are battle-only modifiers, applied when damage is dealt or taken.
  function dmgOf(u) { return u.dmg * (1 + (u.side === 'player' ? 0.12 * S.upg.blades : 0)); }
  function armorOf(u) { return Math.min(0.6, (u.def.armor || 0) + (u.side === 'player' ? 0.08 * S.upg.armor : 0)); }
  function spd(u) { return u.speed * (u.slow > 0 ? 0.45 : 1); }

  function setClip(u, name) { u.clip = name; u.clipT = 0; u.hitDone = false; }

  function nearestFoe(u) {
    var best = null, bd = 1e9;
    for (var i = 0; i < S.units.length; i++) {
      var o = S.units[i];
      if (o.dead || o.side === u.side) continue;
      var d = Math.abs(o.x - u.x);
      if (d < bd) { bd = d; best = o; }
    }
    return best;
  }

  function foeStatue(u) { return u.side === 'player' ? S.eStatue : S.pStatue; }

  function tryAttack(u, target, dist) {
    var def = u.def;
    if (u.atkCd > 0) return;
    if (u.stun > 0) return;
    setClip(u, def.ranged ? 'shoot' : (Math.random() < 0.35 ? 'attack2' : 'attack'));
    u.atkCd = def.atk * (u.slow > 0 ? 2 : 1);
    u.target = target;
    u.facing = target ? (target.x > u.x ? 1 : -1) : u.facing;
  }

  function applyHit(u) {
    var def = u.def;
    var target = u.target;
    if (!target) return;
    if (target.dead || target.hp <= 0) { u.target = null; return; }
    var dist = Math.abs(target.x - u.x);
    // Statues are wide, so their attack range is measured from the statue's rim.
    var reach = target.def ? def.range * 1.35 + 26 : 340;

    if (def.ranged) {
      launchShot(u, target);
      return;
    }
    if (dist > reach) return;

    // Statues are plain hp boxes: no rig, no hit reaction.
    if (!target.def) {
      target.hp -= dmgOf(u);
      spark(target.x, GROUND - 100, '#fff0b8');
      shake(3);
      if (target.hp <= 0) endBattle(target === S.eStatue);
      return;
    }

    var dmg = dmgOf(u);
    hitUnit(target, dmg, u);
    if (def.aoe) {
      S.units.forEach(function (o) {
        if (o === target || o.dead || o.side === u.side) return;
        if (Math.abs(o.x - target.x) <= def.aoe) hitUnit(o, dmg * 0.6, u);
      });
      puff(target.x, GROUND, 6, u.side === 'player' ? '#cfe6ff' : '#ffd3cf');
      shake(6);
    }
  }

  function hitUnit(t, raw, from) {
    if (t.dead) return;
    t.hp -= raw * (1 - armorOf(t));
    t.flash = 0.16;
    // A flinch must not cancel a swing that is already in the air: otherwise the
    // dummy that gets tapped first can never finish an attack, and every 1v1 turns
    // into a coin flip decided by who was hit 0.2s earlier.
    var swinging = t.clip === 'attack' || t.clip === 'attack2' || t.clip === 'shoot';
    if (!swinging && t.state !== 'mining' && t.hp > 0) {
      setClip(t, 'hit');
      t.stun = 0.28;
    } else if (swinging) {
      t.stun = Math.min(t.stun, 0.05);
    }
    spark(t.x, GROUND - 70 * t.scale, from && from.side === 'player' ? '#ffe9b0' : '#ff9c8f');
    if (t.hp <= 0) killUnit(t);
  }

  function killUnit(t) {
    t.dead = true;
    t.hp = 0;
    t.state = 'dead';
    setClip(t, 'fall');
    t.deathT = 0;
    puff(t.x, GROUND, 10, '#d8d0be');
  }

  function launchShot(u, target) {
    var fromX = u.x + u.facing * 26;
    var fromY = GROUND - 96 * u.scale;
    var tx = target.x, ty = GROUND - 70 * (target.scale || 0.62);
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
      dmg: dmgOf(u), aoe: u.def.aoe || 0, life: 3.5, t: 0, spin: 0
    });
    if (u.key === 'archer') S.fx.push({ kind: 'dust', x: fromX, y: fromY, vx: 0, vy: 0, life: 0.15, t: 0, r: 6, color: '#fff' });
  }

  // Walk a dummy toward a ground position, stopping if a comrade blocks the way.
  function walkTo(u, tx, dt) {
    var dir = tx > u.x ? 1 : -1;
    var left = Math.abs(tx - u.x);
    if (left < 2) return false;
    for (var j = 0; j < S.units.length; j++) {
      var o = S.units[j];
      if (o === u || o.dead || o.side !== u.side) continue;
      var gap = (o.x - u.x) * dir;
      if (gap > 0 && gap < 58 && Math.abs(o.y - u.y) < 26) return false;
    }
    var mv = Math.min(spd(u) * dt, left);
    u.x += dir * mv;
    u.walkPhase += mv / (STRIDE * u.scale);
    u.facing = dir;
    if (u.clip !== 'attack' && u.clip !== 'attack2' && u.clip !== 'shoot' && u.clip !== 'hit') setClip(u, 'walk');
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
      u.clipT += dt;

      if (u.dead) {
        u.deathT += dt;
        if (u.deathT > 4.2) u.gone = true;
        continue;
      }
      if (u.walkPhase == null) u.walkPhase = Math.random();

      if (u.clip === 'attack' || u.clip === 'attack2' || u.clip === 'shoot') {
        var clip = CLIPS[u.clip];
        if (!u.hitDone && u.clipT >= clip.dur * clip.hitAt) { u.hitDone = true; applyHit(u); }
        if (u.clipT >= clip.dur) setClip(u, 'idle');
      } else if (u.clip === 'hit') {
        if (u.clipT >= CLIPS.hit.dur) setClip(u, 'idle');
      }

      if (u.key === 'miner' && u.side === 'player') { updateMiner(u, dt); continue; }

      var foe = nearestFoe(u);
      var statue = foeStatue(u);

      // A direct order from the player outranks the army stance until it is done.
      if (u.cmd) {
        if (u.cmd.type === 'attack') {
          if (!u.cmd.target || u.cmd.target.dead || u.cmd.target.hp <= 0) u.cmd = null;
          else foe = u.cmd.target;
        } else if (u.cmd.type === 'move') {
          if (Math.abs(u.x - u.cmd.x) < 14) u.cmd = null;
          else {
            walkTo(u, u.cmd.x, dt);
            // still loose a shot at anything that steps into range on the way
            if (u.atkCd <= 0 && u.stun <= 0 && foe && Math.abs(foe.x - u.x) <= u.def.range + 12) {
              u.facing = foe.x > u.x ? 1 : -1;
              u.target = foe;
              tryAttack(u, foe, 0);
            }
            continue;
          }
        }
      }

      // How far a dummy will leave its post to chase. Attack roams the map;
      // the defensive stances only step out to meet what comes near them.
      var leash = u.side === 'player'
        ? (S.stance === 'attack' ? 1e9
          : S.stance === 'defend' ? 430
            : S.stance === 'garrison' ? 250
              : S.stance === 'stop' ? 70 : 90)
        : 1e9;
      var chasing = foe && Math.abs(foe.x - u.x) <= u.def.range + leash;
      var target = chasing ? foe : null;

      if (!target && u.side === 'player' && S.stance !== 'attack') {
        // Hold the line: walk to the stance's post, then stand there.
        var holdX = S.stance === 'defend' ? LINE_DEFEND
          : S.stance === 'garrison' ? LINE_GARRISON
            : S.stance === 'retreat' ? PLAYER_X + 24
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

      // Close in until the standing distance. Swings are allowed inside hitReach
      // while standing still, or when a comrade blocks the way (that is how the
      // back ranks reach a statue) — never while the dummy is still walking in.
      // The two thresholds overlap by 6px on purpose: a gap between "too far to
      // hit" and "close enough to stop" makes the whole army freeze one pixel
      // out of reach of whatever is in front of it.
      var stepped = false;
      if (dist > stopReach + 6) {
        stepped = walkTo(u, target.x + (target.x > u.x ? -stopReach : stopReach), dt);
        if (!stepped && u.clip === 'walk') setClip(u, 'idle');
      } else if (u.clip === 'walk') {
        setClip(u, 'idle');
      }
      if (dist <= hitReach + 6 && !stepped && u.atkCd <= 0 && u.stun <= 0) {
        u.target = target;
        tryAttack(u, target, dist);
      }
    }

    // Hard spacing pass: two dummies on one side never share the same patch of
    // ground. The one that is busy fighting keeps its footing, the other gives way.
    for (i = 0; i < S.units.length; i++) {
      u = S.units[i];
      if (u.dead) continue;
      for (var k = i + 1; k < S.units.length; k++) {
        var v = S.units[k];
        if (v.dead || v.side !== u.side) continue;
        var gapNeeded = 42 * (u.def.scale + v.def.scale) * 0.5 + 12;
        var dx = v.x - u.x;
        if (Math.abs(dx) >= gapNeeded || Math.abs(v.y - u.y) > 24) continue;
        var overlap = gapNeeded - Math.abs(dx);
        var sgn = (dx || (v.order - u.order) || 1) > 0 ? 1 : -1;
        var uBusy = u.clip === 'attack' || u.clip === 'attack2' || u.clip === 'shoot' || u.clip === 'hit';
        var vBusy = v.clip === 'attack' || v.clip === 'attack2' || v.clip === 'shoot' || v.clip === 'hit';
        var maxshove = 4;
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
      u.x = clamp(u.x, 60, WORLD_W - 60);
    }
  }

  function updateMiner(u, dt) {
    if (u.state === 'toMine') {
      var tx = MINE_X + 46;
      if (Math.abs(u.x - tx) < 6) {
        u.state = 'mining';
        u.mineT = 0;
        setClip(u, 'mine');
      } else {
        u.facing = tx > u.x ? 1 : -1;
        var step = spd(u) * dt;
        u.x += u.facing * step;
        u.walkPhase += step / (STRIDE * u.scale);
        setClip(u, 'walk');
      }
    } else if (u.state === 'mining') {
      u.mineT += dt;
      u.facing = 1;
      if (u.mineT > 0 && u.clip === 'mine' && u.clipT > CLIPS.mine.dur * 0.55 && u.mineT < CLIPS.mine.dur) {
        spark(u.x + 30, GROUND - 12, '#ffd23f');
      }
      if (u.mineT >= CLIPS.mine.dur) {
        u.carry = DEPOSIT + 4 * S.upg.mine;
        u.state = 'toBase';
        setClip(u, 'walk');
      }
    } else if (u.state === 'toBase') {
      var bx = PLAYER_X + 42;
      if (u.x >= bx) {
        S.gold += u.carry;
        floatText(u.x, GROUND - 120, '+' + u.carry, '#FFD23F');
        u.carry = 0;
        u.state = 'toMine';
        setClip(u, 'idle');
      } else {
        u.facing = 1;
        var step2 = spd(u) * dt;
        u.x += step2;
        u.walkPhase += step2 / (STRIDE * u.scale);
        setClip(u, 'walk');
      }
    }
    if (u.stun > 0 && u.clip === 'hit' && u.clipT > CLIPS.hit.dur) setClip(u, 'idle');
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
        if (Math.abs(p.x - u.x) < 20 && p.y > GROUND - 118 * u.scale && p.y < GROUND + 12) {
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

      if (!hit && (p.y >= GROUND || p.life <= 0 || p.x < 0 || p.x > WORLD_W)) {
        damage(p, p.x, GROUND);
      }
    }
  }

  function damage(p, x, y) {
    var i = S.shots.indexOf(p);
    if (i >= 0) S.shots.splice(i, 1);

    var victims = [];
    if (p.aoe) {
      S.units.forEach(function (u) {
        if (u.dead || u.side === p.side) return;
        if (Math.abs(u.x - x) <= p.aoe && Math.abs(y - (GROUND - 60)) < 160) victims.push(u);
      });
      S.fx.push({ kind: 'boom', x: x, y: Math.min(y, GROUND - 20), life: 0.35, t: 0, r: p.aoe });
      shake(5);
    } else {
      S.units.forEach(function (u) {
        if (u.dead || u.side === p.side) return;
        if (Math.abs(u.x - x) < 24 && Math.abs(y - (GROUND - 60)) < 130) victims.push(u);
      });
    }

    if (victims.length) {
      victims.forEach(function (u) { hitUnit(u, p.dmg, { side: p.side }); });
    } else {
      var statue = p.side === 'player' ? S.eStatue : S.pStatue;
      if (Math.abs(statue.x - x) < 60) {
        statue.hp -= p.dmg;
        spark(statue.x, GROUND - 90, '#fff0b8');
        if (statue.hp <= 0) endBattle(statue === S.eStatue);
      } else {
        puff(x, Math.min(y, GROUND), 4, '#e8e0cf');
      }
    }
  }

  /* ---------------------------------------------------------------- spells */
  function volley(wx) {
    for (var i = 0; i < 14; i++) {
      S.fx.push({
        kind: 'rain', x: clamp(wx + rnd(-130, 130), 40, WORLD_W - 40),
        y: GROUND - 520 - rnd(0, 220), vy: 1020, dmg: 16, life: 3, t: 0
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
    S.fx.push({ kind: 'frost', x: wx, y: GROUND - 60, life: 0.55, t: 0, r: 170 });
    showHint(n ? 'Frozen — ' + n + ' ' + (n === 1 ? 'dummy' : 'dummies') : 'Cold snap (nothing in range)');
  }

  function mendAt(wx) {
    var n = 0;
    S.units.forEach(function (u) {
      if (u.dead || u.side !== 'player') return;
      if (Math.abs(u.x - wx) > 190) return;
      u.hp = Math.min(u.maxHp, u.hp + 80);
      floatText(u.x, GROUND - 110 * u.scale, '+80', '#5ce06a');
      n++;
    });
    if (S.pStatue && Math.abs(wx - S.pStatue.x) < 420) {
      S.pStatue.hp = Math.min(S.pStatue.max, S.pStatue.hp + 300);
      floatText(S.pStatue.x, GROUND - 210, '+300', '#5ce06a');
    }
    puff(wx, GROUND, 10, '#a7f3a0');
    if (!n) showHint('Mended your statue');
  }

  function castSpell(kind, wx) {
    var sp = SPELLS[kind];
    if (!sp || S.state !== 'play') return false;
    if (S.spells[kind].cd > 0) { showHint(sp.name + ' is recharging'); return false; }
    if (S.mana < sp.cost) { showHint('Not enough mana for ' + sp.name); return false; }
    S.mana -= sp.cost;
    S.spells[kind].cd = sp.cd;
    if (kind === 'volley') volley(wx);
    else if (kind === 'freeze') freezeAt(wx);
    else mendAt(wx);
    return true;
  }

  function armSpell(kind) {
    if (S.state !== 'play') return;
    S.arming = S.arming === kind ? null : kind;
    if (S.arming) showHint('Click the field to cast ' + SPELLS[kind].name);
  }

  /* --------------------------------------------------------------- stances */
  function setStance(key) {
    if (S.state !== 'play') return;
    S.stance = key;
    // A direct order would override the new stance, so clear them.
    S.sel.forEach(function (u) { u.cmd = null; });
    var st = STANCES.filter(function (s) { return s.key === key; })[0];
    showHint(st.name + ' — ' + st.tip.replace(/\s*\(.*\)$/, ''));
  }

  function updateAI(dt) {
    if (S.state !== 'play') return;
    S.enemyGold += S.rate * dt;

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

    // The enemy never mines, so its income is the difficulty dial. Its army also
    // grows a little bigger each nation.
    var live = S.units.filter(function (u) { return u.side === 'enemy' && !u.dead; });
    if (live.length >= Math.min(POP_CAP, 8 + S.level)) return;

    var options = S.pool.filter(function (k) { return UNITS[k].cost <= S.enemyGold; });
    if (!options.length) return;
    // build a mixed army: cheaper units more often
    var weights = options.map(function (k) { return 1 / Math.sqrt(UNITS[k].cost / 100); });
    var total = weights.reduce(function (a, b) { return a + b; }, 0);
    var r = Math.random() * total, pick = options[0];
    for (var i = 0; i < options.length; i++) {
      r -= weights[i];
      if (r <= 0) { pick = options[i]; break; }
    }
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
        if (f.y >= GROUND - 6) {
          for (var r = 0; r < S.units.length; r++) {
            var v = S.units[r];
            if (v.dead || v.side !== 'enemy') continue;
            if (Math.abs(v.x - f.x) < 34) { hitUnit(v, f.dmg, { side: 'player' }); spark(v.x, GROUND - 60, '#e0f2ff'); }
          }
          puff(f.x, GROUND, 3, '#ffe9b0');
          S.fx.splice(i, 1);
        }
        continue;
      }
      if (f.kind === 'text') { f.y += f.vy * dt; f.vy *= 0.96; }
      else if (f.kind !== 'boom') { f.x += (f.vx || 0) * dt; f.y += (f.vy || 0) * dt; f.vy = (f.vy || 0) + (f.kind === 'spark' ? 700 : 60) * dt; }
      if (f.t >= f.life) S.fx.splice(i, 1);
    }
  }

  var shakeAmt = 0;
  function shake(n) { shakeAmt = Math.min(14, shakeAmt + n); }

  function updateCamera(dt) {
    var mine = S.units.filter(function (u) { return u.side === 'player' && !u.dead; });
    var target;
    if (mine.length) {
      var lead = mine.reduce(function (a, b) { return a.x > b.x ? a : b; });
      var foe = S.units.filter(function (u) { return u.side === 'enemy' && !u.dead; })
        .reduce(function (a, b) { return (!a || b.x < a.x) ? b : a; }, null);
      target = foe ? (lead.x + foe.x) / 2 : lead.x + 260;
    } else {
      target = PLAYER_X + 320;
    }
    target = clamp(target - VW / 2, 0, WORLD_W - VW);
    if (S.camManual > 0) {
      S.camManual -= dt;
      S.cam = clamp(S.cam, 0, WORLD_W - VW);
    } else {
      S.cam = approach(S.cam, target, dt);
    }
  }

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
    ctx.moveTo(-200, GROUND);
    var x = -200;
    while (x < VW + 400) {
      var px = x - off * 0.25;
      ctx.quadraticCurveTo(px + 190, GROUND - 210 - Math.sin(x * 0.004) * 60, px + 380, GROUND - 40);
      x += 380;
    }
    ctx.lineTo(VW + 400, GROUND);
    ctx.closePath();
    ctx.fill();
    // near hills
    ctx.fillStyle = lv.hill2;
    ctx.beginPath();
    ctx.moveTo(-200, GROUND);
    x = -200;
    while (x < VW + 400) {
      var px2 = x - off * 0.45;
      ctx.quadraticCurveTo(px2 + 150, GROUND - 120 - Math.cos(x * 0.006) * 40, px2 + 300, GROUND - 10);
      x += 300;
    }
    ctx.lineTo(VW + 400, GROUND);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawGround(lv) {
    var g = ctx.createLinearGradient(0, GROUND - 20, 0, VH);
    g.addColorStop(0, lv.ground);
    g.addColorStop(1, lv.ground2);
    ctx.fillStyle = g;
    ctx.fillRect(0, GROUND - 10, VW, VH - GROUND + 10);

    // grass lip
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.fillRect(0, GROUND - 10, VW, 6);

    // stones / texture
    ctx.fillStyle = 'rgba(0,0,0,0.07)';
    var start = Math.floor(S.cam / 90) * 90;
    for (var x = start; x < S.cam + VW + 90; x += 90) {
      var sx = x - S.cam;
      ctx.beginPath();
      ctx.ellipse(sx + (x % 180 ? 24 : 58), GROUND + 26 + (x % 3) * 14, 22, 6, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawMine() {
    var x = MINE_X + 46 - S.cam;
    ctx.save();
    ctx.translate(x, GROUND);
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
    var pose = { lean: side === 'player' ? 0.04 : -0.04, armR: 0.26, armL: -0.22, head: 0 };
    drawDummy(ctx, cfg, pose);

    // cracks
    if (dmg > 0.25) {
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
    var pose = clipPose(u.clip, u.clipT);

    if (u.clip === 'walk') {
      pose = clipPose('walk', (u.walkPhase % 1) * CLIPS.walk.dur);
    }

    if (u.sel) {
      ctx.save();
      ctx.strokeStyle = '#FFD23F';
      ctx.lineWidth = 3;
      ctx.shadowColor = '#FFD23F';
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.ellipse(u.x - S.cam, GROUND + 3, 27 * u.scale, 8 * u.scale, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // shadow
    ctx.save();
    ctx.globalAlpha = 0.22;
    ctx.fillStyle = '#000';
    ctx.beginPath();
    ctx.ellipse(u.x - S.cam, GROUND + 2, 22 * u.scale, 6 * u.scale, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    var cfg = {
      x: u.x - S.cam, y: GROUND - (RIG.legLen + RIG.legPivotY) * u.scale, scale: u.scale, facing: u.facing,
      team: u.flash > 0 ? '#ffffff' : team.body,
      teamDark: u.flash > 0 ? '#ffd3cf' : team.dark,
      skin: team.skin, hair: team.hair, hairStyle: u.def.hairStyle || 0,
      weapon: u.def.weapon,
      shield: u.def.weapon === 'spear' ? (u.side === 'player' ? '#dbeafe' : '#fde2e2') : null,
      headImg: u.side === 'enemy' ? S.enemyHead : null,
      metal: team.metal, wood: '#8b5a2b',
      alpha: u.dead ? Math.max(0, 1 - Math.max(0, u.deathT - 2.6) / 1.6) : 1
    };
    if (u.dead) pose = clipPose(u.deathT < CLIPS.fall.dur ? 'fall' : 'dead', u.clipT);
    drawDummy(ctx, cfg, pose);

    if (u.slow > 0 && !u.dead) {
      ctx.save();
      ctx.globalAlpha = 0.3;
      ctx.fillStyle = '#7fd8ff';
      ctx.beginPath();
      ctx.ellipse(u.x - S.cam, GROUND - 62 * u.scale, 24 * u.scale, 60 * u.scale, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // health bar
    if (!u.dead && u.hp < u.maxHp) {
      var w = 38 * u.scale + 10, h = 5;
      var bx = u.x - S.cam - w / 2, by = GROUND - 132 * u.scale;
      ctx.fillStyle = 'rgba(10,14,24,0.65)';
      ctx.fillRect(bx - 1, by - 1, w + 2, h + 2);
      ctx.fillStyle = u.side === 'player' ? '#5ce06a' : '#ff6b5e';
      ctx.fillRect(bx, by, w * Math.max(0, u.hp / u.maxHp), h);
    }

    // carried gold
    if (u.carry) {
      ctx.save();
      ctx.fillStyle = '#FFD23F';
      ctx.beginPath();
      ctx.arc(u.x - S.cam + u.facing * 16, GROUND - 92 * u.scale, 7, 0, Math.PI * 2);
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
    drawMine();

    if (S.pStatue && S.eStatue) {
      drawStatue(S.pStatue, 'player');
      drawStatue(S.eStatue, 'enemy');

      var order = S.units.slice().sort(function (a, b) { return (a.y - b.y) || (a.order - b.order); });
      order.forEach(drawUnit);
    }

    drawShots();
    drawFx();

    ctx.restore();

    // screen-space overlays: selection marquee and the spell target ring
    if (S.marquee) {
      var mx = Math.min(S.marquee.x0, S.marquee.x1), my = Math.min(S.marquee.y0, S.marquee.y1);
      var mw = Math.abs(S.marquee.x1 - S.marquee.x0), mh = Math.abs(S.marquee.y1 - S.marquee.y0);
      ctx.save();
      ctx.fillStyle = 'rgba(255,210,63,0.14)';
      ctx.strokeStyle = 'rgba(255,210,63,0.9)';
      ctx.lineWidth = 2;
      ctx.fillRect(mx, my, mw, mh);
      ctx.strokeRect(mx, my, mw, mh);
      ctx.restore();
    }
    if (S.arming && S.pointer) {
      var apx = view.ox + (S.pointer.x - S.cam) * view.scale;
      var apy = view.oy + S.pointer.y * view.scale;
      ctx.save();
      ctx.strokeStyle = S.arming === 'freeze' ? 'rgba(150,225,255,0.9)' : S.arming === 'mend' ? 'rgba(140,240,150,0.9)' : 'rgba(255,210,63,0.9)';
      ctx.setLineDash([8, 8]);
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(apx, apy, SPELLS[S.arming].r * view.scale, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    syncHud();
  }

  /* ------------------------------------------------------------------- HUD */
  function syncHud() {
    if (!el.gold) return;
    el.gold.textContent = Math.floor(S.gold);
    var pop = S.units.filter(function (u) { return u.side === 'player' && !u.dead; }).length + S.queue.length;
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
        btn.classList.toggle('no', S.gold < UNITS[k].cost);
        btn.classList.toggle('queue', S.queue.length && S.queue[0].key === k);
        var c = btn.querySelector('.badge');
        if (c) c.textContent = counts[k] || 0;
        var a = btn.querySelector('.auto');
        if (a) a.style.display = S.auto[k] ? '' : 'none';
      });
    }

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
        '<span class="cost"><i class="coin"></i>' + def.cost + '</span>' +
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

  /* ------------------------------------------------------------- selection */
  function syncSel() {
    S.units.forEach(function (u) { u.sel = S.sel.indexOf(u) >= 0; });
  }

  function setSel(list) {
    S.sel = list.filter(function (u) { return u && !u.dead; });
    syncSel();
  }

  function toggleSel(u) {
    var i = S.sel.indexOf(u);
    if (i >= 0) S.sel.splice(i, 1); else S.sel.push(u);
    syncSel();
  }

  function screenToWorld(cx, cy) {
    var r = canvas.getBoundingClientRect();
    var sx = cx - r.left, sy = cy - r.top;
    return { sx: sx, sy: sy, x: (sx - view.ox) / view.scale + S.cam, y: (sy - view.oy) / view.scale };
  }

  function unitAt(wx) {
    var best = null, bd = 1e9;
    S.units.forEach(function (u) {
      if (u.dead || u.side !== 'player') return;
      var d = Math.abs(u.x - wx);
      if (d < 34 * u.scale * 1.7 && d < bd) { bd = d; best = u; }
    });
    return best;
  }

  function selectBox(m, add) {
    var a = Math.min(m.x0, m.x1), b = Math.max(m.x0, m.x1);
    var wx0 = (a - view.ox) / view.scale + S.cam;
    var wx1 = (b - view.ox) / view.scale + S.cam;
    var pick = S.units.filter(function (u) {
      return !u.dead && u.side === 'player' && u.key !== 'miner' && u.x >= wx0 - 8 && u.x <= wx1 + 8;
    });
    if (add) {
      pick.forEach(function (u) { if (S.sel.indexOf(u) < 0) S.sel.push(u); });
      syncSel();
    } else setSel(pick);
  }

  function issueOrder(wx) {
    if (!S.sel.length) return;
    var foe = null, best = 42;
    S.units.forEach(function (o) {
      if (o.dead || o.side === 'player') return;
      var d = Math.abs(o.x - wx);
      if (d < best) { best = d; foe = o; }
    });
    if (foe) {
      S.sel.forEach(function (u) { u.cmd = { type: 'attack', target: foe }; });
      S.fx.push({ kind: 'boom', x: foe.x, y: GROUND - 60, life: 0.3, t: 0, r: 34 });
    } else {
      var list = S.sel.slice().sort(function (a, b) { return a.x - b.x; });
      list.forEach(function (u, i) {
        u.cmd = { type: 'move', x: clamp(wx + (i - (list.length - 1) / 2) * 34, 60, WORLD_W - 60) };
      });
      puff(wx, GROUND, 5, '#ffe9b0');
    }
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
    S.stance = 'attack';
    S.sel = [];
    S.marquee = null;
    S.arming = null;
    S.mana = 40;
    S.spells = { volley: { cd: 0 }, freeze: { cd: 0 }, mend: { cd: 0 } };
    S.upg = { mine: 0, blades: 0, armor: 0 };
    S.auto = {};
    qsign = '';
    S.pStatue = { x: PLAYER_X, hp: lv.statue, max: lv.statue };
    S.eStatue = { x: ENEMY_X, hp: lv.statue, max: lv.statue };
    S.enemyHead = ART[lv.head] || null;

    for (var i = 0; i < 3; i++) makeUnit('player', 'miner', true);
    makeUnit('player', 'sword', true);
    el.menu.style.display = 'none';
    el.over.style.display = 'none';
    if (el.shop) el.shop.style.display = 'none';
    el.dock.classList.add('show');
    syncBar();
    buildCmd();
    showHint('Tap a button to build. Diggers mine gold — protect them!');
    document.body.classList.add('playing');
  }

  function endBattle(win) {
    if (S.state !== 'play') return;
    S.state = win ? 'win' : 'lose';
    if (win) S.cleared[S.level] = true;
    el.oT.textContent = win ? 'VICTORY!' : 'DEFEAT';
    el.oS.innerHTML = win
      ? 'The ' + LEVELS[S.level].name + ' dummy is rubble. Your horde grows.'
      : 'Your statue is scrap. Build more diggers, then more swords, and try again.';
    el.oNext.style.display = win && S.level < LEVELS.length - 1 ? '' : 'none';
    el.dock.classList.remove('show');
    if (el.shop) el.shop.style.display = 'none';
    el.over.style.display = '';
    renderNations();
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
  function bindInput() {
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
      if (e.key === 'a' || e.key === 'ArrowLeft') { S.cam -= 260 * 0.05; S.camManual = 3; }
      if (e.key === 'd' || e.key === 'ArrowRight') { S.cam += 260 * 0.05; S.camManual = 3; }
      var stKey = { z: 'attack', x: 'defend', c: 'garrison', v: 'retreat', b: 'stop' }[e.key];
      if (stKey) setStance(stKey);
      if (e.key === 'q') armSpell('volley');
      if (e.key === 'w') armSpell('freeze');
      if (e.key === 'e') armSpell('mend');
      if (e.key === 'g') toggleShop();
      if (e.key === 'Escape') {
        S.arming = null;
        setSel([]);
        if (el.shop) el.shop.style.display = 'none';
      }
    });

    // RTS-style mouse: left selects, left-drag boxes, right-click orders, right-drag pans.
    var ptr = null;
    canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });

    canvas.addEventListener('pointerdown', function (e) {
      var p = screenToWorld(e.clientX, e.clientY);
      S.pointer = { x: p.x, y: p.y };
      if (S.state !== 'play') return;
      if (e.button === 2) {
        ptr = { mode: 'pan', cx: e.clientX, cy: e.clientY, moved: false, wx: p.x, add: false, button: 2 };
        canvas.setPointerCapture(e.pointerId);
        return;
      }
      if (S.arming) {
        if (castSpell(S.arming, p.x)) S.arming = null;
        return;
      }
      var hit = unitAt(p.x);
      if (hit) {
        if (e.shiftKey) toggleSel(hit); else setSel([hit]);
        ptr = { mode: 'pan', cx: e.clientX, cy: e.clientY, moved: false, wx: p.x, add: false, button: 0 };
      } else {
        ptr = { mode: 'sel', cx: e.clientX, cy: e.clientY, moved: false, wx: p.x, add: e.shiftKey, button: 0 };
        S.marquee = { x0: p.sx, y0: p.sy, x1: p.sx, y1: p.sy };
      }
      canvas.setPointerCapture(e.pointerId);
    });

    canvas.addEventListener('pointermove', function (e) {
      var p = screenToWorld(e.clientX, e.clientY);
      S.pointer = { x: p.x, y: p.y };
      if (!ptr) return;
      if (Math.abs(e.clientX - ptr.cx) > 5 || Math.abs(e.clientY - ptr.cy) > 5) ptr.moved = true;
      if (ptr.mode === 'sel' && S.marquee) {
        S.marquee.x1 = p.sx;
        S.marquee.y1 = p.sy;
      } else if (ptr.mode === 'pan') {
        var ddx = e.clientX - ptr.cx;
        ptr.cx = e.clientX;
        ptr.cy = e.clientY;
        S.cam = clamp(S.cam - ddx / view.scale, 0, WORLD_W - VW);
        S.camManual = 3;
      }
    });

    canvas.addEventListener('pointerup', function () {
      if (!ptr) return;
      if (ptr.mode === 'sel') {
        if (ptr.moved && S.marquee) selectBox(S.marquee, ptr.add);
        else if (!ptr.add) setSel([]);
        S.marquee = null;
      } else if (ptr.button === 2 && !ptr.moved) {
        issueOrder(ptr.wx);
      }
      ptr = null;
    });
    canvas.addEventListener('pointercancel', function () { ptr = null; S.marquee = null; });

    window.addEventListener('keydown', function (e) {
      if (e.key === 'a' || e.key === 'ArrowLeft' || e.key === 'd' || e.key === 'ArrowRight') e.preventDefault();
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
  }

  /* ------------------------------------------------------------------ loop */
  var last = 0, acc = 0;
  function frame(now) {
    var dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
    last = now;
    tick(dt);
    render();
    requestAnimationFrame(frame);
  }

  function tick(dt) {
    if (S.state !== 'play' && S.state !== 'win' && S.state !== 'lose') return;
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
      updateShots(dt);
      if (S.sel.length) S.sel = S.sel.filter(function (u) { return !u.dead; });
    }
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
    order: issueOrder,
    selectAll: function () { setSel(S.units.filter(function (u) { return !u.dead && u.side === 'player' && u.key !== 'miner'; })); },
    upgrade: buyUpgrade
  };

  /* ------------------------------------------------------------------ boot */
  function boot() {
    canvas = document.getElementById('c');
    ctx = canvas.getContext('2d');
    el = {
      gold: document.getElementById('gold'),
      pops: document.getElementById('pops'),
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
      window.addEventListener('resize', resize);
      requestAnimationFrame(frame);
    }).catch(function (err) {
      el.nations.innerHTML = '<p style="color:#b91c1c">' + err.message + '</p>';
      console.error(err);
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
