// 头像状态图检查：状态图齐全、缺图回退顺序、avatars/ 图片与动图
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { STATES, candidates } = require('../src/renderer/avatar.js');

const root = path.join(__dirname, '..');
const config = JSON.parse(fs.readFileSync(path.join(root, 'config.example.json'), 'utf8'));

test('每个成员每个状态：webp 动图优先，缺了回退 png，再回退到 <成员>.png', () => {
  for (const m of config.members) {
    for (const st of STATES) {
      const c = candidates(m, st);
      assert.deepEqual(c, [`avatars/${m.id}-${st}.webp`, `avatars/${m.id}-${st}.png`, m.avatar]);
      assert.ok(fs.existsSync(path.join(root, c[1])), `缺 ${c[1]}`);
      assert.ok(fs.existsSync(path.join(root, c[2])), `缺 ${c[2]}`);
    }
  }
});

test('avatars/ 里每个 webp 都按 <成员>-<状态>.webp 约定命名', () => {
  const files = fs.readdirSync(path.join(root, 'avatars'));
  const webp = files.filter((f) => f.endsWith('.webp'));
  assert.ok(webp.includes('hermes-idle.webp'));
  for (const f of webp) {
    assert.match(f, /^[a-z]+-(idle|thinking|working|happy|error|sleeping)\.webp$/);
  }
});

test('未知状态只给形象图，回退链固定', () => {
  const m = { id: 'ghost', avatar: 'avatars/ghost.png' };
  assert.deepEqual(candidates(m, 'nope'), ['avatars/ghost.png']);
});

test('avatars/ 有 35 张 png，五位成员各 7 张；webp 体积 <= 500KB', () => {
  const files = fs.readdirSync(path.join(root, 'avatars'));
  const pngs = files.filter((f) => f.endsWith('.png')).sort();
  assert.equal(pngs.length, 35);
  for (const id of ['muse', 'deepseek', 'claude', 'codex', 'hermes']) {
    for (const suffix of ['', ...STATES.map((s) => '-' + s)]) {
      assert.ok(pngs.includes(id + suffix + '.png'), `缺 ${id}${suffix}.png`);
    }
  }
  for (const f of files.filter((x) => x.endsWith('.webp'))) {
    const kb = fs.statSync(path.join(root, 'avatars', f)).size / 1024;
    assert.ok(kb <= 500, `${f} ${kb.toFixed(0)}KB 太大`);
  }
});
