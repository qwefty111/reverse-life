import { getDb } from '../db';
import type {
  GameSession, ChatMessage, EvidenceItem, LifeStage, LifeEvent, Person,
  DecisionNode, Route, StoryScene, MemoryCard, TraitSignal, Inference, SourceType,
} from './types';

// 生成会话/路线 ID
export function genId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

// JSON 字段安全解析
function parseJson<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try { return JSON.parse(raw) as T; } catch { return fallback; }
}
function str(v: any): string { return v == null ? '' : String(v); }

// ── GameSession ──
export async function createSession(nickname?: string): Promise<GameSession> {
  const db = await getDb();
  const id = genId('sess');
  db._raw.run(
    `INSERT INTO game_sessions (id, nickname, game_state) VALUES (?, ?, 'awakening')`,
    [id, nickname ?? null]
  );
  db._persist();
  return (await getSession(id))!;
}

export async function getSession(id: string): Promise<GameSession | null> {
  const db = await getDb();
  const stmt = db._raw.prepare('SELECT * FROM game_sessions WHERE id = ?');
  stmt.bind([id]);
  if (stmt.step()) {
    const row = stmt.getAsObject() as any;
    stmt.free();
    return {
      ...row,
      transfer_count: Number(row.transfer_count),
      consecutive_questions: Number(row.consecutive_questions),
      interaction_count: Number(row.interaction_count),
      privacy_mode: Number(row.privacy_mode),
    } as GameSession;
  }
  stmt.free();
  return null;
}

export async function updateSession(id: string, patch: Partial<GameSession>): Promise<void> {
  const db = await getDb();
  const allowed = ['nickname', 'age', 'birth_year', 'current_city', 'current_route_id',
    'current_scene_id', 'current_chapter', 'transfer_count', 'game_state',
    'consecutive_questions', 'interaction_count', 'privacy_mode'];
  const sets: string[] = [];
  const vals: any[] = [];
  for (const k of allowed) {
    if (k in patch) {
      sets.push(`${k} = ?`);
      vals.push((patch as any)[k]);
    }
  }
  if (sets.length === 0) return;
  sets.push(`updated_at = datetime('now')`);
  vals.push(id);
  db._raw.run(`UPDATE game_sessions SET ${sets.join(', ')} WHERE id = ?`, vals);
  db._persist();
}

export async function deleteSession(id: string): Promise<void> {
  const db = await getDb();
  // 顺序重要：先删依赖 routes 的子表，再删 routes，最后删主表
  // 1. 先删 route_states / story_scenes（依赖 routes）
  db._raw.run(`DELETE FROM route_states WHERE route_id IN (SELECT id FROM routes WHERE session_id = ?)`, [id]);
  db._raw.run(`DELETE FROM story_scenes WHERE route_id IN (SELECT id FROM routes WHERE session_id = ?)`, [id]);
  // 2. 再删其余 session_id 表（含 routes）
  for (const t of ['messages', 'evidence_items', 'life_stages', 'life_events', 'persons', 'relationships',
    'trait_signals', 'memory_cards', 'decision_nodes', 'routes', 'inferences']) {
    db._raw.run(`DELETE FROM ${t} WHERE session_id = ?`, [id]);
  }
  // 3. 最后删主表
  db._raw.run(`DELETE FROM game_sessions WHERE id = ?`, [id]);
  db._persist();
}

// ── Messages ──
export async function addMessage(sessionId: string, role: string, content: string,
  sceneType?: string, metadata?: any): Promise<number> {
  const db = await getDb();
  db._raw.run(
    `INSERT INTO messages (session_id, role, content, scene_type, metadata) VALUES (?, ?, ?, ?, ?)`,
    [sessionId, role, content, sceneType ?? null, metadata ? JSON.stringify(metadata) : null]
  );
  const r = db._raw.exec('SELECT last_insert_rowid()');
  db._persist();
  return (r[0]?.values[0]?.[0] as number) ?? 0;
}

export async function listMessages(sessionId: string, limit = 30): Promise<ChatMessage[]> {
  const db = await getDb();
  const res = db._raw.exec(
    `SELECT * FROM (SELECT * FROM messages WHERE session_id = ? ORDER BY id DESC LIMIT ?) ORDER BY id ASC`,
    [sessionId, limit]
  );
  if (res.length === 0) return [];
  const cols = res[0].columns;
  return res[0].values.map(row => {
    const o: any = {};
    cols.forEach((c, i) => (o[c] = row[i]));
    return o as ChatMessage;
  });
}

// ── Evidence ──
export async function addEvidence(sessionId: string, content: string, sourceType: SourceType,
  category?: string, timeRange?: string | null, confidence = 0.5): Promise<number> {
  const db = await getDb();
  db._raw.run(
    `INSERT INTO evidence_items (session_id, content, source_type, category, time_range, confidence)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [sessionId, content, sourceType, category ?? null, timeRange ?? null, confidence]
  );
  const r = db._raw.exec('SELECT last_insert_rowid()');
  db._persist();
  return (r[0]?.values[0]?.[0] as number) ?? 0;
}

export async function updateEvidence(id: number, patch: Partial<EvidenceItem>): Promise<void> {
  const db = await getDb();
  const allowed = ['content', 'source_type', 'category', 'time_range', 'confidence', 'confirmation_status', 'sensitive_level'];
  const sets: string[] = [];
  const vals: any[] = [];
  for (const k of allowed) {
    if (k in patch) {
      sets.push(`${k} = ?`);
      vals.push((patch as any)[k]);
    }
  }
  if (sets.length === 0) return;
  vals.push(id);
  db._raw.run(`UPDATE evidence_items SET ${sets.join(', ')} WHERE id = ?`, vals);
  db._persist();
}

export async function listEvidence(sessionId: string): Promise<EvidenceItem[]> {
  const db = await getDb();
  const res = db._raw.exec('SELECT * FROM evidence_items WHERE session_id = ? ORDER BY id ASC', [sessionId]);
  if (res.length === 0) return [];
  const cols = res[0].columns;
  return res[0].values.map(row => {
    const o: any = {}; cols.forEach((c, i) => (o[c] = row[i]));
    o.confidence = Number(o.confidence);
    o.sensitive_level = Number(o.sensitive_level);
    return o as EvidenceItem;
  });
}

// ── Life Stages ──
export async function upsertLifeStage(sessionId: string, stage: Partial<LifeStage>): Promise<number> {
  const db = await getDb();
  if (stage.id) {
    const allowed = ['title', 'start_age', 'end_age', 'location', 'role', 'core_goal',
      'resources', 'constraints', 'emotion', 'confirmed', 'ord'];
    const sets: string[] = [];
    const vals: any[] = [];
    for (const k of allowed) {
      if (k in stage) {
        sets.push(`${k}=?`);
        vals.push((stage as any)[k] ?? null);
      }
    }
    if (sets.length > 0) {
      vals.push(stage.id);
      db._raw.run(`UPDATE life_stages SET ${sets.join(', ')} WHERE id=?`, vals);
    }
    db._persist();
    return stage.id;
  }
  db._raw.run(
    `INSERT INTO life_stages (session_id, title, start_age, end_age, location, role, core_goal,
      resources, constraints, emotion, confirmed, ord)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [sessionId, str(stage.title), stage.start_age ?? null, stage.end_age ?? null, str(stage.location),
     str(stage.role), str(stage.core_goal), str(stage.resources), str(stage.constraints),
     str(stage.emotion), stage.confirmed ?? 0, stage.ord ?? 0]
  );
  const r = db._raw.exec('SELECT last_insert_rowid()');
  db._persist();
  return (r[0]?.values[0]?.[0] as number) ?? 0;
}

export async function listLifeStages(sessionId: string): Promise<LifeStage[]> {
  const db = await getDb();
  const res = db._raw.exec('SELECT * FROM life_stages WHERE session_id = ? ORDER BY ord ASC, id ASC', [sessionId]);
  if (res.length === 0) return [];
  const cols = res[0].columns;
  return res[0].values.map(row => {
    const o: any = {}; cols.forEach((c, i) => (o[c] = row[i]));
    o.confirmed = Number(o.confirmed);
    o.ord = Number(o.ord);
    return o as LifeStage;
  });
}

// ── Life Events ──
export async function addLifeEvent(sessionId: string, ev: Partial<LifeEvent>): Promise<number> {
  const db = await getDb();
  db._raw.run(
    `INSERT INTO life_events (session_id, title, event_year, location, related_persons,
      direct_result, long_term_impact, info_type, confidence, is_transfer_candidate, transfer_score)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [sessionId, str(ev.title), ev.event_year ?? null, str(ev.location), str(ev.related_persons),
     str(ev.direct_result), str(ev.long_term_impact), ev.info_type ?? 'confirmed_fact',
     ev.confidence ?? 0.5, ev.is_transfer_candidate ?? 0, ev.transfer_score ?? 0]
  );
  const r = db._raw.exec('SELECT last_insert_rowid()');
  db._persist();
  return (r[0]?.values[0]?.[0] as number) ?? 0;
}

export async function listLifeEvents(sessionId: string): Promise<LifeEvent[]> {
  const db = await getDb();
  const res = db._raw.exec('SELECT * FROM life_events WHERE session_id = ? ORDER BY COALESCE(event_year, 9999) ASC', [sessionId]);
  if (res.length === 0) return [];
  const cols = res[0].columns;
  return res[0].values.map(row => {
    const o: any = {}; cols.forEach((c, i) => (o[c] = row[i]));
    o.confidence = Number(o.confidence);
    o.is_transfer_candidate = Number(o.is_transfer_candidate);
    o.transfer_score = Number(o.transfer_score);
    return o as LifeEvent;
  });
}

// ── Persons ──
export async function upsertPerson(sessionId: string, name: string, p: Partial<Person> = {}): Promise<number> {
  const db = await getDb();
  // 去重：同名则更新
  const existing = db._raw.exec('SELECT id FROM persons WHERE session_id = ? AND name = ?', [sessionId, name]);
  if (existing.length > 0 && existing[0].values.length > 0) {
    const id = existing[0].values[0][0] as number;
    db._raw.run(
      `UPDATE persons SET relation_type=?, current_status=?, support_type=?, pressure_type=?,
       decision_influence=?, route_dependent=? WHERE id=?`,
      [str(p.relation_type), str(p.current_status), str(p.support_type), str(p.pressure_type),
       p.decision_influence ?? 0, p.route_dependent ?? 0, id]
    );
    db._persist();
    return id;
  }
  db._raw.run(
    `INSERT INTO persons (session_id, name, relation_type, met_stage, current_status, support_type,
      pressure_type, decision_influence, route_dependent)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [sessionId, name, str(p.relation_type), str(p.met_stage), str(p.current_status),
     str(p.support_type), str(p.pressure_type), p.decision_influence ?? 0, p.route_dependent ?? 0]
  );
  const r = db._raw.exec('SELECT last_insert_rowid()');
  db._persist();
  return (r[0]?.values[0]?.[0] as number) ?? 0;
}

export async function listPersons(sessionId: string): Promise<Person[]> {
  const db = await getDb();
  const res = db._raw.exec('SELECT * FROM persons WHERE session_id = ? ORDER BY id ASC', [sessionId]);
  if (res.length === 0) return [];
  const cols = res[0].columns;
  return res[0].values.map(row => {
    const o: any = {}; cols.forEach((c, i) => (o[c] = row[i]));
    o.decision_influence = Number(o.decision_influence);
    o.route_dependent = Number(o.route_dependent);
    return o as Person;
  });
}

// ── Memory Cards ──
export async function addMemoryCard(sessionId: string, cardType: string, title: string,
  content?: string, transferable = 0): Promise<number> {
  const db = await getDb();
  db._raw.run(
    `INSERT INTO memory_cards (session_id, card_type, title, content, transferable) VALUES (?, ?, ?, ?, ?)`,
    [sessionId, cardType, title, content ?? null, transferable]
  );
  const r = db._raw.exec('SELECT last_insert_rowid()');
  db._persist();
  return (r[0]?.values[0]?.[0] as number) ?? 0;
}

export async function listMemoryCards(sessionId: string): Promise<MemoryCard[]> {
  const db = await getDb();
  const res = db._raw.exec("SELECT * FROM memory_cards WHERE session_id = ? AND status = 'active' ORDER BY id DESC", [sessionId]);
  if (res.length === 0) return [];
  const cols = res[0].columns;
  return res[0].values.map(row => {
    const o: any = {}; cols.forEach((c, i) => (o[c] = row[i]));
    o.transferable = Number(o.transferable);
    return o as MemoryCard;
  });
}

// ── Routes & Scenes ──
export async function createRoute(sessionId: string, parentId: string | null,
  branchNodeId: number | null, changeVars: any): Promise<Route> {
  const db = await getDb();
  const id = genId('route');
  db._raw.run(
    `INSERT INTO routes (id, session_id, parent_route_id, branch_node_id, change_variables) VALUES (?, ?, ?, ?, ?)`,
    [id, sessionId, parentId, branchNodeId, JSON.stringify(changeVars)]
  );
  db._persist();
  return { id, session_id: sessionId, parent_route_id: parentId, branch_node_id: branchNodeId,
    change_variables: JSON.stringify(changeVars), status: 'active', created_at: new Date().toISOString() };
}

export async function getRoute(routeId: string): Promise<Route | null> {
  const db = await getDb();
  const stmt = db._raw.prepare('SELECT * FROM routes WHERE id = ?');
  stmt.bind([routeId]);
  if (stmt.step()) {
    const r = stmt.getAsObject() as any;
    stmt.free();
    return r as Route;
  }
  stmt.free();
  return null;
}

export async function listRoutes(sessionId: string): Promise<Route[]> {
  const db = await getDb();
  const res = db._raw.exec('SELECT * FROM routes WHERE session_id = ? ORDER BY created_at ASC', [sessionId]);
  if (res.length === 0) return [];
  const cols = res[0].columns;
  return res[0].values.map(row => {
    const o: any = {}; cols.forEach((c, i) => (o[c] = row[i]));
    return o as Route;
  });
}

export async function addScene(routeId: string, order: number, sceneType: string,
  sceneText?: string, choices?: any[], stateChanges?: any): Promise<number> {
  const db = await getDb();
  db._raw.run(
    `INSERT INTO story_scenes (route_id, scene_order, scene_type, scene_text, available_choices, state_changes)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [routeId, order, sceneType, sceneText ?? null, choices ? JSON.stringify(choices) : null,
      stateChanges ? JSON.stringify(stateChanges) : null]
  );
  const r = db._raw.exec('SELECT last_insert_rowid()');
  db._persist();
  return (r[0]?.values[0]?.[0] as number) ?? 0;
}

export async function updateSceneChoice(sceneId: number, chosenResult: string): Promise<void> {
  const db = await getDb();
  db._raw.run(`UPDATE story_scenes SET chosen_result = ?, status = 'completed' WHERE id = ?`, [chosenResult, sceneId]);
  db._persist();
}

export async function listScenes(routeId: string): Promise<StoryScene[]> {
  const db = await getDb();
  const res = db._raw.exec('SELECT * FROM story_scenes WHERE route_id = ? ORDER BY scene_order ASC', [routeId]);
  if (res.length === 0) return [];
  const cols = res[0].columns;
  return res[0].values.map(row => {
    const o: any = {}; cols.forEach((c, i) => (o[c] = row[i]));
    o.scene_order = Number(o.scene_order);
    return o as StoryScene;
  });
}

// ── Inferences ──
export async function addInference(sessionId: string, content: string, support?: string,
  confidence = 0.5): Promise<number> {
  const db = await getDb();
  db._raw.run(
    `INSERT INTO inferences (session_id, content, supporting_evidence, confidence) VALUES (?, ?, ?, ?)`,
    [sessionId, content, support ?? null, confidence]
  );
  const r = db._raw.exec('SELECT last_insert_rowid()');
  db._persist();
  return (r[0]?.values[0]?.[0] as number) ?? 0;
}

export async function listInferences(sessionId: string): Promise<Inference[]> {
  const db = await getDb();
  const res = db._raw.exec('SELECT * FROM inferences WHERE session_id = ? ORDER BY confidence DESC', [sessionId]);
  if (res.length === 0) return [];
  const cols = res[0].columns;
  return res[0].values.map(row => {
    const o: any = {}; cols.forEach((c, i) => (o[c] = row[i]));
    o.confidence = Number(o.confidence);
    o.user_confirmed = Number(o.user_confirmed);
    return o as Inference;
  });
}

export async function updateInference(id: number, patch: Partial<Inference>): Promise<void> {
  const db = await getDb();
  const allowed = ['content', 'supporting_evidence', 'opposing_evidence', 'confidence', 'user_confirmed'];
  const sets: string[] = [];
  const vals: any[] = [];
  for (const k of allowed) {
    if (k in patch) {
      sets.push(`${k} = ?`);
      vals.push((patch as any)[k]);
    }
  }
  if (sets.length === 0) return;
  vals.push(id);
  db._raw.run(`UPDATE inferences SET ${sets.join(', ')} WHERE id = ?`, vals);
  db._persist();
}

// ── Trait Signals ──
export async function addTraitSignal(sessionId: string, signalType: string, intensity: number,
  source?: string): Promise<void> {
  const db = await getDb();
  db._raw.run(
    `INSERT INTO trait_signals (session_id, signal_type, intensity, source_event) VALUES (?, ?, ?, ?)`,
    [sessionId, signalType, intensity, source ?? null]
  );
  db._persist();
}

export async function listTraitSignals(sessionId: string): Promise<TraitSignal[]> {
  const db = await getDb();
  const res = db._raw.exec('SELECT * FROM trait_signals WHERE session_id = ? ORDER BY id ASC', [sessionId]);
  if (res.length === 0) return [];
  const cols = res[0].columns;
  return res[0].values.map(row => {
    const o: any = {}; cols.forEach((c, i) => (o[c] = row[i]));
    o.intensity = Number(o.intensity);
    o.confidence = Number(o.confidence);
    return o as TraitSignal;
  });
}

// ── Decision Nodes & Transfer Candidates ──
export async function upsertDecisionNode(sessionId: string, n: Partial<DecisionNode>): Promise<number> {
  const db = await getDb();
  if (n.id) {
    db._raw.run(
      `UPDATE decision_nodes SET original_choice=?, real_options=?, resources=?, constraints=?,
       affected_persons=?, value_conflict=?, current_regret=?, node_score=?, is_transfer_station=?
       WHERE id=?`,
      [str(n.original_choice), str(n.real_options), str(n.resources), str(n.constraints),
       str(n.affected_persons), str(n.value_conflict), str(n.current_regret), n.node_score ?? 0,
       n.is_transfer_station ?? 0, n.id]
    );
    db._persist();
    return n.id;
  }
  db._raw.run(
    `INSERT INTO decision_nodes (session_id, original_choice, real_options, resources, constraints,
      affected_persons, value_conflict, current_regret, node_score, is_transfer_station, event_year)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [sessionId, str(n.original_choice), str(n.real_options), str(n.resources), str(n.constraints),
     str(n.affected_persons), str(n.value_conflict), str(n.current_regret), n.node_score ?? 0,
     n.is_transfer_station ?? 0, n.event_year ?? null]
  );
  const r = db._raw.exec('SELECT last_insert_rowid()');
  db._persist();
  return (r[0]?.values[0]?.[0] as number) ?? 0;
}

export async function listTransferCandidates(sessionId: string, limit = 3): Promise<DecisionNode[]> {
  const db = await getDb();
  const res = db._raw.exec(
    `SELECT * FROM decision_nodes WHERE session_id = ? AND is_transfer_station = 1
     ORDER BY node_score DESC LIMIT ?`,
    [sessionId, limit]
  );
  if (res.length === 0) return [];
  const cols = res[0].columns;
  return res[0].values.map(row => {
    const o: any = {}; cols.forEach((c, i) => (o[c] = row[i]));
    o.node_score = Number(o.node_score);
    o.is_transfer_station = Number(o.is_transfer_station);
    return o as DecisionNode;
  });
}

export { parseJson };
