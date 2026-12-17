// Hermes 适配器：hermes chat -q <指令> --format stream-json --source cli，续聊 --resume <session_id>
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

function run({ cli, prompt, sessionId, cwd, timeoutMs = 600000, logDir, onEvent = () => {} }) {
  const args = ['chat', '-q', prompt, '--format', 'stream-json', '--source', 'cli'];
  if (sessionId) args.push('--resume', sessionId);
  const env = { ...process.env };
  delete env.PYTHONPATH; // Hermes 终端注入的 PYTHONPATH 会污染别的解释器

  const child = spawn(cli, args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  fs.mkdirSync(logDir, { recursive: true });
  const logFile = path.join(logDir, `hermes-${Date.now()}.log`);
  const log = fs.createWriteStream(logFile);

  let buf = '';
  let stderr = '';
  let result = null;
  const texts = [];
  let cancelled = false;
  let settled = false;
  let timer;
  let resolveDone;
  let rejectDone;
  const done = new Promise((res, rej) => { resolveDone = res; rejectDone = rej; });

  function finish(err, value) {
    if (settled) return;
    settled = true;
    clearTimeout(timer);
    log.end();
    if (err) rejectDone(err); else resolveDone(value);
  }

  function handleEvent(ev) {
    if (ev.type === 'system') return; // init 行不算「干活中」
    if (ev.type === 'text') {
      if (ev.text) texts.push(ev.text);
      onEvent({ type: 'text', text: ev.text || '' });
      return;
    }
    if (ev.type === 'result') { result = ev; return; }
    onEvent({ type: 'status', status: 'working' });
  }

  child.stdout.on('data', (d) => {
    const s = d.toString('utf8');
    log.write(s);
    buf += s;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (!line) continue;
      try { handleEvent(JSON.parse(line)); } catch { /* 非 JSON 行忽略 */ }
    }
  });
  child.stderr.on('data', (d) => {
    const s = d.toString('utf8');
    log.write(s);
    stderr += s;
  });
  child.on('error', (err) => finish(new Error(`无法启动 Hermes：${err.message}`)));
  child.on('close', (code) => {
    if (cancelled) {
      const e = new Error(typeof cancelled === 'string' ? cancelled : '已取消');
      if (cancelled === true) e.cancelled = true;
      return finish(e);
    }
    if (!result) {
      const last = stderr.trim().split('\n').filter(Boolean).pop();
      return finish(new Error(last || `Hermes 退出码 ${code}，没有返回结果`));
    }
    if (result.exit_code && result.exit_code !== 0) {
      return finish(new Error(result.text || `Hermes 退出码 ${result.exit_code}`));
    }
    finish(null, {
      text: result.text || texts.join(''),
      sessionId: result.session_id || sessionId || null,
      tokens: result.tokens || null,
      durationMs: result.duration_ms || null,
      logFile,
    });
  });

  timer = setTimeout(() => {
    const span = timeoutMs >= 60000 ? `${Math.round(timeoutMs / 60000)} 分钟` : `${Math.round(timeoutMs / 1000)} 秒`;
    cancelled = `超过 ${span}没回复，已停止`;
    child.kill();
  }, timeoutMs);

  return {
    done,
    cancel() {
      cancelled = true;
      child.kill();
    },
  };
}

module.exports = { run };
