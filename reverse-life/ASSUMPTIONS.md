# ASSUMPTIONS.md — 默认决策

## 技术栈

当前实现沿用现有 Next.js 应用，而不是重写为 Flask/MySQL：

- 前端/后端：Next.js 14 App Router + TypeScript
- 数据：sql.js SQLite 文件，自动迁移到 `data/app.db`
- 部署：单 app 容器 + volume 持久化
- LLM：OpenAI Compatible `/chat/completions`

保留 `migrations/0001_init.sql` 作为结构化迁移参考；运行时仍由 `lib/db.ts` 的 `migrate()` 自动建表，避免手工建表。

## LLM 与隐私

默认只读取环境变量中的 LLM 配置。为了避免 API Key 明文回传，`/api/settings` 不再返回 `api_key`。如需本地开发从 SQLite 读取 settings，显式设置：

```bash
ALLOW_DB_LLM_SETTINGS=1
```

## 游戏推进

- 前 9 次首局交互由代码固定推进，保证称呼、年龄、城市、当前安排、重要人物、责任与初版线路按顺序出现。
- 商业化内容节点集中在 `lib/game/content.ts`，至少 30 个核心节点必须保留剧情目的、采集信息、玩家情绪、可见反馈、下一步悬念、跳过方案和失败兜底。
- 换乘站调查采用五幕强流程，前端展示和后端推演共享同一套内容定义。
- 后续叙事优先使用 LLM；无 LLM 或信息不足时使用低置信度 fallback，保证章节、换乘站和平行人生五站不被硬阻断。
- fallback 生成内容会以 `ai_inference` 或 `parallel_fiction` 语义处理，不写成真实事实。

## 商业化边界

- 当前仓库新增了内容运营、用户授权、投诉、权益、订单、支付事件、审计和 LLM trace 的结构骨架。
- 当前仓库仍不等于可公开收费上线版本；真实账号、支付、生产数据库、管理后台、合规备案和云端运维需在商用重构阶段完成。
- 未配置 `PAYMENT_PROVIDER` 时，权益接口只返回 `not_configured`，不得用于真实收费。

## 已知限制

- 当前不是 Flask + MySQL 分容器架构。
- 换乘站“五幕深度调查”已成为前端强流程，但后台内容运营 UI 仍需商用重构阶段实现。
- Docker Desktop 的虚拟化检测失败需要在宿主机 BIOS/Windows 层修复。
