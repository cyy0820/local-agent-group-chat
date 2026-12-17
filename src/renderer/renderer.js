// 渲染进程：成员列表 / 消息渲染 / @ 输入 / 头像（单张静态半身图，状态用点+文字表示）
const ipcApi = window.api;
const STATE_LABEL = { idle: '空闲', thinking: '思考中…', working: '思考中…', happy: '完成', error: '出错', sleeping: '离线' };
const STATES = ['idle', 'thinking', 'working', 'happy', 'error', 'sleeping'];
const TASK_LABEL = { thinking: '思考中', working: '干活中', done: '完成', error: '出错', cancelled: '已取消' };

const state = { members: [], messages: [], tasks: [], statuses: {}, statusLog: [], seen: new Set(), smokeStart: 0 };
const $ = (s) => document.querySelector(s);

function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitFor(fn, timeout = 90000, step = 200) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const v = fn();
    if (v) return v;
    await sleep(step);
  }
  return null;
}
async function waitImg(img, wrap) {
  const end = Date.now() + 3000;
  while (Date.now() < end) {
    if (img.style.display !== 'none' && img.complete && img.naturalWidth > 0) return;
    if (wrap && wrap._fb && !wrap._fb.hidden) return;
    await sleep(30);
  }
}

/* ---------- 头像：每个成员一张静态半身图；只有离线时换成趴着睡觉的图并变灰 ---------- */
function makeAvatar(member, small, status = 'idle') {
  const wrap = el('div', 'avatar' + (small ? ' sm' : ''));
  wrap.dataset.member = member.id;
  wrap._member = member;
  wrap._base = member.avatar || `avatars/${member.id}.png`;
  wrap._status = status;
  const img = document.createElement('img');
  img.alt = member.name;
  img.draggable = false;
  const fb = el('div', 'avatar-fallback', member.name.slice(0, 1).toUpperCase());
  fb.hidden = true;
  wrap.append(img, fb);
  wrap._img = img;
  wrap._fb = fb;
  paintAvatar(wrap);
  return wrap;
}

function paintAvatar(wrap) {
  const img = wrap._img;
  // 离线：<成员>-sleeping.png（趴着睡觉）→ 缺图回退 <成员>.png → 彩色圆圈
  const cands = (wrap._status === 'sleeping'
    ? [`avatars/${wrap._member.id}-sleeping.png`, wrap._base]
    : [wrap._base]).map((p) => '../../' + p);
  let i = 0;
  wrap._fb.hidden = true;
  img.style.display = '';
  img.onload = () => { img.style.opacity = '1'; };
  img.onerror = () => {
    i += 1;
    if (i < cands.length) {
      img.src = cands[i];
      return;
    }
    img.onerror = null;
    img.onload = null;
    img.style.display = 'none';
    wrap._fb.hidden = false;
  };
  if (img.getAttribute('src') === cands[0] && img.complete && img.naturalWidth > 0) {
    img.style.opacity = '1';
  } else {
    img.style.opacity = '0';
    img.src = cands[0];
  }
}

function setStatus(id, status, silent) {
  const prev = state.statuses[id];
  state.statuses[id] = status;
  if (!silent && prev !== status) state.statusLog.push({ id, status, t: Date.now() });
  if (status === 'thinking' || status === 'working') {
    const member = state.members.find((m) => m.id === id);
    if (member && member.enabled) showPending(member, status);
  } else {
    removePending(id);
  }
  const card = document.querySelector(`.member[data-id="${id}"]`);
  if (card) {
    card.dataset.status = status;
    card._label.textContent = STATE_LABEL[status] || status;
  }
  const crossing = (prev === 'sleeping') !== (status === 'sleeping');
  document.querySelectorAll(`.avatar[data-member="${id}"]`).forEach((w) => {
    w.classList.toggle('offline', status === 'sleeping');
    if (crossing) {
      w._status = status;
      paintAvatar(w);
    } else {
      w._status = status;
    }
  });
}

/* ---------- 正在回复占位气泡 ---------- */
const pendingRows = new Map();
const pendingStream = new Map();
function showPending(member, status) {
  let row = pendingRows.get(member.id);
  if (!row) {
    row = el('div', 'msg agent pending');
    const av = makeAvatar(member, true);
    const bubble = el('div', 'bubble');
    const text = el('div', 'text pending-text');
    bubble.append(el('div', 'meta', member.name), text);
    row.append(av, bubble);
    row._textEl = text;
    $('#messages').append(row);
    pendingRows.set(member.id, row);
  }
  const streamed = pendingStream.get(member.id);
  if (streamed) {
    row._textEl.textContent = streamed;
  } else if (!row._label) {
    const label = el('span', 'pending-label', '');
    const dots = el('span', 'pending-dots');
    dots.append(el('i'), el('i'), el('i'));
    row._textEl.append(label, dots);
    row._label = label;
    row._label.textContent = status === 'working' ? '正在干活…' : '正在思考…';
  } else {
    row._label.textContent = status === 'working' ? '正在干活…' : '正在思考…';
  }
  const box = $('#messages');
  box.scrollTop = box.scrollHeight;
}
function removePending(memberId) {
  const row = pendingRows.get(memberId);
  if (row) {
    row.remove();
    pendingRows.delete(memberId);
  }
  pendingStream.delete(memberId);
}
function onStream(ev) {
  pendingStream.set(ev.id, ev.text || '');
  const row = pendingRows.get(ev.id);
  if (row) {
    row._textEl.textContent = ev.text || '';
    const box = $('#messages');
    box.scrollTop = box.scrollHeight;
  }
}

/* ---------- 成员名单 ---------- */
function renderMembers() {
  const box = $('#members');
  box.textContent = '';
  for (const m of state.members) {
    const card = el('div', 'member');
    card.dataset.id = m.id;
    const status = state.statuses[m.id] || (m.enabled ? 'idle' : 'sleeping');
    const avatar = makeAvatar(m, false, status);
    avatar.classList.toggle('offline', status === 'sleeping');
    const info = el('div', 'info');
    info.append(el('div', 'name', m.name), el('div', 'role', m.role));
    const st = el('div', 'status');
    const label = el('span', 'st-label', STATE_LABEL[status] || status);
    st.append(el('span', 'dot'), label);
    info.append(st);
    card.append(avatar, info);
    card._avatar = avatar;
    card._label = label;
    box.append(card);
    card.dataset.status = status;
  }
}

/* ---------- 消息 ---------- */
function addMessage(m) {
  if (state.seen.has(m.id)) return;
  state.seen.add(m.id);
  state.messages.push(m);
  if (m.role === 'agent') removePending(m.memberId);
  const box = $('#messages');
  if (m.role === 'system') {
    box.append(el('div', 'sys', m.text));
  } else {
    const row = el('div', 'msg ' + m.role);
    if (m.role === 'agent') {
      const member = state.members.find((x) => x.id === m.memberId)
        || { id: m.memberId, name: m.name, avatar: `avatars/${m.memberId}.png` };
      const av = makeAvatar(member, true, state.statuses[m.memberId] || 'idle');
      av.classList.toggle('offline', state.statuses[m.memberId] === 'sleeping');
      row.append(av);
    }
    const bubble = el('div', 'bubble');
    const meta = el('div', 'meta', m.role === 'agent' ? m.name : 'Logan');
    if (m.meta && m.meta.durationMs) meta.textContent += ` · ${(m.meta.durationMs / 1000).toFixed(1)}s`;
    if (m.meta && m.meta.tokens && m.meta.tokens.total) meta.textContent += ` · ${m.meta.tokens.total} tok`;
    bubble.append(meta, el('div', 'text', m.text));
    row.append(bubble);
    box.append(row);
  }
  box.scrollTop = box.scrollHeight;
}

/* ---------- 右侧任务区 ---------- */
function renderTasks() {
  const box = $('#task-list');
  box.textContent = '';
  if (!state.tasks.length) {
    box.append(el('div', 'empty', '还没有任务'));
    return;
  }
  for (const t of [...state.tasks].reverse()) {
    const card = el('div', 'task');
    const head = el('div', 'task-head');
    head.append(el('span', 'task-name', t.name), el('span', 'task-status st-' + t.status, TASK_LABEL[t.status] || t.status));
    card.append(head, el('div', 'task-text', t.text || ''));
    const secs = t.durationMs
      ? `${(t.durationMs / 1000).toFixed(1)}s`
      : ['thinking', 'working'].includes(t.status) ? `${Math.round((Date.now() - t.startedAt) / 1000)}s…` : '';
    if (secs) card.append(el('div', 'task-meta', secs));
    if (['thinking', 'working'].includes(t.status)) {
      const btn = el('button', 'cancel', '取消');
      btn.onclick = () => ipcApi.cancel(t.id);
      card.append(btn);
    }
    box.append(card);
  }
}

function upsertTask(task) {
  const i = state.tasks.findIndex((t) => t.id === task.id);
  if (i >= 0) state.tasks[i] = task; else state.tasks.push(task);
  renderTasks();
}

/* ---------- 发送 / 事件 ---------- */
async function sendText(raw) {
  const text = String(raw || '').trim();
  if (!text) return null;
  return ipcApi.send(text);
}

ipcApi.onEvent((ev) => {
  if (ev.type === 'message') addMessage(ev.message);
  else if (ev.type === 'status') setStatus(ev.id, ev.status);
  else if (ev.type === 'task') upsertTask(ev.task);
  else if (ev.type === 'stream') onStream(ev);
});

async function init() {
  const data = await ipcApi.init();
  state.members = data.members;
  state.statuses = { ...data.statuses };
  state.tasks = data.tasks || [];
  renderMembers();
  for (const m of data.messages || []) addMessage(m);
  renderTasks();
  $('#input').focus();
}

const form = $('#composer');
const input = $('#input');
form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const text = input.value.trim();
  if (!text) return;
  hideMention();
  input.value = '';
  input.focus();
  await sendText(text);
});

/* ---------- @ 成员弹窗 ---------- */
const mention = { open: false, items: [], index: 0, ctx: null };
function mentionCtx() {
  const pos = input.selectionStart;
  const m = /@([^\s@]*)$/.exec(input.value.slice(0, pos));
  return m ? { query: m[1], start: m.index } : null;
}
function mentionItems(query) {
  const q = query.toLowerCase();
  const items = state.members
    .filter((m) => [m.id, m.name, m.name.replace(/\s+/g, '')].some((a) => a.toLowerCase().startsWith(q)))
    .map((m) => ({ member: m, insert: m.name }));
  if ('所有人'.startsWith(query) || 'all'.startsWith(q)) {
    items.push({ member: { id: 'all', name: '所有人', avatar: 'avatars/all.png', role: '全部已接入成员' }, insert: '所有人' });
  }
  return items;
}
function hideMention() {
  mention.open = false;
  mention.items = [];
  mention.index = 0;
  $('#mention-popup').hidden = true;
}
function renderMention() {
  const ctx = mentionCtx();
  const pop = $('#mention-popup');
  if (!ctx) return hideMention();
  const items = mentionItems(ctx.query);
  if (!items.length) return hideMention();
  mention.open = true;
  mention.items = items;
  mention.ctx = ctx;
  if (mention.index >= items.length) mention.index = 0;
  pop.textContent = '';
  items.forEach((it, i) => {
    const row = el('button', 'mention-item' + (i === mention.index ? ' active' : ''));
    row.type = 'button';
    const av = makeAvatar(it.member, true, state.statuses[it.member.id] || 'sleeping');
    av.classList.add('xs');
    av.classList.toggle('offline', (state.statuses[it.member.id] || 'sleeping') === 'sleeping');
    row.append(av, el('span', 'mention-name', it.member.name), el('span', 'mention-role', it.member.role));
    row.addEventListener('mousedown', (e) => { e.preventDefault(); acceptMention(i); });
    pop.append(row);
  });
  pop.hidden = false;
}
function acceptMention(i) {
  const it = mention.items[i != null ? i : mention.index];
  if (!it || !mention.ctx) return;
  const before = input.value.slice(0, mention.ctx.start);
  const after = input.value.slice(input.selectionStart);
  const insert = '@' + it.insert + ' ';
  input.value = before + insert + after;
  const caret = before.length + insert.length;
  input.setSelectionRange(caret, caret);
  hideMention();
  input.focus();
}
input.addEventListener('input', () => {
  mention.index = 0;
  renderMention();
});
input.addEventListener('blur', () => setTimeout(hideMention, 150));
input.addEventListener('keydown', (e) => {
  if (mention.open) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      mention.index = (mention.index + 1) % mention.items.length;
      renderMention();
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      mention.index = (mention.index - 1 + mention.items.length) % mention.items.length;
      renderMention();
      return;
    }
    if (e.key === 'Enter' || e.key === 'Tab') {
      e.preventDefault();
      acceptMention();
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      hideMention();
      return;
    }
  }
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    form.requestSubmit();
  }
});

/* ---------- 自测（electron . --smoke 时由主进程调用） ---------- */
window.__smoke = async () => {
  const out = { states: [] };
  const card = document.querySelector('.member[data-id="hermes"] .avatar');
  const memberCard = card.closest('.member');
  await waitImg(card._img, card);

  // 头像始终是同一张静态图；状态变化只影响状态点/文字/离线灰
  for (const st of STATES) {
    setStatus('hermes', st);
    await waitImg(card._img, card);
    out.states.push({
      state: st,
      label: memberCard._label.textContent,
      cardStatus: memberCard.dataset.status,
      src: (card._img.getAttribute('src') || '').split('/').pop(),
      loaded: card._img.naturalWidth > 0,
      fallbackVisible: getComputedStyle(card._fb).display !== 'none',
      offline: card.classList.contains('offline'),
      gray: (getComputedStyle(card._img).filter || '').includes('grayscale'),
    });
  }
  setStatus('hermes', 'idle');
  await waitImg(card._img, card);
  out.idle = {
    src: (card._img.getAttribute('src') || '').split('/').pop(),
    loaded: card._img.naturalWidth > 0,
    pendingBubble: !!document.querySelector('.msg.pending'),
  };
  out.sizes = {
    member: Math.round(document.querySelector('.member .avatar').getBoundingClientRect().width),
    little: 0,
  };

  state.statusLog = [];
  state.smokeStart = Date.now();
  sendText('@Hermes 只回复：连接成功');
  const pendingEl = await waitFor(() => document.querySelector('.msg.pending'), 6000);
  out.send = {
    pendingShown: !!pendingEl,
    pendingText: pendingEl ? pendingEl.querySelector('.pending-text').textContent : null,
    pendingHasAvatar: pendingEl ? !!pendingEl.querySelector('.avatar img') : false,
  };
  const reply = await waitFor(() => state.messages.find((m) => m.memberId === 'hermes' && m.ts >= state.smokeStart), 120000);
  out.send.reply = reply ? reply.text : null;
  out.send.meta = reply ? reply.meta : null;
  await waitFor(() => state.statuses.hermes === 'idle', 8000);
  out.send.pendingGone = !document.querySelector('.msg.pending');
  out.send.statuses = state.statusLog.filter((x) => x.id === 'hermes').map((x) => x.status);
  const bubble = document.querySelector('.msg.agent .avatar');
  out.send.bubbleAvatar = bubble ? (bubble._img.getAttribute('src') || '').split('/').pop() : null;
  out.send.bubbleLoaded = bubble ? bubble._img.naturalWidth > 0 : false;
  out.send.finalStatus = state.statuses.hermes;
  if (bubble) out.sizes.little = Math.round(bubble.getBoundingClientRect().width);

  // 没 @ 任何人不触发回复
  out.plain = await ipcApi.send('这是一条不 @ 任何人的测试消息');

  // 阶段 2：Claude Code、Codex（流式文本进占位气泡）以及 @所有人 依次回复
  async function sendAndWait(id, text, timeout = 150000) {
    const since = Date.now();
    sendText(text);
    let streamed = null;
    let sawPending = false;
    let sawWorking = false;
    const watcher = (async () => {
      const end = Date.now() + timeout;
      while (Date.now() < end) {
        const row = pendingRows.get(id);
        if (row) {
          sawPending = true;
          const t = row._textEl.textContent || '';
          if (t && !t.includes('正在')) streamed = t;
        }
        if (state.statuses[id] === 'working') sawWorking = true;
        if (state.messages.some((m) => m.memberId === id && m.ts >= since)) break;
        await sleep(80);
      }
    })();
    const reply = await waitFor(() => state.messages.find((m) => m.memberId === id && m.ts >= since), timeout);
    await watcher;
    await waitFor(() => state.statuses[id] === 'idle', 8000);
    return {
      reply: reply ? reply.text : null,
      meta: reply ? reply.meta : null,
      sessionSaved: !!state.statuses[id],
      sawPending,
      sawWorking,
      streamed: streamed ? streamed.slice(0, 40) : null,
    };
  }
  out.claude = await sendAndWait('claude', '@Claude Code 只回复：连接成功');
  out.codex = await sendAndWait('codex', '@Codex 只回复：连接成功');
  out.statusLog2 = state.statusLog.slice();

  const allSince = Date.now();
  sendText('@所有人 只回复：收到');
  const allDone = await waitFor(() => {
    const ms = state.messages.filter((m) => m.role === 'agent' && m.ts >= allSince);
    return ms.length >= 3 ? ms : null;
  }, 180000);
  out.all = {
    count: allDone ? allDone.length : 0,
    order: (allDone || []).map((m) => m.memberId),
    replies: (allDone || []).map((m) => (m.text || '').slice(0, 20)),
  };
  await waitFor(() => !document.querySelector('.msg.pending'), 10000);

  // @ 弹窗：输入 @her → 只出现 Hermes → 回车确认 → 插入 @Hermes
  input.value = '@her';
  input.setSelectionRange(4, 4);
  input.dispatchEvent(new Event('input'));
  const pop = $('#mention-popup');
  const keys = (k) => input.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
  out.popup = {
    open: !pop.hidden,
    names: [...pop.querySelectorAll('.mention-name')].map((n) => n.textContent),
    hasAvatarImg: !!pop.querySelector('.mention-item .avatar'),
    selected: (pop.querySelector('.mention-item.active .mention-name') || {}).textContent || null,
  };
  keys('Enter');
  out.popup.afterEnter = { value: input.value, closed: pop.hidden };
  input.value = '@';
  input.setSelectionRange(1, 1);
  input.dispatchEvent(new Event('input'));
  out.popup.allCount = pop.querySelectorAll('.mention-item').length;
  keys('ArrowDown');
  out.popup.afterArrowDown = (pop.querySelector('.mention-item.active .mention-name') || {}).textContent || null;
  keys('Escape');
  out.popup.escClosed = pop.hidden;
  input.value = '';
  input.dispatchEvent(new Event('input'));
  return out;
};

init();
