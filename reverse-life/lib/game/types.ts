// 《回程》列车游戏 — 类型定义

export type GameState =
  | 'awakening'        // 场景一：醒来
  | 'current_carriage' // 第一阶段：现在的车厢
  | 'past_route'       // 第二阶段：来时的路线
  | 'trait_probing'    // 隐藏式人物建模
  | 'chapter_review'   // 人生章节确认
  | 'transfer_select'  // 换乘站选择
  | 'transfer_invest'  // 换乘站深度调查
  | 'parallel_life'    // 平行人生
  | 'comparison_action'// 对照与当下行动
  | 'ended';

export type SourceType = 'confirmed_fact' | 'self_interpretation' | 'ai_inference' | 'parallel_fiction';

export interface GameSession {
  id: string;
  nickname: string | null;
  age: number | null;
  birth_year: number | null;
  current_city: string | null;
  current_route_id: string | null;
  current_scene_id: number | null;
  current_chapter: string | null;
  transfer_count: number;
  game_state: GameState;
  consecutive_questions: number;
  interaction_count: number;
  privacy_mode: number;
  created_at: string;
  updated_at: string;
}

export interface ChatMessage {
  id: number;
  session_id: string;
  role: 'user' | 'narrator' | 'system' | 'conductor';
  content: string;
  scene_type: string | null;
  metadata: string | null;
  created_at: string;
}

export interface EvidenceItem {
  id: number;
  session_id: string;
  content: string;
  source_type: SourceType;
  category: string | null;
  time_range: string | null;
  confidence: number;
  confirmation_status: string;
  sensitive_level: number;
  created_at: string;
}

export interface LifeStage {
  id: number;
  session_id: string;
  title: string;
  start_age: number | null;
  end_age: number | null;
  location: string | null;
  role: string | null;
  core_goal: string | null;
  resources: string | null;
  constraints: string | null;
  emotion: string | null;
  confirmed: number;
  ord: number;
}

export interface LifeEvent {
  id: number;
  session_id: string;
  title: string;
  event_year: number | null;
  location: string | null;
  related_persons: string | null;
  direct_result: string | null;
  long_term_impact: string | null;
  info_type: SourceType;
  confidence: number;
  is_transfer_candidate: number;
  transfer_score: number;
}

export interface Person {
  id: number;
  session_id: string;
  name: string;
  relation_type: string | null;
  met_stage: string | null;
  current_status: string | null;
  support_type: string | null;
  pressure_type: string | null;
  decision_influence: number;
  route_dependent: number;
}

export interface DecisionNode {
  id: number;
  session_id: string;
  original_choice: string;
  real_options: string | null;
  resources: string | null;
  constraints: string | null;
  affected_persons: string | null;
  value_conflict: string | null;
  current_regret: string | null;
  node_score: number;
  is_transfer_station: number;
  event_year: number | null;
}

export interface Route {
  id: string;
  session_id: string;
  parent_route_id: string | null;
  branch_node_id: number | null;
  change_variables: string | null;
  status: string;
  created_at: string;
}

export interface RouteState {
  age: number | null;
  city: string | null;
  education: string | null;
  career: string | null;
  skills: string[];
  economy: string | null;
  relationships: string | null;
  responsibilities: string | null;
  autonomy: number;
  competence: number;
  relatedness: number;
  current_goal: string | null;
}

export interface StoryScene {
  id: number;
  route_id: string;
  scene_order: number;
  scene_type: string;
  scene_text: string | null;
  available_choices: string | null;
  chosen_result: string | null;
  state_changes: string | null;
  status: string;
}

export interface MemoryCard {
  id: number;
  session_id: string;
  card_type: string;
  title: string;
  content: string | null;
  status: string;
  related_event_id: number | null;
  transferable: number;
}

export interface TraitSignal {
  id: number;
  session_id: string;
  signal_type: string;
  intensity: number;
  source_event: string | null;
  confidence: number;
  life_stage: string | null;
}

export interface Inference {
  id: number;
  session_id: string;
  content: string;
  supporting_evidence: string | null;
  opposing_evidence: string | null;
  confidence: number;
  user_confirmed: number;
}

// AI 模块输出类型
export interface ExtractedInfo {
  evidence: Array<{
    content: string;
    category: string;
    source_type: SourceType;
    time_range?: string;
    confidence?: number;
  }>;
  persons: Array<{
    name: string;
    relation_type?: string;
    support_type?: string;
  }>;
  events: Array<{
    title: string;
    event_year?: number;
    direct_result?: string;
    info_type?: SourceType;
  }>;
  trait_signals?: Array<{
    signal_type: string;
    intensity: number;
    source_event?: string;
  }>;
}

export interface NarrativeAction {
  scene_text: string;
  next_action: 'narrate' | 'ask' | 'offer_choices' | 'transition' | 'unlock' | 'summarize';
  choices?: Array<{ id: string; label: string }>;
  input_hint?: string;
  feedback_type?: 'new_station' | 'route_change' | 'memory_card' | 'person_appears' | 'scene_response' | 'new_choice';
  unlock?: { type: string; data?: any };
}

export interface TransferCandidate {
  node_id: number;
  event_title: string;
  event_year: number | null;
  score: number;
  original_choice: string;
  could_change: string[];
  could_lose: string[];
  confidence: number;
}
