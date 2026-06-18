import { getDb, type Db } from './db';
import type { SqlValue } from 'sql.js';
import { LLM_PROVIDER_PROFILES, resolveProvider } from './llm-client';
import { contentReadinessReport } from './game/content';
import {
  composePromptSlots,
  createNarrativePromptSlots,
  defaultNarrativePromptOrder,
  type PromptSlot,
} from './game/prompt-manager';
import { buildRuntimePromptInjections, promptBudgetSettingsFromEnv } from './game/engine';
import { estimateTokens } from './token-budget';

export interface PromptSlotAuditRow {
  identifier: string;
  name: string;
  source: string;
  role: string;
  enabled: boolean;
  protected: boolean;
  order: number;
  tokenEstimate: number;
}

export interface AdminDashboardData {
  generatedAt: string;
  content: ReturnType<typeof contentReadinessReport>;
  gates: Array<{ key: string; label: string; status: string; severity: 'pass' | 'warn' | 'block' }>;
  counts: {
    sessions: number;
    messages: number;
    contentNodes: number;
    supportOpen: number;
    orders: number;
    entitlements: number;
    auditLogs: number;
    paymentEventsUnprocessed: number;
  };
  prompt: {
    version: string;
    activeSlots: string[];
    disabledSlots: string[];
    injections: string[];
    tokenEstimate: number;
    budgetStatus: string | null;
    budgetUsed: number;
    budgetLimit: number | null;
    protectedSlots: string[];
    sourceBreakdown: Array<{ source: string; count: number }>;
    slotRows: PromptSlotAuditRow[];
    missingOrderEntries: string[];
    unlistedSlots: string[];
    skippedSegments: string[];
  };
  llm: {
    currentProvider: string | null;
    currentModel: string | null;
    apiKeySet: boolean;
    providers: Array<{ id: string; label: string }>;
  };
  recentSupportReports: Array<Record<string, unknown>>;
  orderStats: Array<{ status: string; count: number }>;
}

export async function loadAdminDashboardData(db?: Db): Promise<AdminDashboardData> {
  const activeDb = db ?? await getDb();
  const content = contentReadinessReport();
  const settings = activeDb.getSettings();
  const activeProvider = settings ? resolveProvider(settings) : null;
  const promptPreview = buildPromptPreview();
  const promptSlotRows = buildPromptSlotAuditRows(promptPreview);
  const paymentConfigured = Boolean(process.env.PAYMENT_PROVIDER);

  return {
    generatedAt: new Date().toISOString(),
    content,
    gates: [
      {
        key: 'content_review',
        label: '内容机器检查',
        status: content.approved_for_commercial_content_review ? 'passed' : 'blocked',
        severity: content.approved_for_commercial_content_review ? 'pass' : 'block',
      },
      {
        key: 'prompt_audit',
        label: 'Prompt 注入审计',
        status: promptPreview.budget?.status ?? 'ok',
        severity: promptPreview.budget?.status === 'overflow' ? 'block' : 'pass',
      },
      {
        key: 'payment_provider',
        label: '支付提供方',
        status: paymentConfigured ? 'provider_configured' : 'not_configured',
        severity: paymentConfigured ? 'pass' : 'block',
      },
      {
        key: 'account_system',
        label: '账号与匿名转正',
        status: 'planned',
        severity: 'block',
      },
      {
        key: 'production_database',
        label: '生产数据库',
        status: 'sqlite_prototype',
        severity: 'block',
      },
      {
        key: 'legal_review',
        label: '大陆合规评估',
        status: 'requires_legal_review',
        severity: 'block',
      },
    ],
    counts: {
      sessions: readCount(activeDb, 'game_sessions'),
      messages: readCount(activeDb, 'messages'),
      contentNodes: content.node_count,
      supportOpen: readScalar(activeDb, "SELECT COUNT(*) AS value FROM support_reports WHERE status = 'open'"),
      orders: readCount(activeDb, 'orders'),
      entitlements: readCount(activeDb, 'entitlements'),
      auditLogs: readCount(activeDb, 'audit_logs'),
      paymentEventsUnprocessed: readScalar(activeDb, 'SELECT COUNT(*) AS value FROM payment_events WHERE processed = 0'),
    },
    prompt: {
      version: '2026-06-server-slots',
      activeSlots: promptPreview.activeSlots.map(slot => slot.identifier),
      disabledSlots: promptPreview.disabledSlots.map(slot => slot.identifier),
      injections: promptPreview.injections.map(injection => injection.key),
      tokenEstimate: promptPreview.tokenEstimate,
      budgetStatus: promptPreview.budget?.status ?? null,
      budgetUsed: promptPreview.budget?.usedTokens ?? promptPreview.tokenEstimate,
      budgetLimit: promptPreview.budget?.inputLimitTokens ?? null,
      protectedSlots: promptSlotRows.filter(slot => slot.protected).map(slot => slot.identifier),
      sourceBreakdown: summarizePromptSources(promptSlotRows),
      slotRows: promptSlotRows,
      missingOrderEntries: promptPreview.missingOrderEntries,
      unlistedSlots: promptPreview.unlistedSlots,
      skippedSegments: promptPreview.budget?.skippedSegments ?? [],
    },
    llm: {
      currentProvider: activeProvider?.id ?? null,
      currentModel: settings?.model ?? null,
      apiKeySet: Boolean(settings?.api_key),
      providers: Object.values(LLM_PROVIDER_PROFILES).map(provider => ({
        id: provider.id,
        label: provider.label,
      })),
    },
    recentSupportReports: readRows(
      activeDb,
      `SELECT id, report_type, status, session_id, user_key, created_at
       FROM support_reports ORDER BY id DESC LIMIT 6`,
    ),
    orderStats: readRows(
      activeDb,
      'SELECT status, COUNT(*) AS count FROM orders GROUP BY status ORDER BY status ASC',
    ).map(row => ({ status: String(row.status), count: Number(row.count) })),
  };
}

function buildPromptPreview() {
  const variables = {
    sessionSummary: '{{sessionSummary}}',
    infoStats: '{{infoStats}}',
    worldInfoSummary: '{{worldInfoSummary}}',
    worldInfoBlock: '{{worldInfoBlock}}',
    dynamicRules: '{{dynamicRules}}',
  };

  return composePromptSlots(
    createNarrativePromptSlots(variables),
    defaultNarrativePromptOrder(),
    variables,
    {
      injections: buildRuntimePromptInjections({
        session: { game_state: 'current_carriage' },
      } as any),
      trigger: 'current_carriage',
      budget: promptBudgetSettingsFromEnv(),
    },
  );
}

function buildPromptSlotAuditRows(promptPreview: ReturnType<typeof buildPromptPreview>): PromptSlotAuditRow[] {
  const byId = new Map<string, PromptSlot>();
  for (const slot of [...promptPreview.activeSlots, ...promptPreview.disabledSlots]) {
    byId.set(slot.identifier, slot);
  }

  return Array.from(byId.values())
    .sort((a, b) => a.order - b.order || a.identifier.localeCompare(b.identifier))
    .map(slot => ({
      identifier: slot.identifier,
      name: slot.name,
      source: slot.source,
      role: slot.role,
      enabled: promptPreview.activeSlots.some(active => active.identifier === slot.identifier),
      protected: isProtectedPromptSlot(slot),
      order: slot.order,
      tokenEstimate: estimateTokens(slot.content),
    }));
}

function isProtectedPromptSlot(slot: PromptSlot): boolean {
  return Boolean(slot.forbidOverrides || (slot.systemPrompt && slot.source !== 'world_info' && slot.source !== 'extension'));
}

function summarizePromptSources(rows: PromptSlotAuditRow[]): Array<{ source: string; count: number }> {
  const counts = new Map<string, number>();
  for (const row of rows) {
    counts.set(row.source, (counts.get(row.source) ?? 0) + 1);
  }
  return Array.from(counts.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([source, count]) => ({ source, count }));
}

function readCount(db: Db, table: string): number {
  return readScalar(db, `SELECT COUNT(*) AS value FROM ${table}`);
}

function readScalar(db: Db, sql: string, params: SqlValue[] = []): number {
  const rows = readRows(db, sql, params);
  return Number(rows[0]?.value ?? 0);
}

function readRows(db: Db, sql: string, params: SqlValue[] = []): Array<Record<string, unknown>> {
  const res = db._raw.exec(sql, params);
  if (res.length === 0) return [];

  const { columns, values } = res[0];
  return values.map(row => {
    const obj: Record<string, unknown> = {};
    columns.forEach((column, index) => {
      obj[column] = row[index];
    });
    return obj;
  });
}
