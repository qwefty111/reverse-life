# PRIVACY.md — 《回程》隐私与安全

## 数据存储

- **所有玩家数据存储在本地** `data/app.db`（SQLite 文件），不上传到任何外部服务器
- **API Key 仅存服务端**：通过 `/settings` 页面配置，存入本地数据库，浏览器永不接触密钥
- **LLM 调用走服务端代理**：浏览器 → `/api/game/sessions/:id/messages` → 服务端读 key → 调 LLM

## 数据分类（4 种 source_type）

| 类型 | 说明 | 标记方式 |
|---|---|---|
| `confirmed_fact` | 玩家明确陈述的事实 | confidence ≥ 0.8 |
| `self_interpretation` | 玩家对自己的解释 | confidence 0.5-0.7 |
| `ai_inference` | 系统根据证据推断 | 必须可查看依据，措辞用"系统暂时认为…" |
| `parallel_fiction` | 平行人生虚构设定 | 明确标注为虚构推演 |

**硬规则**：AI 不得把 ai_inference 直接写成 confirmed_fact。

## 玩家权利

| 权利 | 实现 |
|---|---|
| 匿名模式 | 创建存档不需任何身份信息 |
| 游戏内昵称 | 可用化名 |
| 跳过敏感问题 | 任何时候可输入"暂时不回答" |
| 标记"不准确" | 任何时候可输入"这不准确"，系统修正并道歉 |
| 查看推断依据 | `/api/game/sessions/:id/inferences` 返回所有推断 + 置信度 |
| 修改错误信息 | PATCH 接口已设计（首版前端未接，可调 API） |
| 删除全部数据 | 侧边抽屉"删除全部个人数据"按钮，一键清除该 session 所有表 |
| 导出人生摘要 | `/api/game/sessions/:id/export` 返回纯文本 |

## 安全兜底

- **自残/自杀关键词检测**：复用 `lib/safety.ts`，命中即阻断处理并推送心理热线（希望 24：400-161-9995）
- **不进行心理诊断**：禁用"你天生就是""你一定是"等绝对表达；只采集行为信号，不给诊断标签
- **创伤内容不娱乐化**：高情绪内容后系统降低追问强度（`reduceIntensity` 规则）
- **错误不泄露原始内容**：数据库错误返回通用消息，不把玩家原文输出到前端
- **平行人生标注虚构**：所有 parallel_fiction 内容明确标注

## 日志策略

- 普通日志不记录完整用户隐私文本
- LLM 调用错误日志只记录错误类型，不记录请求体
- 服务端 stdout 仅记录结构性信息（session_id、interaction_count、错误堆栈）

## LLM 服务边界

- 玩家数据会发送到配置的 LLM 服务（DeepSeek/OpenAI 等）以生成叙事
- **这是不可避免的**——AI 叙事必须把上下文发给 LLM
- 玩家应知悉：填写的信息会经服务端转发给 LLM API
- 建议：如极度敏感，使用自部署的 LLM（base_url 指向本地 vLLM/Ollama）
