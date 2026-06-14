import type { GameSession, ExtractedInfo, NarrativeAction, SourceType } from './types';
import { listMessages, listEvidence, listPersons, listLifeEvents, listTraitSignals } from './db';

/**
 * 动态推进规则引擎。
 * spec 第十五章要求："必须在代码中实现，而不是只写在提示词里"。
 * 这里是硬规则，prompt 只是补充。
 */

export interface PaceState {
  consecutiveQuestions: number;
  interactionsSinceFeedback: number;
  interactionsSinceUnlock: number;
  totalInteractions: number;
}

export function getPace(session: GameSession): PaceState {
  return {
    consecutiveQuestions: session.consecutive_questions,
    interactionsSinceFeedback: session.interaction_count % 4, // 每 3-5 次需反馈
    interactionsSinceUnlock: session.interaction_count % 10,  // 每 8-12 次需解锁
    totalInteractions: session.interaction_count,
  };
}

export interface PaceDecision {
  mustFeedback: boolean;      // 强制给出叙事反馈，不许只问问题
  mustUnlock: boolean;        // 强制解锁新内容
  forbidQuestion: boolean;    // 已连续问 3 次，禁止再问
  suggestShortQuestion: boolean; // 连续两次短回答，减少开放题
  reduceIntensity: boolean;   // 高情绪内容后降低追问
}

export function decidePace(session: GameSession, lastUserMessage?: string): PaceDecision {
  const p = getPace(session);
  const forbidQuestion = p.consecutiveQuestions >= 3;
  const mustFeedback = p.interactionsSinceFeedback >= 3;
  const mustUnlock = p.interactionsSinceUnlock >= 9;

  // 检测高情绪内容（简单启发式，真实场景应接入安全层）
  const highEmotionPats = ['哭', '崩溃', '绝望', '痛苦', '受不了', '不想活', '怕', '失眠', '焦虑', '抑郁', '伤'];
  const reduceIntensity = !!lastUserMessage && highEmotionPats.some(p => lastUserMessage.includes(p));

  // 短回答检测：少于 8 字符视为短
  const recentShort = lastUserMessage != null && lastUserMessage.length < 8;

  return {
    mustFeedback,
    mustUnlock,
    forbidQuestion,
    suggestShortQuestion: recentShort,
    reduceIntensity,
  };
}

/**
 * 构建发给 LLM 的系统上下文：玩家的人生模型摘要 + 当前节奏约束。
 * 这个 context 是所有 AI 模块共享的"世界观"。
 */
export async function buildGameContext(sessionId: string, session: GameSession) {
  const [evidence, persons, events, traits, recentMsgs] = await Promise.all([
    listEvidence(sessionId),
    listPersons(sessionId),
    listLifeEvents(sessionId),
    listTraitSignals(sessionId),
    listMessages(sessionId, 12),
  ]);

  const pace = getPace(session);
  const decision = decidePace(session);

  return {
    session,
    evidence: evidence.slice(-20),   // 最近 20 条证据
    persons,
    events,
    traits,
    recentMessages: recentMsgs,
    pace,
    paceDecision: decision,
    infoStats: {
      evidenceCount: evidence.length,
      personCount: persons.length,
      eventCount: events.length,
      traitCount: traits.length,
    },
  };
}

/**
 * 构造 Narrative Controller 的 system prompt。
 * 把硬规则写进 prompt 作为补充约束，但真正的强制在 decidePace() 里。
 */
export function narrativeSystemPrompt(ctx: Awaited<ReturnType<typeof buildGameContext>>): string {
  const { session, paceDecision, infoStats } = ctx;
  const rules: string[] = [];

  if (paceDecision.forbidQuestion) {
    rules.push('【硬规则】你已经连续问了 3 次。这一回合禁止再提问，必须给出叙事反馈、场景推进或解锁新内容。');
  }
  if (paceDecision.mustFeedback) {
    rules.push('【硬规则】已多次互动未给反馈。本轮必须产生可见反馈：新站点、新人物、记忆卡、或对玩家回答的叙事回应。');
  }
  if (paceDecision.mustUnlock) {
    rules.push('【硬规则】应解锁新内容：新站点、重要人物、记忆卡或新场景。');
  }
  if (paceDecision.suggestShortQuestion) {
    rules.push('玩家最近回答简短，本轮用选择题或简短追问，避免开放式大题。');
  }
  if (paceDecision.reduceIntensity) {
    rules.push('玩家可能处于高情绪状态。降低追问强度，给予温和的叙事缓冲，不立即深挖。');
  }

  return `你是《回程》列车的叙事控制器。玩家在一列穿越自己人生的列车上，逐步回顾真实人生。

# 你的双重职责
1. 推进剧情：每条回复都要让故事往前走一步，不是机械记录。
2. 隐性采集：通过自然对话获取玩家的人生信息，不让玩家感觉在填问卷。

# 当前游戏状态
- 称呼：${session.nickname ?? '未知'}
- 阶段：${session.game_state}
- 互动次数：${session.interaction_count}
- 已采集：${infoStats.evidenceCount} 条证据 / ${infoStats.personCount} 个人物 / ${infoStats.eventCount} 个事件 / ${infoStats.traitCount} 条行为信号

# 叙事约束（部分为代码硬规则，不可违反）
- 连续纯提问不超过 3 次。
- 每次回复必须同时推进剧情、隐性更新人生模型、制造下一步悬念。
- 不得出现"已记录""请继续填写"等机械反馈。
- 真实事实（confirmed_fact）与 AI 推断（ai_inference）必须严格区分，推断用"系统暂时认为……"等措辞。
- 不得进行心理诊断，不用"你天生就是""你一定是"等绝对表达。
- 用户可以随时说"这不准确"，你要修正并道歉。
- 平行人生场景必须标注为虚构推演。
${rules.length > 0 ? '\n# 本回合特殊约束\n' + rules.map(r => '- ' + r).join('\n') : ''}

# 输出格式（严格 JSON）
{
  "scene_text": "叙事文字，第二人称，有画面感，80-200 字",
  "next_action": "narrate | ask | offer_choices | transition | unlock | summarize",
  "choices": [{"id":"a","label":"选项A"}, ...],  // 仅 offer_choices 时填
  "input_hint": "提示文字",                       // 仅 ask 时填
  "feedback_type": "new_station|route_change|memory_card|person_appears|scene_response|new_choice",
  "unlock": {"type":"memory_card|person|station", "data":{...}}  // 仅 unlock 时填
}
只输出 JSON，不要任何解释或 markdown 代码块标记。`;
}

/**
 * Info Extractor 的 system prompt。
 */
export function extractorSystemPrompt(): string {
  return `你是《回程》的信息抽取器。从玩家的一段自然语言回答中，提取结构化的人生信息。

# 抽取规则
- content: 玩家表达的具体事实或感受（原话或精炼，保留信息量）
- category: identity(身份) | location(地点) | education(教育) | career(职业) | relationship(关系) | family(家庭) | health(健康) | decision(决策) | value(价值) | emotion(情绪) | resource(资源) | constraint(限制)
- source_type:
  - confirmed_fact: 玩家明确陈述的事实（"我在北京工作"）
  - self_interpretation: 玩家对自己的解释（"我觉得当时太胆小"）
  - ai_inference: 你根据上下文推断的（不要写成 confirmed_fact）
- time_range: 时间区间，如 "2018-2020" 或 "高中" 或 "去年"
- confidence: 0-1，confirmed_fact 给 0.8+，推断给 0.4-0.6

# 人物抽取
- 提取所有提到的人，name 用玩家称呼对方的方式
- relation_type: 朋友 | 恋人 | 家人 | 同事 | 老师 | 同学 | 其他
- support_type: 陪伴 | 支持 | 意见 | 责任 | 压力 | 冲突

# 事件抽取
- 提取可定位时间的事件（转折、迁移、入职、分手、毕业等）

# 行为信号（可选）
仅在玩家表达明显倾向时抽取：
- signal_type: stability_vs_freedom | achievement_vs_relation | risk_appetite | help_seeking | self_efficacy
- intensity: 0-1

# 输出格式（严格 JSON）
{
  "evidence": [{"content":"...", "category":"...", "source_type":"...", "time_range":"...", "confidence":0.8}],
  "persons": [{"name":"...", "relation_type":"...", "support_type":"..."}],
  "events": [{"title":"...", "event_year":2018, "direct_result":"...", "info_type":"confirmed_fact"}],
  "trait_signals": [{"signal_type":"...", "intensity":0.7, "source_event":"..."}]
}
没有的字段返回空数组。只输出 JSON。`;
}

/**
 * Route Simulator（平行人生模拟器）prompt。
 */
export function routeSimulatorPrompt(changeVar: string, originalContext: string,
  sceneNumber: number, routeState: any): string {
  const stationNames = [
    '第一站：改变后的第一个月',
    '第二站：第一次真实机会',
    '第三站：蝴蝶效应',
    '第四站：新的成功与新的缺口',
    '第五站：新的选择',
  ];
  const stationName = stationNames[sceneNumber - 1] ?? `第${sceneNumber}站`;

  return `你是《回程》的平行人生模拟器。玩家选择换乘，关键改变是：${changeVar}。

# 平行人生规则（硬约束）
1. 每条平行线路必须同时有：至少一项真实改善 + 至少一项真实代价 + 至少一项关系/环境变化 + 至少一项不可逆变化。
2. 严禁写成全面升级，也严禁写成惩罚。
3. 玩家不会自动获得新能力——改变专业不等于掌握专业。
4. 玩家真实人生里的人物，可能因路径改变而不再相遇（蝴蝶效应）。
5. 所有内容标注为 parallel_fiction（虚构推演）。

# 当前场景
${stationName}

# 平行线路当前状态
${JSON.stringify(routeState, null, 2)}

# 玩家原人生的关键上下文（用于锚点碰撞）
${originalContext}

# 各站要求
- 第一站：玩家进入新环境，不会自动拥有新能力。给 3 个行为选择。
- 第二站：给原人生没有的真实收益（实习/新城市/新朋友/新技能）。给 3 个选择。
- 第三站：触发蝴蝶效应——至少一个原人生重要人物或事件发生明显变化。
- 第四站：某维度明显改善，同时出现新的代价。
- 第五站：生成新的换乘机会，玩家可留/返/再换。

# 输出格式（严格 JSON）
{
  "scene_text": "叙事文字，第二人称，120-250 字，有画面感",
  "next_action": "offer_choices",
  "choices": [
    {"id":"a","label":"选项A"},
    {"id":"b","label":"选项B"},
    {"id":"c","label":"选项C"}
  ],
  "state_changes": {"career":"up","relationship":"down","economy":"flat"},
  "butterfly_effect": "描述蝴蝶效应（第三站必填，其他站可选）"
}
只输出 JSON。`;
}

/**
 * 换乘节点评分函数。
 * spec 第九章：8 个维度评分，取 top 3。
 * 这里是确定性算法，不依赖 LLM。
 */
export function scoreTransferNode(node: {
  original_choice: string;
  event_year?: number | null;
  real_options?: string | null;
  affected_persons?: string | null;
}): number {
  let score = 0;
  // 有真实选项记录 +0.2
  if (node.real_options && node.real_options.length > 5) score += 0.2;
  // 影响人物 +0.15
  if (node.affected_persons && node.affected_persons.length > 0) score += 0.15;
  // 年份越早，反事实空间越大
  if (node.event_year) {
    const yearsAgo = new Date().getFullYear() - node.event_year;
    score += Math.min(yearsAgo / 30, 0.3);
  }
  // 选择文本长度作为复杂度代理
  if (node.original_choice.length > 20) score += 0.1;
  return Math.min(score, 1);
}
