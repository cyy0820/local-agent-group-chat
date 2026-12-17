// 头像状态图检查：状态图齐全、缺图回退顺序、avatars/ 正好 35 张
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { STATES, candidates } = require('../src/renderer/avatar.js');

const root = path.join(__dirname, '..');
const config = JSON.parse(fs.readFileSync(path.join(root, 'config.example.json'), 'utf8'));

test('每个成员每个状态都有状态图，且能回退到 <成员>.png', () => {
  for (const m of config.members) {
    for (const st of STATES) {
      const c = candidates(m, st);
      assert.equal(c[0], `avatars/${m.id}-${st}.png`);
      assert.equal(c[1], m.avatar);
      assert.ok(fs.existsSync(path.join(root, c[0])), `缺 ${c[0]}`);
      assert.ok(fs.existsSync(path.join(root, c[1])), `缺 ${c[1]}`);
    }
  }
});

test('缺状态图时回退到 <成员>.png，未知状态只给形象图', () => {
  const m = { id: 'ghost', avatar: 'avatars/ghost.png' };
  assert.deepEqual(candidates(m, 'thinking'), ['avatars/ghost-thinking.png', 'avatars/ghost.png']);
  assert.deepEqual(candidates(m, 'nope'), ['avatars/ghost.png']);
});

test('avatars/ 正好 35 张 png，五位成员各 7 张', () => {
  const files = fs.readdirSync(path.join(root, 'avatars')).sort();
  assert.equal(files.length, 35);
  assert.ok(files.every((f) => f.endsWith('.png')));
  for (const id of ['muse', 'deepseek', 'claude', 'codex', 'hermes']) {
    for (const suffix of ['', ...STATES.map((s) => '-' + s)]) {
      assert.ok(files.includes(id + suffix + '.png'), `缺 ${id}${suffix}.png`);
    }
  }
});
