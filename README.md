# local-agent-group-chat

本机桌面版 Agent 群聊：把本机多个 CLI agent（Hermes、Claude Code、Codex）拉进同一个群聊窗口，@ 谁谁干活，过程、状态、产物都在窗口里看得见。

- 形态：Windows 桌面应用（Electron），双击打开，不用浏览器、不开网络端口
- 数据全部在本地；群聊记录、日志不进仓库
- 方案正本：[docs/方案-本地Agent群聊.md](docs/方案-本地Agent群聊.md)

## 当前进度

| 阶段 | 内容 | 状态 |
|------|------|------|
| 阶段 0 | 本机探测（node / 三个 CLI / GitHub） | ✅ 2026-12-17 |
| 阶段 1 | Electron 骨架 + 群聊界面 + 只接 Hermes | ✅ 2026-12-17（@Hermes 对话/续聊、记录持久化、头像状态切换、@ 成员弹窗、打包绿色版 + 桌面快捷方式） |
| 阶段 2 | 接 Claude Code、Codex，流式/续聊/取消/超时 | ⬜ 待做 |
| 阶段 3 | 群主模式、多状态头像图、任务区、导出 | 🟡 多状态头像图已提前在阶段 1 完成，用时/token 已显示；待：群主模式、导出记录 |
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
    adapters/          每个 agent 一个适配器，统一接口（base.js）
      hermes.js        Hermes（阶段 1）
      claude.js        Claude Code（阶段 2）
      codex.js         Codex（阶段 2）
      deepseek.js      DeepSeek Harness（预留，阶段 4）
  renderer/            界面（HTML/CSS/JS）
    index.html  styles.css  renderer.js
    avatar.js          状态 → 头像路径与回退顺序（渲染进程和测试共用）
tests/
  avatar.test.js       头像状态图/回退检查（node --test）
docs/                  方案文档
avatars/               五位成员形象图 + 状态图 png（各 7 张）+ 循环动图 webp（如 hermes-idle.webp）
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

## 虚拟形象（动态）

每个成员的头像能看出状态（待机 / 思考 / 干活 / 完成 / 等你确认 / 出错 / 离线），成员名单和消息气泡旁的头像都有区分。

- 状态 → 图片：`idle` 待机、`thinking` 思考中、`working` 干活中、`happy` 完成、`error` 出错、`sleeping` 离线/未接入。
- 加载顺序（逐级回退，缺图不报错、不显示破图）：`avatars/<成员>-<状态>.webp`（循环动图）→ `avatars/<成员>-<状态>.png` → `avatars/<成员>.png` → 彩色圆圈占位（名字首字）。以后把动图按 `avatars/<成员>-<状态>.webp` 命名放进 `avatars/` 即自动生效，不用改代码。
- 目前收录的动图只有样例 `avatars/hermes-idle.webp`（4 秒 / 12fps / 384×384 / 无限循环 / 约 400 KB，由 10 秒 960px 原视频截前 4 秒压制）。其他状态和成员暂用静态 png。
- 状态怎么来：空闲/离线用 `idle`/`sleeping`；被 @ 后等待回复用 `thinking`；执行中/流式输出用 `working`（Hermes 非流式，期间一直是 `thinking`）；回复完成短暂显示 `happy`（2.5 秒）再回 `idle`；出错用 `error`（并保持红色状态点）。
- 动画与省电：CSS 动画负责待机浮动、思考歪头 + 省略号、干活弹跳、完成弹一下、出错抖动、离线变灰；窗口最小化到托盘或切到后台时（`document.hidden`）头像临时换成静态 png，动图停止播放，回到窗口再换回 webp。
- 五位成员（muse、deepseek、claude、codex、hermes）各有 1 张形象图 + 6 张状态图 png，共 35 张，状态图由 Muse 画，代码只负责换图与回退。

验收：@ 一个成员后头像立刻进入思考/工作动画；回复完成回到待机浮动；把某个 agent 的命令改错时头像进入出错状态且有明确提示；全程动画不卡顿、不影响打字和滚动。

## 如何启动

开发态（在项目根目录）：

```bash
npm install       # 装依赖；Electron 下载慢时设 ELECTRON_MIRROR 为国内镜像
npm start         # 启动 Electron 窗口
npm test          # 头像状态图/回退检查
npm run smoke     # 自测：切换 6 个头像状态 + 真实 @Hermes 一次，输出 SMOKE_RESULT
npm run package   # 打包绿色版到 dist/AgentGroupChat-win32-x64/
```

打包版：双击 `dist/AgentGroupChat-win32-x64/AgentGroupChat.exe` 即可（可自己给 exe 建桌面快捷方式）。

- 体积约 363 MB（Electron 45.8.1 未压缩绿色版）；空闲时约 320 MB 内存（4 个进程合计）。
- 打包版的配置、记录、日志都在 `resources/app/` 下：`config.json`、`data/chat.json`、`logs/`；改 `config.json` 不用重新打包，重启应用生效。

使用说明：

- 首次使用把 `config.example.json` 复制成 `config.json`，把 `members[].cli` 改成命令行里能跑的可执行文件路径（例如本机 `hermes` 的完整路径），`enabled` 表示是否接入（阶段 1 只有 hermes 为 true）。
- 输入框里输入 `@` 会弹出成员列表（带头像）：↑↓ 选择、Enter/Tab 或鼠标点选确认、Esc 关闭。没有 @ 任何人时消息只进群、不触发回复。
- 被 @ 的成员在思考/干活期间，聊天区会显示一条占位气泡「正在思考… / 正在干活…」（带头像、省略号动画），回复到达后自动替换成正式消息；如果适配器提供流式文本（阶段 2 的 Claude Code / Codex），占位气泡里会实时显示已收到的文字（`chat:send` 同链路上的 `stream` 事件）。
- 关闭窗口会最小化到系统托盘（任务继续跑），托盘右键「退出」才彻底退出。
- 群聊记录：`data/chat.json`；子进程原始输出：`logs/hermes-*.log`。
