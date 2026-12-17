// 路由器：解析 @、拼共享上下文（排队/限轮在 ipc.js 的串行链里）

function parseMentions(text, members) {
  const lower = text.toLowerCase();
  if (lower.includes('@所有人') || lower.includes('@all')) {
    return members.filter((m) => m.enabled);
  }
  const hits = [];
  for (const m of members) {
    const aliases = [m.id, m.name, m.name.replace(/\s+/g, '')].map((a) => '@' + a.toLowerCase());
    const at = Math.min(...aliases.map((a) => lower.indexOf(a)).filter((i) => i >= 0));
    if (Number.isFinite(at)) hits.push({ at, m });
  }
  return hits.sort((a, b) => a.at - b.at).map((h) => h.m);
}

function buildPrompt(member, messages, config) {
  const maxN = config.contextMaxMessages || 20;
  const maxC = config.contextMaxChars || 4000;
  let ctx = messages.slice(-maxN).map((x) => `${x.name || 'Logan'}: ${x.text}`).join('\n');
  if (ctx.length > maxC) ctx = ctx.slice(-maxC);
  return [
    `你是本地群聊里的成员「${member.name}」（${member.role}）。Logan 在群里 @ 了你。`,
    '请用中文、简洁、直接地回复他，不要复述这段说明。',
    '',
    '[群里最近消息]',
    ctx,
    '',
    '请回复 Logan 最后那条消息。',
  ].join('\n');
}

module.exports = { parseMentions, buildPrompt };
