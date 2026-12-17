# local-agent-group-chat

本机桌面版 Agent 群聊：把本机多个 CLI agent（Hermes、Claude Code、Codex）拉进同一个群聊窗口，@ 谁谁干活，过程、状态、产物都在窗口里看得见。

- 形态：Windows 桌面应用（Electron），双击打开，不用浏览器、不开网络端口
- 数据全部在本地；群聊记录、日志不进仓库
- 方案正本：[docs/方案-本地Agent群聊.md](docs/方案-本地Agent群聊.md)

## 当前进度

| 阶段 | 内容 | 状态 |
|------|------|------|
| 阶段 0 | 本机探测（node / 三个 CLI / GitHub） | ✅ 2026-12-17 |
| 阶段 1 | Electron 骨架 + 群聊界面 + 只接 Hermes | ✅ 2026-12-17（@Hermes 对话/续聊、记录持久化、静态半身头像 + 状态点/文字、@ 成员弹窗、打包绿色版 + 桌面快捷方式） |
| 阶段 2 | 接 Claude Code、Codex，流式/续聊/取消/超时 | ✅ 2026-12-17（Claude Code / Codex 已接入：流式文本进占位气泡、各自 session 续聊、取消、超时、@所有人依次回复） |
| 阶段 3 | 群主模式、任务区、导出 | 🟡 多状态头像图已取消（改为单张静态半身头像 + 状态点/文字）；用时/token 已显示；待：群主模式、导出记录 |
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
    preload.js         给渲染进程暴露受限 IPC 接口
    ipc.js             渲染进程 ↔ 主进程通信（@ 路由、状态推送、取消）
    router.js          @ 解析、共享上下文
    store.js           群聊/任务记录、session_id 存储（data/chat.json）
    adapters/          每个 agent 一个适配器，统一接口（base.js：JSONL 子进程运行器 + 超时/取消/日志）
      hermes.js        Hermes（阶段 1：stream-json 事件，session 存 result 行）
      claude.js        Claude Code（阶段 2：stream-json + --include-partial-messages 逐字流式，--resume 续聊）
      codex.js         Codex（阶段 2：exec --json，thread_id 续聊；cli=node、cliArgs=[codex.js]）
      deepseek.js      DeepSeek Harness（预留，阶段 4）
  renderer/            界面（HTML/CSS/JS）
    index.html  styles.css  renderer.js
tests/
  avatar.test.js       头像文件检查（5 张半身图 + 5 张 sleeping 图，无动图）
docs/                  方案文档
avatars/               五位成员半身头像（各 1 张 png）+ 离线睡觉图 <成员>-sleeping.png（各 1 张）
config.example.json    成员配置示例；真实 config.json 不入库
package.json           项目清单（Electron 45.8.1，devDependency）
```

本地数据（都在 `.gitignore` 里，不进仓库）：

```
config.json            本机配置（成员、命令、超时）
agents/hermes|claude|codex/   各成员工作目录
data/                  群聊记录 chat.json
logs/                  子进程原始输出
```

## 虚拟形象（静态头像 + 状态点/文字）

每个成员平时显示**一张静态半身头像**（`avatars/<成员>.png`，muse/deepseek/claude/codex/hermes 共 5 张），成员名单和消息气泡旁都用它，圆形裁切（`object-fit: contain` 铺满圆形，头、身体、耳朵/龙角都不裁掉）。**不按状态换图，也没有任何头像动画/动图**；万一头像加载失败，回退成带名字首字的彩色圆圈，不显示破图。

状态只靠成员卡片头像旁边的**状态点 + 文字**表示：

| 状态 | 状态点 | 文字 |
|---|---|---|
| 空闲（待机） | 绿点 | 空闲 |
| 思考中 / 干活中 | 黄点 | 思考中… |
| 完成 | 绿点 | 完成（短暂 2.5 秒后回空闲） |
| 出错 | 红点 | 出错（聊天区同时有错误提示） |
| 离线（未接入 / 不可用） | 灰点 | 离线 |

**唯一会变化的情况是离线**：离线显示「趴着睡觉」的图 `avatars/<成员>-sleeping.png`（缺图回退到半身图），头像变灰（灰度 + 变淡）、状态点灰色、文字「离线」；一上线（恢复空闲/思考等）立刻换回半身图并恢复彩色。其它状态头像始终是同一张半身图不动。

尺寸：成员名单里的头像 48px，消息气泡旁的头像 64px，@ 弹窗里的头像 32px。

## 如何启动

开发态（在项目根目录）：

```bash
npm install       # 装依赖；Electron 下载慢时设 ELECTRON_MIRROR 为国内镜像
npm start         # 启动 Electron 窗口
npm test          # 头像文件检查（5 张半身图 + 5 张 sleeping 图，无动图）
npm run smoke     # 自测：状态点/文字切换 + 真实 @Hermes / @Claude Code / @Codex / @所有人 + @ 弹窗 + 占位气泡，输出 SMOKE_RESULT
npm run package   # 打包绿色版到 dist/AgentGroupChat-win32-x64/
```

打包版：双击 `dist/AgentGroupChat-win32-x64/AgentGroupChat.exe` 即可（可自己给 exe 建桌面快捷方式）。

- 体积约 363 MB（Electron 45.8.1 未压缩绿色版）；空闲时约 320 MB 内存（4 个进程合计）。
- 打包版的配置、记录、日志都在 `resources/app/` 下：`config.json`、`data/chat.json`、`logs/`；改 `config.json` 不用重新打包，重启应用生效。

使用说明：

- 首次使用把 `config.example.json` 复制成 `config.json`，把 `members[].cli` 改成命令行里能跑的可执行文件路径（例如本机 `hermes`、`claude` 的完整路径）；Codex 的 CLI 是 Node 脚本，可写 `cli` 为 node 可执行文件、`cliArgs` 为 `[ "<...>/node_modules/@openai/codex/bin/codex.js" ]`（用绝对路径）。`enabled` 表示是否接入（现在 hermes / claude / codex 为 true，deepseek / muse 仍离线）。
- 输入框里输入 `@` 会弹出成员列表（带头像）：↑↓ 选择、Enter/Tab 或鼠标点选确认、Esc 关闭。没有 @ 任何人时消息只进群、不触发回复。
- 被 @ 的成员在思考/干活期间，聊天区会显示一条占位气泡「正在思考… / 正在干活…」（带头像、省略号动画），回复到达后自动替换成正式消息；流式文本会实时写进占位气泡：
  - Claude Code：逐 token（`--include-partial-messages` 的 text_delta）实时出字；
  - Codex：每条 `agent_message` 完成时追加（按段出现）；
  - Hermes：非流式，只有占位气泡，结束时一次性整段出现。
- `@所有人`：按成员顺序（Hermes → Claude Code → Codex）依次回复，每人只回一轮，不并行改文件、不自动互相接力。
- 权限：Claude Code / Codex 都沿用各自 CLI 的默认权限/沙盒设置，不传跳过审批或全放行的开关；被拒绝或被沙盒拦下的操作，其错误文本会作为「出错」提示显示在群里。
- 排队：所有任务按全局队列串行执行（一个任务跑完再跑下一个），避免多个 agent 同时改文件；每个成员各自的 session_id 保存在 `data/chat.json`，重启后继续用 `--resume` / `codex exec resume` 续聊。
- 取消 / 超时：右侧任务区有「取消」按钮（杀掉子进程，群里有「已取消」提示）；单次默认 10 分钟超时（`config.json` 的 `timeoutMs`），超时会终止进程并提示。
- 关闭窗口会最小化到系统托盘（任务继续跑），托盘右键「退出」才彻底退出。
- 群聊记录：`data/chat.json`；子进程原始输出：`logs/hermes-*.log`、`logs/claude-*.log`、`logs/codex-*.log`。
