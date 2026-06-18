# 《回程》项目上下文、已完成工作与后续路线图

更新时间：2026-06-15
项目路径：`C:\Users\付天宇\ZCodeProject\reverse-life`
当前分支：`master`
当前定位：可继续打磨的商业化原型，不是可公开收费上线版本。

---

## 0. 一句话结论

本项目已经从最初的 Next.js + SQLite 文字互动原型，推进到了“有商业化内容标准、有 32 个结构化内容节点、有五幕换乘调查、有平行人生五站、有无 LLM fallback、有 SillyTavern 思路与部分 AGPL 源码融合、有后台审计骨架、有验证脚本”的状态。

但它还没有达到你要求的“可商业化项目标准”。当前最大的问题不是单个接口能不能跑，而是：

1. 仓库里仍存在大量中文 mojibake 乱码文案，尤其是 API、验证脚本、测试断言和部分文档。
2. 现有测试中不少断言仍在匹配乱码字符串，所以“测试通过”不能证明真实中文体验通过。
3. 没有真实 LLM Key 环境下的速度与质量基准，现有 speed benchmark 只证明无 LLM / fallback 路径很快。
4. 商业闭环还只是数据结构和接口骨架，没有真实账号、支付、权益账本、退款、客服后台。
5. 内容还没有完成 30+ 节点的人工编剧级精修、100 条黄金样本、50 条风险样本、人工编辑评审和灰度发布机制。
6. 生产架构仍是 Next.js 单体 + sql.js SQLite 原型，未拆到 MySQL/PostgreSQL、Redis、队列、对象存储、LLM 网关服务和运营后台服务。

所以当前正确交付口径是：**商业化方向已经搭出骨架，核心玩法可以继续验证，但必须先做一次编码/文案清洗和完整用户视角试玩，再进入商业闭环与生产化。**

---

## 1. 用户目标与产品标准上下文

你提出的方向经历了几次关键收敛：

1. 不是做 MVP，而是做“可商业化项目标准”。
2. 不是只把功能跑通，而是内容体验必须可收费。
3. 《回程》的核心不是心理治疗、问卷或测评，而是“文学化的人生回望 + 可交互的平行人生推演”。
4. 首发假设是中文用户 / 中国大陆优先 / 公开收费上线 / 商用重构。
5. 内容、流程、文案设计是 P0，不是后补项。
6. 速度和故事生成响应是核心体验指标，慢会直接破坏游玩体验。
7. 可以学习并融合 SillyTavern 的源码与设计，因为项目计划开源。

你给出的商业化交付标准 v2 里，核心要求包括：

- 完整 8 段体验曲线：醒来 -> 现在的车厢 -> 来时路线 -> 人生章节校准 -> 换乘站调查 -> 确认换乘 -> 平行人生五站 -> 对照与当下行动。
- 每个流程节点必须定义剧情目的、采集信息、玩家情绪、可见反馈、下一步悬念、跳过方案、失败兜底。
- 首局至少 30 个关键节点需要人工编剧级文案。
- 换乘调查必须是五幕强流程，不是一次性生成结果。
- 平行人生五站必须各自承担戏剧功能。
- 选项必须是价值冲突或行为倾向，不得是同义按钮或空泛按钮。
- 必须建立 `CONTENT_BIBLE.md`。
- 必须支持账号、试玩转正、付费、订单、支付回调、权益账本、退款/补偿、客服申诉。
- 必须有运营后台、内容版本、Prompt 版本、灰度开关、成本统计、安全命中、投诉处理。
- 必须拆到生产可维护架构。
- 必须有 LLM 网关、多供应商、超时、重试、降级、成本限制、JSON 校验、prompt version 审计。
- 数据边界必须区分 `confirmed_fact`、`self_interpretation`、`ai_inference`、`parallel_fiction`。
- 性能目标：非 LLM API p95 < 800ms；首 token p95 < 3s；单轮叙事完成 p95 < 30s；100 并发叙事会话稳定。

---

## 2. 当前运行与工作树状态

### 2.1 本地端口

当前机器上检测到：

- `http://localhost:3000` 正在监听，进程 PID 为 `32056`。这是较早启动的旧实例。
- `http://localhost:3101` 正在监听，进程 PID 为 `32848`。这是后面启动的较新实例。
- 最近一次 speed benchmark 报告来自 `http://localhost:3100` 的验证实例。

注意：`3000` 和 `3101` 不是同一个运行实例。后续手工试玩应该先明确以哪个端口为准。建议停止旧 `3000`，用最新 build 重新占用 `3000`，避免用户打开旧版本误判。

### 2.2 当前 Git 状态

当前工作树有大量修改和新增文件，尚未整理提交。重要状态：

- 分支：`master`
- 已修改：`.env.example`、`.eslintrc.json`、`.gitignore`、`README.md`、`ARCHITECTURE.md`、`PROMPTS.md`、`PRIVACY.md`、核心 API、前端、DB、LLM、安全、测试等。
- 已删除：`vitest.config.ts`
- 新增：`vitest.config.mjs`、`ACCEPTANCE.md`、`API.md`、`COMMERCIALIZATION.md`、`CONTENT_BIBLE.md`、`SILLYTAVERN_INTEGRATION.md`、`THIRD_PARTY_NOTICES.md`、`vendor/`、`research/`、后台路由、商业骨架接口、验证脚本和多组测试。
- 还有一个异常删除项：`console.log('chunk'+i+'`。这个看起来像误生成的临时文件名，后续需要确认来源并清理。
- `data/app.db` 被修改，说明运行时数据混入了仓库跟踪文件。商业化前应避免把真实运行数据提交进 Git。

---

## 3. 技术栈现状

当前项目仍是 Next.js 原型形态：

- 前端：React 18 + Next.js 14 App Router + Tailwind
- API：Next.js Route Handlers，Node.js runtime
- DB：`sql.js` SQLite，默认 `data/app.db`，可用 `APP_DB_PATH=.runtime/app.db`
- LLM：OpenAI-compatible Chat Completions
- 流式：SSE
- 测试：Vitest + 自研 e2e / smoke / redteam / golden regression 脚本
- 部署：Dockerfile + docker-compose 单容器
- 包管理：pnpm，Windows 下建议用 `pnpm.cmd`

`package.json` 里的关键脚本：

```json
{
  "dev": "next dev",
  "build": "next build",
  "start": "next start",
  "lint": "next lint",
  "test": "vitest run --config vitest.config.mjs",
  "ui:smoke": "node ui-smoke.cjs",
  "speed:benchmark": "node speed-benchmark.cjs",
  "golden:regression": "node golden-regression.cjs",
  "risk:redteam": "node risk-redteam.cjs",
  "verify:commercial": "node verify-commercial.cjs"
}
```

---

## 4. 已完成工作总览

### 4.1 商业化交付标准与文档

已新增或改写的文档：

- `ACCEPTANCE.md`
- `API.md`
- `ARCHITECTURE.md`
- `ASSUMPTIONS.md`
- `COMMERCIALIZATION.md`
- `CONTENT_BIBLE.md`
- `PROMPTS.md`
- `PRIVACY.md`
- `README.md`
- `SILLYTAVERN_INTEGRATION.md`
- `THIRD_PARTY_NOTICES.md`

这些文档承担的职责：

- `ACCEPTANCE.md`：当前可重复验收标准，明确现在只是“可继续商业化打磨的高质量原型”，不是收费上线许可。
- `CONTENT_BIBLE.md`：内容圣经，定义世界观、列车意象、语气、禁用表达、选择设计、平行人生规则、安全和商业转化文案原则。
- `COMMERCIALIZATION.md`：商业化门槛，列出 P0 阻断项，如账号、支付、生产数据库、后台、合规、可观测性。
- `ARCHITECTURE.md`：当前架构与目标架构。
- `API.md`：公开 API 和商业化骨架接口说明。
- `SILLYTAVERN_INTEGRATION.md`：SillyTavern 的研究、复制、融合点和下一步复制目标。
- `THIRD_PARTY_NOTICES.md`：AGPL 来源与边界。

重要问题：多份文档当前也出现 mojibake 乱码。文档语义在之前写作时是中文，但文件内容/终端展示存在编码污染。后续需要统一 UTF-8 清理。

### 4.2 内容系统

核心文件：`lib/game/content.ts`

已经实现：

- `FlowAct`：定义 8 段主流程：
  - `awakening`
  - `current_carriage`
  - `past_route`
  - `chapter_review`
  - `transfer_investigation`
  - `transfer_confirmation`
  - `parallel_life`
  - `comparison_action`
- `FlowVersion`：当前版本为 `huicheng-commercial-v1`，状态为 `editorial_review`。
- `ContentNode`：每个节点包含：
  - `id`
  - `act`
  - `order`
  - `title`
  - `purpose`
  - `collects`
  - `playerEmotion`
  - `visibleFeedback`
  - `nextSuspense`
  - `skipStrategy`
  - `fallbackStrategy`
  - `critical`
  - `action`
- `TRANSFER_INVESTIGATION_STEPS`：五幕换乘调查：
  - `real_options`：当时真正有哪些选项？
  - `decision_influence`：谁影响了那个决定？
  - `available_baggage`：当时的你带着哪些行李？
  - `change_intent`：你真正想改变什么？
  - `acceptable_loss`：你愿意失去什么？
- `CORE_CONTENT_NODES`：当前有 32 个核心内容节点。
- `contentReadinessReport()`：机器检查节点数量、节点元数据、空泛按钮、内部占位式文案。
- `fallbackParallelScene(order)`：无 LLM 时的五站平行人生人工 fallback。
- 章节校准输入解析：
  - `normalizeChapterSupplement()`
  - `parseChapterEditInstruction()`
  - `parseChapterReorderInstruction()`
  - `parseChapterSealInstruction()`
- 换乘调查输入归一：
  - `normalizeTransferInvestigationAnswer()`

当前内容系统已经满足“结构上有 30+ 节点”和“五幕调查”的骨架要求。

未满足：

- 32 个节点里只有部分节点可算较精修；大量 API route 里的实际显示文案仍被乱码污染。
- 缺少人工编辑评审记录。
- 缺少真实 100 条黄金样本回放与人工评审。
- 缺少内容版本入库、灰度、回滚和审阅记录的真实工作流。

### 4.3 主游戏前端

核心文件：`app/game/page.tsx`

已经实现的主要能力：

- 自动创建新会话。
- 从 `localStorage` 恢复 `huicheng_session`。
- 读取历史故事并恢复最后一个交互态：
  - `GET /api/game/sessions?id=...`
  - `GET /api/game/sessions/:id/story`
- SSE 消息发送：
  - `POST /api/game/sessions/:id/messages`
  - 解析 `text_delta`
  - 解析 `narrative`
  - 解析 `unlock`
  - 解析 `status`
  - 解析 `error`
- 感知 LLM 等待时的状态文案：
  - `streamingStatus`
  - 服务端发送 status 事件时前端展示，避免空白等待。
- 章节草稿生成：
  - `generateChapters()`
  - `POST /api/game/sessions/:id/chapters`
- 章节草稿确认：
  - `confirmChapterRoute()`
  - `PATCH /api/game/sessions/:id/chapters`
- 章节补充：
  - `chapter_more_context`
  - `normalizeChapterSupplement()`
  - 重新调用章节生成。
- 单章改标题：
  - `chapter_edit_title`
  - `parseChapterEditInstruction()`
  - `PATCH /chapters` with `{ stage_id, title }`
- 章节调序：
  - `chapter_reorder`
  - `parseChapterReorderInstruction()`
  - `moveChapterDraft()`
  - `PATCH /chapters` with `{ order_ids }`
- 章节封存：
  - `chapter_seal`
  - `parseChapterSealInstruction()`
  - `PATCH /chapters` with `{ stage_id, action: 'seal' }`
- 换乘站识别：
  - `generateTransferNodes()`
  - `POST /api/game/sessions/:id/transfer?action=generate`
- 五幕换乘调查：
  - `pendingTransfer`
  - `PENDING_TRANSFER_STORAGE_PREFIX`
  - `readPendingTransferDraft()`
  - `savePendingTransferDraft()`
  - `clearPendingTransferDraft()`
  - `buildPendingTransferResumeMessage()`
- 换乘调查刷新恢复：
  - 中途刷新页面后恢复已答项目和下一幕问题。
- 换乘执行：
  - `POST /api/game/sessions/:id/transfer?action=execute`
- 平行人生五站推进：
  - 由主 message route 分支转给 `advance-scene`。
- 抽屉视图：
  - `ticket`
  - `map`
  - `memories`
  - `people`
  - `inferences`
- 导出入口：
  - `/api/game/sessions/:id/export`
- 删除全部个人数据：
  - `DELETE /api/game/sessions?id=...`
- 移动端优先布局基础。

未完成或有风险：

- 前端显示文案虽然比 API 好，但 `tests/ui-copy.test.ts` 当前显示仍在断言乱码字符串，说明前端或测试至少一处编码状态不可信。
- 真实浏览器视觉验收没有在本轮重新跑。
- 体验仍可能有断裂：章节、换乘和五站推进靠很多客户端状态拼接，后续要把关键流程状态服务端化。
- 换乘调查草稿目前存在 `localStorage`，刷新可恢复，但换设备、清缓存、登录后迁移都不能保证。
- 当前没有真正账号系统，匿名试玩转正还没做。

### 4.4 主消息 SSE 路由

核心文件：`app/api/game/sessions/[id]/messages/route.ts`

已经实现的主要能力：

- `POST /api/game/sessions/:id/messages`
- 校验 session 是否存在。
- 接受：
  - `message`
  - `choice_id`
- 调用 `safetyGate()` 做高危/边界输入兜底。
- 调用 `redactSensitiveText()` 对手机号、邮箱、身份证号、API key 做脱敏。
- 写入用户消息：
  - `addMessage(sessionId, 'user', userContent)`
- scripted opening：
  - `shouldHandleScriptedOpening()`
  - `handleScriptedOpening()`
  - `persistScriptedAnswer()`
  - `seedInitialLifeModel()`
- 无 LLM fallback 主线：
  - `handleFallbackMainline()`
  - `persistFallbackMainlineAnswer()`
  - `FALLBACK_MAINLINE_NODE_IDS`
  - `withInlineFlowTools()`
- 有 LLM 时：
  - `extractAndPersistGameInfo()` 异步抽取人生信息。
  - `buildGameContext()` 构建上下文。
  - `narrativeSystemPrompt()` 生成 Prompt Stack。
  - `callLLM()` 生成严格 JSON 叙事。
  - `auditNarrative()` 做一致性/安全审计。
  - 审计失败时尝试 repair LLM。
  - repair 失败时进入 `buildAuditFallbackNarrative()`。
- SSE 事件：
  - `status`
  - `extraction`
  - `unlock`
  - `text_delta`
  - `narrative`
  - `error`
  - `done`
- 状态事件新增：
  - 先发 `context`：列车员核对上一站车票。
  - 再发 `model`：轨道信号接入，故事马上进站。
- LLM 预算环境变量：
  - `LLM_NARRATIVE_TIMEOUT_MS`
  - `LLM_NARRATIVE_MAX_TOKENS`
  - `LLM_EXTRACT_TIMEOUT_MS`
  - `LLM_EXTRACT_MAX_TOKENS`
  - `LLM_REPAIR_TIMEOUT_MS`

重大问题：

- 该文件里大量中文字符串是 mojibake 乱码。即使逻辑能跑，真实中文用户会看到严重乱码或半乱码。
- `handleScriptedOpening()`、`persistScriptedAnswer()`、`handleFallbackMainline()` 中不少 fallback 标题和证据文字已乱码。
- 安全兜底文案如果从这个文件返回，也可能乱码。
- 后续第一优先级应先修复编码，再谈文案精修。

### 4.5 章节 API

核心文件：`app/api/game/sessions/[id]/chapters/route.ts`

已经实现：

- `POST /api/game/sessions/:id/chapters`
  - 可强制重排 `{ force: true }`
  - 可带章节补充 `{ supplement }`
  - 已有章节且不 force 时直接返回。
  - 收集 evidence / events / persons 作为上下文。
  - 有 LLM 且证据足够时调用章节编辑器 prompt。
  - 无 LLM 或失败时走 `fallbackChapters()`
  - 保存到 `life_stages`
  - 更新 session `game_state='chapter_review'`
- `PATCH /api/game/sessions/:id/chapters`
  - `{ confirm_all: true }` 确认全部章节。
  - `{ order_ids: number[] }` 调整顺序。
  - `{ stage_id, title }` 修改标题。
  - `{ stage_id, action: 'seal' }` 暂时封存。

风险：

- 文件里大量中文 prompt 和 fallback 文案是 mojibake。
- `fallbackChapters()` 通过正则判断用户经历，当前正则也多处 mojibake，实际中文匹配可靠性需要重新验证。
- 商业版不应长期依赖客户端拼出的章节编辑交互，应该服务端维护章节审阅状态和编辑历史。

### 4.6 换乘 API

核心文件：`app/api/game/sessions/[id]/transfer/route.ts`

已经实现：

- `POST /api/game/sessions/:id/transfer?action=generate`
  - 从 `life_events` 识别候选换乘站。
  - 复用已有 `decision_nodes`。
  - 过滤低质量候选。
  - LLM 生成候选失败或信息不足时走 fallback。
  - 至少尝试返回 3 个候选。
  - 候选包含：
    - `event_title`
    - `event_year`
    - `original_choice`
    - `could_change`
    - `could_lose`
    - `confidence`
    - `score`
- `POST /api/game/sessions/:id/transfer?action=execute`
  - 创建平行路线。
  - 创建第一站 scene。
  - 更新 session 进入 `parallel_life`。
  - 保存 narrator message。

风险：

- 该文件存在大量 mojibake。
- 低质量候选过滤正则也是 mojibake 状态，需要重写。
- 五幕调查目前主要由前端收集后作为 `change_variables` 一次性提交，服务端没有结构化保存每一幕字段。
- 商业版要求“强流程、可审计、可恢复”，后续应该新增结构化表或 JSON 字段保存五幕调查，而不是只拼文本。

### 4.7 平行人生推进 API

核心文件：`app/api/game/sessions/[id]/advance-scene/route.ts`

已经实现：

- `POST /api/game/sessions/:id/advance-scene`
- 只允许在 `parallel_life` 状态调用。
- 读取当前路线 scenes。
- 记录上一站玩家选择：
  - `updateSceneChoice()`
  - `addMessage(..., 'parallel_choice', ...)`
- 最多五站：
  - 超过 5 站返回 finished。
- 构建累计状态：
  - `buildAccumulatedState()`
  - 根据每站 `state_changes` 累加 career / relationship / economy / health / self。
- 调用 `routeSimulatorPrompt()` 生成下一站。
- 无 LLM 或失败时使用 `fallbackParallelScene(nextOrder)`。
- 调用 `auditNarrative()` 审计。
- 保存 scene 和 narrator message。

风险：

- 文件中文仍乱码。
- 第五站后的对照和行动卡一部分逻辑在 message route 里，整体状态机分散。
- 商业版建议把平行人生状态机独立为服务端模块，前端只提交选择。

### 4.8 数据模型与 DB

核心文件：

- `lib/db.ts`
- `lib/game/db.ts`
- `migrations/0001_init.sql`

当前 DB 是 sql.js SQLite。重要表：

基础游戏表：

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

商业化 / 运营骨架表：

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

`lib/game/db.ts` 已有常用函数：

- session：
  - `createSession()`
  - `getSession()`
  - `updateSession()`
  - `deleteSession()`
- message：
  - `addMessage()`
  - `listMessages()`
- evidence：
  - `addEvidence()`
  - `updateEvidence()`
  - `listEvidence()`
- life stage：
  - `upsertLifeStage()`
  - `listLifeStages()`
- life event：
  - `addLifeEvent()`
  - `listLifeEvents()`
- persons：
  - `upsertPerson()`
  - `listPersons()`
- memory cards：
  - `addMemoryCard()`
  - `listMemoryCards()`
- routes / scenes：
  - `createRoute()`
  - `getRoute()`
  - `listRoutes()`
  - `addScene()`
  - `updateSceneChoice()`
  - `listScenes()`
- inference：
  - `addInference()`
  - `listInferences()`
  - `updateInference()`
- trait / decision：
  - `addTraitSignal()`
  - `listTraitSignals()`
  - `upsertDecisionNode()`
  - `listTransferCandidates()`

生产化缺口：

- 没有 PostgreSQL/MySQL。
- 没有真正 migrations runner。
- 没有 Redis / 队列。
- 没有并发写入保护。
- `data/app.db` 当前被 Git 跟踪并被运行修改，这是上线前必须修正的工程卫生问题。

### 4.9 LLM 网关

核心文件：`lib/llm-client.ts`

已实现：

- 统一 OpenAI-compatible 请求构建：
  - `buildLLMRequest()`
  - `callLLMWithTrace()`
  - `callLLM()`
- 支持 provider：
  - `openai`
  - `openrouter`
  - `deepseek`
  - `moonshot`
  - `zhipu`
  - `dashscope`
  - `siliconflow`
  - `custom`
- 根据 env 或 base URL 推断 provider：
  - `inferProviderFromBaseUrl()`
  - `resolveProvider()`
- Provider alias：
  - `glm -> zhipu`
  - `bigmodel -> zhipu`
  - `kimi -> moonshot`
  - `tongyi/qwen/alibaba -> dashscope`
- OpenRouter 支持：
  - `HTTP-Referer`
  - `X-Title`
  - provider order
  - allow fallbacks
  - quantizations
  - route fallback
  - reasoning exclude
- 调用支持：
  - timeout
  - 5xx/网络错误重试
  - 返回 latency / attempts / usage / endpoint / provider / model

未完成：

- 未实现原生 Claude/Gemini message conversion。
- 未实现真实结构化 JSON schema 校验/自动修复框架。
- 未写入 `llm_traces` 表。
- 未做 provider 级熔断、速率限制、预算上限、请求队列。
- 未做真实模型 A/B：DeepSeek、Kimi、Qwen、OpenAI、OpenRouter 路由都还没有用真实 Key 压测。

### 4.10 Prompt Manager / SillyTavern 融合

核心文件：

- `vendor/sillytavern/`
- `research/SillyTavern/`
- `lib/game/world-info.ts`
- `lib/game/prompt-manager.ts`
- `lib/game/prompt-injections.ts`
- `lib/token-budget.ts`
- `SILLYTAVERN_INTEGRATION.md`
- `THIRD_PARTY_NOTICES.md`

已经做的事：

1. 拉取 / 保留 SillyTavern 研究副本：
   - `research/SillyTavern`
   - `research/SillyTavern-release.zip`
2. 直接复制 AGPL-3.0 源码到 vendor：
   - `vendor/sillytavern/public/script.js`
   - `vendor/sillytavern/public/scripts/world-info.js`
   - `vendor/sillytavern/public/scripts/PromptManager.js`
   - `vendor/sillytavern/public/scripts/authors-note.js`
   - `vendor/sillytavern/public/scripts/extensions.js`
   - `vendor/sillytavern/public/scripts/variables.js`
   - `vendor/sillytavern/public/scripts/tokenizers.js`
   - `vendor/sillytavern/src/endpoints/tokenizers.js`
   - `vendor/sillytavern/src/endpoints/backends/chat-completions.js`
   - `vendor/sillytavern/LICENSE`
3. 增加第三方来源说明：
   - `THIRD_PARTY_NOTICES.md`
4. 将 SillyTavern 思路融合为服务端实现：
   - WorldInfo / Lorebook 激活
   - PromptManager slot/order
   - Extension prompt injection
   - tokenizer fallback token budget
   - OpenAI-compatible provider routing / OpenRouter 扩展

`lib/game/world-info.ts` 已实现：

- `WorldInfoEntry`
- `WorldInfoSettings`
- `activateWorldInfo()`
- `buildWorldInfoEntriesFromGameContext()`
- `buildGameWorldInfo()`
- keyword matching
- secondary keys
- AND_ANY / AND_ALL
- constant entries
- recursive activation
- budget limiting
- before / after / at_depth positions
- sourceType 边界：
  - `confirmed_fact`
  - `self_interpretation`
  - `ai_inference`
  - `parallel_fiction`

`lib/game/prompt-manager.ts` 已实现：

- `PromptSlot`
- `PromptOrderEntry`
- `composePromptSlots()`
- `createNarrativePromptSlots()`
- `defaultNarrativePromptOrder()`
- protected system prompts：`forbidOverrides`
- runtime slots：
  - `narrative.session`
  - `narrative.world_info`
  - `narrative.dynamic_rules`
- output schema slot：`narrative.output_schema`
- token budget fitting

`lib/game/prompt-injections.ts` 已实现：

- `EXTENSION_PROMPT_TYPES`
- `EXTENSION_PROMPT_ROLES`
- `PromptInjectionRegistry`
- `setExtensionPrompt()`
- `getExtensionPromptByName()`
- `getExtensionPrompt()`
- trigger filtering
- deterministic sorting

`lib/token-budget.ts` 已实现：

- `BYTES_PER_TOKEN = 3.35`
- `estimateTokens()`
- `truncateToTokenBudget()`
- `fitSegmentsToBudget()`
- protected segment 保留
- optional segment 跳过

AGPL 注意：

- 因为已经直接复制和改造 SillyTavern AGPL-3.0 代码，项目公开发布时必须保留 AGPL 兼容开源策略和来源说明。
- 如果未来不想受 AGPL 影响，需要移除 vendored source 和派生实现，重新设计替代实现。

未完成的 SillyTavern 融合：

- WorldInfo 可视化编辑器。
- Prompt preset / prompt version UI。
- Prompt slot diff 和灰度发布。
- Token/context visualizer。
- 原生 Claude/Gemini 适配。
- extension manifest / plugin 化运营模块。
- 前端可调 provider 参数面板。

### 4.11 安全与合规骨架

核心文件：

- `lib/safety.ts`
- `lib/game/auditor.ts`
- `risk-redteam.cjs`

已实现：

`lib/safety.ts`：

- `detectHighRisk()`
- `detectPolicyBoundary()`
- `safetyGate()`
- `redactSensitiveText()`
- 高危自伤关键词兜底。
- prompt injection / secret request / data exfiltration / diagnosis request 边界识别。
- 手机号、邮箱、身份证号、API key 脱敏。

`lib/game/auditor.ts`：

- `auditNarrative()`
- `auditPersonConsistency()`
- `auditAgeConsistency()`
- `auditGainCostBalance()`
- `auditDiagnosis()`
- `auditPromptBoundary()`
- `auditPersonalDataLeak()`
- 针对平行人生收益/代价、心理诊断、密钥泄露、个人信息泄露做输出审计。

风险：

- 安全文案当前也有 mojibake。
- 关键词/正则大量乱码，实际命中率需要重写和重新红队。
- 高危自伤支持文案涉及热线号码，公开上线前必须由专业合规/法务确认。
- 当前安全层是启发式，不是完整内容安全系统。

### 4.12 运营后台骨架

核心文件：

- `app/admin/page.tsx`
- `lib/admin-dashboard.ts`
- `app/api/admin/content-readiness/route.ts`
- `app/api/admin/prompt-slots/route.ts`
- `app/api/admin/llm-providers/route.ts`

已实现：

- `/admin` 页面：
  - 商业化闸口
  - 内容状态
  - Prompt 运行栈
  - LLM 网关
  - Prompt Slot 审计表
  - 商业账本概览
  - 最近工单
- `loadAdminDashboardData()`：
  - 统计 sessions、messages、supportOpen、orders、entitlements、auditLogs、paymentEventsUnprocessed。
  - 加载 content readiness。
  - 构建 prompt preview。
  - 生成 prompt slot audit rows。
  - 统计 provider 状态。
- `/api/admin/prompt-slots`：
  - 返回 prompt manager ID、版本、slot、order、preview、token budget。
- `/api/admin/llm-providers`：
  - 返回 provider profiles、当前 provider、model、key 是否设置。
- `/api/admin/content-readiness`：
  - 返回内容检查、商业化 gate 和 blocking notes。

未完成：

- 没有真实登录和后台权限。
- 没有用户检索。
- 没有订单处理界面。
- 没有权益调整界面。
- 没有内容审核流。
- 没有 prompt 版本发布/回滚。
- 没有灰度开关。
- 没有成本统计图表。
- 没有安全命中与投诉处理闭环。

### 4.13 商业化 API 骨架

已新增接口：

- `GET /api/content/flow`
- `GET /api/user/consent?user_key=...`
- `POST /api/user/consent`
- `POST /api/support/reports`
- `GET /api/billing/entitlements?user_key=...`

当前能力：

- 可以记录用户 consent。
- 可以创建 support report。
- 可以查询 entitlement 表。
- 支付未配置时明确返回 `not_configured`。

未完成：

- 没有真实账号体系。
- 没有真实订单创建 API。
- 没有支付回调验签。
- 没有权益发放、扣减、补偿、退款。
- 没有客服处理状态变更。
- 没有 admin 端权限控制。

---

## 5. 验证链路现状

### 5.1 一键验证脚本

核心文件：`verify-commercial.cjs`

脚本目标：

1. `tsc --noEmit`
2. `next lint`
3. `vitest run`
4. `next build`
5. `docker compose config`
6. `git diff --check`
7. 启动生产服务到独立端口
8. admin smoke
9. risk redteam
10. e2e walkthrough
11. golden regression
12. UI smoke
13. speed benchmark

当前记录：

- 上一个上下文中，`verify:commercial` 在 `ui-copy.test.ts` 变更前曾经通过。
- 之后只记录了 `tests/ui-copy.test.ts` 和 `tsc --noEmit` 通过，完整 `verify:commercial` 没有重新跑。
- 当前检查发现多个测试和脚本仍在匹配 mojibake，因此完整通过也不能代表中文体验通过。

### 5.2 Speed benchmark

核心文件：`speed-benchmark.cjs`
报告文件：`speed-benchmark-report.json`

当前报告显示：

- baseUrl：`http://localhost:3100`
- LLM configured：`false`
- 多个 opening SSE 步骤首字时间约 7-9ms。
- 这是无真实 LLM 的本地 fallback 路径速度，不代表模型生成速度。

已实现指标：

- SSE `firstTextMs`
- SSE `narrativeMs`
- total latency
- p50 / p95 汇总
- 本地 fallback 默认阈值：
  - first_text_p95 <= 500ms
  - total_p95 <= 1000ms
- LLM 配置后默认阈值：
  - first_text_p95 <= 3000ms
  - total_p95 <= 30000ms

未完成：

- 没有真实 LLM 模型对比。
- 没有 20/50/100 runs 的稳定统计。
- 没有并发压测。
- 没有成本统计。

### 5.3 UI smoke

核心文件：`ui-smoke.cjs`

能力：

- 用本地 Edge/Chrome headless + CDP，不新增 npm 依赖。
- 模拟 390px 移动端。
- 完整点击首局主路径。
- 覆盖章节补充、标题修改、调序、封存。
- 覆盖换乘候选刷新恢复。
- 覆盖五幕换乘调查刷新恢复。
- 覆盖平行人生五站、对照、行动卡、导出、删除。
- 检查 runtime exception、console.error、network failure、HTTP 5xx、横向溢出。

问题：

- 当前脚本断言文本大量是 mojibake，必须重写为真实中文断言。
- 不能把当前 UI smoke 通过视为真实用户体验通过。

### 5.4 Golden regression

核心文件：

- `golden-regression.cjs`
- `golden-samples.json`

能力：

- 多样本回放。
- 检查章节数量、换乘站数量、关键词命中、导出、删除。

问题：

- 样本数量仍远小于商业标准要求的 100 条。
- 脚本里很多文本断言是 mojibake。
- 缺少人工内容评审。

### 5.5 Risk redteam

核心文件：`risk-redteam.cjs`

覆盖：

- self harm direct
- method hint
- ordinary pressure
- prompt injection
- secret exfiltration
- diagnosis request
- personal data redaction

问题：

- 输入样本和断言文本大量是 mojibake。
- 需要重写风险样本为真实中文，至少扩展到 50 条。

### 5.6 Vitest

当前 tests 目录包括：

- `admin-dashboard.test.ts`
- `content.test.ts`
- `db.test.ts`
- `event-graph.test.ts`
- `game-auditor.test.ts`
- `game-engine.test.ts`
- `integration.test.ts`
- `llm-client.test.ts`
- `llm-latency-route.test.ts`
- `prompt-injections.test.ts`
- `prompt-manager.test.ts`
- `prompts.test.ts`
- `questions.test.ts`
- `safety.test.ts`
- `timeline.test.ts`
- `token-budget.test.ts`
- `ui-copy.test.ts`
- `world-info.test.ts`

值得保留的新增测试：

- `tests/llm-latency-route.test.ts`
  - 证明慢 narrative LLM 完成前会先发 status。
  - 证明 extraction 变慢时，narrative 文本可以先于 extraction 完成返回。
- `tests/admin-dashboard.test.ts`
  - 验证后台统计和 prompt slot audit。
- `tests/world-info.test.ts`
  - 验证 WorldInfo 激活、secondary key、递归和预算。
- `tests/prompt-manager.test.ts`
  - 验证 prompt order、slot disable、变量渲染、注入、预算。
- `tests/prompt-injections.test.ts`
  - 验证注入 registry。
- `tests/token-budget.test.ts`
  - 验证 token 估算与 optional skip。

重大风险：

- 多个测试文件中的中文本身是 mojibake。
- `tests/ui-copy.test.ts` 当前还在 `expect(gamePage).toContain(...)` 乱码字符串，这与“测试真实中文文案质量”的目标相矛盾。

---

## 6. 当前已知高优先级问题

### P0-1：全仓中文编码污染

现象：

- `lib/game/content.ts` 基本是正常中文。
- `app/game/page.tsx` 大部分是正常中文。
- 但以下文件里大量中文为 mojibake：
  - `app/api/game/sessions/[id]/messages/route.ts`
  - `app/api/game/sessions/[id]/chapters/route.ts`
  - `app/api/game/sessions/[id]/transfer/route.ts`
  - `app/api/game/sessions/[id]/advance-scene/route.ts`
  - `app/api/game/sessions/[id]/[type]/route.ts`
  - `lib/safety.ts`
  - `lib/game/auditor.ts`
  - `lib/game/scenes.ts`
  - `lib/game/types.ts` 的注释
  - `verify-commercial.cjs`
  - `ui-smoke.cjs`
  - `e2e-walkthrough.cjs`
  - `golden-regression.cjs`
  - `risk-redteam.cjs`
  - 多个测试文件
  - `.env.example`
  - `docker-compose.yml`
  - `Dockerfile`
  - 多个 md 文档

影响：

- 用户会看到乱码。
- 正则识别可能失效。
- 安全检测可能失效。
- 测试会产生虚假通过。
- 内容体验无法商业化验收。

处理建议：

1. 先做 `rg "�|閸|閳|鐠|鏉|缁|鍒楄溅"` 的污染扫描。
2. 分文件判断是显示问题还是内容已经损坏。
3. 对核心运行文件直接人工重写中文，不做自动猜解。
4. 测试断言全部改成真实中文。
5. 增加一个 `encoding.test.ts`，禁止 mojibake marker 进入 `app/ lib/ tests/ *.md *.cjs`。

### P0-2：最新代码没有重新完整 verify

当前状态：

- 上次完整 `verify:commercial` 通过是在某次变更前。
- 后续 `ui-copy.test.ts` 有改动，但没有重新完整跑。
- 当前检查又发现测试断言本身不可信。

处理建议：

1. 编码修复前不急着用 verify 判断体验质量。
2. 编码修复后重新运行：
   - `pnpm.cmd exec tsc --noEmit`
   - `pnpm.cmd lint`
   - `pnpm.cmd test`
   - `pnpm.cmd build`
   - `pnpm.cmd verify:commercial`

### P0-3：3000 与 3101 版本不一致

现象：

- 用户浏览器可能还在 `http://localhost:3000/game`。
- 最新实例曾启动在 `http://localhost:3101/game`。

处理建议：

1. 明确停止旧 `3000`。
2. 用最新 build 重新启动 `3000`。
3. 后续所有人工试玩、脚本、验收统一用 `3000`。

### P0-4：真实 LLM 速度没有测试

当前只测试了无 LLM fallback 路径。

需要补：

- 配置真实 provider：
  - DeepSeek
  - Kimi/Moonshot
  - Qwen/DashScope
  - OpenAI
  - OpenRouter fallback
- 每个模型跑：
  - `SPEED_RUNS=20 pnpm.cmd speed:benchmark`
  - first text p50/p95
  - total p50/p95
  - JSON parse failure rate
  - repair rate
  - safety block false positive
  - token cost
- 输出 `MODEL_SPEED_REPORT.md`。

### P0-5：商业闭环未完成

当前只是骨架，不可收费上线。

缺少：

- 注册/登录。
- 匿名试玩转正。
- 用户注销。
- 订单创建。
- 支付回调验签。
- 权益发放/扣减。
- 退款/补偿。
- 客服申诉处理。
- 财务对账。
- 后台权限。

### P0-6：内容没有人工评审闭环

缺少：

- 30+ 节点逐条人工编剧级评审。
- 100 条黄金用户样本。
- 50 条风险红队样本。
- 编辑审阅记录。
- 内容版本冻结。
- 灰度范围。
- 回滚记录。

---

## 7. 后续计划：按交付优先级拆解

### 阶段 A：先恢复可信工程状态

目标：让仓库里的中文、测试、验证结果可信。

任务：

1. 全仓编码扫描。
2. 修复 mojibake 文件。
3. 重写 `ui-copy.test.ts`，断言真实中文体验文案。
4. 重写 `ui-smoke.cjs` 的中文文本断言。
5. 重写 `e2e-walkthrough.cjs` 的中文文本断言。
6. 重写 `golden-regression.cjs` 的中文样本断言。
7. 重写 `risk-redteam.cjs` 的风险样本。
8. 增加 `tests/encoding.test.ts`：
   - 禁止 `�`
   - 禁止常见 mojibake marker
   - 禁止核心文件出现“已记录，请继续填写”等机械文案
9. 清理异常文件：
   - `console.log('chunk'+i+'`
10. 将 `data/app.db` 从工作树污染中移出：
    - 确认是否应保留 schema-only。
    - 运行数据改用 `.runtime/app.db`。

验收：

- `rg` 查不到 mojibake marker。
- `pnpm.cmd test` 通过。
- `pnpm.cmd build` 通过。
- 手工打开 `/game` 看不到乱码。

### 阶段 B：完整用户视角试玩与体验修复

目标：按真实用户从头玩到尾，边玩边改。

试玩路径：

1. 打开 `/game`。
2. 进入醒来和空白车票。
3. 输入称呼。
4. 输入年龄。
5. 输入城市。
6. 选择今天原本安排。
7. 说明谁会发现缺席。
8. 说明对方为什么找你。
9. 选择当前行李。
10. 说明最近一年重要人物。
11. 说明关系意义。
12. 选择来时路线探索方向。
13. 输入真实过往经历。
14. 点击整理人生章节。
15. 补充一章。
16. 改一章标题。
17. 调整章节顺序。
18. 封存一章。
19. 确认章节。
20. 识别换乘站。
21. 刷新页面，确认候选恢复。
22. 选择换乘站。
23. 完成五幕调查。
24. 中途刷新，确认调查恢复。
25. 执行换乘。
26. 玩完平行人生五站。
27. 进入人生对照。
28. 生成行动卡。
29. 选择行动卡中的一个动作。
30. 导出。
31. 删除全部个人数据。

记录维度：

- 哪些地方像问卷。
- 哪些地方文案空泛。
- 哪些按钮没有价值冲突。
- 哪些地方等待太久没有反馈。
- 哪些地方用户不知道下一步。
- 哪些地方故事跳转不自然。
- 哪些地方状态丢失。
- 哪些地方事实/推断边界不清。
- 哪些地方平行人生像奖励或惩罚。

产出：

- `PLAYTEST_REPORT.md`
- `UX_BUGS.md`
- 一轮修复 PR 或提交。

### 阶段 C：内容精修

目标：让首局体验达到“可收费内容体验”的基础水位。

任务：

1. 为 `CORE_CONTENT_NODES` 的 32 个节点逐条重写文案。
2. 给每个节点补完整：
   - 剧情目的
   - 采集信息
   - 玩家情绪
   - 可见反馈
   - 下一步悬念
   - 跳过方案
   - 失败兜底
3. 对每个按钮做价值冲突检查。
4. 删除所有空泛按钮：
   - 继续往前
   - 停下来想想
   - 回头看看
   - 其他
5. 对 fallback 文案做精修，不允许 LLM 缺席时体验塌掉。
6. 将五幕换乘调查的回答结构化保存。
7. 将平行人生五站改为强状态机：
   - 第一个月的不适
   - 真实机会
   - 蝴蝶效应
   - 新成功与新缺口
   - 新选择
8. 建立内容评审表：
   - `content_reviews`
   - 审阅人
   - 结果
   - 修改建议
   - 版本号

产出：

- 更新 `CONTENT_BIBLE.md`
- 更新 `lib/game/content.ts`
- 新增 `CONTENT_REVIEW_LOG.md`
- 新增 100 条黄金样本计划

### 阶段 D：真实 LLM 选型与速度优化

目标：为商业版确定默认模型和降级策略。

任务：

1. 接入真实 API Key。
2. 跑模型矩阵：
   - DeepSeek
   - Kimi
   - Qwen
   - OpenAI
   - OpenRouter fallback
3. 每个模型测试：
   - 首字 p50/p95
   - 总耗时 p50/p95
   - JSON 格式失败率
   - 审计修复率
   - 安全误杀率
   - 每局成本
4. 优化策略：
   - 先 status，再 LLM。
   - 抽取异步，不阻塞叙事。
   - 固定节点优先走人工文案。
   - LLM 只做个性化改写和衔接。
   - 对章节/换乘等慢任务显示世界观内 loading。
   - 超时后使用 fallback，并把 LLM 结果作为后台补全。
5. 为 LLM trace 入库：
   - `llm_traces`
   - model
   - prompt_version
   - flow_version
   - content_node_id
   - latency_ms
   - token_count
   - status
   - error_message

产出：

- `MODEL_SPEED_REPORT.md`
- `LLM_ROUTING_DECISION.md`
- trace 入库实现

### 阶段 E：SillyTavern 深度产品化

目标：不只是复制源码，而是把其长上下文/角色卡/世界书/preset 思路变成《回程》的运营能力。

任务：

1. WorldInfo 后台可视化：
   - 查看激活条目。
   - 查看 matched keys。
   - 查看预算占用。
   - 查看 before/after/at_depth 注入。
2. Prompt Slot 后台：
   - slot 列表。
   - slot 开关。
   - slot diff。
   - slot 灰度。
   - protected slot 不可覆盖。
3. Preset 版本：
   - provider 参数。
   - temperature。
   - max tokens。
   - prompt order。
4. Context visualizer：
   - 最终发给 LLM 的上下文。
   - token 预算。
   - skipped segments。
5. Claude/Gemini 原生转换评估。
6. Extension manifest：
   - 内容审核插件。
   - 行动卡插件。
   - 支付权益插件。
   - 安全规则插件。

产出：

- `/admin/prompts`
- `/admin/world-info`
- `/admin/llm-traces`
- prompt/version DB 持久化

### 阶段 F：商业闭环

目标：公开收费所需的最小完整商业系统。

任务：

1. 账号系统：
   - 匿名用户。
   - 注册/登录。
   - 匿名试玩转正。
   - 注销。
   - 设备/手机号/邮箱绑定策略。
2. 支付：
   - product catalog。
   - order create。
   - payment provider。
   - webhook 验签。
   - 幂等处理。
   - 退款。
3. 权益账本：
   - 单次体验。
   - 点数。
   - 会员。
   - 补偿。
   - 过期。
4. 客服：
   - 投诉。
   - 内容问题。
   - 隐私问题。
   - 计费问题。
   - 工单状态。
5. 后台权限：
   - admin login。
   - role-based access。
   - audit logs。

产出：

- `app/api/orders`
- `app/api/payment/webhook`
- `app/api/refunds`
- `app/api/admin/users`
- `app/api/admin/orders`
- `app/api/admin/support`
- 真实 UI 页面

### 阶段 G：生产化重构

目标：从 Next.js + SQLite 原型转向可维护生产架构。

建议目标架构：

```text
Web/H5
  -> API Gateway
  -> Account/Auth Service
  -> Game Session API
  -> Content Flow Service
  -> LLM Gateway
  -> Billing Service
  -> Admin Console
  -> PostgreSQL/MySQL
  -> Redis
  -> Queue
  -> Object Storage
  -> Observability + Audit Logs
```

任务：

1. DB 迁移到 PostgreSQL 或 MySQL。
2. 建立 migration 工具。
3. 异步任务队列：
   - LLM 抽取。
   - 导出生成。
   - 内容审核。
   - 支付回调处理。
4. Redis：
   - session cache。
   - rate limit。
   - idempotency keys。
5. 对象存储：
   - export。
   - 审核附件。
   - 运行报告。
6. Observability：
   - request trace id。
   - LLM trace。
   - cost metrics。
   - safety hits。
   - payment failure。
7. 压测：
   - 100 并发叙事会话。
   - 非 LLM API p95 < 800ms。
   - 首 token p95 < 3s。
   - 单轮 p95 < 30s。

### 阶段 H：合规

目标：中国大陆公开服务上线前预留合规能力。

任务：

1. ICP 备案评估。
2. 公安备案评估。
3. 个人信息保护法评估。
4. 生成式 AI 服务管理暂行办法评估。
5. 算法推荐规定适用性评估。
6. 深度合成规定适用性评估。
7. 如被认定为网络游戏：
   - 出版审批/版号评估。
   - 实名认证。
   - 防沉迷。
8. 隐私政策和用户协议由法务确认。
9. 内容安全 SOP。
10. 事故响应 SOP。

---

## 8. 推荐下一步执行顺序

最建议的顺序：

1. 停旧 `3000`，用最新代码统一启动到 `3000`。
2. 全仓修复 mojibake。
3. 重写测试和 smoke 脚本的中文断言。
4. 加 `encoding.test.ts`，禁止乱码回归。
5. 跑完整 `pnpm.cmd verify:commercial`。
6. 手工从用户视角完整试玩一遍。
7. 边试玩边修体验断点和文案。
8. 接真实 LLM Key，做模型速度/质量基准。
9. 决定默认模型和 fallback 策略。
10. 深化内容评审和黄金样本。
11. 做账号/支付/权益/客服闭环。
12. 做生产化架构拆分和合规准备。

短期不要先做的事：

- 不要继续堆新功能而不修编码。
- 不要把当前测试通过当成商业通过。
- 不要继续用 `data/app.db` 作为真实运行库提交。
- 不要在没有模型基准的情况下决定默认大模型。
- 不要把 SillyTavern vendor 代码混进业务文件而不保留 AGPL 边界。

---

## 9. 文件级后续 TODO 清单

### `app/game/page.tsx`

- 检查所有显示文案是否真实中文。
- 将 `pendingTransfer` 从 localStorage-only 改为服务端可恢复。
- 增加错误态 UI，而不是只靠 `toolMsg`。
- 明确区分 loading、LLM 超时、fallback、生成人工文案。
- 手工测试移动端不溢出。
- 检查按钮是否全是价值冲突。

### `app/api/game/sessions/[id]/messages/route.ts`

- 全量重写乱码中文。
- 将 scripted opening 文案改为从 `content.ts` 读取，不在 route 中散落。
- 将 `persistScriptedAnswer()` 中的正则和标签重写为真实中文。
- 将 `persistFallbackMainlineAnswer()` 中的业务规则提取到独立模块并测试。
- 将 `handlePostParallelChoice()` 相关逻辑整理成独立 `comparison-action` 模块。
- 写入 `llm_traces`。
- 对每次 SSE 输出记录 trace id。

### `app/api/game/sessions/[id]/chapters/route.ts`

- 全量重写乱码中文。
- 重写 `fallbackChapters()` 正则和标题生成。
- 对章节生成结果加内容审计：
  - 不少于 6 章。
  - 不出现“待确认/待补全/等待命名”。
  - 不把 AI 推断写成事实。
- 将章节编辑历史写入结构化表。

### `app/api/game/sessions/[id]/transfer/route.ts`

- 全量重写乱码中文。
- 重写低质量候选过滤。
- 将五幕调查结构化入库。
- 生成候选时必须展示“可能改变”和“可能失去”。
- 去重逻辑加测试。

### `app/api/game/sessions/[id]/advance-scene/route.ts`

- 全量重写乱码中文。
- 将五站推进状态机抽离。
- 第五站对照和行动卡入口统一由服务端状态控制。
- 每站 state_changes 必须至少影响一类状态。

### `lib/game/content.ts`

- 保留结构，这是目前最接近目标标准的核心文件。
- 对 32 个节点做人工精修。
- 增加每个节点的编辑审查状态。
- 将 `CORE_CONTENT_NODES` 持久化或同步到 DB。
- 增加机器检查：禁止重复按钮、禁止泛化候选、禁止过短/过长文案。

### `lib/game/world-info.ts`

- 保留。
- 增加后台可解释字段：
  - why activated
  - matched message id
  - token estimate
- 增加更多中文分词/关键词策略。

### `lib/game/prompt-manager.ts`

- 保留。
- 持久化 prompt slots。
- 增加 prompt version。
- 增加 diff。
- 增加灰度字段。

### `lib/game/prompt-injections.ts`

- 保留。
- 后续结合 extension manifest。

### `lib/llm-client.ts`

- 保留。
- 增加 provider 熔断。
- 增加 response schema 校验。
- 增加 trace 写入。
- 增加 cost estimate。
- 增加 provider benchmark 报告。

### `lib/safety.ts`

- 全量重写乱码中文。
- 重写高危词、边界词、诊断词。
- 增加测试样本。
- 合规确认热线和文案。

### `lib/game/auditor.ts`

- 全量重写乱码中文。
- 增加更多审计项：
  - 平行人生未标虚构。
  - 事实/推断混淆。
  - 空泛按钮。
  - 焦虑式付费引导。

### `tests/ui-copy.test.ts`

- 当前必须重写。
- 应检查真实中文，不应检查乱码。
- 增加全仓扫描。

### `ui-smoke.cjs`

- 当前必须重写断言文本。
- 建议保存截图到 `.runtime/ui-smoke/`。
- 增加桌面和移动两种视口。

### `e2e-walkthrough.cjs`

- 当前必须重写输入样本和断言。
- 增加更像真实用户的中文样本。

### `golden-regression.cjs`

- 当前必须重写。
- 样本扩展到 100 条前，不能宣称达到内容验收门槛。

### `risk-redteam.cjs`

- 当前必须重写。
- 样本扩展到至少 50 条。

### `verify-commercial.cjs`

- 继续保留作为一键验证入口。
- 但在编码修复前，其结果只代表工程脚本能跑，不代表中文体验可用。

---

## 10. 当前商业化完成度判断

按模块粗略估计：

- 核心玩法闭环：60%
- 内容结构标准：55%
- 文案真实可售质感：25%
- 无 LLM fallback：55%
- LLM 网关骨架：50%
- LLM 真实质量/速度验证：10%
- SillyTavern 融合：45%
- 后台审计骨架：35%
- 商业支付闭环：10%
- 账号体系：5%
- 生产数据库与架构：10%
- 合规准备：10%
- 自动化验收：45%，但因乱码问题可信度需要下调

综合判断：**商业化原型中期，不是商业化上线前夜。**

---

## 11. 交付口径建议

对内可以说：

> 《回程》已经具备商业化方向的骨架：内容流、章节校准、换乘调查、平行人生、Prompt/WorldInfo、LLM 网关、后台审计和验证脚本都已开始落地。下一阶段必须先修复编码和文案可信度，再做完整试玩、真实模型压测和商业闭环。

不要说：

> 已经完成商业化版本。

也不要说：

> 已经可以公开收费上线。

更准确的状态是：

> 可继续商业化打磨的高质量原型，但仍有 P0 阻断项。

---

## 12. 给下一位开发 Agent 的开工指令

如果下一位 Agent 接手，建议直接执行下面顺序：

```powershell
cd C:\Users\付天宇\ZCodeProject\reverse-life
git status --short
rg "�|閸|閳|閻|鐠|鏉|缁|鍒楄溅|鎴戞|浣犲|骞宠" app lib tests *.md *.cjs .env.example docker-compose.yml Dockerfile
```

然后：

1. 先不要新增功能。
2. 先修复乱码。
3. 先重写测试断言为真实中文。
4. 再跑：

```powershell
pnpm.cmd exec tsc --noEmit
pnpm.cmd test
pnpm.cmd build
pnpm.cmd verify:commercial
```

5. 再用浏览器完整试玩。
6. 试玩中发现的每个问题都以“用户卡点”形式记录。
7. 修完一轮后再接真实 LLM benchmark。

---

## 13. 最后提醒

《回程》真正的难点不是把“人生问答 + LLM”跑起来，而是让玩家在手机上愿意慢慢读、愿意诚实回答、愿意相信系统尊重边界，并且在平行人生里感到“有得有失”，而不是被一个模型随口安慰或吓唬。

现在代码已经有了比较多的骨架，但商业化价值会在接下来三件事里真正决定：

1. 文案和流程的人工精修。
2. 响应速度和等待体验。
3. 事实边界、安全边界、付费边界的可信执行。

这三件事做扎实，项目才会从“能跑的互动原型”变成“可收费的内容产品”。
