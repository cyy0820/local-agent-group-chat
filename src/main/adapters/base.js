// 适配器统一接口约定：run({cli, prompt, sessionId, cwd, timeoutMs, logDir, onEvent})
//   -> { done: Promise<{text, sessionId, tokens, durationMs}>, cancel() }
//   onEvent 事件：{type:'status', status:'thinking'|'working'} / {type:'text', text}
// 具体实现见 hermes.js / claude.js / codex.js / deepseek.js
