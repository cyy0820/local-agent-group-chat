# local-agent-group-chat

本机桌面版 Agent 群聊：把本机多个 CLI agent（Hermes、Claude Code、Codex）拉进同一个群聊窗口，@ 谁谁干活，过程、状态、产物都在窗口里看得见。

- 形态：Windows 桌面应用（Electron），双击打开，不用浏览器、不开网络端口
- 数据全部在本地；群聊记录、日志不进仓库
- 方案正本：[docs/方案-本地Agent群聊.md](docs/方案-本地Agent群聊.md)

## 当前进度

| 阶段 | 内容 | 状态 |
|------|------|------|
| 阶段 0 | 本机探测（node / 三个 CLI / GitHub） | ✅ 2026-12-17 |
| 阶段 1 | Electron 骨架 + 群聊界面 + 只接 Hermes | ⬜ 待做 |
| 阶段 2 | 接 Claude Code、Codex，流式/续聊/取消/超时 | ⬜ 待做 |
| 阶段 3 | 群主模式、多状态头像图、任务区、导出 | ⬜ 待做 |
| 阶段 4 | DeepSeek Harness（可选） | ⬜ 待做 |

### 阶段 0 探测结果（2026-12-17）

| Agent | 版本 | 可用命令 | 流式 | 续聊 | 最小测试 |
|-------|------|----------|------|------|----------|
| Hermes | v1.0.4+1560 | `hermes chat -q "<指令>" -Q --source cli`（或 `--format stream-json`） | text 模式非流式；stream-json 可逐行事件 | `-r <session_id>`，session_id 在 stderr `session_id:` 行，退出前输出 | 46s / stream-json 45s，返回「连接成功」 |
| Claude Code | 2.1.337 | `claude -p "<指令>" --output-format stream-json --verbose` | 是（JSONL） | `--resume <session_id>`，在 system/init 与 result 事件里 | 8.5s，返回「连接成功」 |
| Codex | 0.172.0 | `codex exec --json --skip-git-repo-check "<指令>"` | 是（JSONL） | `codex exec resume --json <thread_id> "<指令>"`，thread_id 在 `thread.started` | 8.3s，返回「连接成功」 |

环境：Node v24.21.0 / npm 11.19.0 / git 2.56.1。

## 目录

```
src/
  main/                主进程（Node.js）
    main.js            入口：窗口 + 托盘 + 生命周期
    ipc.js             渲染进程 ↔ 主进程通信
    router.js          @ 解析、排队、共享上下文
    store.js           群聊/任务记录、session_id 存储（data/chat.json）
    adapters/          每个 agent 一个适配器，统一接口（base.js）
      hermes.js        Hermes（阶段 1）
      claude.js        Claude Code（阶段 2）
      codex.js         Codex（阶段 2）
      deepseek.js      DeepSeek Harness（预留，阶段 4）
  renderer/            界面（HTML/CSS/JS）
    index.html  styles.css  renderer.js
docs/                  方案文档
avatars/               虚拟形象图（缺图时应用用占位）
config.example.json    成员配置示例；真实 config.json 不入库
package.json           项目清单（无依赖，阶段 1 再装 Electron）
```

本地数据（都在 `.gitignore` 里，不进仓库）：

```
config.json            本机配置（成员、命令、超时）
agents/hermes|claude|codex/   各成员工作目录
data/                  群聊记录 chat.json
logs/                  子进程原始输出
```

## 虚拟形象（动态）

每个成员的头像要能看出状态（待机 / 思考 / 干活 / 完成 / 等你确认 / 出错 / 离线），成员名单和消息气泡旁的头像都要有区分。

- **阶段 1（静态图 + CSS 动画）**：只用 `avatars/<成员>.png`，靠 CSS 动画表现状态——待机时轻轻上下浮动；思考/等待回复时左右小幅歪头，旁边显示省略号动画；正在回复时小幅度弹跳；出错时抖一下并显示红色状态点；离线或不可用时变灰。
- **阶段 3（多状态图）**：文件名约定 `avatars/<成员>-idle.png`、`<成员>-thinking.png`、`<成员>-working.png`、`<成员>-happy.png`、`<成员>-error.png`、`<成员>-sleeping.png`；状态切换时换图并淡入过渡。缺哪张就自动回退到 `avatars/<成员>.png`，再缺就回退到彩色圆圈占位——不报错、不显示破图。状态图由 Muse 统一画，代码只负责换图机制和回退逻辑。

验收：@ 一个成员后头像立刻进入思考/工作状态动画；回复完成回到待机浮动；把某个 agent 的命令改错时头像进入出错状态且有明确提示；全程动画不卡顿、不影响打字和滚动。

## 如何启动

阶段 1 完成后补充。当前尚无应用程序代码。
