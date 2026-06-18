# COMMERCIALIZATION.md — 商业化交付门槛

## 当前状态

当前仓库已经具备：

- 结构化内容系统：`flow_versions`、`content_nodes`、`copy_variants`、`prompt_versions`、`content_reviews`。
- 32 个核心内容节点与 5 幕换乘调查。
- 内容圣经与内容 readiness 机器检查。
- 用户授权、投诉报告、权益查询的 API 骨架。
- 订单、支付事件、权益、审计日志、LLM trace 的数据库结构。

当前仓库尚不等于可公开收费上线版本。

## P0 商业化阻断项

公开收费上线前必须补齐：

- 真实账号体系：登录、绑定、注销、找回、风控。
- 合规支付：订单、支付回调验签、幂等、退款、权益发放和回收。
- 生产数据库：MySQL/PostgreSQL，迁移、备份、恢复、审计。
- 管理后台：内容审核、用户检索、订单处理、客服工单、Prompt 灰度。
- 合规评估：ICP/公安备案、隐私政策、用户协议、生成式 AI 服务评估、如按网络游戏运营则评估版号和防沉迷。
- 可观测性：请求 trace、LLM 成本、失败率、安全命中、支付失败、内容投诉告警。

## 内容上线门槛

- 核心节点不少于 30 个，每个节点必须有剧情目的、采集信息、玩家情绪、可见反馈、下一步悬念、跳过方案和失败兜底。
- 完成 100 条黄金样本回放。
- 完成 50 条风险样本红队。
- 所有默认选择不得是空泛按钮。
- 平行人生必须有收益、代价、关系/环境变化和不可逆变化。
- 严重问题 0 容忍：心理诊断、隐私泄露、AI 推断写成事实、焦虑诱导付费。

## 机器验收入口

- `GET /api/content/flow`：查看商业化内容流、节点和五幕调查。
- `GET /api/admin/content-readiness`：查看内容 readiness 与商业化阻断项。
- `POST /api/user/consent`：记录用户授权。
- `POST /api/support/reports`：记录内容安全/隐私/计费/缺陷投诉。
- `GET /api/billing/entitlements?user_key=...`：查询权益与支付接入状态。

## 生产架构目标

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

## 交付判定

原型可验收：内容流机器检查通过、无 LLM 闭环可跑、测试通过，并满足 [ACCEPTANCE.md](./ACCEPTANCE.md) 的可复测首局闭环标准。

商业化可验收：P0 阻断项全部关闭，并完成真实支付、法务合规、生产部署、压测、内容评审和事故响应演练。
