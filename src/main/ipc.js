// IPC 通道：渲染进程 ↔ 主进程（发消息、状态推送、任务取消）
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { ipcMain } = require('electron');
const { Store } = require('./store');
const router = require('./router');

// 已实现的适配器（阶段 1：Hermes；阶段 2：Claude Code、Codex）
const adapters = {
  hermes: require('./adapters/hermes'),
  claude: require('./adapters/claude'),
  codex: require('./adapters/codex'),
};

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function register({ appDir, getWindow, config }) {
  const store = new Store(path.join(appDir, 'data'));
  const members = config.members;
  const statuses = {};
  for (const m of members) statuses[m.id] = m.enabled ? 'idle' : 'sleeping';
  const running = new Map();
  let chain = Promise.resolve();

  const emit = (ev) => {
    const w = getWindow();
    if (w && !w.isDestroyed()) w.webContents.send('event', ev);
  };
  const setStatus = (id, status) => {
    statuses[id] = status;
    emit({ type: 'status', id, status });
  };
  const sysMessage = (text) => {
    const message = { id: crypto.randomUUID(), role: 'system', text, ts: Date.now() };
    store.addMessage(message);
    emit({ type: 'message', message });
    return message;
  };

  async function runMember(member, userText) {
    const adapter = adapters[member.id];
    if (!member.enabled || !adapter) {
      sysMessage(`${member.name} 还没接入，这条 @ 没有触发回复`);
      return;
    }
    const startedAt = Date.now();
    const task = {
      id: crypto.randomUUID(), memberId: member.id, name: member.name,
      text: userText.slice(0, 200), status: 'thinking', startedAt, durationMs: 0,
    };
    store.data.tasks.push(task);
    if (store.data.tasks.length > 50) store.data.tasks.splice(0, store.data.tasks.length - 50);
    store.save();
    emit({ type: 'task', task });
    setStatus(member.id, 'thinking');

    const handle = adapter.run({
      cli: member.cli,
      cliArgs: member.cliArgs || [],
      prompt: router.buildPrompt(member, store.data.messages, config),
      sessionId: store.getSession(member.id),
      cwd: ensureDir(path.resolve(appDir, member.workdir || '.')),
      timeoutMs: config.timeoutMs || 600000,
      logDir: path.join(appDir, 'logs'),
      onEvent: (ev) => {
        if (ev.type === 'status') {
          task.status = ev.status;
          emit({ type: 'task', task });
          setStatus(member.id, ev.status);
        } else if (ev.type === 'text') {
          emit({ type: 'stream', id: member.id, text: ev.text || '' });
        }
      },
    });
    running.set(task.id, handle);

    try {
      const r = await handle.done;
      if (r.sessionId) store.setSession(member.id, r.sessionId);
      const used = r.durationMs || Date.now() - startedAt;
      task.status = 'done';
      task.durationMs = used;
      store.save();
      emit({ type: 'task', task });
      const message = {
        id: crypto.randomUUID(), role: 'agent', memberId: member.id, name: member.name,
        text: r.text || '（空回复）', ts: Date.now(), meta: { durationMs: used, tokens: r.tokens || null },
      };
      store.addMessage(message);
      emit({ type: 'message', message });
      setStatus(member.id, 'happy');
      setTimeout(() => {
        if (statuses[member.id] === 'happy') setStatus(member.id, 'idle');
      }, 2500);
    } catch (err) {
      task.status = err.cancelled ? 'cancelled' : 'error';
      task.durationMs = Date.now() - startedAt;
      store.save();
      emit({ type: 'task', task });
      if (err.cancelled) {
        setStatus(member.id, 'idle');
        sysMessage(`${member.name} 的任务已取消`);
      } else {
        setStatus(member.id, 'error');
        sysMessage(`${member.name} 出错了：${err.message}`);
      }
    } finally {
      running.delete(task.id);
    }
  }

  ipcMain.handle('app:init', () => ({
    members: members.map((m) => ({
      id: m.id, name: m.name, role: m.role, avatar: m.avatar, enabled: !!m.enabled,
    })),
    messages: store.data.messages,
    tasks: store.data.tasks.slice(-30),
    statuses,
  }));

  ipcMain.handle('chat:send', (_e, raw) => {
    const text = String(raw || '').trim();
    if (!text) return { ok: false };
    const message = { id: crypto.randomUUID(), role: 'user', name: 'Logan', text, ts: Date.now() };
    store.addMessage(message);
    emit({ type: 'message', message });
    // 没 @ 任何人 → 谁都不回复
    const targets = router.parseMentions(text, members);
    if (!targets.length) return { ok: true, triggered: 0 };
    chain = chain
      .then(async () => { for (const m of targets) await runMember(m, text); })
      .catch((err) => sysMessage('群聊路由出错：' + err.message));
    return { ok: true, triggered: targets.length };
  });

  ipcMain.handle('chat:cancel', (_e, taskId) => {
    const handle = running.get(taskId);
    if (!handle) return { ok: false };
    handle.cancel();
    return { ok: true };
  });
}

module.exports = { register };
