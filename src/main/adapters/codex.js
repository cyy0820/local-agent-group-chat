// Codex 适配器：codex exec --json --skip-git-repo-check <指令>
//              续聊：codex exec resume --json --skip-git-repo-check <thread_id> <指令>
// cli 可以是 node 可执行文件，cliArgs 放 codex.js 脚本路径（例：["C:\\...\\codex.js"]）
const { startJsonl, readableError } = require('./base');

function run({ cli, cliArgs = [], prompt, sessionId, cwd, timeoutMs = 600000, logDir, onEvent = () => {} }) {
  const args = sessionId
    ? [...cliArgs, 'exec', 'resume', '--json', '--skip-git-repo-check', sessionId, prompt]
    : [...cliArgs, 'exec', '--json', '--skip-git-repo-check', prompt];
  const startedAt = Date.now();
  let session = sessionId || null;
  let usage = null;
  let failure = null;
  let streamed = '';

  const proc = startJsonl({
    cmd: cli, args, cwd, env: process.env, timeoutMs, logDir, tag: 'codex',
    onLine(ev) {
      if (ev.type === 'thread.started') {
        if (ev.thread_id) session = ev.thread_id;
        onEvent({ type: 'status', status: 'working' });
      } else if (ev.type === 'item.completed' && ev.item) {
        if (ev.item.type === 'agent_message' && ev.item.text) {
          streamed += (streamed ? '\n' : '') + ev.item.text;
          onEvent({ type: 'text', text: streamed });
        } else {
          onEvent({ type: 'status', status: 'working' });
        }
      } else if (ev.type === 'turn.completed') {
        usage = ev.usage || null;
      } else if (ev.type === 'turn.failed' || ev.type === 'error') {
        failure = ev.message || (ev.error && ev.error.message) || 'Codex 返回错误';
      }
    },
  });

  const done = proc.done.then(({ code, stderr }) => {
    if (failure) throw new Error(failure);
    if (code !== 0 && !streamed) throw new Error(readableError(stderr, code));
    if (!session) throw new Error('Codex 没有返回结果');
    const input = (usage && usage.input_tokens) || 0;
    const output = (usage && usage.output_tokens) || 0;
    return {
      text: streamed || '（空回复）',
      sessionId: session,
      tokens: usage ? { input, output, total: input + output } : null,
      durationMs: Date.now() - startedAt,
    };
  });

  return { done, cancel: proc.cancel };
}

module.exports = { run };
