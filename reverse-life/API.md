# 《回程》API

默认前端使用 `/api/game/...`，同时提供与原始提示词一致的 `/api/sessions/...` 兼容入口。

## Sessions

- `POST /api/sessions` 创建匿名存档，返回开场文案。
- `GET /api/sessions/:id` 获取存档。
- `DELETE /api/sessions/:id` 删除该存档全部个人数据。
- `POST /api/sessions/:id/messages` 发送玩家输入，SSE 返回叙事。
- `POST /api/sessions/:id/choices` 发送选择项，SSE 返回叙事。

## Views

- `GET /api/sessions/:id/story`
- `GET /api/sessions/:id/ticket`
- `GET /api/sessions/:id/life-map`
- `GET /api/sessions/:id/memories`
- `GET /api/sessions/:id/people`
- `GET /api/sessions/:id/inferences`
- `GET /api/sessions/:id/export`

## Game Actions

- `POST /api/sessions/:id/generate-chapters`
- `POST /api/sessions/:id/generate-transfer-nodes`
- `POST /api/sessions/:id/transfer?action=execute`

## Corrections

- `PATCH /api/evidence/:id`
- `PATCH /api/life-stages/:id`
- `PATCH /api/inferences/:id`

## Content Operations

- `GET /api/content/flow` 返回商业化内容流版本、32 个核心内容节点、五幕换乘调查和内容 readiness。
- `GET /api/admin/content-readiness` 返回内容机器检查结果与商业化阻断项。
- `GET /api/admin/prompt-slots` 返回服务器端 PromptManager 的叙事 slot、默认 order、启用预览、缺失项诊断和 AGPL 来源说明。
- `GET /api/admin/llm-providers` 返回服务器端 LLM 网关支持的 OpenAI-compatible provider、默认 base URL、当前环境选择和 key 是否已设置。
- `GET /api/game/sessions/:id/world-info` 返回当前存档的人生 Lorebook 条目、激活结果、预算使用和即将注入 prompt 的 WorldInfo 文本。
  - Query: `budget` 可选，WorldInfo 注入字符预算，默认 `1800`。
  - Query: `depth` 可选，扫描最近消息深度，默认 `8`。

## Commercial Readiness APIs

- `GET /api/user/consent?user_key=...` 查询用户授权记录。
- `POST /api/user/consent` 记录授权：

```json
{"user_key":"anonymous","consent_type":"privacy_policy","version":"2026-06","granted":true}
```

- `POST /api/support/reports` 创建投诉/问题工单：

```json
{"session_id":"sess_x","report_type":"content_safety","content":"这里的推断不准确"}
```

`report_type` 支持 `content_safety`、`privacy`、`billing`、`bug`、`other`。

- `GET /api/billing/entitlements?user_key=...` 查询权益与支付接入状态。未配置 `PAYMENT_PROVIDER` 时返回 `not_configured`，不得用于真实收费。

## LLM 配置

生产默认从环境变量读取：

- `LLM_BASE_URL`
- `LLM_API_KEY`
- `LLM_MODEL`
- `LLM_TEMPERATURE`
- `LLM_NARRATIVE_TIMEOUT_MS` 可选：实时叙事 LLM 超时，默认 `15000`。
- `LLM_NARRATIVE_MAX_TOKENS` 可选：实时叙事 LLM 输出上限，默认 `700`。
- `LLM_EXTRACT_TIMEOUT_MS` 可选：信息抽取 LLM 超时，默认 `8000`。
- `LLM_EXTRACT_MAX_TOKENS` 可选：信息抽取 LLM 输出上限，默认 `450`。
- `LLM_REPAIR_TIMEOUT_MS` 可选：审计修复 LLM 超时，默认 `8000`。
- `LLM_PROVIDER` 可选：`openai`、`deepseek`、`moonshot`、`zhipu`、`dashscope`、`siliconflow`、`openrouter`、`custom`。
- `LLM_OPENROUTER_PROVIDER_ORDER` 可选：逗号分隔的 OpenRouter provider 优先级。
- `LLM_OPENROUTER_ALLOW_FALLBACKS` 可选：`1/0`。
- `LLM_OPENROUTER_QUANTIZATIONS` 可选：逗号分隔的量化过滤。

`/api/settings` 不回传明文 API Key。仅当 `ALLOW_DB_LLM_SETTINGS=1` 时，服务端会读取通过 `/settings` 保存到本地 SQLite 的配置。
