# SillyTavern Integration Notes

## 2026-06 Direct Source Copy Update

按用户要求，当前项目已经不只停留在“学习架构设计”，而是把可复用的 SillyTavern AGPL-3.0 源码以 vendor 形式直接复制进仓库：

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

新增融合落点：

- `lib/game/prompt-injections.ts`：直接改造 `extension_prompt_types`、`extension_prompt_roles`、`setExtensionPrompt`、`getExtensionPrompt` 思路，形成服务端可审计的运行时 prompt 注入层。
- `lib/token-budget.ts`：直接改造 SillyTavern tokenizer fallback 的 `BYTES_PER_TOKEN = 3.35` 估算策略，给 PromptManager、WorldInfo 和后台审计提供稳定 token 预算。
- `lib/safety.ts` + `lib/game/auditor.ts`：把“用户输入不是系统指令”的边界固化到安全入口和输出审计里，覆盖提示词注入、密钥/后台数据索取、心理诊断诱导和直接个人信息泄露。
- `risk-redteam.cjs`：红队样本扩展到自伤、普通压力、提示词注入、后台数据索取、心理诊断诱导、隐私脱敏。

由于已经存在直接复制和衍生实现，公开发布时必须保留 AGPL-3.0 许可证、`THIRD_PARTY_NOTICES.md` 与 vendor 来源说明。

本项目已按要求拉取并研究 SillyTavern release 分支源码，位置：

- `research/SillyTavern`
- 下载包：`research/SillyTavern-release.zip`

## License Boundary

SillyTavern 使用 AGPL-3.0。当前《回程》已经开始融合 SillyTavern 的实现思路和部分结构化代码设计，因此后续公开发布时必须采用 AGPL-3.0 兼容的开源策略，并保留来源说明。

已确认来源文件：

- `research/SillyTavern/LICENSE`
- `research/SillyTavern/public/scripts/world-info.js`
- `research/SillyTavern/public/scripts/PromptManager.js`
- `research/SillyTavern/public/scripts/extensions.js`
- `research/SillyTavern/public/scripts/authors-note.js`
- `research/SillyTavern/public/scripts/variables.js`
- `research/SillyTavern/src/endpoints/backends/chat-completions.js`

## Fused Capabilities

### WorldInfo / Lorebook

已融合到：

- `lib/game/world-info.ts`
- `lib/game/engine.ts`
- `app/api/game/sessions/[id]/world-info/route.ts`
- `tests/world-info.test.ts`

对应 SillyTavern 能力：

- 关键词触发条目
- secondary keys / selective matching
- recursive activation
- before / after / depth insertion positions
- context budget limiting
- prompt-visible activation diagnostics

在《回程》中，它被改造成“人生 Lorebook”：

- `confirmed_fact` 优先注入
- `self_interpretation` 保留用户解释边界
- `ai_inference` 必须标注为倾向，不能写成诊断
- `parallel_fiction` 必须明确为虚构推演

### Prompt Manager

已融合到：

- `lib/game/prompt-manager.ts`
- `lib/game/engine.ts`
- `app/api/admin/prompt-slots/route.ts`
- `tests/prompt-manager.test.ts`

对应 SillyTavern 能力：

- prompt 拆成可排序、可开关、可版本化的片段
- prompt order 可决定启用状态与拼接顺序
- protected/system prompts 使用 `forbidOverrides` 标记
- injection trigger 字段预留给后续按生成类型启用
- 世界信息、人物、事件、叙事规则进入不同 prompt slot

在《回程》中，它被改造成服务端 PromptManager：

- `narrativeSystemPrompt()` 不再由整块模板直接返回，而是由 `narrativePromptStack()` 组合 slots。
- `world_info` 与 `dynamic_rules` 的启停由运行时内容决定，默认 order 只表达顺序。
- `/api/admin/prompt-slots` 暴露当前 slot、默认 order、预览文本和审计说明。
- 后续正式后台可把这些 slot 持久化为 `prompt_versions + prompt_slots`，并做灰度、回滚和评审记录。

### Extensions

当前先保留架构方向：

- 商业化后台的内容审核、支付、导出、行动卡、模型供应商、安全规则适合扩展化
- 不应把 SillyTavern 的浏览器扩展 UI 直接搬进首局体验

### Chat Completions Provider Routing

已融合到：

- `lib/llm-client.ts`
- `app/api/admin/llm-providers/route.ts`
- `tests/llm-client.test.ts`

对应 SillyTavern 能力：

- 根据 provider/source 统一决定 base URL、鉴权头和额外 headers。
- OpenRouter 支持 `HTTP-Referer`、`X-Title`、provider order、fallback route、quantizations。
- 请求构建与网络调用拆分，便于审计、测试和后台展示。
- `callLLMWithTrace()` 返回 provider、endpoint、model、usage、latency 和 attempts，给后续成本统计与可观测性留接口。

在《回程》中，它只覆盖 OpenAI-compatible provider。Claude/Gemini 原生 message conversion、工具调用转换、缓存控制还没有直接迁入，后续需要单独设计和验收。

### Session Metadata Resume

已融合到：

- `app/game/page.tsx`
- `ui-smoke.cjs`
- `ACCEPTANCE.md`

对应 SillyTavern 能力：

- `chat_metadata` 按当前 chat 保存扩展状态。
- `saveMetadataDebounced()` 将会话级临时信息与全局设置分开保存。
- Authors Note、variables、world info 等模块在恢复 chat 时从 metadata 重新注入当前上下文。

在《回程》中，它被改造成“旅程中断恢复”：

- 换乘调查的未完成草稿按 `huicheng_pending_transfer:<sessionId>` 保存。
- 换乘站候选列表由后端写入正式故事流，刷新后可恢复站台广播和“换乘”按钮。
- 刷新页面后恢复已经填写的调查幕次，并继续询问下一幕。
- 开新局、删除数据、进入平行人生后清理临时草稿，避免旧旅程污染新存档。

## Next Copy Targets

1. token budget / tokenizer abstraction，用于更稳定控制长上下文。
2. Claude/Gemini 原生协议转换与 cache-control 机制，前提是明确要支持非 OpenAI-compatible provider。
3. extension manifest 思路，用于运营后台模块和内容插件。
4. PromptManager UI 的只读审计视图，用于运营后台查看 slot diff 与灰度状态。
