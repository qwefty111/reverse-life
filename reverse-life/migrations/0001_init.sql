CREATE TABLE IF NOT EXISTS game_sessions (
  id TEXT PRIMARY KEY,
  nickname TEXT,
  age INTEGER,
  birth_year INTEGER,
  current_city TEXT,
  current_route_id TEXT,
  current_scene_id INTEGER,
  current_chapter TEXT,
  transfer_count INTEGER DEFAULT 0,
  game_state TEXT DEFAULT 'awakening',
  consecutive_questions INTEGER DEFAULT 0,
  interaction_count INTEGER DEFAULT 0,
  privacy_mode INTEGER DEFAULT 0,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id TEXT NOT NULL,
  role TEXT NOT NULL,
  content TEXT NOT NULL,
  scene_type TEXT,
  metadata TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS evidence_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id TEXT NOT NULL,
  content TEXT NOT NULL,
  source_type TEXT NOT NULL,
  category TEXT,
  time_range TEXT,
  confidence REAL DEFAULT 0.5,
  confirmation_status TEXT DEFAULT 'unconfirmed',
  sensitive_level INTEGER DEFAULT 0,
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS life_stages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id TEXT NOT NULL,
  title TEXT NOT NULL,
  start_age INTEGER,
  end_age INTEGER,
  location TEXT,
  role TEXT,
  core_goal TEXT,
  resources TEXT,
  constraints TEXT,
  emotion TEXT,
  confirmed INTEGER DEFAULT 0,
  ord INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS life_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id TEXT NOT NULL,
  title TEXT NOT NULL,
  event_year INTEGER,
  location TEXT,
  related_persons TEXT,
  direct_result TEXT,
  long_term_impact TEXT,
  info_type TEXT DEFAULT 'confirmed_fact',
  confidence REAL DEFAULT 0.5,
  is_transfer_candidate INTEGER DEFAULT 0,
  transfer_score REAL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS persons (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id TEXT NOT NULL,
  name TEXT NOT NULL,
  relation_type TEXT,
  met_stage TEXT,
  current_status TEXT,
  support_type TEXT,
  pressure_type TEXT,
  decision_influence REAL DEFAULT 0,
  route_dependent INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS relationships (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id TEXT NOT NULL,
  person_a_id INTEGER,
  person_b_id INTEGER,
  relation_type TEXT,
  route_id TEXT,
  confidence REAL DEFAULT 0.5,
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS trait_signals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id TEXT NOT NULL,
  signal_type TEXT NOT NULL,
  intensity REAL DEFAULT 0.5,
  source_event TEXT,
  confidence REAL DEFAULT 0.5,
  life_stage TEXT
);

CREATE TABLE IF NOT EXISTS memory_cards (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id TEXT NOT NULL,
  card_type TEXT NOT NULL,
  title TEXT NOT NULL,
  content TEXT,
  status TEXT DEFAULT 'active',
  related_event_id INTEGER,
  transferable INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS decision_nodes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id TEXT NOT NULL,
  original_choice TEXT NOT NULL,
  real_options TEXT,
  resources TEXT,
  constraints TEXT,
  affected_persons TEXT,
  value_conflict TEXT,
  current_regret TEXT,
  node_score REAL DEFAULT 0,
  is_transfer_station INTEGER DEFAULT 0,
  event_year INTEGER
);

CREATE TABLE IF NOT EXISTS routes (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL,
  parent_route_id TEXT,
  branch_node_id INTEGER,
  change_variables TEXT,
  status TEXT DEFAULT 'active',
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS route_states (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  route_id TEXT NOT NULL,
  age INTEGER,
  city TEXT,
  education TEXT,
  career TEXT,
  skills TEXT,
  economy TEXT,
  relationships TEXT,
  responsibilities TEXT,
  autonomy REAL DEFAULT 0.5,
  competence REAL DEFAULT 0.5,
  relatedness REAL DEFAULT 0.5,
  current_goal TEXT
);

CREATE TABLE IF NOT EXISTS story_scenes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  route_id TEXT NOT NULL,
  scene_order INTEGER NOT NULL,
  scene_type TEXT NOT NULL,
  scene_text TEXT,
  available_choices TEXT,
  chosen_result TEXT,
  state_changes TEXT,
  status TEXT DEFAULT 'pending'
);

CREATE TABLE IF NOT EXISTS inferences (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id TEXT NOT NULL,
  content TEXT NOT NULL,
  supporting_evidence TEXT,
  opposing_evidence TEXT,
  confidence REAL DEFAULT 0.5,
  user_confirmed INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS flow_versions (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  locale TEXT DEFAULT 'zh-CN',
  status TEXT DEFAULT 'draft',
  editorial_goal TEXT,
  review_gates TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS content_nodes (
  id TEXT PRIMARY KEY,
  flow_version_id TEXT NOT NULL,
  act TEXT NOT NULL,
  ord INTEGER NOT NULL,
  title TEXT NOT NULL,
  purpose TEXT NOT NULL,
  collects TEXT,
  player_emotion TEXT,
  visible_feedback TEXT,
  next_suspense TEXT,
  skip_strategy TEXT,
  fallback_strategy TEXT,
  action_json TEXT NOT NULL,
  critical INTEGER DEFAULT 0,
  review_status TEXT DEFAULT 'editorial_review',
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS copy_variants (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  content_node_id TEXT NOT NULL,
  variant_key TEXT NOT NULL,
  copy_text TEXT NOT NULL,
  tone_tags TEXT,
  status TEXT DEFAULT 'draft',
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS prompt_versions (
  id TEXT PRIMARY KEY,
  module_name TEXT NOT NULL,
  provider_family TEXT DEFAULT 'openai_compatible',
  prompt_text TEXT NOT NULL,
  output_schema TEXT,
  status TEXT DEFAULT 'draft',
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS content_reviews (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  content_node_id TEXT,
  reviewer TEXT,
  result TEXT NOT NULL,
  notes TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS safety_rules (
  id TEXT PRIMARY KEY,
  rule_type TEXT NOT NULL,
  pattern TEXT NOT NULL,
  severity TEXT DEFAULT 'warning',
  response_template TEXT,
  enabled INTEGER DEFAULT 1,
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS consent_records (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_key TEXT NOT NULL,
  consent_type TEXT NOT NULL,
  version TEXT NOT NULL,
  granted INTEGER DEFAULT 0,
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS support_reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id TEXT,
  user_key TEXT,
  report_type TEXT NOT NULL,
  content TEXT NOT NULL,
  status TEXT DEFAULT 'open',
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS entitlements (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_key TEXT NOT NULL,
  entitlement_type TEXT NOT NULL,
  balance INTEGER DEFAULT 0,
  expires_at TEXT,
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  user_key TEXT NOT NULL,
  product_code TEXT NOT NULL,
  amount_cents INTEGER NOT NULL,
  currency TEXT DEFAULT 'CNY',
  status TEXT DEFAULT 'created',
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS payment_events (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL,
  provider TEXT NOT NULL,
  event_type TEXT NOT NULL,
  payload TEXT NOT NULL,
  processed INTEGER DEFAULT 0,
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  target_type TEXT,
  target_id TEXT,
  metadata TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS llm_traces (
  id TEXT PRIMARY KEY,
  session_id TEXT,
  flow_version_id TEXT,
  content_node_id TEXT,
  prompt_version_id TEXT,
  model TEXT,
  status TEXT,
  latency_ms INTEGER,
  token_count INTEGER,
  cost_cents INTEGER,
  safety_hit TEXT,
  error_message TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);
