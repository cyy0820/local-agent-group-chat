// 本地存储：群聊记录、任务记录、各成员 session_id（data/chat.json）
const fs = require('fs');
const path = require('path');

class Store {
  constructor(dir) {
    this.dir = dir;
    this.file = path.join(dir, 'chat.json');
    this.data = { messages: [], sessions: {}, tasks: [] };
    try {
      Object.assign(this.data, JSON.parse(fs.readFileSync(this.file, 'utf8')));
    } catch { /* 首次运行没有文件 */ }
  }

  save() {
    fs.mkdirSync(this.dir, { recursive: true });
    fs.writeFileSync(this.file, JSON.stringify(this.data, null, 2));
  }

  addMessage(message) {
    this.data.messages.push(message);
    this.save();
    return message;
  }

  getSession(id) {
    return this.data.sessions[id] || null;
  }

  setSession(id, sessionId) {
    this.data.sessions[id] = sessionId;
    this.save();
  }
}

module.exports = { Store };
