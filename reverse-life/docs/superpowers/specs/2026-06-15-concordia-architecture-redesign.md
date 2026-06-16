# 《回程》架构重构设计：Concordia 智能体引擎

日期：2026-06-15
状态：技术选型已确认，待审阅

## 0. 决策

全部重写。后端从 Next.js Route Handlers 迁移到 **Python + FastAPI + Concordia**。前端从 Next.js 迁移到 **Vite + React**。

现有 TypeScript 代码（content.ts / safety.ts / world-info.ts / prompt-manager.ts / llm-client.ts）全部用 Concordia 的组件架构重新实现。

## 1. 技术栈

### 后端
- **Python 3.11+**
- **FastAPI**：Web 框架，提供 REST API + SSE
- **gdm-concordia（v2.4+）**：智能体模拟引擎（identity/goals/observation/memory/reflection/plan/relationships 组件 + Game Master + Memory Stream）
- **SQLite（开发）/ PostgreSQL（生产）**：数据持久化
- **uvicorn**：ASGI 服务器

### 前端
- **Vite**：构建工具（纯 SPA，无 SSR）
- **React 18**：UI 框架
- **Framer Motion**：动画（场景切换/人物浮现/记忆浮现）
- **Zustand**：状态管理（智能体状态/游戏状态）
- **React Router**：路由

### 通信
- **REST**：会话管理/路线选择/导出
- **SSE**：Concordia 模拟事件流（叙事生成/智能体行动/环境变化实时推送）

### LLM
- **Concordia 原生 LLM 客户端**：支持 Google Gemini / OpenAI / Anthropic / DeepSeek
- Concordia 内置记忆检索（recency + importance + relevance），取代当前的 evidence.slice(-20)

## 2. 架构总览

```
┌─────────────────────────────────────────┐
│  前端：Vite + React + Framer Motion     │
│                                         │
│  ┌─────────┐  ┌──────────┐  ┌────────┐ │
│  │ 叙事区  │  │ 路线选择 │  │车票抽屉│ │
│  │(动画流) │  │(换乘大厅)│  │(可视化)│ │
│  └────┬────┘  └────┬─────┘  └───┬────┘ │
│       │            │            │       │
│       └────────────┼────────────┘       │
│                    │                    │
│           Zustand Store                 │
│           (游戏状态/智能体状态)          │
└────────────────────┼────────────────────┘
                     │ REST + SSE
                     ▼
┌─────────────────────────────────────────┐
│  后端：FastAPI + Concordia              │
│                                         │
│  ┌──────────────────────────────────┐   │
│  │  Concordia 模拟引擎              │   │
│  │                                  │   │
│  │  ┌──────────┐  ┌──────────────┐ │   │
│  │  │Game Master│  │ 核心人物智能体│ │   │
│  │  │(世界/剧情)│  │(小苏/妈妈等) │ │   │
│  │  └────┬─────┘  └──────┬───────┘ │   │
│  │       │               │         │   │
│  │  ┌────▼───────────────▼───────┐ │   │
│  │  │     Memory Stream          │ │   │
│  │  │  (recency/importance/      │ │   │
│  │  │   relevance 检索)          │ │   │
│  │  └────────────────────────────┘ │   │
│  └──────────────────────────────────┘   │
│                                         │
│  ┌────────────┐  ┌──────────────────┐  │
│  │ 路线卡数据  │  │ 安全边界 + 审计  │  │
│  │(人生路线定义)│  │(自伤/注入/诊断) │  │
│  └────────────┘  └──────────────────┘  │
│                                         │
│  ┌──────────────────────────────────┐   │
│  │  SQLite / PostgreSQL             │   │
│  │  (会话/记忆/路线/结局/trace)     │   │
│  └──────────────────────────────────┘   │
└─────────────────────────────────────────┘
```

## 3. 后端目录结构

```
huicheng-server/
├── pyproject.toml              # Python 项目配置（依赖：fastapi/concordia/uvicorn）
├── main.py                     # FastAPI 入口
├── concordia_integration/      # Concordia 引擎集成
│   ├── engine.py               # 模拟引擎（初始化/推进/事件输出）
│   ├── game_master.py          # Game Master 智能体配置
│   ├── agents.py               # 核心人物智能体配置（小苏/妈妈/合伙人）
│   └── components/             # Concordia 组件定制
│       ├── identity.py         # 角色身份（对应 content.ts 的节点定义）
│       ├── goals.py            # 角色目标
│       ├── observation.py      # 环境感知
│       ├── memory.py           # Memory Stream 定制（三权重检索）
│       ├── reflection.py       # 反思（章节生成/换乘调查的智能体化版本）
│       ├── plan.py             # 规划（平行人生的时间推进）
│       └── relationships.py    # 关系追踪
├── routes/                     # 路线卡定义（人生推演的核心内容）
│   ├── career_route.py         # 职业如果（决策树/结局/世界书）
│   ├── relationship_route.py   # 关系如果
│   ├── self_route.py           # 自我如果
│   └── route_card.py           # 路线卡数据模型（对应设计文档的 LifeRouteCard）
├── safety/                     # 安全边界（用 Python 重写 safety.ts）
│   ├── detection.py            # 自伤/注入/诊断检测
│   ├── redaction.py            # PII 脱敏
│   └── auditor.py              # 输出审计
├── api/                        # FastAPI 路由
│   ├── sessions.py             # 会话管理（创建/恢复/删除）
│   ├── narrative.py            # 叙事 SSE 流（玩家消息→Concordia 推进→事件流）
│   ├── routes_api.py           # 路线选择/换乘大厅
│   ├── export.py               # 导出
│   └── health.py               # 健康检查
├── db/                         # 数据库
│   ├── models.py               # SQLAlchemy 模型
│   ├── migrations/             # Alembic 迁移
│   └── repository.py           # 数据访问层
└── tests/                      # 测试
    ├── test_engine.py
    ├── test_routes.py
    └── test_safety.py
```

## 4. 前端目录结构

```
huicheng-web/
├── package.json                # Vite + React + Framer Motion + Zustand
├── vite.config.ts
├── src/
│   ├── main.tsx                # 入口
│   ├── App.tsx                 # React Router 路由
│   ├── store/                  # Zustand 状态管理
│   │   ├── gameStore.ts        # 游戏状态（会话/阶段/路线）
│   │   └── narrativeStore.ts   # 叙事流状态（消息/流式/SSE）
│   ├── components/             # UI 组件
│   │   ├── NarrativeStream.tsx # 叙事流（动画化的消息流）
│   │   ├── ChoicePanel.tsx     # 选择面板（Framer Motion 动画）
│   │   ├── TicketDrawer.tsx    # 车票抽屉（可视化）
│   │   ├── RouteMap.tsx        # 路线图（SVG）
│   │   ├── TransferHall.tsx    # 换乘大厅（路线选择）
│   │   ├── EndingCard.tsx      # 结局卡（gains/costs 可视化）
│   │   └── PanoramaView.tsx    # 全景图（所有路线结局对比）
│   ├── pages/                  # 页面
│   │   ├── GamePage.tsx        # 主游戏页
│   │   ├── OpeningScene.tsx    # 开场（物件探索）
│   │   └── EndingPage.tsx      # 结局页
│   ├── hooks/                  # React Hooks
│   │   ├── useSSE.ts           # SSE 连接管理
│   │   └── useGameState.ts     # 游戏状态订阅
│   ├── lib/                    # 工具
│   │   ├── api.ts              # API 客户端
│   │   └── animations.ts       # Framer Motion 动画预设
│   └── styles/
│       └── global.css          # 全局样式
└── public/
```

## 5. 核心数据流

### 玩家发消息 → Concordia 推进 → 事件流

```
1. 玩家在前端输入消息或选择
2. 前端 POST /api/sessions/{id}/messages
3. 后端收到消息：
   a. 安全检测（自伤/注入/诊断）
   b. PII 脱敏
   c. 写入用户消息
   d. 调用 Concordia 引擎推进一个 clock step
4. Concordia 引擎：
   a. Game Master 处理玩家输入（推进剧情/描述环境）
   b. 核心人物智能体反应（如果玩家输入涉及他们）
   c. Memory Stream 更新（新观察入流）
   d. 可能触发 reflection（定期反思）
   e. 输出叙事文本 + 选择 + 状态变化
5. 后端通过 SSE 实时推送事件：
   - status（"列车员正在核对车票"）
   - text_delta（叙事文本流式）
   - narrative（完整叙事 + 选择）
   - state_changes（智能体状态变化）
   - unlock（解锁记忆卡/新内容）
   - done
```

### 路线选择 → 换乘大厅

```
1. 玩家走完一条路线的结局
2. 后端保存结局（gains/costs/key_moments）
3. 前端显示结局卡
4. 玩家选择"回到换乘大厅"
5. 前端 GET /api/sessions/{id}/routes（返回已走完/未探索的路线）
6. 前端渲染换乘大厅（可视化路线状态）
7. 玩家选一条新路线 → POST /api/sessions/{id}/transfer
8. 后端初始化新路线的 Concordia 模拟（新 Game Master + 新智能体配置）
```

## 6. Concordia 集成关键点

### Game Master 配置

Game Master 是一个特殊智能体，负责：
- 描述列车环境（基于当前路线卡的 scenario）
- 推进剧情（基于决策点结构）
- 扮演所有次要 NPC
- 应用安全边界（不在叙事中做诊断/泄露/注入）

```python
# 伪代码
game_master =BasicGM(
    model=llm_client,
    components=[
        identity(route_card.description),      # 这条路线的世界设定
        observation(current_scene),            # 当前环境
        memory_stream(agent_memories),         # 累积记忆
        plan(decision_tree),                   # 决策树结构
    ],
)
```

### 核心人物智能体配置

核心人物（小苏/妈妈）只在被交互时激活：

```python
xiaosu_agent = Agent(
    model=llm_client,
    components=[
        identity("小苏，你的合伙人。她有自己的生意压力。"),
        goals("把店铺做大，但她也在考虑要不要回家乡。"),
        observation(),                          # 感知玩家行为
        memory_stream(),                        # 独立记忆流
        relationships({"player": "合伙人+旧友"}),
    ],
)
```

### Memory Stream 检索

Concordia 原生支持三权重检索：

```python
# 伪代码
relevant_memories = memory.retrieve(
    query=current_situation,
    recency_decay=0.99,      # 每小时衰减
    importance_threshold=3,  # 低于3分的记忆不优先
    relevance_top_k=10,      # 取最相关的10条
)
```

## 7. 路线卡 → Concordia 映射

| 路线卡字段 | Concordia 对应 |
|---|---|
| description | GM 的 identity 组件 |
| tension | GM 的 goals 组件（叙事张力方向） |
| scenario | GM 的 observation 组件初始状态 |
| first_scene | GM 的第一条输出 |
| narrative_style | GM 的 identity 中的风格指令 |
| world_book | Memory Stream 的 constant entries + 关键词触发条目 |
| decision_points | GM 的 plan 组件 + 玩家选择路由 |
| endings | plan 终止条件 + 结局叙事 |

## 8. 迁移策略

**不复用现有 TypeScript 代码，但复用内容资产。**

### 内容资产迁移（手动搬运，格式转换）
- content.ts 的 32 个节点文案 → 路线卡的 description/scenario/narrative_style
- content.ts 的五幕调查步骤 → Concordia reflection 组件配置
- content.ts 的安全关键词/正则 → safety/detection.py
- content.ts 的平行人生 fallback 场景 → 路线卡的 decision_points/endings

### 架构能力迁移（重新实现）
- WorldInfo（world-info.ts）→ Concordia Memory Stream 的 constant + keyword entries
- PromptManager（prompt-manager.ts）→ Concordia 组件的 priority order
- token-budget（token-budget.ts）→ Concordia 内置的上下文管理
- llm-client.ts → Concordia 原生 LLM 客户端
- llm_traces → SQLAlchemy + Concordia 的调用日志

### 前端迁移
- page.tsx 的叙事区 → NarrativeStream.tsx（加 Framer Motion 动画）
- page.tsx 的抽屉 → TicketDrawer.tsx（保留可视化组件）
- visuals.tsx 的四个可视化 → 直接迁移（纯 React 组件，框架无关）

## 9. 开发顺序

### Phase 1：后端骨架（Python + FastAPI + Concordia）
1. 项目初始化（pyproject.toml / 目录结构）
2. Concordia 基础集成（能跑一个最简 GM + 一个智能体）
3. FastAPI 路由骨架（sessions / narrative SSE）
4. 数据库模型（sessions / memories / routes / endings / traces）

### Phase 2：核心玩法（路线卡 + 决策树）
5. 路线卡数据模型（RouteCard / DecisionPoint / Ending）
6. 第一条路线卡内容（职业如果）
7. GM 配置（用路线卡驱动 Concordia）
8. 决策树引擎（玩家选择 → 路由到下一节点/结局）

### Phase 3：前端（Vite + React）
9. 项目初始化（Vite + React + Framer Motion + Zustand）
10. SSE 连接 + 叙事流渲染
11. 选择面板 + 路线选择
12. 可视化组件迁移（车票/路线图/结局卡）

### Phase 4：完整体验
13. 3 条路线卡完整内容
14. 换乘大厅
15. 全景图
16. 安全边界（用 Python 重写）
17. 开场（物件探索 + 精简采集）

## 10. Docker 部署

```yaml
# docker-compose.yml
services:
  backend:
    build: ./huicheng-server
    ports: ["8000:8000"]
    environment:
      - LLM_API_KEY=${LLM_API_KEY}
      - DATABASE_URL=sqlite:///./data/huicheng.db
    volumes:
      - backend-data:/app/data

  frontend:
    build: ./huicheng-web
    ports: ["3000:80"]  # Nginx serve SPA
    depends_on: [backend]

volumes:
  backend-data:
```

## 11. 验收标准

- 后端：FastAPI + Concordia 能跑一个完整的路线推演（GM + 1 个核心智能体 + 决策树 + 结局）
- 前端：能渲染叙事流 + 选择 + 可视化，通过 SSE 接收 Concordia 事件
- 通信：SSE 事件流正常推送（status → text_delta → narrative → done）
- 部署：docker compose up 启动前后端，可访问
- 内容：至少 1 条完整路线卡（职业如果）可玩通
- 安全：自伤/注入/诊断检测在 Python 后端生效
