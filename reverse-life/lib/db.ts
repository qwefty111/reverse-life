import initSqlJs, { type Database, type SqlJsStatic } from 'sql.js';
import fs from 'fs';
import path from 'path';
import { z } from 'zod';
import type { Fragment, Settings } from './types';

// 单例：sql.js 的 wasm 初始化只做一次
let SQLPromise: Promise<SqlJsStatic> | null = null;
function getSQL(): Promise<SqlJsStatic> {
  if (!SQLPromise) {
    SQLPromise = initSqlJs();
  }
  return SQLPromise;
}

export const settingsSchema = z.object({
  base_url: z.string().url(),
  api_key: z.string().min(1),
  model: z.string().min(1),
});

export const fragmentSchema = z.object({
  raw_answer: z.string().min(1),
  anchor_year: z.number().int().nullable(),
  event_type: z.enum([
    'career', 'relationship', 'health', 'education', 'migration', 'family', 'self',
  ]),
  dimensions: z.array(
    z.enum(['health', 'wealth', 'relationship', 'career', 'self'])
  ),
  polarity: z.enum(['positive', 'negative', 'neutral']),
  salience: z.number().min(0).max(1),
});

export interface DbOptions {
  memory?: boolean;
  filePath?: string;
}

export interface Db {
  _raw: Database;
  _persist(): void;
  migrate(): void;
  getSettings(): Settings | null;
  setSettings(s: Settings): void;
  insertFragment(f: Omit<Fragment, 'id' | 'created_at'>): number;
  listFragments(): Fragment[];
  getFragment(id: number): Fragment | null;
  clear(): void;
  close(): void;
}

export async function createDb(opts: DbOptions = {}): Promise<Db> {
  const SQL = await getSQL();
  let db: Database;
  let filePath: string | undefined;

  if (opts.memory) {
    db = new SQL.Database();
  } else {
    filePath = opts.filePath;
    if (filePath && fs.existsSync(filePath)) {
      const buf = fs.readFileSync(filePath);
      db = new SQL.Database(buf);
    } else {
      db = new SQL.Database();
    }
  }

  const persist = () => {
    if (!filePath) return;
    try {
      const dir = path.dirname(filePath);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      const data = db.export();
      fs.writeFileSync(filePath, Buffer.from(data));
    } catch (e) {
      // 持久化失败不应阻断主流程（dev 模式可接受）
      console.error('[db] persist failed:', e);
    }
  };

  const instance: Db = {
    _raw: db,
    _persist: persist,
    migrate() {
      db.run(`
        CREATE TABLE IF NOT EXISTS settings (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          base_url TEXT NOT NULL,
          api_key TEXT NOT NULL,
          model TEXT NOT NULL,
          updated_at TEXT DEFAULT (datetime('now'))
        );
        CREATE TABLE IF NOT EXISTS fragments (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          raw_answer TEXT NOT NULL,
          anchor_year INTEGER,
          event_type TEXT NOT NULL,
          dimensions TEXT NOT NULL,
          polarity TEXT NOT NULL,
          salience REAL NOT NULL,
          created_at TEXT DEFAULT (datetime('now'))
        );

        -- ===== 《回程》列车游戏表 =====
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
      `);
      persist();
      return instance;
    },
    getSettings() {
      const stmt = db.prepare('SELECT base_url, api_key, model FROM settings WHERE id = 1');
      if (stmt.step()) {
        const row = stmt.getAsObject() as any;
        stmt.free();
        return { base_url: row.base_url, api_key: row.api_key, model: row.model };
      }
      stmt.free();
      return null;
    },
    setSettings(s: Settings) {
      db.run(
        `INSERT INTO settings (id, base_url, api_key, model) VALUES (1, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           base_url=excluded.base_url,
           api_key=excluded.api_key,
           model=excluded.model,
           updated_at=datetime('now')`,
        [s.base_url, s.api_key, s.model]
      );
      persist();
    },
    insertFragment(f: Omit<Fragment, 'id' | 'created_at'>): number {
      db.run(
        `INSERT INTO fragments (raw_answer, anchor_year, event_type, dimensions, polarity, salience)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [f.raw_answer, f.anchor_year, f.event_type, JSON.stringify(f.dimensions), f.polarity, f.salience]
      );
      const res = db.exec('SELECT last_insert_rowid() as id');
      const id = res[0]?.values[0]?.[0] as number;
      persist();
      return id;
    },
    listFragments(): Fragment[] {
      const res = db.exec('SELECT id, raw_answer, anchor_year, event_type, dimensions, polarity, salience, created_at FROM fragments ORDER BY COALESCE(anchor_year, 9999) ASC, id ASC');
      if (res.length === 0) return [];
      const cols = res[0].columns;
      return res[0].values.map(row => {
        const obj: any = {};
        cols.forEach((c, i) => (obj[c] = row[i]));
        obj.dimensions = JSON.parse(obj.dimensions);
        return obj as Fragment;
      });
    },
    getFragment(id: number): Fragment | null {
      const stmt = db.prepare('SELECT id, raw_answer, anchor_year, event_type, dimensions, polarity, salience, created_at FROM fragments WHERE id = ?');
      stmt.bind([id]);
      if (stmt.step()) {
        const obj: any = stmt.getAsObject();
        stmt.free();
        obj.dimensions = JSON.parse(obj.dimensions);
        return obj as Fragment;
      }
      stmt.free();
      return null;
    },
    clear() {
      db.run('DELETE FROM fragments');
      persist();
    },
    close() {
      db.close();
    },
  };

  // 创建即迁移，调用方无需手动 migrate
  instance.migrate();

  return instance;
}

// 单例 db（用于 Next.js API routes，避免每次请求都重新加载文件）
let singletonDb: Promise<Db> | null = null;
export function getDb(filePath?: string): Promise<Db> {
  if (!singletonDb) {
    const fp = filePath || path.join(process.cwd(), 'data', 'app.db');
    singletonDb = createDb({ filePath: fp }).then(db => {
      db.migrate();
      return db;
    });
  }
  return singletonDb;
}
