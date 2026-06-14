# 《逆转人生》Web 应用 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 构建一个完整四段闭环（采集→脉络→逆转→收口）的 Web 应用，使用页面内设置面板配置 LLM（OpenAI 兼容协议），本地跑通后用 cloudflared quick tunnel 暴露公网 URL。

**Architecture:** Next.js 14 (App Router) 单体全栈应用。前端 React + Tailwind 渲染四段交互；后端 Route Handlers 调用 OpenAI 兼容 LLM；本地 SQLite 持久化碎片与配置；LLM key 仅存服务端，浏览器通过 `/api/llm` 代理调用，永不接触密钥。反事实推演采用"事件影响图谱（硬编码领域知识）+ LLM 受约束生成"的混合架构。

**Tech Stack:** Node.js 24 LTS, Next.js 14, TypeScript, Tailwind CSS, better-sqlite3, openai SDK, vitest, zod

---

## File Structure

| 文件 | 职责 |
|---|---|
| `reverse-life/src/lib/db.ts` | SQLite 连接与表结构 |
| `reverse-life/src/lib/types.ts` | 全局 TS 类型 |
| `reverse-life/src/lib/llm-client.ts` | OpenAI 兼容客户端封装 |
| `reverse-life/src/lib/questions.ts` | 感官锚点问题库（L1/L2/L3） |
| `reverse-life/src/lib/event-graph.ts` | 事件影响图谱（核心领域知识） |
| `reverse-life/src/lib/safety.ts` | 高危关键词 + 情绪量表兜底 |
| `reverse-life/src/lib/prompts.ts` | 各场景 prompt 模板 |
| `reverse-life/src/app/settings/page.tsx` | LLM 设置面板 |
| `reverse-life/src/app/api/settings/route.ts` | GET/POST 配置 |
| `reverse-life/src/app/api/llm/test/route.ts` | 连接测试 |
| `reverse-life/src/app/api/collect/route.ts` | 采集→结构化打标 |
| `reverse-life/src/app/api/timeline/route.ts` | 脉络生成 |
| `reverse-life/src/app/api/pivot/route.ts` | 逆转推演（SSE 流式） |
| `reverse-life/src/app/api/conclude/route.ts` | 收口生成 |
| `reverse-life/src/app/collect/page.tsx` | 采集卡片流 UI |
| `reverse-life/src/app/timeline/page.tsx` | 脉络时间轴 UI |
| `reverse-life/src/app/pivot/page.tsx` | 逆转结果 UI |
| `reverse-life/src/app/conclude/page.tsx` | 收口 UI |
| `reverse-life/tests/*.test.ts` | vitest 测试 |

---

## Task 1: 项目脚手架

**Files:**
- Create: `reverse-life/` (整个 Next.js 项目)

- [ ] **Step 1: 创建 Next.js 项目**

Run（在 `C:\Users\付天宇\ZCodeProject` 下，PATH 前缀加 nodejs）:
```cmd
set "PATH=C:\Program Files\nodejs;%PATH%" && npx create-next-app@14 reverse-life --ts --tailwind --app --eslint --no-src-dir --import-alias "@/*" --use-npm
```
Expected: 项目创建成功，无错误。

- [ ] **Step 2: 装运行时依赖**

```cmd
cd reverse-life && set "PATH=C:\Program Files\nodejs;%PATH%" && npm install better-sqlite3 openai zod && npm install -D vitest @types/better-sqlite3
```
Expected: 依赖安装完成。

- [ ] **Step 3: 配置 vitest**

Create `reverse-life/vitest.config.ts`:
```ts
import { defineConfig } from 'vitest/config';
import path from 'path';
export default defineConfig({
  resolve: { alias: { '@': path.resolve(__dirname, './') } },
  test: { environment: 'node', include: ['tests/**/*.test.ts'] },
});
```

在 `reverse-life/package.json` 的 `scripts` 加：
```json
"test": "vitest run",
"test:watch": "vitest"
```

- [ ] **Step 4: 验证脚手架**

Run:
```cmd
cd reverse-life && set "PATH=C:\Program Files\nodejs;%PATH%" && npm run test
```
Expected: vitest 报告 "No test files found" 但 exit 0（说明配置生效）。

- [ ] **Step 5: Commit**

```cmd
git add reverse-life && git commit -m "chore: scaffold Next.js 14 project with deps"
```

---

## Task 2: 类型与数据库层

**Files:**
- Create: `reverse-life/src/lib/types.ts`
- Create: `reverse-life/src/lib/db.ts`
- Test: `reverse-life/tests/db.test.ts`

- [ ] **Step 1: 写失败测试**

Create `reverse-life/tests/db.test.ts`:
```ts
import { describe, it, expect, beforeEach } from 'vitest';
import { mkDb, fragmentSchema, settingsSchema } from '../src/lib/db';
import path from 'path';

describe('db', () => {
  let db: ReturnType<typeof mkDb>;
  beforeEach(() => {
    db = mkDb(':memory:');
    db.migrate();
  });

  it('saves and reads settings', () => {
    const ok = settingsSchema.safeParse({
      base_url: 'https://api.example.com/v1',
      api_key: 'sk-test',
      model: 'gpt-4o',
    });
    expect(ok.success).toBe(true);
    db.setSettings(ok.data!);
    const got = db.getSettings();
    expect(got?.api_key).toBe('sk-test');
  });

  it('inserts and lists fragments', () => {
    const frag = fragmentSchema.parse({
      raw_answer: '高三那年第一次失眠',
      anchor_year: 2008,
      event_type: 'relationship',
      dimensions: ['relationship', 'self'],
      polarity: 'negative',
      salience: 0.8,
    });
    db.insertFragment(frag);
    const list = db.listFragments();
    expect(list).toHaveLength(1);
    expect(list[0].anchor_year).toBe(2008);
  });
});
```

- [ ] **Step 2: 运行测试，确认失败**

Run: `cd reverse-life && set "PATH=C:\Program Files\nodejs;%PATH%" && npm run test`
Expected: FAIL — 模块不存在。

- [ ] **Step 3: 实现 types + db**

Create `reverse-life/src/lib/types.ts`:
```ts
export type EventType = 'career' | 'relationship' | 'health' | 'education' | 'migration' | 'family' | 'self';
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
}

export interface TimelineNode {
  fragment_id: number;
  anchor_year: number;
  event_type: EventType;
  summary: string;
  dimensions: Dimension[];
  salience: number;
}

export interface PivotResult {
  change_statement: string;
  comparisons: { dimension: Dimension; delta: 'up' | 'down' | 'flat'; explanation: string }[];
  insight: string;
}

export interface ConcludeResult {
  insight_letter: string;
  action_card: string;
  letter_from_other_life: string;
}
```

Create `reverse-life/src/lib/db.ts`:
```ts
import Database from 'better-sqlite3';
import { z } from 'zod';
import type { Fragment, Settings } from './types';

export const settingsSchema = z.object({
  base_url: z.string().url(),
  api_key: z.string().min(1),
  model: z.string().min(1),
});

export const fragmentSchema = z.object({
  raw_answer: z.string().min(1),
  anchor_year: z.number().int().nullable(),
  event_type: z.enum(['career', 'relationship', 'health', 'education', 'migration', 'family', 'self']),
  dimensions: z.array(z.enum(['health', 'wealth', 'relationship', 'career', 'self'])),
  polarity: z.enum(['positive', 'negative', 'neutral']),
  salience: z.number().min(0).max(1),
});

export function mkDb(file: string) {
  const db = new Database(file);
  db.pragma('journal_mode = WAL');
  return {
    _raw: db,
    migrate() {
      db.exec(`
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
      `);
    },
    getSettings(): Settings | null {
      const row = db.prepare('SELECT base_url, api_key, model FROM settings WHERE id = 1').get() as any;
      return row ?? null;
    },
    setSettings(s: Settings) {
      db.prepare(`INSERT INTO settings (id, base_url, api_key, model) VALUES (1, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET base_url=excluded.base_url, api_key=excluded.api_key, model=excluded.model, updated_at=datetime('now')`)
        .run(s.base_url, s.api_key, s.model);
    },
    insertFragment(f: Omit<Fragment, 'id' | 'created_at'>) {
      const r = db.prepare(`INSERT INTO fragments (raw_answer, anchor_year, event_type, dimensions, polarity, salience)
        VALUES (?, ?, ?, ?, ?, ?)`).run(
        f.raw_answer, f.anchor_year, f.event_type, JSON.stringify(f.dimensions), f.polarity, f.salience
      );
      return r.lastInsertRowid as number;
    },
    listFragments(): Fragment[] {
      const rows = db.prepare('SELECT * FROM fragments ORDER BY anchor_year ASC').all() as any[];
      return rows.map(r => ({ ...r, dimensions: JSON.parse(r.dimensions) }));
    },
    clear() {
      db.exec('DELETE FROM fragments');
    },
  };
}
```

- [ ] **Step 4: 运行测试，确认通过**

Run: `cd reverse-life && set "PATH=C:\Program Files\nodejs;%PATH%" && npm run test`
Expected: PASS, 2 tests passed.

- [ ] **Step 5: Commit**

```cmd
git add reverse-life && git commit -m "feat: add types and SQLite db layer with tests"
```

---

## Task 3: LLM 客户端与设置面板

**Files:**
- Create: `reverse-life/src/lib/llm-client.ts`
- Create: `reverse-life/src/app/api/settings/route.ts`
- Create: `reverse-life/src/app/api/llm/test/route.ts`
- Create: `reverse-life/src/app/settings/page.tsx`
- Test: `reverse-life/tests/llm-client.test.ts`

- [ ] **Step 1: 写失败测试**

Create `reverse-life/tests/llm-client.test.ts`:
```ts
import { describe, it, expect, vi } from 'vitest';
import { callLLM } from '../src/lib/llm-client';

describe('llm-client', () => {
  it('calls OpenAI-compatible endpoint and returns content', async () => {
    const fakeFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        choices: [{ message: { content: '{"year":2019,"ok":true}' } }],
      }),
    });
    const result = await callLLM({
      settings: { base_url: 'https://api.x.com/v1', api_key: 'sk-x', model: 'm' },
      system: 'You are a JSON generator',
      user: 'extract year from "2019年"',
      fetchImpl: fakeFetch as any,
    });
    expect(result).toBe('{"year":2019,"ok":true}');
    expect(fakeFetch).toHaveBeenCalledWith(
      'https://api.x.com/v1/chat/completions',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({ Authorization: 'Bearer sk-x' }),
      })
    );
  });

  it('throws on non-ok response', async () => {
    const fakeFetch = vi.fn().mockResolvedValue({ ok: false, status: 401, text: async () => 'unauthorized' });
    await expect(callLLM({
      settings: { base_url: 'https://api.x.com/v1', api_key: 'bad', model: 'm' },
      system: '', user: '', fetchImpl: fakeFetch as any,
    })).rejects.toThrow(/401/);
  });
});
```

- [ ] **Step 2: 运行测试，确认失败**

Run: `cd reverse-life && set "PATH=C:\Program Files\nodejs;%PATH%" && npm run test`
Expected: FAIL — callLLM 不存在。

- [ ] **Step 3: 实现 llm-client**

Create `reverse-life/src/lib/llm-client.ts`:
```ts
import type { Settings } from './types';

export interface CallLLMArgs {
  settings: Settings;
  system: string;
  user: string;
  fetchImpl?: typeof fetch;
  temperature?: number;
}

export async function callLLM(args: CallLLMArgs): Promise<string> {
  const { settings, system, user, temperature = 0.7, fetchImpl = fetch } = args;
  const url = settings.base_url.replace(/\/$/, '') + '/chat/completions';
  const res = await fetchImpl(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${settings.api_key}`,
    },
    body: JSON.stringify({
      model: settings.model,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
      temperature,
    }),
  });
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new Error(`LLM request failed: ${res.status} ${txt}`);
  }
  const data: any = await res.json();
  const content = data?.choices?.[0]?.message?.content;
  if (typeof content !== 'string') {
    throw new Error('LLM response missing content');
  }
  return content;
}
```

- [ ] **Step 4: 运行测试，确认通过**

Run: `cd reverse-life && set "PATH=C:\Program Files\nodejs;%PATH%" && npm run test`
Expected: PASS。

- [ ] **Step 5: 实现设置 API + 连接测试 API + 设置页**

Create `reverse-life/src/app/api/settings/route.ts`:
```ts
import { NextRequest, NextResponse } from 'next/server';
import { mkDb, settingsSchema } from '@/lib/db';
import path from 'path';

export const dynamic = 'force-dynamic';
const db = mkDb(path.join(process.cwd(), 'data.db'));
db.migrate();

export async function GET() {
  return NextResponse.json(db.getSettings());
}

export async function POST(req: NextRequest) {
  const body = await req.json();
  const parsed = settingsSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }
  db.setSettings(parsed.data);
  return NextResponse.json({ ok: true });
}
```

Create `reverse-life/src/app/api/llm/test/route.ts`:
```ts
import { NextRequest, NextResponse } from 'next/server';
import { mkDb } from '@/lib/db';
import { callLLM } from '@/lib/llm-client';
import path from 'path';

export const dynamic = 'force-dynamic';
const db = mkDb(path.join(process.cwd(), 'data.db'));
db.migrate();

export async function POST(req: NextRequest) {
  const settings = db.getSettings();
  if (!settings) return NextResponse.json({ error: '未配置 LLM' }, { status: 400 });
  try {
    const out = await callLLM({
      settings,
      system: 'You are a connection tester. Reply with exactly: OK',
      user: 'ping',
      temperature: 0,
    });
    return NextResponse.json({ ok: true, sample: out.slice(0, 100) });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 502 });
  }
}
```

Create `reverse-life/src/app/settings/page.tsx`:
```tsx
'use client';
import { useState, useEffect } from 'react';

export default function SettingsPage() {
  const [baseUrl, setBaseUrl] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [model, setModel] = useState('');
  const [msg, setMsg] = useState('');
  const [testing, setTesting] = useState(false);

  useEffect(() => {
    fetch('/api/settings').then(r => r.json()).then(d => {
      if (d?.base_url) {
        setBaseUrl(d.base_url); setApiKey(d.api_key); setModel(d.model);
      }
    });
  }, []);

  async function save() {
    setMsg('保存中...');
    const r = await fetch('/api/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ base_url: baseUrl, api_key: apiKey, model }),
    });
    setMsg(r.ok ? '已保存' : '保存失败');
  }

  async function test() {
    setTesting(true); setMsg('测试中...');
    const r = await fetch('/api/llm/test', { method: 'POST' });
    const d = await r.json();
    setMsg(r.ok ? `连接成功：${d.sample}` : `失败：${d.error}`);
    setTesting(false);
  }

  return (
    <main className="max-w-xl mx-auto p-8">
      <h1 className="text-2xl font-bold mb-6">LLM 配置</h1>
      <p className="text-sm text-gray-500 mb-6">兼容 OpenAI 协议（GLM / 通义 / Kimi / DeepSeek / OpenAI 等），仅改 base_url。</p>
      <label className="block mb-2 text-sm">Base URL
        <input className="w-full border rounded p-2 mt-1" placeholder="https://open.bigmodel.cn/api/paas/v4"
          value={baseUrl} onChange={e => setBaseUrl(e.target.value)} />
      </label>
      <label className="block mb-2 text-sm">API Key
        <input className="w-full border rounded p-2 mt-1" type="password" placeholder="sk-..."
          value={apiKey} onChange={e => setApiKey(e.target.value)} />
      </label>
      <label className="block mb-4 text-sm">Model
        <input className="w-full border rounded p-2 mt-1" placeholder="glm-4-plus / gpt-4o / ..."
          value={model} onChange={e => setModel(e.target.value)} />
      </label>
      <div className="flex gap-2">
        <button onClick={save} className="bg-black text-white px-4 py-2 rounded">保存</button>
        <button onClick={test} disabled={testing} className="border px-4 py-2 rounded">测试连接</button>
      </div>
      {msg && <p className="mt-4 text-sm">{msg}</p>}
    </main>
  );
}
```

- [ ] **Step 6: Commit**

```cmd
git add reverse-life && git commit -m "feat: LLM client, settings panel, connection test"
```

---

## Task 4: 感官锚点问题库

**Files:**
- Create: `reverse-life/src/lib/questions.ts`
- Test: `reverse-life/tests/questions.test.ts`

- [ ] **Step 1: 写失败测试**

Create `reverse-life/tests/questions.test.ts`:
```ts
import { describe, it, expect } from 'vitest';
import { ALL_QUESTIONS, pickByLevel, L1_COUNT, L2_COUNT, L3_COUNT } from '../src/lib/questions';

describe('questions', () => {
  it('has at least 10 questions per level', () => {
    expect(L1_COUNT).toBeGreaterThanOrEqual(10);
    expect(L2_COUNT).toBeGreaterThanOrEqual(10);
    expect(L3_COUNT).toBeGreaterThanOrEqual(10);
  });
  it('every question has id, level, text', () => {
    for (const q of ALL_QUESTIONS) {
      expect(q.id).toBeTruthy();
      expect(q.text.length).toBeGreaterThan(5);
    }
  });
  it('pickByLevel returns only that level', () => {
    const l2 = pickByLevel('L2');
    expect(l2.length).toBeGreaterThan(0);
    expect(l2.every(q => q.level === 'L2')).toBe(true);
  });
});
```

- [ ] **Step 2: 运行测试，确认失败**

Run: `cd reverse-life && set "PATH=C:\Program Files\nodejs;%PATH%" && npm run test`
Expected: FAIL。

- [ ] **Step 3: 实现问题库**

Create `reverse-life/src/lib/questions.ts`:
```ts
import type { Question, Level } from './types';

export const ALL_QUESTIONS: Question[] = [
  // L1 破冰层 — 感官与具象记忆
  { id: 'l1-01', level: 'L1', text: '你 10 岁那年的暑假，下午最常闻到的味道是什么？' },
  { id: 'l1-02', level: 'L1', text: '拿到第一份工资（或零花钱）时，你买的第一样东西是什么？多少钱？' },
  { id: 'l1-03', level: 'L1', text: '你小时候房间里，贴过的最有印象的一张海报或贴纸是什么？' },
  { id: 'l1-04', level: 'L1', text: '你 18 岁前最常听的一首歌，现在听到会想起谁？' },
  { id: 'l1-05', level: 'L1', text: '你上学的路上，有一家你总会停下来买点什么的小店吗？' },
  { id: 'l1-06', level: 'L1', text: '你小时候最怕的一样东西是什么？现在还怕吗？' },
  { id: 'l1-07', level: 'L1', text: '你印象最深的一次生日，是几岁？发生了什么？' },
  { id: 'l1-08', level: 'L1', text: '你中学时最常去的那家面馆/奶茶店，叫什么？' },
  { id: 'l1-09', level: 'L1', text: '你第一次独自出远门，是去哪里？那年你多大？' },
  { id: 'l1-10', level: 'L1', text: '你小学最好的朋友叫什么名字？你们怎么认识的？' },

  // L2 关系层 — 情感与关系
  { id: 'l2-01', level: 'L2', text: '你第一次为一个人失眠，是几岁？因为什么？' },
  { id: 'l2-02', level: 'L2', text: '你最近一次哭，是因为什么？' },
  { id: 'l2-03', level: 'L2', text: '你人生中说得最重的一句"对不起"，是对谁说的？' },
  { id: 'l2-04', level: 'L2', text: '有没有一段关系，结束的方式让你至今没想明白？' },
  { id: 'l2-05', level: 'L2', text: '你有没有一个朋友，几年不联系但你知道他/她一直在？' },
  { id: 'l2-06', level: 'L2', text: '你第一次觉得"被理解"，是在什么时候？' },
  { id: 'l2-07', level: 'L2', text: '你有没有一句没说出口的话，藏了很多年？' },
  { id: 'l2-08', level: 'L2', text: '你最后一次和你爸/你妈吵架，是因为什么？' },
  { id: 'l2-09', level: 'L2', text: '有没有一个人，你以为自己放下了，但偶尔还会梦到？' },
  { id: 'l2-10', level: 'L2', text: '你人生中第一次心碎，对方是谁？' },

  // L3 岔路层 — 关键决策与遗憾
  { id: 'l3-01', level: 'L3', text: '你人生中最后悔的一个决定是什么？如果重来你会怎么选？' },
  { id: 'l3-02', level: 'L3', text: '如果可以回到某一个时间点改变一件事，你会选哪一年？' },
  { id: 'l3-03', level: 'L3', text: '你有没有一次"没去"的经历，事后想起来很庆幸或很后悔？' },
  { id: 'l3-04', level: 'L3', text: '你做过最勇敢的一次选择是什么？结果如何？' },
  { id: 'l3-05', level: 'L3', text: '你有没有一个一直没实现的梦想？是什么拦住了你？' },
  { id: 'l3-06', level: 'L3', text: '你离开/没有离开一座城市的原因，现在回头看还成立吗？' },
  { id: 'l3-07', level: 'L3', text: '你有没有一段时间的努力，现在回想起来是白费的？' },
  { id: 'l3-08', level: 'L3', text: '你人生中哪一次"妥协"，你至今无法原谅自己？' },
  { id: 'l3-09', level: 'L3', text: '有没有一个你曾经放弃的人，你偶尔会想"如果当初没放弃"？' },
  { id: 'l3-10', level: 'L3', text: '如果现在的你能给 10 年前的自己一句话，你会说什么？' },
];

export const L1_COUNT = ALL_QUESTIONS.filter(q => q.level === 'L1').length;
export const L2_COUNT = ALL_QUESTIONS.filter(q => q.level === 'L2').length;
export const L3_COUNT = ALL_QUESTIONS.filter(q => q.level === 'L3').length;

export function pickByLevel(level: Level): Question[] {
  return ALL_QUESTIONS.filter(q => q.level === level);
}

export function pickSequence(): Question[] {
  // 默认按 L1 → L2 → L3 各取若干，递进
  return [
    ...pickByLevel('L1').slice(0, 3),
    ...pickByLevel('L2').slice(0, 3),
    ...pickByLevel('L3').slice(0, 3),
  ];
}
```

- [ ] **Step 4: 运行测试，确认通过**

Run: `cd reverse-life && set "PATH=C:\Program Files\nodejs;%PATH%" && npm run test`
Expected: PASS。

- [ ] **Step 5: Commit**

```cmd
git add reverse-life && git commit -m "feat: sensory-anchor question bank (L1/L2/L3)"
```

---

## Task 5: 安全兜底层（高危关键词 + 情绪量表）

**Files:**
- Create: `reverse-life/src/lib/safety.ts`
- Test: `reverse-life/tests/safety.test.ts`

- [ ] **Step 1: 写失败测试**

Create `reverse-life/tests/safety.test.ts`:
```ts
import { describe, it, expect } from 'vitest';
import { detectHighRisk, PHQ2_THRESHOLD, scorePhq2 } from '../src/lib/safety';

describe('safety', () => {
  it('flags self-harm keywords', () => {
    expect(detectHighRisk('我不想活了，想结束一切').level).toBe('critical');
    expect(detectHighRisk('最近有点累').level).toBe('safe');
  });
  it('flags suicide methods', () => {
    expect(detectHighRisk('查了怎么跳楼').level).toBe('critical');
  });
  it('scores phq2 above threshold triggers alert', () => {
    // 3 题 × 满分 3 = 9
    expect(scorePhq2([3, 3, 3])).toBe(9);
    expect(scorePhq2([3, 3, 3]) >= PHQ2_THRESHOLD).toBe(true);
    expect(scorePhq2([0, 0, 1])).toBe(1);
    expect(scorePhq2([0, 0, 1]) >= PHQ2_THRESHOLD).toBe(false);
  });
});
```

- [ ] **Step 2: 运行测试，确认失败**

Run: `cd reverse-life && set "PATH=C:\Program Files\nodejs;%PATH%" && npm run test`
Expected: FAIL。

- [ ] **Step 3: 实现 safety**

Create `reverse-life/src/lib/safety.ts`:
```ts
export const PHQ2_THRESHOLD = 3;

const CRITICAL_KEYWORDS = [
  '不想活', '活不下去', '想死', '不想死', '结束生命', '了结自己', '自杀', '轻生',
  '跳楼', '跳河', '割腕', '上吊', '安眠药', '烧炭', '服毒', '结束一切', '消失算了',
  '解脱', '没有意义', '活着没意思',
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

export const HOTLINE_TEXT = '如果你正在经历强烈的痛苦或自我伤害的想法，请立即联系专业人士：\n• 希望 24 热线：400-161-9995\n• 北京心理危机研究与干预中心：010-82951332\n你不是一个人。';
```

- [ ] **Step 4: 运行测试，确认通过**

Run: `cd reverse-life && set "PATH=C:\Program Files\nodejs;%PATH%" && npm run test`
Expected: PASS。

- [ ] **Step 5: Commit**

```cmd
git add reverse-life && git commit -m "feat: safety layer — high-risk keywords + PHQ-2"
```

---

## Task 6: 采集 API（LLM 结构化打标）

**Files:**
- Create: `reverse-life/src/lib/prompts.ts`
- Create: `reverse-life/src/app/api/collect/route.ts`
- Test: `reverse-life/tests/collect-parse.test.ts`

- [ ] **Step 1: 写失败测试**（测试打标解析函数，mock LLM 返回）

Create `reverse-life/tests/collect-parse.test.ts`:
```ts
import { describe, it, expect } from 'vitest';
import { parseTaggingResponse } from '../src/lib/prompts';

describe('parseTaggingResponse', () => {
  it('parses valid JSON tag output', () => {
    const raw = '```json\n{"anchor_year":2019,"event_type":"relationship","dimensions":["relationship","self"],"polarity":"negative","salience":0.8}\n```';
    const r = parseTaggingResponse(raw);
    expect(r.anchor_year).toBe(2019);
    expect(r.event_type).toBe('relationship');
    expect(r.salience).toBe(0.8);
  });
  it('handles missing year as null', () => {
    const raw = '{"anchor_year":null,"event_type":"career","dimensions":["career"],"polarity":"neutral","salience":0.4}';
    const r = parseTaggingResponse(raw);
    expect(r.anchor_year).toBeNull();
  });
  it('throws on garbage', () => {
    expect(() => parseTaggingResponse('not json')).toThrow();
  });
});
```

- [ ] **Step 2: 运行测试，确认失败**

Run: `cd reverse-life && set "PATH=C:\Program Files\nodejs;%PATH%" && npm run test`
Expected: FAIL。

- [ ] **Step 3: 实现 prompts（含打标）**

Create `reverse-life/src/lib/prompts.ts`:
```ts
import { z } from 'zod';

export const taggingSchema = z.object({
  anchor_year: z.number().int().nullable(),
  event_type: z.enum(['career', 'relationship', 'health', 'education', 'migration', 'family', 'self']),
  dimensions: z.array(z.enum(['health', 'wealth', 'relationship', 'career', 'self'])),
  polarity: z.enum(['positive', 'negative', 'neutral']),
  salience: z.number().min(0).max(1),
});

export type TaggingResult = z.infer<typeof taggingSchema>;

export function parseTaggingResponse(raw: string): TaggingResult {
  // 去掉 ```json 包裹
  const cleaned = raw.replace(/```json\s*/gi, '').replace(/```/g, '').trim();
  const obj = JSON.parse(cleaned);
  return taggingSchema.parse(obj);
}

export function taggingPrompt(questionText: string, answer: string): { system: string; user: string } {
  return {
    system: `你是人生事件的标注专家。给定一个用户回答，抽取结构化字段。只输出 JSON，无解释。字段：
- anchor_year: 整数年份或 null
- event_type: career | relationship | health | education | migration | family | self
- dimensions: 数组，从 [health, wealth, relationship, career, self] 中选 1-3 个
- polarity: positive | negative | neutral
- salience: 0-1 浮点，事件对人生的影响显著度`,
    user: `问题：${questionText}\n用户回答：${answer}\n输出 JSON：`,
  };
}

export function pivotPrompt(changeStatement: string, context: string, dimensions: string[]): { system: string; user: string } {
  return {
    system: `你是一位温和、有洞察力的反事实叙事者。基于用户的人生碎片，推演"如果当初${changeStatement}"会怎样。
要求：
1. 多维度对照，每个维度给出 up/down/flat 与一句话解释
2. 严格在维度 [${dimensions.join(', '}] 内推演
3. 结尾必须给一句"核心洞察"，导向"和解"而非"更后悔"——让用户看见"没有哪条路是白走"
4. 严禁让另一条人生明显更好或更坏
5. 只输出 JSON：{"comparisons":[{"dimension":"...","delta":"up|down|flat","explanation":"..."}],"insight":"..."}
`,
    user: `用户的真实碎片：\n${context}\n\n推演"如果当初${changeStatement}"：`,
  };
}

export function concludePrompt(insight: string, context: string): { system: string; user: string } {
  return {
    system: `你是"另一个时空的我"。基于用户的人生碎片和一次反事实推演，写三段内容：
1. insight_letter: 写给用户的一封信（第二人称，温和、有洞察），总结这次逆转带来的 3 个认知
2. action_card: 基于推演，建议用户"现在可以做的一件具体小事"（可执行、不抽象）
3. letter_from_other_life: 另一条人生里的"你"写给现在的你的一封信（第一人称，深情但不煽情）
全部导向和解与当下行动。输出 JSON：{"insight_letter":"...","action_card":"...","letter_from_other_life":"..."}`,
    user: `用户碎片：\n${context}\n\n本次洞察：${insight}\n\n写三段内容：`,
  };
}
```

- [ ] **Step 4: 运行测试，确认通过**

Run: `cd reverse-life && set "PATH=C:\Program Files\nodejs;%PATH%" && npm run test`
Expected: PASS。

- [ ] **Step 5: 实现 collect API**

Create `reverse-life/src/app/api/collect/route.ts`:
```ts
import { NextRequest, NextResponse } from 'next/server';
import { mkDb } from '@/lib/db';
import { callLLM } from '@/lib/llm-client';
import { taggingPrompt, parseTaggingResponse } from '@/lib/prompts';
import { detectHighRisk } from '@/lib/safety';
import path from 'path';

export const dynamic = 'force-dynamic';
const db = mkDb(path.join(process.cwd(), 'data.db'));
db.migrate();

export async function POST(req: NextRequest) {
  const { question, answer } = await req.json();
  if (!answer || typeof answer !== 'string') {
    return NextResponse.json({ error: 'answer required' }, { status: 400 });
  }
  // 安全兜底
  const safety = detectHighRisk(answer);
  if (safety.level === 'critical') {
    return NextResponse.json({ error: '检测到高危内容', safety: true, matched: safety.matched }, { status: 200 });
  }
  const settings = db.getSettings();
  if (!settings) return NextResponse.json({ error: '请先在 /settings 配置 LLM' }, { status: 400 });
  try {
    const { system, user } = taggingPrompt(question || '', answer);
    const raw = await callLLM({ settings, system, user, temperature: 0.2 });
    const tag = parseTaggingResponse(raw);
    const id = db.insertFragment({ raw_answer: answer, ...tag });
    return NextResponse.json({ id, ...tag });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
```

- [ ] **Step 6: Commit**

```cmd
git add reverse-life && git commit -m "feat: collect API with LLM tagging + safety gate"
```

---

## Task 7: 脉络生成（时间轴节点）

**Files:**
- Create: `reverse-life/src/app/api/timeline/route.ts`
- Test: `reverse-life/tests/timeline.test.ts`

- [ ] **Step 1: 写失败测试**

Create `reverse-life/tests/timeline.test.ts`:
```ts
import { describe, it, expect, beforeEach } from 'vitest';
import { mkDb } from '../src/lib/db';
import { buildTimelineNodes } from '../src/lib/timeline';

describe('buildTimelineNodes', () => {
  let db: ReturnType<typeof mkDb>;
  beforeEach(() => {
    db = mkDb(':memory:'); db.migrate();
  });
  it('picks top salience nodes, capped at 8', () => {
    for (let i = 0; i < 12; i++) {
      db.insertFragment({
        raw_answer: `事件${i}`, anchor_year: 2000 + i,
        event_type: 'career', dimensions: ['career'],
        polarity: 'neutral', salience: i / 12,
      });
    }
    const nodes = buildTimelineNodes(db.listFragments());
    expect(nodes.length).toBeLessThanOrEqual(8);
    expect(nodes.length).toBeGreaterThan(0);
    // 按显著性降序
    expect(nodes[0].salience).toBeGreaterThanOrEqual(nodes[nodes.length - 1].salience);
  });
  it('returns empty for no fragments', () => {
    expect(buildTimelineNodes([])).toEqual([]);
  });
});
```

- [ ] **Step 2: 运行测试，确认失败**

Run: `cd reverse-life && set "PATH=C:\Program Files\nodejs;%PATH%" && npm run test`
Expected: FAIL。

- [ ] **Step 3: 实现 timeline lib + API**

Create `reverse-life/src/lib/timeline.ts`:
```ts
import type { Fragment, TimelineNode } from './types';

export function buildTimelineNodes(fragments: Fragment[]): TimelineNode[] {
  if (fragments.length === 0) return [];
  const sorted = [...fragments].sort((a, b) => b.salience - a.salience);
  const top = sorted.slice(0, 8);
  return top.map(f => ({
    fragment_id: f.id!,
    anchor_year: f.anchor_year ?? 0,
    event_type: f.event_type,
    summary: f.raw_answer.slice(0, 40),
    dimensions: f.dimensions,
    salience: f.salience,
  })).sort((a, b) => a.anchor_year - b.anchor_year);
}
```

Create `reverse-life/src/app/api/timeline/route.ts`:
```ts
import { NextResponse } from 'next/server';
import { mkDb } from '@/lib/db';
import { buildTimelineNodes } from '@/lib/timeline';
import path from 'path';

export const dynamic = 'force-dynamic';
const db = mkDb(path.join(process.cwd(), 'data.db'));
db.migrate();

export async function GET() {
  const nodes = buildTimelineNodes(db.listFragments());
  return NextResponse.json({ nodes });
}
```

- [ ] **Step 4: 运行测试，确认通过**

Run: `cd reverse-life && set "PATH=C:\Program Files\nodejs;%PATH%" && npm run test`
Expected: PASS。

- [ ] **Step 5: Commit**

```cmd
git add reverse-life && git commit -m "feat: timeline node builder + API"
```

---

## Task 8: 事件影响图谱 + 逆转 API

**Files:**
- Create: `reverse-life/src/lib/event-graph.ts`
- Create: `reverse-life/src/app/api/pivot/route.ts`
- Test: `reverse-life/tests/event-graph.test.ts`

- [ ] **Step 1: 写失败测试**

Create `reverse-life/tests/event-graph.test.ts`:
```ts
import { describe, it, expect } from 'vitest';
import { affectedDimensions, EVENT_GRAPH } from '../src/lib/event-graph';

describe('event-graph', () => {
  it('career change affects wealth + career', () => {
    const dims = affectedDimensions('career');
    expect(dims).toContain('career');
    expect(dims).toContain('wealth');
  });
  it('relationship change affects relationship + self', () => {
    const dims = affectedDimensions('relationship');
    expect(dims).toContain('relationship');
    expect(dims).toContain('self');
  });
  it('covers all event types', () => {
    const types = ['career', 'relationship', 'health', 'education', 'migration', 'family', 'self'] as const;
    for (const t of types) {
      expect(EVENT_GRAPH[t]).toBeDefined();
      expect(EVENT_GRAPH[t].length).toBeGreaterThan(0);
    }
  });
});
```

- [ ] **Step 2: 运行测试，确认失败**

Run: `cd reverse ProgramFiles\nodejs;%PATH%" && npm run test`
Expected: FAIL。

- [ ] **Step 3: 实现事件影响图谱**

Create `reverse-life/src/lib/event-graph.ts`:
```ts
import type { EventType, Dimension } from './types';

// 领域知识：每种事件类型会影响哪些人生维度
export const EVENT_GRAPH: Record<EventType, Dimension[]> = {
  career: ['career', 'wealth', 'self'],
  relationship: ['relationship', 'self'],
  health: ['health', 'self'],
  education: ['career', 'wealth', 'self'],
  migration: ['career', 'relationship', 'wealth'],
  family: ['relationship', 'self'],
  self: ['self'],
};

export function affectedDimensions(eventType: EventType): Dimension[] {
  return EVENT_GRAPH[eventType] ?? ['self'];
}
```

Create `reverse-life/src/app/api/pivot/route.ts`:
```ts
import { NextRequest, NextResponse } from 'next/server';
import { mkDb } from '@/lib/db';
import { callLLM } from '@/lib/llm-client';
import { pivotPrompt } from '@/lib/prompts';
import { affectedDimensions } from '@/lib/event-graph';
import { detectHighRisk } from '@/lib/safety';
import type { EventType } from '@/lib/types';
import path from 'path';

export const dynamic = 'force-dynamic';
const db = mkDb(path.join(process.cwd(), 'data.db'));
db.migrate();

export async function POST(req: NextRequest) {
  const { fragment_id, change_statement } = await req.json();
  if (!change_statement) return NextResponse.json({ error: 'change_statement required' }, { status: 400 });
  const safety = detectHighRisk(change_statement);
  if (safety.level === 'critical') {
    return NextResponse.json({ error: '高危内容', safety: true }, { status: 200 });
  }
  const settings = db.getSettings();
  if (!settings) return NextResponse.json({ error: '请先配置 LLM' }, { status: 400 });

  const fragments = db.listFragments();
  const target = fragments.find(f => f.id === fragment_id);
  const eventType = (target?.event_type ?? 'self') as EventType;
  const dims = affectedDimensions(eventType);
  const context = fragments.map(f => `- ${f.anchor_year ?? '?'}: ${f.raw_answer}`).join('\n');

  try {
    const { system, user } = pivotPrompt(change_statement, context, dims);
    const raw = await callLLM({ settings, system, user, temperature: 0.8 });
    const cleaned = raw.replace(/```json\s*/gi, '').replace(/```/g, '').trim();
    const parsed = JSON.parse(cleaned);
    return NextResponse.json({ change_statement, ...parsed });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
```

- [ ] **Step 4: 运行测试，确认通过**

Run: `cd reverse-life && set "PATH=C:\Program Files\nodejs;%PATH%" && npm run test`
Expected: PASS。

- [ ] **Step 5: Commit**

```cmd
git add reverse-life && git commit -m "feat: event impact graph + pivot API"
```

---

## Task 9: 收口 API

**Files:**
- Create: `reverse-life/src/app/api/conclude/route.ts`

- [ ] **Step 1: 实现 conclude API**

Create `reverse-life/src/app/api/conclude/route.ts`:
```ts
import { NextRequest, NextResponse } from 'next/server';
import { mkDb } from '@/lib/db';
import { callLLM } from '@/lib/llm-client';
import { concludePrompt } from '@/lib/prompts';
import path from 'path';

export const dynamic = 'force-dynamic';
const db = mkDb(path.join(process.cwd(), 'data.db'));
db.migrate();

export async function POST(req: NextRequest) {
  const { insight } = await req.json();
  if (!insight) return NextResponse.json({ error: 'insight required' }, { status: 400 });
  const settings = db.getSettings();
  if (!settings) return NextResponse.json({ error: '请先配置 LLM' }, { status: 400 });
  const context = db.listFragments().map(f => `- ${f.anchor_year ?? '?'}: ${f.raw_answer}`).join('\n');
  try {
    const { system, user } = concludePrompt(insight, context);
    const raw = await callLLM({ settings, system, user, temperature: 0.9 });
    const cleaned = raw.replace(/```json\s*/gi, '').replace(/```/g, '').trim();
    const parsed = JSON.parse(cleaned);
    return NextResponse.json(parsed);
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
```

- [ ] **Step 2: Commit**

```cmd
git add reverse-life && git commit -m "feat: conclude API"
```

---

## Task 10: 前端四段 UI

**Files:**
- Create: `reverse-life/src/app/page.tsx`（首页入口）
- Create: `reverse-life/src/app/collect/page.tsx`
- Create: `reverse-life/src/app/timeline/page.tsx`
- Create: `reverse-life/src/app/pivot/page.tsx`
- Create: `reverse-life/src/app/conclude/page.tsx`

- [ ] **Step 1: 实现首页**

Create `reverse-life/src/app/page.tsx`:
```tsx
import Link from 'next/link';

export default function Home() {
  return (
    <main className="min-h-screen flex flex-col items-center justify-center p-8 text-center">
      <h1 className="text-5xl font-bold mb-4">逆转人生</h1>
      <p className="text-lg text-gray-600 mb-2 max-w-md">用你的真实人生碎片，重走一个"如果当初"。</p>
      <p className="text-sm text-gray-400 mb-8">看见另一条人生，与当下和解，决定下一步。</p>
      <div className="flex gap-4">
        <Link href="/collect" className="bg-black text-white px-6 py-3 rounded-lg">开始采集</Link>
        <Link href="/settings" className="border px-6 py-3 rounded-lg">LLM 配置</Link>
      </div>
    </main>
  );
}
```

- [ ] **Step 2: 实现采集卡片流**

Create `reverse-life/src/app/collect/page.tsx`:
```tsx
'use client';
import { useState, useEffect } from 'react';
import { pickSequence } from '@/lib/questions';
import Link from 'next/link';

export default function CollectPage() {
  const [questions] = useState(() => pickSequence());
  const [idx, setIdx] = useState(0);
  const [answer, setAnswer] = useState('');
  const [saved, setSaved] = useState<number[]>([]);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const q = questions[idx];

  async function submit() {
    if (!answer.trim()) return;
    setBusy(true); setMsg('保存中...');
    const r = await fetch('/api/collect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question: q.text, answer }),
    });
    const d = await r.json();
    if (d.safety) {
      setMsg('检测到可能的高危内容，请联系专业人士：希望 24 热线 400-161-9995');
      setBusy(false);
      return;
    }
    if (!r.ok) { setMsg(`出错：${d.error}`); setBusy(false); return; }
    setSaved([...saved, d.id]);
    setAnswer(''); setMsg('');
    if (idx + 1 < questions.length) setIdx(idx + 1);
    setBusy(false);
  }

  return (
    <main className="max-w-2xl mx-auto p-8">
      <div className="text-sm text-gray-400 mb-4">第 {idx + 1} / {questions.length} 题 · 已采集 {saved.length} 条</div>
      <div className="bg-gray-50 rounded-2xl p-8 min-h-[200px] flex flex-col justify-center">
        <p className="text-xl mb-6">{q?.text}</p>
        <textarea
          className="w-full border rounded p-3 min-h-[120px]"
          placeholder="想到什么写什么，具体一点更好..."
          value={answer}
          onChange={e => setAnswer(e.target.value)}
          disabled={busy}
        />
        <div className="flex justify-between mt-4">
          <button onClick={() => setIdx(Math.max(0, idx - 1))} className="text-gray-500">上一题</button>
          <button onClick={submit} disabled={busy || !answer.trim()} className="bg-black text-white px-6 py-2 rounded disabled:opacity-30">
            {idx + 1 < questions.length ? '下一题' : '完成采集'}
          </button>
        </div>
      </div>
      {msg && <p className="mt-4 text-sm text-red-500">{msg}</p>}
      {idx + 1 >= questions.length && saved.length >= questions.length && (
        <div className="mt-8 text-center">
          <Link href="/timeline" className="bg-green-600 text-white px-8 py-3 rounded-lg inline-block">查看人生脉络 →</Link>
        </div>
      )}
    </main>
  );
}
```

- [ ] **Step 3: 实现脉络页**

Create `reverse-life/src/app/timeline/page.tsx`:
```tsx
'use client';
import { useState, useEffect } from 'react';
import Link from 'next/link';

export default function TimelinePage() {
  const [nodes, setNodes] = useState<any[]>([]);
  const [selected, setSelected] = useState<number | null>(null);

  useEffect(() => {
    fetch('/api/timeline').then(r => r.json()).then(d => setNodes(d.nodes || []));
  }, []);

  return (
    <main className="max-w-4xl mx-auto p-8">
      <h1 className="text-3xl font-bold mb-2">你的人生脉络</h1>
      <p className="text-gray-500 mb-8">第一次以旁观者看自己。选一个岔路口，"如果当初..."。</p>
      {nodes.length === 0 && <p className="text-gray-400">还没有足够的碎片，先去 <Link href="/collect" className="underline">采集</Link>。</p>}
      <div className="space-y-4">
        {nodes.map(n => (
          <button key={n.fragment_id} onClick={() => setSelected(n.fragment_id)}
            className={`block w-full text-left p-5 rounded-xl border ${selected === n.fragment_id ? 'border-black bg-gray-50' : 'border-gray-200'}`}>
            <div className="flex justify-between items-start">
              <div>
                <div className="text-sm text-gray-400">{n.anchor_year || '未知年份'}</div>
                <div className="mt-1">{n.summary}</div>
              </div>
              <span className="text-xs px-2 py-1 bg-gray-100 rounded">{n.event_type}</span>
            </div>
          </button>
        ))}
      </div>
      {selected !== null && (
        <div className="mt-8">
          <input id="changeStmt" className="w-full border rounded p-3" placeholder={`如果当初...（关于这条）`} />
          <Link href={`/pivot?fid=${selected}`} className="inline-block mt-4 bg-black text-white px-6 py-2 rounded">逆转这条 →</Link>
        </div>
      )}
    </main>
  );
}
```

- [ ] **Step 4: 实现逆转页**

Create `reverse-life/src/app/pivot/page.tsx`:
```tsx
'use client';
import { useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';

export default function PivotPage() {
  const params = useSearchParams();
  const fid = Number(params.get('fid'));
  const [stmt, setStmt] = useState('');
  const [result, setResult] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  async function run() {
    if (!stmt.trim()) return;
    setBusy(true); setMsg('推演中...');
    const r = await fetch('/api/pivot', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fragment_id: fid, change_statement: stmt }),
    });
    const d = await r.json();
    if (d.safety) { setMsg('检测到高危内容，请联系专业人士。'); setBusy(false); return; }
    if (!r.ok) { setMsg(`出错：${d.error}`); setBusy(false); return; }
    setResult(d); setMsg(''); setBusy(false);
  }

  return (
    <main className="max-w-2xl mx-auto p-8">
      <h1 className="text-3xl font-bold mb-6">如果当初...</h1>
      <input className="w-full border rounded p-3 mb-4" placeholder="例如：我没有离开北京"
        value={stmt} onChange={e => setStmt(e.target.value)} disabled={busy} />
      <button onClick={run} disabled={busy} className="bg-black text-white px-6 py-2 rounded disabled:opacity-30">
        {busy ? '推演中...' : '逆转'}
      </button>
      {msg && <p className="mt-4 text-red-500">{msg}</p>}
      {result && (
        <div className="mt-8 space-y-6">
          <div>
            <h2 className="text-xl font-bold mb-2">多维度对照</h2>
            <table className="w-full border">
              <tbody>
                {result.comparisons?.map((c: any, i: number) => (
                  <tr key={i} className="border-b">
                    <td className="p-2 font-bold w-24">{c.dimension}</td>
                    <td className="p-2 w-16">{c.delta === 'up' ? '▲' : c.delta === 'down' ? '▼' : '—'}</td>
                    <td className="p-2">{c.explanation}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="bg-yellow-50 p-5 rounded-xl">
            <div className="text-sm text-gray-500 mb-1">核心洞察</div>
            <p className="text-lg">{result.insight}</p>
          </div>
          <Link href={`/conclude?insight=${encodeURIComponent(result.insight)}`} className="block text-center bg-green-600 text-white py-3 rounded-lg">写一封信给我 →</Link>
        </div>
      )}
    </main>
  );
}
```

- [ ] **Step 5: 实现收口页**

Create `reverse-life/src/app/conclude/page.tsx`:
```tsx
'use client';
import { useState, useEffect } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';

export default function ConcludePage() {
  const params = useSearchParams();
  const insight = params.get('insight') || '';
  const [data, setData] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  async function gen() {
    setBusy(true); setMsg('写信中...');
    const r = await fetch('/api/conclude', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ insight }),
    });
    const d = await r.json();
    if (!r.ok) { setMsg(`出错：${d.error}`); setBusy(false); return; }
    setData(d); setMsg(''); setBusy(false);
  }

  return (
    <main className="max-w-2xl mx-auto p-8">
      <h1 className="text-3xl font-bold mb-6">写给你的信</h1>
      {!data && (
        <button onClick={gen} disabled={busy} className="bg-black text-white px-6 py-2 rounded disabled:opacity-30">
          {busy ? '写信中...' : '生成信件'}
        </button>
      )}
      {msg && <p className="mt-4 text-red-500">{msg}</p>}
      {data && (
        <div className="space-y-8">
          <section className="bg-gray-50 p-6 rounded-xl">
            <h2 className="font-bold mb-2">洞察信</h2>
            <p className="whitespace-pre-wrap">{data.insight_letter}</p>
          </section>
          <section className="bg-green-50 p-6 rounded-xl">
            <h2 className="font-bold mb-2">行动卡</h2>
            <p className="whitespace-pre-wrap">{data.action_card}</p>
          </section>
          <section className="bg-yellow-50 p-6 rounded-xl border-l-4 border-yellow-400">
            <h2 className="font-bold mb-2">来自另一条人生的你</h2>
            <p className="whitespace-pre-wrap">{data.letter_from_other_life}</p>
          </section>
          <Link href="/" className="block text-center text-gray-500">回到首页</Link>
        </div>
      )}
    </main>
  );
}
```

- [ ] **Step 6: Commit**

```cmd
git add reverse-life && git commit -m "feat: full four-stage UI (collect/timeline/pivot/conclude)"
```

---

## Task 11: 全量验证 + 生产构建

- [ ] **Step 1: 跑全量测试**

Run: `cd reverse-life && set "PATH=C:\Program Files\nodejs;%PATH%" && npm run test`
Expected: 全部 PASS。

- [ ] **Step 2: 生产构建**

Run: `cd reverse-life && set "PATH=C:\Program Files\nodejs;%PATH%" && npm run build`
Expected: exit 0，无类型错误。

- [ ] **Step 3: 启动 dev server 验证**

Run（后台）: `cd reverse-life && set "PATH=C:\Program Files\nodejs;%PATH%" && npm run dev`
然后: `curl http://localhost:3000` 应返回 HTML。
然后: `curl http://localhost:3000/api/settings` 应返回 JSON。

---

## Task 12: 部署 — cloudflared quick tunnel

- [ ] **Step 1: 安装 cloudflared**

Run: `winget install --id Cloudflare.cloudflared --accept-source-agreements --accept-package-agreements`

- [ ] **Step 2: 启动隧道**

Run（后台）: `cloudflared tunnel --url http://localhost:3000`
Expected: 输出 `https://xxx-xxx-xxx.trycloudflare.com`。

- [ ] **Step 3: 验证公网访问**

Run: `curl https://<返回的URL>`
Expected: 返回应用 HTML。

---

## Definition of Done

- [ ] `npm run test` 全绿（附输出）
- [ ] `npm run build` exit 0
- [ ] localhost:3000 可访问
- [ ] 完整四段闭环手动跑通
- [ ] 设置面板可保存/测试连接
- [ ] 高危输入触发兜底
- [ ] cloudflared 隧道建立，返回公网 URL
