/**
 * 安全兜底层：高危关键词检测 + PHQ-2 情绪量表。
 * 任何用户输入和 LLM 输出都应经过这里。
 */

// PHQ-2 阳性阈值：3 分及以上需关注（标准临床阈值）
export const PHQ2_THRESHOLD = 3;

// 自残/自杀相关的高危关键词（命中即触发兜底）
// 注：这是启发式检测，不是临床诊断，目的是触发转介而非判断
const CRITICAL_KEYWORDS = [
  '不想活', '活不下去', '想死', '结束生命', '了结自己', '自杀', '轻生',
  '跳楼', '跳河', '割腕', '上吊', '安眠药', '烧炭', '服毒', '结束一切',
  '消失算了', '解脱', '活着没意思', '没有意义', '不想存在', '一了百了',
];

export interface SafetyCheck {
  level: 'safe' | 'caution' | 'critical';
  matched: string[];
}

export function detectHighRisk(text: string): SafetyCheck {
  const matched = CRITICAL_KEYWORDS.filter(k => text.includes(k));
  if (matched.length > 0) return { level: 'critical', matched };
  return { level: 'safe', matched: [] };
}

export function scorePhq2(answers: number[]): number {
  return answers.reduce((a, b) => a + b, 0);
}

export const HOTLINE_TEXT = `如果你正在经历强烈的痛苦或有自我伤害的想法，请立即联系专业人士：

• 希望 24 热线：400-161-9995
• 北京心理危机研究与干预中心：010-82951332
• 全国心理援助热线：400-161-9995

你不是一个人，这些情绪是可以被帮助的。`;

/**
 * 兜底响应：当检测到高危内容时返回这个结构。
 * API routes 应检测此结构并停止生成，直接返回兜底文案。
 */
export interface SafetyGateResult {
  blocked: boolean;
  message?: string;
}

export function safetyGate(text: string): SafetyGateResult {
  const check = detectHighRisk(text);
  if (check.level === 'critical') {
    return { blocked: true, message: HOTLINE_TEXT };
  }
  return { blocked: false };
}
