import { z } from 'zod';
import type { Dimension } from './types';

// ── 打标（采集时结构化用户回答）──
export const taggingSchema = z.object({
  anchor_year: z.number().int().nullable(),
  event_type: z.enum(['career', 'relationship', 'health', 'education', 'migration', 'family', 'self']),
  dimensions: z.array(z.enum(['health', 'wealth', 'relationship', 'career', 'self'])),
  polarity: z.enum(['positive', 'negative', 'neutral']),
  salience: z.number().min(0).max(1),
});
export type TaggingResult = z.infer<typeof taggingSchema>;

/**
 * 从 LLM 返回中提取 JSON。容忍：
 * - ```json 代码块包裹
 * - 前后有多余文字
 * - 纯 JSON
 */
export function extractJson(raw: string): string {
  // 先尝试提取代码块
  const fenceMatch = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch) return fenceMatch[1].trim();
  // 再尝试找第一个 { 到最后一个 } 之间的内容
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start !== -1 && end !== -1 && end > start) {
    return raw.slice(start, end + 1).trim();
  }
  return raw.trim();
}

export function parseTaggingResponse(raw: string): TaggingResult {
  const cleaned = extractJson(raw);
  const obj = JSON.parse(cleaned);
  return taggingSchema.parse(obj);
}

// ── 逆转推演结果解析 ──
const comparisonSchema = z.object({
  dimension: z.enum(['health', 'wealth', 'relationship', 'career', 'self']),
  delta: z.enum(['up', 'down', 'flat']),
  explanation: z.string().min(1),
});

export const pivotResultSchema = z.object({
  comparisons: z.array(comparisonSchema).min(1),
  insight: z.string().min(5),
});
export type PivotParsed = z.infer<typeof pivotResultSchema>;

export function parsePivotResponse(raw: string): PivotParsed {
  const cleaned = extractJson(raw);
  const obj = JSON.parse(cleaned);
  return pivotResultSchema.parse(obj);
}

// ── 收口结果解析 ──
export const concludeResultSchema = z.object({
  insight_letter: z.string().min(20),
  action_card: z.string().min(10),
  letter_from_other_life: z.string().min(20),
});
export type ConcludeParsed = z.infer<typeof concludeResultSchema>;

export function parseConcludeResponse(raw: string): ConcludeParsed {
  const cleaned = extractJson(raw);
  const obj = JSON.parse(cleaned);
  return concludeResultSchema.parse(obj);
}

// ── Prompt 构造器 ──

export function taggingPrompt(questionText: string, answer: string): { system: string; user: string } {
  return {
    system: `你是一位人生事件的标注专家。给定一个用户对一个回忆性问题的回答，抽取结构化字段。只输出一个 JSON 对象，不要任何解释。

字段说明：
- anchor_year: 整数年份（如 2019），无法判断则填 null
- event_type: 以下之一 - career(职业) | relationship(情感关系) | health(健康) | education(教育) | migration(迁徙) | family(家庭) | self(自我)
- dimensions: 数组，从 [health, wealth, relationship, career, self] 中选 1-3 个最相关的维度
- polarity: positive | negative | neutral（这段记忆对用户而言的情感极性）
- salience: 0-1 浮点数，事件对用户人生的影响显著度（越高越重要）`,
    user: `问题：${questionText}\n\n用户回答：${answer}\n\n输出 JSON：`,
  };
}

export function pivotPrompt(
  changeStatement: string,
  context: string,
  dimensions: Dimension[]
): { system: string; user: string } {
  return {
    system: `你是一位温和、有洞察力的反事实叙事者。基于用户真实的人生碎片，推演"如果当初${changeStatement}"会是怎样的人生。

严格要求：
1. 多维度对照：在以下维度内推演变化 [${dimensions.join(', ')}]，每个维度给出 up(变好) / down(变差) / flat(不变)，附一句话解释
2. 严禁让另一条人生明显比现在更好或更差——要呈现"有得有失"的真实感
3. 必须给出一句"核心洞察"，导向"和解"而非"更后悔"——让用户看见"没有哪条路是白走的"
4. 用用户的真实碎片中的具体细节（年份、地点、人物）锚定真实感

只输出一个 JSON 对象，格式：
{"comparisons":[{"dimension":"维度名","delta":"up或down或flat","explanation":"一句话解释"}],"insight":"核心洞察句"}`,
    user: `用户的真实人生碎片（按时间）：
${context}

请推演"如果当初${changeStatement}"：`,
  };
}

export function concludePrompt(insight: string, context: string): { system: string; user: string } {
  return {
    system: `你是"另一个时空的我"。基于用户的人生碎片和一次反事实推演，写三段内容，全部导向和解与当下的行动。

输出一个 JSON 对象，包含三个字段：
- insight_letter: 写给用户的一封信（用第二人称"你"，温和、有洞察，约 200-300 字），总结这次逆转带来的 3 个认知
- action_card: 基于推演，建议用户"现在可以做的一件具体小事"（必须是可执行、不抽象的，如"今晚给 X 发一条消息"而非"珍惜当下"）
- letter_from_other_life: 另一条人生里的"你"写给现在的你的一封信（用第一人称"我"，深情但不煽情，约 150-200 字），署名"另一个时空的你"

严禁焦虑化叙事。只输出 JSON。`,
    user: `用户的人生碎片：
${context}

本次反事实推演的核心洞察：${insight}

请写这三段内容：`,
  };
}
