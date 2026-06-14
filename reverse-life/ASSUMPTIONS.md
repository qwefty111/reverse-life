# ASSUMPTIONS.md — 已采用的默认决策

> 按 spec 要求："遇到未明确的细节，请采用合理默认方案，并记录在此。"

## 技术栈偏差

| spec 要求 | 实际采用 | 原因 |
|---|---|---|
| React + Flask + MySQL + Docker | Next.js + TypeScript + sql.js | 环境无 Python/Docker；复用已有运行中的应用，避免重写 |
| Alembic 迁移 | CREATE TABLE IF NOT EXISTS（sql.js） | sql.js 无迁移框架；表结构在 `lib/db.ts` migrate() 集中定义 |
| 分容器部署 | 单进程 + cloudflared 隧道 | 无 Docker 守护进程 |

**未来迁 MySQL 的成本**：数据模型不变，只换 db.ts 的 driver（better-sqlite3 → mysql2），所有业务代码不动。

## 首版实现范围（vs spec 全量）

### ✅ 已实现
- 完整 13 张表 schema
- 6 个 AI 模块中的 4 个（Narrative Controller、Info Extractor、Life Model Manager 部分、Route Simulator）
- 开场剧本（spec 第六章场景一至六的固定文案）
- SSE 流式叙事输出
- 动态推进硬规则（代码强制，非仅 prompt）：连续提问≤3、每 3-5 次反馈、每 8-12 次解锁
- 信息抽取 + 人物去重 + 证据分类（4 种 source_type）
- 换乘节点识别（LLM）+ 评分（确定性算法）
- 换乘执行 + 平行人生第一站生成
- 车票/线路图/记忆卡/人物侧边抽屉
- 文字版人生线路导出
- 删除全部个人数据
- 14 个核心逻辑单元测试

### ⚠️ 简化或延后
| spec 项 | 状态 | 说明 |
|---|---|---|
| 平行人生完整 5 站 | 首版只生成第 1 站 | 第 2-5 站的推进 API 已设计（story_scenes 表），但未接前端选择回路 |
| Question Planner 独立评分 | 简化 | 当前由 Narrative Controller 在 prompt 里综合，未做影响×不确定×关联的独立打分 |
| Consistency Auditor | 降级 | 依赖 LLM 自检 + JSON schema 约束，无独立校验层 |
| 隐藏式人物建模完整 3 场景 | 延后 | 两张工作车票/轨道中断/重要人物场景未单独编写，信号通过自然对话采集 |
| 人生章节生成（6-10 章）+ 用户编辑 | 延后 | life_stages 表已建，生成 API 未接 |
| 换乘站深度调查五幕 | 延后 | decision_nodes 表已建，五幕流程未接 |
| 蝴蝶效应保证 | 第 3 站逻辑在 prompt 里，但未实际跑到第 3 站 |
| 完整测试覆盖（集成测试 10 项） | 首版只有单元测试 14 项 | 集成测试需真实 LLM 调用，留待手动验证 |

## 其他默认决策

- **会话 ID**：`sess_<base36时间戳>_<随机>` 格式，URL 安全
- **路线 ID**：`route_<base36时间戳>_<随机>`
- **隐私**：所有数据存本地 `data/app.db`，不上传；API key 仅存服务端
- **流式分块大小**：4 字符/块，模拟打字机但不实际 sleep
- **LLM 失败降级**：JSON 解析失败 → 重试 0 次 → 降级为纯文本叙事（不中断游戏）
- **安全兜底**：复用《逆转人生》的 safety.ts，自残/自杀关键词触发即阻断 + 推送热线
