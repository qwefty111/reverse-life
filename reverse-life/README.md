# 《回程》— AI 文字人生互动游戏

> 你在一列穿越自己人生的列车上醒来。从现在的生活开始，通过自然的剧情对话回顾真实人生，在重要节点换乘，体验"如果当初"的平行线路。

**主题**：现在未必是所有可能人生中最完美的一条，但它是唯一仍然可以继续改变的一条。

---

## 快速开始

### 前置条件
- Node.js 20+（开发用 24 LTS）
- 一个 OpenAI 兼容的 LLM API（DeepSeek / GLM / OpenAI / Kimi 等均可）

### 启动

```bash
cd reverse-life
pnpm install
pnpm build
pnpm start            # → http://localhost:3000
```

### 配置 LLM

打开 `http://localhost:3000/settings`，填写 Base URL / API Key / Model，点"测试连接"。

### 进入游戏

`http://localhost:3000/game` → 从首页点"登上《回程》列车"。

---

## 玩法

1. **醒来**：补全车票（称呼）
2. **现在的车厢**：自然对话，系统隐性采集当前生活/责任/人物
3. **来时的路线**：选探索方向，追问关键转折
4. **换乘站**：系统识别 3 个"如果当初"节点
5. **平行人生**：换乘，进入另一条人生的第一站

**任何时候**：输入"这不准确"修正 / "暂时不回答"跳过 / 侧边栏查看车票线路记忆卡人物 / 删除全部数据。

---

## 开发

```bash
pnpm test             # 59 个测试
pnpm dev              # 热更新开发
```

文档：[ARCHITECTURE.md](./ARCHITECTURE.md) · [ASSUMPTIONS.md](./ASSUMPTIONS.md) · [PROMPTS.md](./PROMPTS.md) · [PRIVACY.md](./PRIVACY.md)

## 公网部署

```bash
cloudflared tunnel --url http://localhost:3000
```

License: MIT
