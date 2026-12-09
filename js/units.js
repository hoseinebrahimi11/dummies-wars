/* Unit roster: Stick War-style roles rebuilt with the dummy art.
   Attack timings follow the extracted clips (spec/animation-spec.md). */
(function (global) {
  'use strict';

  var UNITS = {
    miner: {
      name: 'Digger', role: 'Miner', cost: 60, hp: 45, dmg: 0,
      range: 0, speed: 60, atk: 2.333, scale: 0.80,
      weapon: 'pick', limit: 8, hotkey: '1',
      tip: 'Mines gold. More diggers, faster economy.'
    },
    sword: {
      name: 'Slasher', role: 'Sword', cost: 120, hp: 120, dmg: 14,
      range: 36, speed: 68, atk: 1.333, scale: 0.90,
      weapon: 'sword', hotkey: '2',
      tip: 'Cheap, quick melee. The backbone of any horde.'
    },
    archer: {
      name: 'Flinger', role: 'Archer', cost: 170, hp: 80, dmg: 16,
      range: 600, speed: 58, atk: 2.2, scale: 0.86,
      weapon: 'bow', ranged: true, hotkey: '3', hairStyle: 1,
      tip: 'Shoots over the front line. Fragile up close.'
    },
    spear: {
      name: 'Bulwark', role: 'Spear', cost: 240, hp: 340, dmg: 20,
      range: 42, speed: 50, atk: 1.667, scale: 0.98,
      weapon: 'spear', armor: 0.25, hotkey: '4',
      tip: 'Shield and spear. Soaks damage for the line.'
    },
    mage: {
      name: 'Conjurer', role: 'Mage', cost: 300, gem: 1, hp: 140, dmg: 30,
      range: 330, speed: 46, atk: 2.4, scale: 0.90,
      weapon: 'staff', ranged: true, aoe: 62, hotkey: '5', hairStyle: 1,
      tip: 'Hurls fire that splashes. Melts clumped armies.'
    },
    giant: {
      name: 'Big Dummy', role: 'Giant', cost: 450, gem: 2, hp: 820, dmg: 60,
      range: 58, speed: 38, atk: 3.0, scale: 1.35,
      weapon: 'club', aoe: 70, hotkey: '6',
      tip: 'Slow, enormous, flattens everything nearby.'
    }
  };

  var ORDER = ['miner', 'sword', 'archer', 'spear', 'mage', 'giant'];

  var TEAMS = {
    player: { body: '#2F6BFF', dark: '#1B3FA8', skin: '#FFD9A8', hair: '#3b2a14', metal: '#dbeafe' },
    enemy: { body: '#E8262B', dark: '#8f1418', skin: '#FFD9A8', hair: '#2a1a10', metal: '#fde2e2' }
  };

  global.UNITS = UNITS;
  global.UNIT_ORDER = ORDER;
  global.TEAMS = TEAMS;
})(window);
