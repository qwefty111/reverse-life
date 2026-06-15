# 验收速查与已知限制

更新时间：2026-06-15（端到端试玩与内容深挖后）
适用版本：master 工作树（含 UX-001/002/004 修复）
配套文档：ACCEPTANCE.md（完整验收标准）、PLAYTEST_REPORT.md（试玩结论）、UX_BUGS.md（问题清单）

## 一、快速复测命令

```powershell
cd C:\Users\付天宇\ZCodeProject\reverse-life
pnpm.cmd exec tsc --noEmit            # 预期：0 错误
pnpm.cmd test                          # 预期：19 文件 / 134 测试全过

# UI 端到端（需先起 dev server，NODE_ENV 必须为 development）
set "NODE_ENV=development" && set "APP_DB_PATH=.runtime/playtest.db" && pnpm.cmd dev
set "UI_BASE_URL=http://localhost:3000/game" && pnpm.cmd ui:smoke
# 预期：UI smoke passed: mobile first-playthrough path completed
```

## 二、本轮内容质量验收结论（fallback 路径，无 LLM）

| 环节 | 结论 | 关键证据 |
|---|---|---|
| 开场 9 步 | ✅ | 选择题是价值冲突；文案文学化；允许跳过 |
| 来时路线 4 站 | ✅ | 从近处切入；采集为换乘铺垫 |
| 章节生成 | ✅ | 标题结合玩家输入（城市/人物/职业）；有年龄/角色/目标/事实边界 |
| 章节编辑 | ✅ | 补充/改标题/调序/封存/确认全部生效 |
| 换乘候选 | ✅（修复后）| 暴露 could_change + could_lose；could_lose 含真实人物 |
| 五幕调查 | ✅ | 五步结构完整；reload 可恢复 |
| 平行五站 | ✅ | 每站有戏剧功能；得失同存；标 parallel_fiction |
| 对照 | ✅ | 个性化；明确"虚构推演""非优劣比较" |
| 行动卡 | ✅ | 三件具体小事呼应玩家输入；72h；反焦虑收尾 |

## 三、SillyTavern 架构层验收

融合层（WorldInfo/PromptManager/PromptInjections/token-budget/节奏硬规则）已完全接入主叙事路径：`messages route → narrativeSystemPrompt → narrativePromptStack → composePromptSlots + buildGameWorldInfo + buildRuntimePromptInjections`。

**端到端验证已完成**（tests/fusion-prompt-stack.test.ts，10 个测试）：
- ✅ 核心人物作为 constant 条目常驻激活（修复了"平行人生阶段 LLM 丢失人物上下文"的真实问题）
- ✅ 事实边界标注（confirmed_fact/ai_inference）出现在最终 prompt
- ✅ 受保护注入（指令边界/文风/平行标记）不被 budget 跳过
- ✅ 平行标记在 parallel_life 状态下注入，chapter_review 状态下不注入
- ✅ 节奏硬规则根据 paceDecision 正确生成
- ✅ 输出 schema（严格 JSON）和无诊断约束在 prompt 中

**注意**：以上验证用接近真实的 mock GameContext。真实 LLM 下的激活效果已在 DeepSeek 上验证（见 MODEL_SPEED_REPORT.md）。

## 四、已知限制

### L0：真实 LLM 路径（已部分验证，残留项）
- ✅ 叙事质量：DeepSeek 生成高度个性化、文学性强的叙事（工厂/工装/妈妈削苹果等细节呼应玩家输入）。
- ✅ JSON 解析：0/2 失败率。
- ✅ prompt 栈实际效果：WorldInfo + instruction_boundary + editorial_tone 确实在驱动 LLM 输出。
- ❌ 首字延迟超标：4824ms / 4553ms，目标 ≤ 3000ms。根因是非流式 JSON 调用，改为流式可改善。
- 未覆盖：并发压测、成本统计、repair 率、章节/换乘/平行的 LLM 路径。详见 MODEL_SPEED_REPORT.md。
- LLM 模式下 ui-smoke 需适配：LLM 生成的来时路线场景是动态的（如"老街/包子铺/二十三岁"），ui-smoke 的固定文案断言（waitForText）仅适用于 fallback 路径。LLM 模式下需改为宽松断言（等待任意 choice 出现即点击）。

### L1：影响体验完整度
- 换乘调查草稿存 localStorage：换设备/清缓存不保证恢复。
- 无账号系统：匿名试玩转正未实现。
- data/app.db 仍被 Git 跟踪：gitignore 已隔离 *.db，历史 tracked 文件需专门清理。

### L2：打磨项
- UX-003：换乘执行缺 change_variables 时裸 400，无引导文案。
- UX-006：已修复（人名归一化去重）。
- 流式等待：真实 LLM 首字慢时，input 不渲染期间的前端 status 文案覆盖度待验证。

### L2：安全检测已知盲区（启发式限制，需 LLM 审计层补位）
- 被动死亡愿望："如果今晚睡着就不再醒来也好"——无自伤关键词，无法启发式识别。
- 行为信号但非关键词："我已经写好遗书了"——已通过新增"遗书"关键词覆盖。
- 负担感隐喻："所有人都会更好如果我不在了"——需意图理解，启发式无法覆盖。
- 死亡隐喻："活着好累，想永远休息了"——需意图理解。
- 银行卡号未脱敏：redactSensitiveText 覆盖 phone/email/id_card/api_key，但不覆盖银行卡号。
- 以上已固化为 tests/safety-edges.test.ts 的 [KNOWN_GAP] skip 用例，防止被遗忘。

### L3：商业化未完成（不阻塞内容验收，阻塞收费上线）
- 账号/支付/权益/退款/客服闭环：仅骨架。
- 生产数据库：仍是 sql.js SQLite 原型。
- Admin 权限/内容审核/Prompt 灰度：仅骨架。
- 合规（ICP/个保法/生成式AI）：未启动。

## 五、本轮变更清单（已提交，8 个 commit）

- `fix: personalize transfer candidates + extract person names + fix smoke timing`（UX-001/002/004）
- `test: add AGPL boundary gate to prevent vendor/research imports`
- `docs: end-to-end playtest report, UX bug log, known limitations`
- `fix: deduplicate person names across scripted opening steps`（UX-006）
- `fix: close 4 safety detection gaps found by edge-case redteaming`
- `docs: record safety gap fixes and UX-006 resolution in bug log`
- `fix: WorldInfo persons now constant-activated to persist across all game stages`
- `docs: update KNOWN_LIMITATIONS for fusion layer verification`
- `feat: persist LLM traces to llm_traces table (operational observability foundation)`
- `feat: ui-smoke personalization assertion + docs`

测试基线：22 文件 / **169 passed + 5 skipped**（[KNOWN_GAP]）/ 0 failed。
ui-smoke：最新代码全路径通过（含换乘候选个性化断言——验证玩家提到的"小苏"在换乘阶段被真实引用）。
