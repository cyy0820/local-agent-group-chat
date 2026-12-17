// 头像文件检查：avatars/ = 5 张静态半身图 + 5 张离线睡觉图；没有其它状态图或动图
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const config = JSON.parse(fs.readFileSync(path.join(root, 'config.example.json'), 'utf8'));
const IDS = ['muse', 'deepseek', 'claude', 'codex', 'hermes'];

test('avatars/ 正好 10 张 png：5 张半身图 + 5 张 -sleeping 图', () => {
  const files = fs.readdirSync(path.join(root, 'avatars')).sort();
  const expected = [...IDS.map((id) => `${id}.png`), ...IDS.map((id) => `${id}-sleeping.png`)].sort();
  assert.deepEqual(files, expected);
});

test('配置里每个成员的 avatar 路径存在，且对应 -sleeping 图也存在', () => {
  for (const m of config.members) {
    assert.equal(m.avatar, `avatars/${m.id}.png`);
    assert.ok(fs.existsSync(path.join(root, m.avatar)), `缺 ${m.avatar}`);
    assert.ok(fs.existsSync(path.join(root, `avatars/${m.id}-sleeping.png`)), `缺 ${m.id}-sleeping.png`);
    assert.ok(fs.statSync(path.join(root, m.avatar)).size > 10000, `${m.avatar} 太小`);
  }
});

test('没有其它状态图或动图残留（只允许 sleeping 例外）', () => {
  const files = fs.readdirSync(path.join(root, 'avatars'));
  assert.ok(!files.some((f) => f.endsWith('.webp')), '不应有 webp 动图');
  assert.ok(!files.some((f) => /-(idle|thinking|working|happy|error)\.png$/.test(f)), '不应有状态图');
});

test('渲染代码：在线用半身图，只有离线换 sleeping 图并变灰', () => {
  const js = fs.readFileSync(path.join(root, 'src/renderer/renderer.js'), 'utf8');
  const css = fs.readFileSync(path.join(root, 'src/renderer/styles.css'), 'utf8');
  assert.ok(!js.includes('.webp'), 'renderer.js 不应再引用 webp');
  assert.ok(js.includes('-sleeping.png'), 'renderer.js 离线应使用 -sleeping.png');
  assert.ok(css.includes('.avatar.offline img'), '离线变灰样式应保留');
  assert.ok(!css.includes('.st-idle img'), 'styles.css 不应再有按状态改头像的动画');
  assert.ok(!fs.existsSync(path.join(root, 'src/renderer/avatar.js')), 'avatar.js 应已删除');
});
