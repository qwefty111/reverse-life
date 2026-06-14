import type { Fragment, TimelineNode } from './types';

/**
 * 从碎片构建人生脉络节点。
 * 算法：按显著性 salience 排序取 top 8，再按时间排序展示。
 */
export function buildTimelineNodes(fragments: Fragment[]): TimelineNode[] {
  if (fragments.length === 0) return [];
  const sorted = [...fragments].sort((a, b) => b.salience - a.salience);
  const top = sorted.slice(0, 8);
  return top
    .map(f => ({
      fragment_id: f.id!,
      anchor_year: f.anchor_year ?? 0,
      event_type: f.event_type,
      summary: f.raw_answer.slice(0, 40),
      dimensions: f.dimensions,
      salience: f.salience,
    }))
    .sort((a, b) => a.anchor_year - b.anchor_year);
}
