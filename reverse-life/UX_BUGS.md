# UX Bugs

记录端到端试玩中发现的体验问题。按严重度分级。

## 状态图例

- 🔴 P0：阻断完整路径或造成数据/状态错误
- 🟡 P1：伤害可收费体验质量（文案、节奏、反馈、边界）
- 🔵 P2：打磨项

## P0 Blocks Full Path

（暂无）

## P1 Hurts Paid Experience

### UX-002-fixed: 换乘候选的 could_lose 偏通用，未结合玩家明确提到的人物

- 状态：**已修复**
- 现象：fallback 换乘候选的"可能失去"项是模板词（"家人/伴侣或支持者/旧同事"），没有结合玩家开场提到的具体人物。
- 根因：`persistFallbackMainlineAnswer` career pivot 分支的 `affected_persons` 硬编码为 `['家人','伴侣或支持者','旧同事']`。
- 修复：改为 `listPersons(sessionId)` 读取玩家实际记录的人物，过滤掉占位名，用真实人物名 + "旧同事"组合。无真实人物时回退原模板。
- 证据（修复前）：`可失去: 家人 / 伴侣或支持者 / 旧同事`
- 证据（修复后）：`可失去: 女朋友小苏 / 小苏 / 旧同事`

### UX-004-fixed: persistScriptedAnswer 把玩家整句存为 person name

- 状态：**已修复**
- 现象：step 4/7 把玩家整句（"最近一年最重要的人还是小苏"）直接存为 person.name，导致换乘候选 could_lose 出现整句。
- 修复：新增 `extractPersonName()` 函数（已抽取到 `lib/game/person-names.ts`），用确定性规则去掉引导句式，保留 2-10 字核心称呼。10 个回归测试。

### UX-006-fixed: 同一人物跨 step 提取出不同 name

- 状态：**已修复**
- 现象：step 4 "我女朋友小苏"→"女朋友小苏"，step 7 "最近一年最重要的人还是小苏"→"小苏"，同一人存成两条。
- 修复：新增 `resolveCanonicalName()` 做双向核心名匹配。`extractCoreName("女朋友小苏")` = "小苏"，与 step 7 的"小苏"匹配后复用已存 name。
- 证据（修复前）：persons 表 3 条（女朋友小苏, 小苏, 妈妈）
- 证据（修复后）：persons 表 2 条（女朋友小苏, 妈妈）

## P2 Polish

### UX-005-cleared: 平行人生第五站后"查看对照"选项循环（已澄清，非 bug）

- 状态：**已澄清，非产品 bug，是回放脚本不完整**
- 澄清：advance-scene 走完 5 站返回 `finished:true` + 选项（stay/return/compare）。玩家需再点 `compare` → messages route 的 `handlePostParallelChoice` → 第 970 行 `compare` 分支生成对照 → `make_action_card` 生成行动卡。
- 证据：messages route 第 919-1095 行有完整 comparison/action-card/pause-export 闭环；ui-smoke 第 370-376 行走完了完整链路（对照→行动卡→72小时→写在行动卡）。
- 回放脚本误判原因：五站 dump 在第五站就结束，没有继续发 `compare` choice 走收尾流程。

### UX-003: 换乘执行 API 在缺少 change_variables 时返回裸 400

- 状态：待评估
- 现象：`POST /transfer?action=execute` 只传 node_id 不传 change_variables 时返回 `{error:'node_id 和 change_variables 必填'}` 400。
- 根因：API 设计上 change_variables（五幕调查结果）是必填，但错误响应没有引导玩家"先完成五幕调查"。
- 影响：前端流程保证了顺序，正常玩家不会撞到。但如果状态被异常重置或并发，裸 400 不友好。
- 备注：这是测试回放时发现的，不是真实玩家路径。ui-smoke 完整走五幕后执行是通的。

### UX-001-fixed: 流式输出期间输入框不可用且无反馈

- 状态：**已修复（ui-smoke 侧）**
- 现象：ui-smoke 在 `route.other_options` 报"找不到输入框"。
- 根因：`waitForText` 在 SSE 流式 `text_delta` 让目标文字部分出现时就返回，但此时前端 `busy=true`，`showInput = lastMsg?.role==='narrator' && !lastMsg.choices && !busy` 为 false，input 未渲染。这是测试脚本的时序竞态。
- 修复：`waitForText` 增加"阶段二"——文本匹配后，额外等待页面进入可交互状态（input/choice/发送按钮出现），最多 8s。纯过渡文本场景不强制失败。
- 残留体验问题（待评估）：流式输出期间用户看不到输入框，真实 LLM 下若首字慢，用户会等待且不理解为什么不能输入。前端已有 `streamingStatus` 文案机制，但需验证它在所有节点都触发。
- 证据：探针脚本 sleep 800ms 后 `inputCount:1` + TYPE_OK；修复后 ui-smoke 全路径通过。

## P2 Polish

（待试玩深入后补充）

## Fixed

- UX-001: ui-smoke waitForText 流式竞态 → 已修
