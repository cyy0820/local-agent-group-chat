// 适配器统一接口约定：run({cli, cliArgs, prompt, sessionId, cwd, timeoutMs, logDir, onEvent})
//   -> { done: Promise<{text, sessionId, tokens, durationMs}>, cancel() }
//   onEvent 事件：{type:'status', status:'working'} / {type:'text', text}（text 为累计到目前的文本）
// 具体实现见 hermes.js / claude.js / codex.js
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

// 通用 JSONL 子进程运行器：逐行解析 stdout 的 JSON 事件，写原始日志，支持超时/取消
function startJsonl({ cmd, args, cwd, env, timeoutMs = 600000, logDir, tag, onLine }) {
  const child = spawn(cmd, args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  fs.mkdirSync(logDir, { recursive: true });
  const logFile = path.join(logDir, `${tag}-${Date.now()}.log`);
  const log = fs.createWriteStream(logFile);
  let buf = '';
  let stderr = '';
  let cancelled = false; // true = 用户取消；string = 超时等原因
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

  child.stdout.on('data', (d) => {
    const s = d.toString('utf8');
    log.write(s);
    buf += s;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (!line) continue;
      try { onLine(JSON.parse(line)); } catch { /* 非 JSON 行忽略 */ }
    }
  });
  child.stderr.on('data', (d) => {
    const s = d.toString('utf8');
    log.write(s);
    stderr += s;
  });
  child.on('error', (err) => finish(new Error(`无法启动：${err.message}`)));
  child.on('close', (code) => {
    if (cancelled) {
      const e = new Error(typeof cancelled === 'string' ? cancelled : '已取消');
      if (cancelled === true) e.cancelled = true;
      return finish(e);
    }
    finish(null, { code, stderr, logFile });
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

// 从 stderr 里挑一条能看的错误信息（过滤掉已知的无害告警行）
function readableError(stderr, code) {
  const lines = String(stderr || '').trim().split('\n').map((s) => s.trim())
    .filter((s) => s && !s.startsWith('[claude-code:') && !s.startsWith('Reading additional input'));
  return lines.pop() || `进程退出码 ${code}`;
}

module.exports = { startJsonl, readableError };
