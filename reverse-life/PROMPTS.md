# PROMPTS.md — 《回程》AI 提示词设计

## 设计原则

1. **结构化输出优先**：所有 AI 模块输出严格 JSON，前端按字段渲染
2. **硬规则代码强制 + prompt 补充**：节奏规则在 `decidePace()` 代码里强制，prompt 只作提醒
3. **真实与推断分离**：4 种 source_type 在 prompt 里明确区分，禁止把推断写成事实
4. **不诊断**：禁用"你天生就是""你一定是"等绝对表达
5. **内容节点优先**：商业化核心流程、五幕换乘调查和平行人生 fallback 由 `lib/game/content.ts` 的人工设计节点承载，LLM 只做个性化衔接和局部生成
6. **文案圣经约束**：语气、禁用表达、选择设计和平行人生规则见 [CONTENT_BIBLE.md](./CONTENT_BIBLE.md)

## 模块清单

### 1. Narrative Controller（叙事控制器）

**位置**：`lib/game/engine.ts` → `narrativeSystemPrompt(ctx)`

**职责**：
- 推进剧情（每条回复都让故事前进）
- 隐性采集（不让玩家感觉在填问卷）
- 控制节奏（受 `decidePace()` 硬规则约束）

**输出 schema**：
```json
{
  "scene_text": "80-200 字叙事",
  "next_action": "narrate|ask|offer_choices|transition|unlock|summarize",
  "choices": [{"id":"a","label":"..."}],
  "input_hint": "提示",
  "feedback_type": "new_station|route_change|memory_card|person_appears|...",
  "unlock": {"type":"memory_card|person|station","data":{}}
}
```

**动态注入**：根据 `decidePace()` 结果，向 system prompt 追加"本回合特殊约束"（如"已连续问 3 次，禁止再问"）。

### 2. Information Extractor（信息抽取器）

**位置**：`lib/game/engine.ts` → `extractorSystemPrompt()`

**职责**：从玩家自然语言回答抽取结构化人生信息。

**输出 schema**：
```json
{
  "evidence": [{"content","category","source_type","time_range","confidence"}],
  "persons": [{"name","relation_type","support_type"}],
  "events": [{"title","event_year","direct_result","info_type"}],
  "trait_signals": [{"signal_type","intensity","source_event"}]
}
```

**关键约束**：
- `source_type` 必须严格区分：confirmed_fact（玩家明述）/ self_interpretation（玩家自评）/ ai_inference（系统推断）
- 推断的 confidence 给 0.4-0.6，事实给 0.8+

### 3. Route Simulator（平行人生模拟器）

**位置**：`lib/game/engine.ts` → `routeSimulatorPrompt(changeVar, context, sceneNumber, routeState)`

**职责**：生成平行人生的 5 站场景。

**硬约束**：
- 每条平行线必须同时有：≥1 改善 + ≥1 代价 + ≥1 关系变化 + ≥1 不可逆变化
- 玩家不自动获得新能力
- 原人生人物可能因路径改变不再相遇（蝴蝶效应）
- 所有内容标 parallel_fiction

**五站结构**（spec 第十二章）：
1. 改变后的第一个月（不自动有能力）
2. 第一次真实机会（给原人生没有的收益）
3. 蝴蝶效应（原人物/事件明显变化）
4. 新的成功与新的缺口
5. 新的选择（可留/返/再换）

### 4. 换乘站识别器

**位置**：`app/api/game/sessions/[id]/transfer/route.ts`（inline prompt）

**职责**：从已采集事件中识别 top 3 换乘站。

**评分维度**（8 项）：轨迹改变、持续时间、角色变化、选择空间、关系网络、资源、自我认同、反事实强度。

## 降级策略

- 首局前 9 步不依赖 LLM，由固定状态机保证基础剧情顺序。
- 首局文案来自商业化内容节点，而不是 route 内联硬编码。
- 换乘调查固定为五幕强流程：真实选项、影响者、当时行李、改变意图、愿意失去什么。
- JSON 解析失败 → 主叙事降级为纯文本；平行人生降级为确定性五站场景。
- LLM 调用失败 → 不阻断章节、换乘站和平行人生闭环，返回低置信度 fallback。
- 抽取失败 → 跳过抽取，只做叙事；已知模型暂时不更新。
- Consistency Auditor 已接入主叙事和平行人生推进，会对诊断表达、人物出现、年龄和收益/代价做代码层检查。

## 仍可加强

- **Question Planner**：后续可独立实现 `影响 × 不确定 × 自然关联 ÷ 回答成本` 评分。
- **换乘五幕调查**：当前通过节点字段和 fallback 文案补齐，后续可拆为独立强状态机。
