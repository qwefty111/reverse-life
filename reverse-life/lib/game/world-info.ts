import type { ChatMessage, EvidenceItem, GameSession, LifeEvent, Person, SourceType, TraitSignal } from './types';

/**
 * WorldInfo-style context activation for 《回程》.
 *
 * This module is directly inspired by and partially adapted from SillyTavern's
 * AGPL-3.0 WorldInfo/Lorebook design (`public/scripts/world-info.js`):
 * keyword-triggered entries, optional secondary keys, recursive activation,
 * ordered insertion positions, and context budget limiting.
 *
 * The data model and implementation below are reshaped for our Next.js server
 * flow and for 《回程》's strict fact-boundary requirements.
 */

export const WORLD_INFO_LOGIC = {
  AND_ANY: 'and_any',
  AND_ALL: 'and_all',
} as const;

export type WorldInfoLogic = typeof WORLD_INFO_LOGIC[keyof typeof WORLD_INFO_LOGIC];
export type WorldInfoPosition = 'before' | 'after' | 'at_depth';

export interface WorldInfoEntry {
  id: string;
  title: string;
  content: string;
  keys: string[];
  secondaryKeys?: string[];
  selectiveLogic?: WorldInfoLogic;
  position?: WorldInfoPosition;
  order?: number;
  depth?: number;
  constant?: boolean;
  disabled?: boolean;
  recursive?: boolean;
  ignoreBudget?: boolean;
  probability?: number;
  caseSensitive?: boolean;
  matchWholeWords?: boolean;
  sourceType: SourceType;
  sourceRef?: string;
}

export interface WorldInfoSettings {
  scanDepth: number;
  budgetChars: number;
  recursive: boolean;
  maxRecursionSteps: number;
  minActivations: number;
  caseSensitive: boolean;
  matchWholeWords: boolean;
}

export interface WorldInfoResult {
  before: string;
  after: string;
  atDepth: Array<{ depth: number; content: string; entries: string[] }>;
  activatedEntries: Array<WorldInfoEntry & { score: number; matchedKeys: string[] }>;
  skippedByBudget: string[];
  budgetUsed: number;
  budgetLimit: number;
}

export interface GameWorldInfoInput {
  session: GameSession;
  evidence: EvidenceItem[];
  persons: Person[];
  events: LifeEvent[];
  traits: TraitSignal[];
  recentMessages: ChatMessage[];
}

export const DEFAULT_WORLD_INFO_SETTINGS: WorldInfoSettings = {
  scanDepth: 8,
  budgetChars: 1800,
  recursive: true,
  maxRecursionSteps: 2,
  minActivations: 2,
  caseSensitive: false,
  matchWholeWords: false,
};

const CJK_PATTERN = /[\u3400-\u9fff]/;
const STOP_WORDS = new Set([
  '现在', '当时', '一个', '这个', '那个', '自己', '觉得', '可能', '因为', '所以',
  '还是', '已经', '继续', '比较', '需要', '希望', '时候', '没有', '不是',
]);

export function buildGameWorldInfo(
  input: GameWorldInfoInput,
  settings: Partial<WorldInfoSettings> = {},
): WorldInfoResult {
  const merged = { ...DEFAULT_WORLD_INFO_SETTINGS, ...settings };
  const entries = buildWorldInfoEntriesFromGameContext(input);
  const messages = input.recentMessages.map(message => `${message.role}: ${message.content}`);
  return activateWorldInfo(messages, entries, merged);
}

export function buildWorldInfoEntriesFromGameContext(input: GameWorldInfoInput): WorldInfoEntry[] {
  const { session, evidence, persons, events, traits } = input;
  const entries: WorldInfoEntry[] = [];
  const sessionFacts = [
    session.nickname ? `称呼：${session.nickname}` : null,
    session.age ? `年龄：${session.age}` : null,
    session.current_city ? `当前城市：${session.current_city}` : null,
    `当前流程：${session.game_state}`,
  ].filter(Boolean).join('；');

  entries.push({
    id: 'session.profile',
    title: '当前存档事实边界',
    content: `[confirmed_fact] ${sessionFacts || '当前存档仍在建立。'}\n[rule] 平行人生必须始终标记为 parallel_fiction；AI 推断不得写成用户事实。`,
    keys: compact([session.nickname, session.current_city, session.game_state]),
    position: 'before',
    order: 0,
    constant: true,
    ignoreBudget: true,
    sourceType: 'confirmed_fact',
  });

  for (const person of persons.slice(-12)) {
    const details = compact([
      person.relation_type,
      person.support_type ? `支持/影响：${person.support_type}` : null,
      person.pressure_type ? `压力/冲突：${person.pressure_type}` : null,
      person.decision_influence ? '影响过关键选择' : null,
    ]).join('；');
    entries.push({
      id: `person.${person.id}`,
      title: `人物：${person.name}`,
      content: `[confirmed_fact/person] ${person.name}${details ? `：${details}` : ''}`,
      keys: compact([person.name, person.relation_type, person.support_type, person.pressure_type]),
      // 玩家明确提到的重要人物是叙事持久锚点，设为 constant 常驻激活。
      // 否则当 recentMessages 不含人物关键词时（如平行人生第 3 站），
      // WorldInfo 不激活这些条目，LLM 会丢失核心人物上下文。
      // persons 表只存玩家明确提及的人物（通常 2-5 个），budget 安全。
      constant: true,
      position: 'after',
      order: 100 + person.id,
      sourceType: 'confirmed_fact',
      sourceRef: `persons:${person.id}`,
    });
  }

  for (const event of events.slice(-18)) {
    const sourceType = event.info_type ?? 'confirmed_fact';
    const text = compact([
      event.event_year ? `${event.event_year}年` : null,
      event.location,
      event.title,
      event.direct_result,
      event.long_term_impact,
      event.related_persons,
    ]).join('；');
    entries.push({
      id: `event.${event.id}`,
      title: `事件：${event.title}`,
      content: `[${sourceType}/event] ${text}`,
      keys: compact([
        event.title,
        event.location,
        event.related_persons,
        ...extractKeywords(`${event.title} ${event.direct_result ?? ''}`, 8),
      ]),
      secondaryKeys: compact([event.location, event.related_persons]),
      selectiveLogic: WORLD_INFO_LOGIC.AND_ANY,
      position: event.is_transfer_candidate ? 'before' : 'after',
      order: event.is_transfer_candidate ? 60 + event.id : 180 + event.id,
      sourceType,
      sourceRef: `life_events:${event.id}`,
    });
  }

  for (const item of evidence.slice(-24)) {
    const keys = extractKeywords(`${item.category ?? ''} ${item.time_range ?? ''} ${item.content}`, 10);
    entries.push({
      id: `evidence.${item.id}`,
      title: `证据：${item.category ?? item.source_type}`,
      content: `[${item.source_type}/evidence] ${compact([item.time_range, item.category, item.content]).join('；')}`,
      keys,
      position: item.source_type === 'ai_inference' ? 'after' : 'before',
      order: item.source_type === 'confirmed_fact' ? 220 + item.id : 320 + item.id,
      probability: Math.max(40, Math.min(100, Math.round(item.confidence * 100))),
      sourceType: item.source_type,
      sourceRef: `evidence_items:${item.id}`,
    });
  }

  for (const trait of traits.slice(-10)) {
    entries.push({
      id: `trait.${trait.id}`,
      title: `行为信号：${trait.signal_type}`,
      content: `[ai_inference/trait] ${trait.signal_type}=${trait.intensity.toFixed(2)}；依据：${trait.source_event ?? '待补充'}；必须作为倾向而非诊断。`,
      keys: compact([trait.signal_type, trait.source_event, trait.life_stage]),
      position: 'after',
      order: 400 + trait.id,
      probability: Math.max(35, Math.min(90, Math.round(trait.confidence * 100))),
      sourceType: 'ai_inference',
      sourceRef: `trait_signals:${trait.id}`,
    });
  }

  return entries.filter(entry => entry.constant || entry.keys.length > 0);
}

export function activateWorldInfo(
  messages: string[],
  entries: WorldInfoEntry[],
  settings: WorldInfoSettings = DEFAULT_WORLD_INFO_SETTINGS,
): WorldInfoResult {
  const active = new Map<string, WorldInfoEntry & { score: number; matchedKeys: string[] }>();
  const skippedByBudget: string[] = [];
  const depthMessages = messages.slice(-Math.max(1, settings.scanDepth));
  let scanBuffer = depthMessages.join('\n');
  let recursionStep = 0;

  while (true) {
    const candidates = entries
      .filter(entry => !entry.disabled && !active.has(entry.id))
      .map(entry => evaluateEntry(entry, scanBuffer, settings))
      .filter(Boolean) as Array<WorldInfoEntry & { score: number; matchedKeys: string[] }>;

    if (candidates.length === 0) break;
    for (const candidate of candidates) {
      active.set(candidate.id, candidate);
    }

    const shouldRecurse = settings.recursive
      && recursionStep < settings.maxRecursionSteps
      && candidates.some(entry => entry.recursive !== false);
    const hasMinimum = active.size >= settings.minActivations;
    if (!shouldRecurse && hasMinimum) break;
    if (!shouldRecurse && !hasMinimum && depthMessages.length >= messages.length) break;

    recursionStep += 1;
    scanBuffer += '\n' + candidates.map(entry => entry.content).join('\n');
    if (recursionStep > settings.maxRecursionSteps) break;
  }

  const ordered = Array.from(active.values())
    .sort((a, b) =>
      Number(Boolean(b.constant)) - Number(Boolean(a.constant))
      || (a.order ?? 999) - (b.order ?? 999)
      || b.score - a.score
      || a.id.localeCompare(b.id)
    );

  let budgetUsed = 0;
  const included: typeof ordered = [];
  for (const entry of ordered) {
    const cost = entry.content.length;
    if (!entry.ignoreBudget && budgetUsed + cost > settings.budgetChars) {
      skippedByBudget.push(entry.id);
      continue;
    }
    budgetUsed += entry.ignoreBudget ? 0 : cost;
    included.push(entry);
  }

  const before = included
    .filter(entry => (entry.position ?? 'before') === 'before')
    .map(formatEntryForPrompt)
    .join('\n');
  const after = included
    .filter(entry => entry.position === 'after')
    .map(formatEntryForPrompt)
    .join('\n');
  const depthMap = new Map<number, Array<typeof included[number]>>();
  for (const entry of included.filter(entry => entry.position === 'at_depth')) {
    const depth = entry.depth ?? 2;
    depthMap.set(depth, [...(depthMap.get(depth) ?? []), entry]);
  }

  return {
    before,
    after,
    atDepth: Array.from(depthMap.entries()).map(([depth, depthEntries]) => ({
      depth,
      content: depthEntries.map(formatEntryForPrompt).join('\n'),
      entries: depthEntries.map(entry => entry.id),
    })),
    activatedEntries: included,
    skippedByBudget,
    budgetUsed,
    budgetLimit: settings.budgetChars,
  };
}

function evaluateEntry(
  entry: WorldInfoEntry,
  scanBuffer: string,
  settings: WorldInfoSettings,
): (WorldInfoEntry & { score: number; matchedKeys: string[] }) | null {
  if (entry.constant) {
    return { ...entry, score: 1, matchedKeys: ['@@constant'] };
  }

  if (!passesProbability(entry, scanBuffer)) return null;

  const caseSensitive = entry.caseSensitive ?? settings.caseSensitive;
  const matchWholeWords = entry.matchWholeWords ?? settings.matchWholeWords;
  const primaryMatches = entry.keys.filter(key => matchKey(scanBuffer, key, caseSensitive, matchWholeWords));
  if (primaryMatches.length === 0) return null;

  const secondary = entry.secondaryKeys ?? [];
  let secondaryMatches: string[] = [];
  if (secondary.length > 0) {
    secondaryMatches = secondary.filter(key => matchKey(scanBuffer, key, caseSensitive, matchWholeWords));
    if (entry.selectiveLogic === WORLD_INFO_LOGIC.AND_ALL && secondaryMatches.length !== secondary.length) return null;
    if ((entry.selectiveLogic ?? WORLD_INFO_LOGIC.AND_ANY) === WORLD_INFO_LOGIC.AND_ANY && secondaryMatches.length === 0) return null;
  }

  const score = primaryMatches.length + secondaryMatches.length * 0.5 + (entry.sourceType === 'confirmed_fact' ? 0.3 : 0);
  return { ...entry, score, matchedKeys: [...primaryMatches, ...secondaryMatches] };
}

function matchKey(rawHaystack: string, rawNeedle: string, caseSensitive: boolean, matchWholeWords: boolean): boolean {
  const needle = rawNeedle.trim();
  if (!needle) return false;

  const regex = parseRegexKey(needle);
  if (regex) {
    try {
      return regex.test(rawHaystack);
    } catch {
      return false;
    }
  }

  const haystack = caseSensitive ? rawHaystack : rawHaystack.toLocaleLowerCase();
  const target = caseSensitive ? needle : needle.toLocaleLowerCase();
  if (!matchWholeWords || CJK_PATTERN.test(target)) return haystack.includes(target);

  return new RegExp(`\\b${escapeRegExp(target)}\\b`, caseSensitive ? '' : 'i').test(rawHaystack);
}

function parseRegexKey(key: string): RegExp | null {
  const match = key.match(/^\/(.+)\/([dgimsuvy]*)$/);
  if (!match) return null;
  return new RegExp(match[1], match[2]);
}

function passesProbability(entry: WorldInfoEntry, scanBuffer: string): boolean {
  const probability = entry.probability ?? 100;
  if (probability >= 100) return true;
  if (probability <= 0) return false;
  return stablePercent(`${entry.id}:${scanBuffer.slice(-80)}`) < probability;
}

function stablePercent(text: string): number {
  let hash = 0;
  for (let i = 0; i < text.length; i += 1) {
    hash = (hash * 31 + text.charCodeAt(i)) >>> 0;
  }
  return hash % 100;
}

function extractKeywords(text: string, limit: number): string[] {
  const matches = text.match(/[A-Za-z][A-Za-z0-9_+-]{1,}|[\u3400-\u9fff]{2,}/g) ?? [];
  const words = matches
    .map(word => word.trim())
    .filter(word => word.length >= 2 && word.length <= 16)
    .filter(word => !STOP_WORDS.has(word));
  return unique(words).slice(0, limit);
}

function formatEntryForPrompt(entry: WorldInfoEntry & { matchedKeys?: string[] }): string {
  const matched = entry.matchedKeys?.length ? ` matched=${entry.matchedKeys.join('|')}` : '';
  return `- ${entry.title}${matched}: ${entry.content}`;
}

function compact(values: Array<string | number | null | undefined | false>): string[] {
  const parts: string[] = [];
  for (const value of values) {
    if (value == null || value === false) continue;
    if (typeof value === 'string') {
      parts.push(...value.split(/[、，,；;|\n]/));
    } else {
      parts.push(String(value));
    }
  }
  return parts.map(value => value.trim()).filter(Boolean);
}

function unique(values: string[]): string[] {
  return Array.from(new Set(values));
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
