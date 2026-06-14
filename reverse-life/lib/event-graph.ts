import type { EventType, Dimension } from './types';

/**
 * 事件影响图谱：核心领域知识。
 *
 * 这是 PRD 8.2 的关键技术决策——用硬编码的领域知识约束 LLM，
 * 避免纯 LLM 胡编。每种事件类型映射到它会影响的若干人生维度，
 * 逆转推演时只允许 LLM 在这些维度内做反事实推理。
 */
export const EVENT_GRAPH: Record<EventType, Dimension[]> = {
  career: ['career', 'wealth', 'self'],
  relationship: ['relationship', 'self'],
  health: ['health', 'self'],
  education: ['career', 'wealth', 'self'],
  migration: ['career', 'relationship', 'wealth'],
  family: ['relationship', 'self', 'health'],
  self: ['self'],
};

export function affectedDimensions(eventType: EventType): Dimension[] {
  return EVENT_GRAPH[eventType] ?? ['self'];
}
