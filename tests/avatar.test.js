// 头像文件检查：avatars/ 只剩 5 张静态半身图，没有状态图/动图
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const config = JSON.parse(fs.readFileSync(path.join(root, 'config.example.json'), 'utf8'));
const IDS = ['muse', 'deepseek', 'claude', 'codex', 'hermes'];

test('avatars/ 正好 5 张 png：muse/deepseek/claude/codex/hermes', () => {
  const files = fs.readdirSync(path.join(root, 'avatars')).sort();
  assert.deepEqual(files, IDS.map((id) => `${id}.png`).sort());
});

test('配置里每个成员的 avatar 路径都存在且在 avatars/ 下', () => {
  for (const m of config.members) {
    assert.equal(m.avatar, `avatars/${m.id}.png`);
    assert.ok(fs.existsSync(path.join(root, m.avatar)), `缺 ${m.avatar}`);
    assert.ok(fs.statSync(path.join(root, m.avatar)).size > 10000, `${m.avatar} 太小`);
  }
});

test('没有状态图或动图残留（不再按状态换图）', () => {
  const files = fs.readdirSync(path.join(root, 'avatars'));
  assert.ok(!files.some((f) => f.endsWith('.webp')), '不应有 webp 动图');
  assert.ok(!files.some((f) => /-(idle|thinking|working|happy|error|sleeping)\.png$/.test(f)), '不应有状态图');
});

test('渲染代码里不再有动态头像逻辑', () => {
  const js = fs.readFileSync(path.join(root, 'src/renderer/renderer.js'), 'utf8');
  const css = fs.readFileSync(path.join(root, 'src/renderer/styles.css'), 'utf8');
  assert.ok(!js.includes('.webp'), 'renderer.js 不应再引用 webp');
  assert.ok(!css.includes('.st-idle img'), 'styles.css 不应再有按状态改头像的动画');
  assert.ok(css.includes('.avatar.offline img'), '离线变灰样式应保留');
  assert.ok(!fs.existsSync(path.join(root, 'src/renderer/avatar.js')), 'avatar.js 应已删除');
});
