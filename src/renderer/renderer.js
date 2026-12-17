// 渲染进程：成员列表 / 消息渲染 / @ 输入 / 头像状态切换
const ipcApi = window.api;
const { STATES, candidates } = window.AvatarUtil;
const STATE_LABEL = { idle: '待机', thinking: '思考中', working: '干活中', happy: '完成', error: '出错', sleeping: '离线' };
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
function waitImg(img) {
  return new Promise((res) => {
    if (img.complete) return res();
    const done = () => res();
    img.addEventListener('load', done, { once: true });
    img.addEventListener('error', done, { once: true });
    setTimeout(res, 3000);
  });
}

/* ---------- 头像：按状态换图，缺图回退 <成员>.png，再缺显示彩色圆圈 ---------- */
function makeAvatar(member, small) {
  const wrap = el('div', 'avatar' + (small ? ' sm' : ''));
  wrap.dataset.member = member.id;
  wrap._member = member;
  const img = document.createElement('img');
  img.alt = member.name;
  img.draggable = false;
  const fb = el('div', 'avatar-fallback', member.name.slice(0, 1).toUpperCase());
  fb.hidden = true;
  const dots = el('span', 'dots');
  dots.append(el('i'), el('i'), el('i'));
  wrap.append(img, fb, dots);
  wrap._img = img;
  wrap._fb = fb;
  return wrap;
}

function paintAvatar(wrap, status) {
  const member = wrap._member;
  const img = wrap._img;
  wrap.dataset.status = status;
  for (const s of STATES) wrap.classList.toggle('st-' + s, s === status);
  const cands = candidates(member, status).map((p) => '../../' + p);
  let i = 0;
  wrap._fb.hidden = true;
  img.style.display = '';
  img.onload = () => { img.style.opacity = '1'; };
  img.onerror = () => {
    i += 1;
    if (i < cands.length) {
      img.src = cands[i];
    } else {
      img.onerror = null;
      img.onload = null;
      img.style.display = 'none';
      wrap._fb.hidden = false;
    }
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
  const card = document.querySelector(`.member[data-id="${id}"]`);
  if (card) {
    card.dataset.status = status;
    card._label.textContent = STATE_LABEL[status] || status;
    paintAvatar(card._avatar, status);
  }
  document.querySelectorAll(`.avatar[data-member="${id}"]`).forEach((w) => {
    if (card && w === card._avatar) return;
    paintAvatar(w, status);
  });
}

/* ---------- 成员名单 ---------- */
function renderMembers() {
  const box = $('#members');
  box.textContent = '';
  for (const m of state.members) {
    const card = el('div', 'member');
    card.dataset.id = m.id;
    const avatar = makeAvatar(m, false);
    const info = el('div', 'info');
    info.append(el('div', 'name', m.name), el('div', 'role', m.role));
    const st = el('div', 'status');
    const label = el('span', 'st-label', '');
    st.append(el('span', 'dot'), label);
    info.append(st);
    card.append(avatar, info);
    card._avatar = avatar;
    card._label = label;
    box.append(card);
    const status = state.statuses[m.id] || (m.enabled ? 'idle' : 'sleeping');
    card.dataset.status = status;
    label.textContent = STATE_LABEL[status] || status;
    paintAvatar(avatar, status);
  }
}

/* ---------- 消息 ---------- */
function addMessage(m) {
  if (state.seen.has(m.id)) return;
  state.seen.add(m.id);
  state.messages.push(m);
  const box = $('#messages');
  if (m.role === 'system') {
    box.append(el('div', 'sys', m.text));
  } else {
    const row = el('div', 'msg ' + m.role);
    if (m.role === 'agent') {
      const member = state.members.find((x) => x.id === m.memberId)
        || { id: m.memberId, name: m.name, avatar: `avatars/${m.memberId}.png` };
      const av = makeAvatar(member, true);
      paintAvatar(av, state.statuses[m.memberId] || 'idle');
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
  input.value = '';
  input.focus();
  await sendText(text);
});
input.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    form.requestSubmit();
  }
});

/* ---------- 自测（electron . --smoke 时由主进程调用） ---------- */
window.__smoke = async () => {
  const out = { states: [], send: {} };
  const card = document.querySelector('.member[data-id="hermes"] .avatar');
  for (const st of STATES) {
    setStatus('hermes', st);
    await waitImg(card._img);
    out.states.push({
      state: st,
      src: (card._img.getAttribute('src') || '').split('/').pop(),
      loaded: card._img.naturalWidth > 0,
      fallbackVisible: getComputedStyle(card._fb).display !== 'none',
      cls: card.classList.contains('st-' + st),
    });
  }
  setStatus('hermes', 'idle');
  await waitImg(card._img);

  state.statusLog = [];
  state.smokeStart = Date.now();
  sendText('@Hermes 只回复：连接成功');
  const reply = await waitFor(() => state.messages.find((m) => m.memberId === 'hermes' && m.ts >= state.smokeStart), 120000);
  out.send.reply = reply ? reply.text : null;
  out.send.meta = reply ? reply.meta : null;
  await waitFor(() => state.statuses.hermes === 'idle', 8000);
  out.send.statuses = state.statusLog.filter((x) => x.id === 'hermes').map((x) => x.status);
  const bubble = document.querySelector('.msg.agent .avatar');
  out.send.bubbleAvatar = bubble ? (bubble._img.getAttribute('src') || '').split('/').pop() : null;
  out.send.bubbleLoaded = bubble ? bubble._img.naturalWidth > 0 : false;
  out.send.finalStatus = state.statuses.hermes;
  return out;
};

init();
