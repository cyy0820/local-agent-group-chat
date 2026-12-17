// Claude Code 适配器：claude -p <指令> --output-format stream-json --verbose [--resume <session_id>]
const { startJsonl, readableError } = require('./base');

function run({ cli, cliArgs = [], prompt, sessionId, cwd, timeoutMs = 600000, logDir, onEvent = () => {} }) {
  // --include-partial-messages：拿到逐 token 的 text_delta，占位气泡里能实时出字
  const args = [...cliArgs, '-p', prompt, '--output-format', 'stream-json', '--verbose', '--include-partial-messages'];
  if (sessionId) args.push('--resume', sessionId);
  const startedAt = Date.now();
  let session = sessionId || null;
  let result = null;
  let streamed = '';

  const proc = startJsonl({
    cmd: cli, args, cwd, env: process.env, timeoutMs, logDir, tag: 'claude',
    onLine(ev) {
      if (ev.type === 'system' && ev.subtype === 'init') {
        if (ev.session_id) session = ev.session_id;
        onEvent({ type: 'status', status: 'working' });
      } else if (ev.type === 'stream_event') {
        const e = ev.event || {};
        if (e.type === 'content_block_delta' && e.delta && e.delta.type === 'text_delta' && e.delta.text) {
          streamed += e.delta.text;
          onEvent({ type: 'text', text: streamed });
        } else if (e.type === 'content_block_start' && e.content_block && e.content_block.type === 'tool_use') {
          onEvent({ type: 'status', status: 'working' });
        }
      } else if (ev.type === 'assistant') {
        // 开了 partial 时 assistant 事件是完整内容块，只在没收到 delta 时兜底，避免重复拼接
        const parts = (ev.message && ev.message.content) || [];
        for (const p of parts) {
          if (p.type === 'text' && p.text && !streamed) {
            streamed = p.text;
            onEvent({ type: 'text', text: streamed });
          } else if (p.type === 'tool_use') {
            onEvent({ type: 'status', status: 'working' });
          }
        }
      } else if (ev.type === 'result') {
        result = ev;
      }
    },
  });

  const done = proc.done.then(({ code, stderr }) => {
    if (!result) {
      if (code !== 0) throw new Error(readableError(stderr, code));
      throw new Error('Claude Code 没有返回结果');
    }
    if (result.is_error) {
      throw new Error(result.result || 'Claude Code 返回错误');
    }
    const u = result.usage || {};
    const input = u.input_tokens || 0;
    const output = u.output_tokens || 0;
    return {
      text: result.result || streamed,
      sessionId: result.session_id || session,
      tokens: input || output ? { input, output, total: input + output } : null,
      durationMs: result.duration_ms || Date.now() - startedAt,
      costUsd: result.total_cost_usd || null,
    };
  });

  return { done, cancel: proc.cancel };
}

module.exports = { run };
