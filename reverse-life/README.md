# 《回程》— AI 文字人生互动游戏

你在一列穿越自己人生的列车上醒来。从现在的生活开始，通过剧情对话回顾真实人生，在重要节点换乘，体验另一条可能线路。

## 快速开始

```bash
cd reverse-life
pnpm install
pnpm build
pnpm start
```

打开 `http://localhost:3000/game`。

## LLM 配置

生产默认只读取环境变量：

```bash
LLM_BASE_URL=https://api.example.com/v1
LLM_API_KEY=sk-...
LLM_MODEL=...
LLM_TEMPERATURE=0.8
```

`/settings` 页面保存的配置仅在 `ALLOW_DB_LLM_SETTINGS=1` 的本地开发模式下启用，API Key 不会被 GET 回显。

## 本地数据

原型默认使用 sql.js SQLite。建议本地试玩时设置：

```bash
APP_DB_PATH=.runtime/app.db
```

`.runtime/` 已被忽略，适合放本地会话、试玩数据和临时数据库。公开收费上线前应迁移到 MySQL/PostgreSQL。

## Docker

```bash
docker compose up --build
```

如果 Docker Desktop 报 `Virtualization support not detected`，需要先在宿主机 BIOS/UEFI 启用 Intel VT-x / AMD-V，并在 Windows 启用 WSL2/虚拟机平台或 Hyper-V。这个不是项目代码能打开的开关。

## 验证

```bash
npx tsc --noEmit
pnpm lint
pnpm test
pnpm build
```

服务启动后跑完整试玩：

```bash
node e2e-walkthrough.cjs
node golden-regression.cjs
node ui-smoke.cjs
```

也可以用独立端口和独立 SQLite 文件一键跑完整商业化原型验收：

```bash
node verify-commercial.cjs
```

内容与商业化 readiness：

```bash
curl http://localhost:3000/api/content/flow
curl http://localhost:3000/api/admin/content-readiness
```

SillyTavern 源码已保留在 `research/SillyTavern`，关键文件也已按 AGPL-3.0 直接复制到 `vendor/sillytavern`，随开源发布保留来源。当前已把 WorldInfo/Lorebook 式上下文激活、PromptManager slot/order、extension prompt injection、token 预算估算和 OpenAI-compatible provider routing 接入《回程》主叙事链路，并提供 `GET /api/game/sessions/:id/world-info` 与 `GET /api/admin/prompt-slots` 调试接口。

当前仓库已加入商业化内容系统、内容圣经、五幕换乘调查、投诉/授权/权益接口骨架；但真实公开收费上线仍需完成账号、支付、生产数据库、管理后台、合规评估和云端运维，详见 [COMMERCIALIZATION.md](./COMMERCIALIZATION.md)。

## 文档

- [ACCEPTANCE.md](./ACCEPTANCE.md)
- [API.md](./API.md)
- [ARCHITECTURE.md](./ARCHITECTURE.md)
- [ASSUMPTIONS.md](./ASSUMPTIONS.md)
- [CONTENT_BIBLE.md](./CONTENT_BIBLE.md)
- [COMMERCIALIZATION.md](./COMMERCIALIZATION.md)
- [PROMPTS.md](./PROMPTS.md)
- [PRIVACY.md](./PRIVACY.md)
- [SILLYTAVERN_INTEGRATION.md](./SILLYTAVERN_INTEGRATION.md)
