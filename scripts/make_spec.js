// Build an animation timing spec from the extracted Unity clip metadata.
// Timing facts only (names, durations, frame counts) - no art or curves.
const fs = require('fs');
const path = require('path');

const src = 'D:/rea/work/timing.json';
const data = JSON.parse(fs.readFileSync(src, 'utf8'));

// Dedupe: the same clip appears in several bundles (base + astc variants).
const seen = new Map();
for (const c of data.clips) {
  if (!c.duration_s) continue;
  const key = `${c.name}|${c.duration_s}`;
  if (!seen.has(key)) seen.set(key, c);
}
const clips = [...seen.values()];

const KIND = [
  [/^(stand|idle|neutral|kai-stand|toxic-stand)/i, 'idle'],
  [/^(attack|overhead|throw|shield-throw|spell|stomp|pounce|stone-|mine|draw|reload|hold|head-butt|swing|slam|aim)/i, 'attack'],
  [/^(walk|run|flap|crawl|jump|step|run-intro|walk2)/i, 'move'],
  [/^(death|die|headshot|fall|generic-fall|crawl-death|rise)/i, 'death'],
  [/^(hit|block|stunned|big-hit|mid-|small-hit|blocked)/i, 'react'],
];

function kindOf(name) {
  const body = name.includes('-') ? name.slice(name.indexOf('-') + 1) : name;
  for (const [re, kind] of KIND) if (re.test(body)) return kind;
  return 'other';
}

const rigs = {};
const loose = [];
for (const c of clips) {
  const m = /^([A-Za-z]+)-(.+)$/.exec(c.name);
  if (!m) { loose.push(c); continue; }
  const [, rig, part] = m;
  (rigs[rig] ||= []).push({
    clip: part,
    fullName: c.name,
    duration_s: c.duration_s,
    frames: c.frames,
    fps: c.fps,
    kind: kindOf(c.name),
  });
}

for (const r of Object.keys(rigs)) {
  rigs[r].sort((a, b) => a.kind.localeCompare(b.kind) || a.clip.localeCompare(b.clip));
}

const out = {
  source: 'Stick War: Legacy 2026.1.2779 (com.maxgames.stickwarlegacy)',
  note: 'Timing metadata only: clip names, durations, frame counts. No art, sprites or animation curves.',
  sample_rate_default: 60,
  rig_count: Object.keys(rigs).length,
  clip_count: clips.length,
  rigs,
  non_rig_clips: loose.map(c => ({ name: c.name, duration_s: c.duration_s, frames: c.frames, fps: c.fps })),
};

fs.mkdirSync('spec', { recursive: true });
fs.writeFileSync(path.join('spec', 'animation-spec.json'), JSON.stringify(out, null, 2));

const lines = [];
lines.push('# Animation timing spec');
lines.push('');
lines.push(`Source: ${out.source}`);
lines.push('');
lines.push('Timing metadata only (names, durations, frames at 60 fps). No artwork or animation curves are included.');
lines.push('');
lines.push(`**${out.rig_count} rigs, ${clips.length} unique clips.**`);
lines.push('');
for (const rig of Object.keys(rigs).sort()) {
  const list = rigs[rig];
  lines.push(`## ${rig}`);
  lines.push('');
  lines.push('| Kind | Clip | Duration (s) | Frames @60 |');
  lines.push('| --- | --- | --- | --- |');
  for (const c of list) {
    lines.push(`| ${c.kind} | ${c.clip} | ${c.duration_s} | ${c.frames} |`);
  }
  lines.push('');
}
lines.push('## Non-rig clips (UI / effects / camera)');
lines.push('');
lines.push('| Clip | Duration (s) | Frames |');
lines.push('| --- | --- | --- |');
for (const c of loose.sort((a, b) => String(a.name).localeCompare(String(b.name)))) {
  lines.push(`| ${c.name} | ${c.duration_s} | ${c.frames} |`);
}
lines.push('');
fs.writeFileSync(path.join('spec', 'animation-spec.md'), lines.join('\n'));

console.log(`rigs=${out.rig_count} clips=${clips.length} nonRig=${loose.length}`);
console.log('wrote spec/animation-spec.json and spec/animation-spec.md');
