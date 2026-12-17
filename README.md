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
| 阶段 3 | 群主模式、头像动画、任务区、导出 | ⬜ 待做 |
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
docs/        方案文档
avatars/     虚拟形象图（缺图时应用用占位）
config.example.json  成员配置示例（真实 config.json 不入库）
```

## 如何启动

阶段 1 完成后补充。当前尚无应用程序代码。
