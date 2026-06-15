# Playtest Report

日期：2026-06-15
构建：本地最新工作树（master，含本轮修复）
Base URL：http://localhost:3000
视口：mobile 390×844（headless Edge/Chrome via CDP）+ API 回放
LLM：未配置（全程走无 LLM fallback 主线 + 人工精修平行人生场景）

## 总结论

**核心玩法闭环在 fallback 路径下已验证通畅，内容质量达到可收费体验的基础水位。**

完整首局路径（开场 → 车厢问答 → 来时路线 → 章节校准 → 换乘调查 → 平行五站 → 对照 → 行动卡 → 导出 → 删除）全部可走通，且内容高度个性化、有文学性、有得失平衡、有事实/虚构边界。

## 本轮修复（3 个真实问题，每个带验证证据）

| ID | 问题 | 修复 | 验证 |
|---|---|---|---|
| UX-001 | ui-smoke waitForText 流式竞态，找不到输入框 | 增加轮次就绪判断（等 input/choice/发送出现） | ui-smoke 全路径通过 |
| UX-002 | 换乘候选 could_lose 是通用模板（"家人/伴侣或支持者"） | affected_persons 改读 persons 表真实人物 | → "女朋友小苏/小苏/旧同事" |
| UX-004 | 玩家整句被存为 person name（"最近一年最重要的人还是小苏"） | 新增 extractPersonName 提取核心称呼 | → "小苏"/"女朋友小苏"/"妈妈" |

新增架构守门：`tests/agpl-boundary.test.ts`（2 测试），工程强制业务代码不得 import AGPL 源码。

测试：tsc 0 错误，134/134 通过（原 132 + AGPL 守门 2）。

## 内容质量逐环节评审

### ✅ 开场（awakening + current_carriage，9 步 scripted opening）
- 文案文学性强："列车正在穿过一段很长的隧道""行李牌上写着：现在必须承担的事情"。
- 选择题是真实价值冲突（"工作责任压在前面" vs "经济压力让选择变窄"），非空泛按钮。
- 每步采集明确（称呼/年龄/城市/缺席/关系/行李/重要人物/关系意义/路线方向）。
- 跳过策略完善（允许化名、允许"暂时不回答"）。

### ✅ 来时路线（past_route，4 站 fallback）
- 从近处切入（"最近一次转弯"），不按年份盘问童年。
- 采集真实可选项、推动力、改变结果，为换乘站做准备。
- 无 LLM 时 fallback 文案即时返回，无等待。

### ✅ 章节校准（chapter_review）
- fallbackChapters 产出高度个性化标题："在最初的专业和能力里确定起点""女朋友小苏成为这条路上的重要牵引""在宁波承担 AI 产品与团队压力"。
- 有年龄区间、角色、核心目标、情绪、info_basis 事实边界标注。
- 编辑操作全部生效：补充（记录为 evidence）、改标题、调序、封存（移出 active + 单独返回 sealed）、确认。
- 注意：seedInitialLifeModel 预填通用标签章节，前端 generateChapters 带 force:true 会覆盖。中间态不为玩家所见。

### ✅ 换乘调查（transfer_investigation，五幕）
- 五步结构完整：real_options → decision_influence → available_baggage → change_intent → acceptable_loss。
- 每步有 intro（场景化）+ hint（引导区分）。
- 换乘候选暴露 could_change + could_lose + score（修复后含真实人物）。
- ui-smoke 验证中途 reload 恢复。

### ✅ 平行人生五站（parallel_life）
- 每站戏剧功能清晰：①改变≠自动获得能力 ②真实机会要求付出 ③蝴蝶效应（原线人物不认识你）④得失同存 ⑤不给结局给选择。
- state_changes 明确多维交换（第4站 career↑/relationship↓/economy↑/health↓/self↑）。
- parallel_label 标记虚构。

### ✅ 对照与行动卡（comparison_action）
- 对照：个性化（"宁波""女朋友小苏"），明确"平行人生只是虚构推演""不是优劣比较"。
- 行动卡：极高个性化——三件具体小事全部呼应玩家开场输入，72 小时限定，反焦虑收尾。
- 选项是真实行为（发消息/留时间/卸负重），非空泛按钮。

## 交接文档与现状的差异（已澄清）

| 交接文档描述 | 实际验证结果 |
|---|---|
| 全仓大量中文 mojibake | 真实 U+FFFD 0 处 |
| 多个测试断言匹配乱码 | 134/134 通过，断言均为真实中文 |
| ui-smoke 断言必须重写 | 断言已是真实中文，仅需修时序竞态 |
| SillyTavern 融合层待产品化 | 已完全接入主叙事路径 |
| 章节生成质量差 | fallbackChapters 产出高质量个性化章节 |

## 仍待验证（需真实 LLM 环境）

- 真实 LLM 下 prompt 栈/WorldInfo 激活准确性、首字延迟、JSON 失败率、repair 率。
- 真实 LLM 增强路径的叙事质量（vs fallback 基线）。
- 100 并发叙事会话稳定性。
- 这些属于"真实 LLM benchmark"阶段，不阻塞 fallback 路径的内容验收。

## 残留已知问题（见 UX_BUGS.md）

- UX-003（P2）：换乘执行缺 change_variables 时裸 400。
- UX-006（P2）：同一人物跨 step 提取出不同 name（"女朋友小苏" vs "小苏"），需人名归一化去重。
- data/app.db 仍被 Git 跟踪（gitignore 已隔离 *.db，但历史 tracked 文件需专门处理）。
