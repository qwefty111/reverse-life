# ARCHITECTURE.md — 《回程》技术架构

## 概览

《回程》是构建在 Next.js 14 全栈应用内的 AI 文字互动游戏模块。与原《逆转人生》共存于同一应用，共享 LLM 层、DB 层、安全兜底层。

## 技术栈

| 层 | 技术 | 说明 |
|---|---|---|
| 前端 | React 18 + Next.js 14 App Router + Tailwind | 单页面 `/game`，SSE 流式接收 |
| 后端 | Next.js Route Handlers（Node.js runtime） | 无独立后端进程 |
| 数据库 | sql.js（纯 JS SQLite） | 持久化到 `data/app.db` |
| LLM | OpenAI 兼容协议 | 当前配 DeepSeek，可换任意厂商 |
| 流式 | SSE（Server-Sent Events） | 叙事文本按字符分块推送 |

## 目录结构

```
reverse-life/
├─ app/
│  ├─ game/page.tsx                    # 《回程》主页面
│  └─ api/game/
│     ├─ sessions/route.ts             # POST 创建存档 / GET 查询 / DELETE 删除
│     └─ sessions/[id]/
│        ├─ messages/route.ts          # SSE 流式消息主循环
│        ├─ transfer/route.ts          # 换乘生成 + 执行
│        └─ [type]/route.ts            # 查询：ticket/life-map/memories/people/export
├─ lib/game/
│  ├─ types.ts                         # 全部数据类型
│  ├─ db.ts                            # 13 张表的 CRUD
│  ├─ engine.ts                        # AI 模块 + 动态推进规则
│  └─ scenes.ts                        # 开场固定剧本
└─ tests/game-engine.test.ts           # 14 个核心逻辑测试
```

## 数据模型（13 张表）

| 表 | 职责 |
|---|---|
| `game_sessions` | 游戏存档主表：状态、进度、节奏计数 |
| `messages` | 对话历史 |
| `evidence_items` | 证据（区分 confirmed_fact / self_interpretation / ai_inference / parallel_fiction） |
| `life_stages` | 人生章节 |
| `life_events` | 关键事件 + 换乘候选标记 |
| `persons` | 重要人物（含关系依赖） |
| `trait_signals` | 行为信号（非诊断） |
| `memory_cards` | 记忆卡 |
| `decision_nodes` | 决策节点 + 换乘评分 |
| `routes` | 路线（主线/平行线） |
| `route_states` | 路线状态快照（5 维度 + 自主/胜任/联结） |
| `story_scenes` | 平行人生场景 |
| `inferences` | AI 推断（可被用户确认/否认） |

## AI 模块（6 个，首版实现 4 个）

| 模块 | 状态 | 实现位置 |
|---|---|---|
| Narrative Controller | ✅ | `engine.ts` narrativeSystemPrompt + decidePace |
| Information Extractor | ✅ | `engine.ts` extractorSystemPrompt |
| Life Model Manager | ✅ 部分 | `db.ts` 的 upsert/dedup 逻辑 |
| Question Planner | ⚠️ 简化 | 当前由 Narrative Controller 兼任，未独立评分 |
| Parallel Route Simulator | ✅ | `engine.ts` routeSimulatorPrompt |
| Consistency Auditor | ⚠️ 降级 | 当前依赖 LLM 自检，无独立校验层 |

## 核心流程

```
玩家输入
  ↓
safetyGate（高危兜底）
  ↓
Info Extractor（LLM）→ 持久化 evidence/persons/events/traits
  ↓
decidePace（硬规则）→ forbidQuestion / mustFeedback / mustUnlock
  ↓
Narrative Controller（LLM，受硬规则约束）→ scene_text + choices
  ↓
SSE 流式推送 → 前端打字机效果
```

## 部署

- 本地：`pnpm build && pnpm start` → localhost:3000
- 公网：cloudflared quick tunnel → trycloudflare.com URL
- 数据持久化：`data/app.db` 文件，重启不丢
