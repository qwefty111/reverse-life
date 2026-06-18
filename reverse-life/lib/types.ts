// 全局类型定义
export type EventType =
  | 'career'
  | 'relationship'
  | 'health'
  | 'education'
  | 'migration'
  | 'family'
  | 'self';

export type Dimension = 'health' | 'wealth' | 'relationship' | 'career' | 'self';

export type Polarity = 'positive' | 'negative' | 'neutral';

export type Level = 'L1' | 'L2' | 'L3';

export interface Question {
  id: string;
  level: Level;
  text: string;
  hint?: string;
}

export interface Fragment {
  id?: number;
  raw_answer: string;
  anchor_year: number | null;
  event_type: EventType;
  dimensions: Dimension[];
  polarity: Polarity;
  salience: number;
  created_at?: string;
}

export interface Settings {
  base_url: string;
  api_key: string;
  model: string;
  temperature?: number;
  provider?: string;
}

export interface TimelineNode {
  fragment_id: number;
  anchor_year: number;
  event_type: EventType;
  summary: string;
  dimensions: Dimension[];
  salience: number;
}

export interface DimensionComparison {
  dimension: Dimension;
  delta: 'up' | 'down' | 'flat';
  explanation: string;
}

export interface PivotResult {
  change_statement: string;
  comparisons: DimensionComparison[];
  insight: string;
}

export interface ConcludeResult {
  insight_letter: string;
  action_card: string;
  letter_from_other_life: string;
}
