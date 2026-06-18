# ARCHITECTURE.md — 技术架构

## 概览

《回程》运行在 Next.js 14 全栈应用内，提供纯文字互动游戏、SSE 叙事流、自动存档、人生线路、换乘和平行人生五站。

## 技术栈

| 层 | 技术 |
|---|---|
| UI | React 18 + Next.js App Router + Tailwind |
| API | Next.js Route Handlers, Node.js runtime |
| DB | sql.js SQLite 原型库，默认 `data/app.db`，可用 `APP_DB_PATH` 改到 `.runtime/app.db` |
| LLM | OpenAI Compatible Chat Completions |
| 流式 | SSE |
| 部署 | Docker 单容器 + volume |

## 核心流程

```text
玩家输入
→ safetyGate
→ commercial content node / flow version
→ 首局固定状态机或 LLM 信息抽取
→ 人生模型持久化
→ decidePace 节奏硬规则
→ Narrative Controller / fallback
→ SSE 返回文本与选择
```

## 商业化内容系统

商业化内容不再只散落在 prompt 或 API route 中。核心定义在 `lib/game/content.ts`：

- `COMMERCIAL_FLOW_VERSION`：当前内容流版本。
- `CORE_CONTENT_NODES`：32 个核心流程节点，每个节点包含剧情目的、采集信息、玩家情绪、可见反馈、下一步悬念、跳过方案和失败兜底。
- `TRANSFER_INVESTIGATION_STEPS`：换乘前五幕调查。
- `fallbackParallelScene()`：无 LLM 时的五站平行人生精修 fallback。
- `contentReadinessReport()`：内容机器验收。

内容规范见 [CONTENT_BIBLE.md](./CONTENT_BIBLE.md)。

## 数据模型

核心表包括：

- `game_sessions`
- `messages`
- `evidence_items`
- `life_stages`
- `life_events`
- `persons`
- `relationships`
- `trait_signals`
- `memory_cards`
- `decision_nodes`
- `routes`
- `route_states`
- `story_scenes`
- `inferences`

商业化与内容运营表包括：

- `flow_versions`
- `content_nodes`
- `copy_variants`
- `prompt_versions`
- `content_reviews`
- `safety_rules`
- `consent_records`
- `support_reports`
- `entitlements`
- `orders`
- `payment_events`
- `audit_logs`
- `llm_traces`

运行时自动建表；迁移参考见 `migrations/0001_init.sql`。

## API

兼容入口见 [API.md](./API.md)。当前同时保留：

- `/api/game/sessions/...`
- `/api/sessions/...`

## AI 模块

- Narrative Controller：叙事推进。
- Information Extractor：结构化抽取。
- Life Model Manager：人生模型更新。
- Question Planner：当前由节奏规则和叙事 prompt 简化实现。
- Parallel Route Simulator：平行人生五站。
- Consistency Auditor：年龄、人物、诊断表达、收益/代价检查。

## 商用目标架构

当前仓库仍是 Next.js + SQLite 原型形态。公开收费上线前应迁移到：

```text
Web/H5
→ API Gateway
→ Account/Auth Service
→ Game Session API
→ Content Flow Service
→ LLM Gateway
→ Billing Service
→ Admin Console
→ MySQL/PostgreSQL + Redis + Queue + Object Storage
→ Observability + Audit Logs
```

商用阻断项见 [COMMERCIALIZATION.md](./COMMERCIALIZATION.md)。
