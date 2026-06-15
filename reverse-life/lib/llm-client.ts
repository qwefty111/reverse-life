import type { Settings } from './types';

/**
 * Best-effort 写 llm_traces 记录。
 * 动态 import getDb 避免循环依赖；任何失败都静默吞掉——trace 不能阻断主叙事流程。
 */
async function persistTrace(params: {
  traceId: string;
  sessionId?: string;
  flowVersionId?: string;
  contentNodeId?: string;
  promptVersionId?: string;
  model: string;
  status: 'success' | 'error';
  latencyMs: number;
  tokenCount?: number;
  errorMessage?: string;
}): Promise<void> {
  try {
    const { getDb } = await import('./db');
    const db = await getDb();
    db._raw.run(
      `INSERT INTO llm_traces (id, session_id, flow_version_id, content_node_id, prompt_version_id, model, status, latency_ms, token_count, error_message)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        params.traceId,
        params.sessionId ?? null,
        params.flowVersionId ?? null,
        params.contentNodeId ?? null,
        params.promptVersionId ?? null,
        params.model,
        params.status,
        params.latencyMs,
        params.tokenCount ?? null,
        (params.errorMessage ?? '').slice(0, 500) || null,
      ],
    );
    db._persist();
  } catch {
    // trace 写入失败不应影响主流程
  }
}

function generateTraceId(): string {
  return `trace_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export type LlmProviderId =
  | 'openai'
  | 'openrouter'
  | 'deepseek'
  | 'moonshot'
  | 'zhipu'
  | 'dashscope'
  | 'siliconflow'
  | 'custom';

export interface LlmProviderProfile {
  id: LlmProviderId;
  label: string;
  defaultBaseUrl: string;
  openAiCompatible: true;
  defaultHeaders?: Record<string, string>;
  notes?: string;
}

export interface LlmProviderOptions {
  provider?: LlmProviderId | string;
  providerOrder?: string[];
  allowFallbacks?: boolean;
  quantizations?: string[];
  routeFallback?: boolean;
  includeReasoning?: boolean;
  maxTokens?: number;
  seed?: number;
  responseFormat?: Record<string, unknown>;
  extraHeaders?: Record<string, string>;
  extraBody?: Record<string, unknown>;
}

export interface CallLLMArgs {
  settings: Settings;
  system: string;
  user: string;
  fetchImpl?: typeof fetch;
  temperature?: number;
  timeoutMs?: number;
  maxRetries?: number;
  providerOptions?: LlmProviderOptions;
  /** 追踪上下文，用于写 llm_traces 表。全部可选。 */
  trace?: {
    sessionId?: string;
    contentNodeId?: string;
    flowVersionId?: string;
    promptVersionId?: string;
    /** 调用用途标签：narrative / extraction / repair / chapter / transfer / route_simulator / other */
    purpose?: string;
  };
}

export interface BuiltLLMRequest {
  url: string;
  headers: Record<string, string>;
  body: Record<string, unknown>;
  provider: LlmProviderProfile;
}

export interface CallLLMResult {
  content: string;
  provider: LlmProviderId;
  endpoint: string;
  model: string;
  attempts: number;
  latencyMs: number;
  usage?: unknown;
  /** 本次调用的 trace 记录 id（即使写库失败也会返回，便于关联日志） */
  traceId?: string;
}

/**
 * OpenAI-compatible provider routing.
 *
 * Adapted from SillyTavern's AGPL-3.0 chat-completions backend:
 * provider source selection, OpenRouter request headers, provider order,
 * fallback route controls, and provider-specific body extensions.
 */
export const LLM_PROVIDER_PROFILES: Record<LlmProviderId, LlmProviderProfile> = {
  openai: {
    id: 'openai',
    label: 'OpenAI',
    defaultBaseUrl: 'https://api.openai.com/v1',
    openAiCompatible: true,
  },
  openrouter: {
    id: 'openrouter',
    label: 'OpenRouter',
    defaultBaseUrl: 'https://openrouter.ai/api/v1',
    openAiCompatible: true,
    defaultHeaders: {
      'HTTP-Referer': process.env.APP_PUBLIC_URL ?? 'http://localhost:3000',
      'X-Title': 'Huicheng',
    },
    notes: 'Supports provider order, provider fallback and quantization filters.',
  },
  deepseek: {
    id: 'deepseek',
    label: 'DeepSeek',
    defaultBaseUrl: 'https://api.deepseek.com/v1',
    openAiCompatible: true,
  },
  moonshot: {
    id: 'moonshot',
    label: 'Moonshot/Kimi',
    defaultBaseUrl: 'https://api.moonshot.cn/v1',
    openAiCompatible: true,
  },
  zhipu: {
    id: 'zhipu',
    label: 'Zhipu GLM',
    defaultBaseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    openAiCompatible: true,
  },
  dashscope: {
    id: 'dashscope',
    label: 'DashScope/Tongyi',
    defaultBaseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    openAiCompatible: true,
  },
  siliconflow: {
    id: 'siliconflow',
    label: 'SiliconFlow',
    defaultBaseUrl: 'https://api.siliconflow.cn/v1',
    openAiCompatible: true,
  },
  custom: {
    id: 'custom',
    label: 'Custom OpenAI-Compatible',
    defaultBaseUrl: '',
    openAiCompatible: true,
  },
};

const PROVIDER_ALIASES: Record<string, LlmProviderId> = {
  glm: 'zhipu',
  bigmodel: 'zhipu',
  kimi: 'moonshot',
  tongyi: 'dashscope',
  qwen: 'dashscope',
  alibaba: 'dashscope',
};

/**
 * 构建 OpenAI-compatible `/chat/completions` 请求。
 * 兼容 GLM / 通义 / Kimi / DeepSeek / OpenAI / OpenRouter 等供应商。
 * key 仅在服务端使用，浏览器永不接触。
 *
 * 该函数不发起网络请求，便于后台审计和单元测试。
 */
export function buildLLMRequest(args: Omit<CallLLMArgs, 'fetchImpl' | 'timeoutMs' | 'maxRetries'>): BuiltLLMRequest {
  const {
    settings,
    system,
    user,
    temperature = settings.temperature ?? 0.7,
    providerOptions: rawProviderOptions = {},
  } = args;
  const providerOptions = mergeProviderOptions(providerOptionsFromEnv(), rawProviderOptions);
  const provider = resolveProvider(settings, providerOptions.provider);
  const baseUrl = (settings.base_url || provider.defaultBaseUrl).replace(/\/+$/, '');
  const url = `${baseUrl}/chat/completions`;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(provider.defaultHeaders ?? {}),
    ...(providerOptions.extraHeaders ?? {}),
  };
  if (settings.api_key) {
    headers.Authorization = `Bearer ${settings.api_key}`;
  }

  const body: Record<string, unknown> = stripUndefined({
    model: settings.model,
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: user },
    ],
    temperature,
    max_tokens: providerOptions.maxTokens,
    seed: providerOptions.seed,
    response_format: providerOptions.responseFormat,
    ...(providerOptions.extraBody ?? {}),
  });

  applyProviderBody(provider.id, body, providerOptions);

  return {
    url,
    headers,
    body,
    provider,
  };
}

/**
 * 调用 OpenAI-compatible LLM，并返回可观测元数据。
 * 内置：超时（默认 60s）、重试（默认 1 次）、错误信息截断。
 */
export async function callLLMWithTrace(args: CallLLMArgs): Promise<CallLLMResult> {
  const {
    settings,
    fetchImpl = fetch,
    timeoutMs = 60_000,
    maxRetries = 1,
  } = args;
  const request = buildLLMRequest(args);
  const startedAt = Date.now();
  const traceId = generateTraceId();
  const traceCtx = args.trace;

  let lastErr: Error | null = null;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetchImpl(request.url, {
        method: 'POST',
        headers: request.headers,
        body: JSON.stringify(request.body),
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (!res.ok) {
        const txt = await res.text().catch(() => '');
        // 5xx 可重试，4xx 不重试
        if (res.status >= 500 && attempt < maxRetries) {
          lastErr = new Error(`LLM ${request.provider.id} ${res.status} ${txt}`.slice(0, 300));
          await sleep(800 * (attempt + 1));
          continue;
        }
        const errMsg = `LLM request failed [${request.provider.id}]: ${res.status} ${txt}`.slice(0, 500);
        await persistTrace({
          traceId, sessionId: traceCtx?.sessionId, flowVersionId: traceCtx?.flowVersionId,
          contentNodeId: traceCtx?.contentNodeId, promptVersionId: traceCtx?.promptVersionId,
          model: settings.model, status: 'error', latencyMs: Date.now() - startedAt, errorMessage: errMsg,
        });
        throw new Error(errMsg);
      }

      const data: any = await res.json();
      const content = extractAssistantContent(data);
      if (typeof content !== 'string') {
        const errMsg = 'LLM response missing content (no choices[0].message.content)';
        await persistTrace({
          traceId, sessionId: traceCtx?.sessionId, flowVersionId: traceCtx?.flowVersionId,
          contentNodeId: traceCtx?.contentNodeId, promptVersionId: traceCtx?.promptVersionId,
          model: settings.model, status: 'error', latencyMs: Date.now() - startedAt, errorMessage: errMsg,
        });
        throw new Error(errMsg);
      }

      const usage = data?.usage;
      const tokenCount = typeof usage?.total_tokens === 'number' ? usage.total_tokens : undefined;
      // 成功：写 trace 并返回（不 await 阻塞——异步 fire-and-forject 即可，但为测试可观测性这里 await）
      await persistTrace({
        traceId, sessionId: traceCtx?.sessionId, flowVersionId: traceCtx?.flowVersionId,
        contentNodeId: traceCtx?.contentNodeId, promptVersionId: traceCtx?.promptVersionId,
        model: settings.model, status: 'success', latencyMs: Date.now() - startedAt, tokenCount,
      });

      return {
        content,
        provider: request.provider.id,
        endpoint: request.url,
        model: settings.model,
        attempts: attempt + 1,
        latencyMs: Date.now() - startedAt,
        usage,
        traceId,
      };
    } catch (e: any) {
      clearTimeout(timer);
      if (e.name === 'AbortError') {
        lastErr = new Error(`LLM 请求超时 [${request.provider.id}]（${timeoutMs / 1000}s）`);
      } else {
        lastErr = e;
      }
      // 网络错误可重试
      if (attempt < maxRetries && (e.name === 'AbortError' || isNetworkError(e))) {
        await sleep(800 * (attempt + 1));
        continue;
      }
      // 最终失败（重试耗尽或不可重试）：写 error trace 再抛
      await persistTrace({
        traceId, sessionId: traceCtx?.sessionId, flowVersionId: traceCtx?.flowVersionId,
        contentNodeId: traceCtx?.contentNodeId, promptVersionId: traceCtx?.promptVersionId,
        model: settings.model, status: 'error', latencyMs: Date.now() - startedAt,
        errorMessage: lastErr?.message,
      });
      throw lastErr;
    }
  }
  // 循环正常退出（重试耗尽）
  await persistTrace({
    traceId, sessionId: traceCtx?.sessionId, flowVersionId: traceCtx?.flowVersionId,
    contentNodeId: traceCtx?.contentNodeId, promptVersionId: traceCtx?.promptVersionId,
    model: settings.model, status: 'error', latencyMs: Date.now() - startedAt,
    errorMessage: lastErr?.message,
  });
  throw lastErr ?? new Error('LLM 调用失败');
}

export async function callLLM(args: CallLLMArgs): Promise<string> {
  return (await callLLMWithTrace(args)).content;
}

export function resolveProvider(settings: Settings, requestedProvider?: string): LlmProviderProfile {
  const normalized = normalizeProviderId(requestedProvider ?? settings.provider ?? inferProviderFromBaseUrl(settings.base_url));
  return LLM_PROVIDER_PROFILES[normalized] ?? LLM_PROVIDER_PROFILES.custom;
}

function normalizeProviderId(provider: string | undefined): LlmProviderId {
  const raw = String(provider ?? 'custom').trim().toLowerCase();
  const aliased = PROVIDER_ALIASES[raw] ?? raw;
  return isKnownProvider(aliased) ? aliased : 'custom';
}

function isKnownProvider(provider: string): provider is LlmProviderId {
  return Object.prototype.hasOwnProperty.call(LLM_PROVIDER_PROFILES, provider);
}

function inferProviderFromBaseUrl(baseUrl: string): LlmProviderId {
  try {
    const host = new URL(baseUrl).hostname.toLowerCase();
    if (host.includes('openrouter.ai')) return 'openrouter';
    if (host.includes('deepseek.com')) return 'deepseek';
    if (host.includes('moonshot')) return 'moonshot';
    if (host.includes('bigmodel.cn')) return 'zhipu';
    if (host.includes('dashscope.aliyuncs.com')) return 'dashscope';
    if (host.includes('siliconflow')) return 'siliconflow';
    if (host.includes('api.openai.com')) return 'openai';
  } catch {
    return 'custom';
  }
  return 'custom';
}

function applyProviderBody(
  provider: LlmProviderId,
  body: Record<string, unknown>,
  options: LlmProviderOptions,
): void {
  if (provider !== 'openrouter') return;

  body.reasoning = {
    exclude: !Boolean(options.includeReasoning),
  };

  if (Array.isArray(options.providerOrder) && options.providerOrder.length > 0) {
    body.provider = {
      allow_fallbacks: options.allowFallbacks ?? true,
      order: options.providerOrder,
    };
  }

  if (Array.isArray(options.quantizations) && options.quantizations.length > 0) {
    const providerOptions = typeof body.provider === 'object' && body.provider !== null
      ? body.provider as Record<string, unknown>
      : {};
    providerOptions.quantizations = options.quantizations;
    body.provider = providerOptions;
  }

  if (options.routeFallback) {
    body.route = 'fallback';
  }
}

function extractAssistantContent(data: any): string | null {
  const content = data?.choices?.[0]?.message?.content;
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map(part => typeof part?.text === 'string' ? part.text : '')
      .filter(Boolean)
      .join('');
  }
  return null;
}

function stripUndefined<T extends Record<string, unknown>>(value: T): T {
  return Object.fromEntries(
    Object.entries(value).filter(([, item]) => item !== undefined),
  ) as T;
}

function providerOptionsFromEnv(): LlmProviderOptions {
  const providerOrder = parseCsv(process.env.LLM_OPENROUTER_PROVIDER_ORDER);
  const quantizations = parseCsv(process.env.LLM_OPENROUTER_QUANTIZATIONS);
  const allowFallbacks = parseBooleanEnv(process.env.LLM_OPENROUTER_ALLOW_FALLBACKS);
  return {
    ...(providerOrder.length > 0 ? { providerOrder } : {}),
    ...(quantizations.length > 0 ? { quantizations } : {}),
    ...(allowFallbacks == null ? {} : { allowFallbacks }),
  };
}

function mergeProviderOptions(base: LlmProviderOptions, override: LlmProviderOptions): LlmProviderOptions {
  return {
    ...base,
    ...override,
    providerOrder: override.providerOrder ?? base.providerOrder,
    quantizations: override.quantizations ?? base.quantizations,
    extraHeaders: {
      ...(base.extraHeaders ?? {}),
      ...(override.extraHeaders ?? {}),
    },
    extraBody: {
      ...(base.extraBody ?? {}),
      ...(override.extraBody ?? {}),
    },
  };
}

function parseCsv(value: string | undefined): string[] {
  if (!value) return [];
  return value.split(',').map(item => item.trim()).filter(Boolean);
}

function parseBooleanEnv(value: string | undefined): boolean | undefined {
  if (value == null || value === '') return undefined;
  return !['0', 'false', 'no', 'off'].includes(value.toLowerCase());
}

function sleep(ms: number): Promise<void> {
  return new Promise(r => setTimeout(r, ms));
}

function isNetworkError(e: any): boolean {
  const msg = String(e?.message ?? '');
  return /ECONNRESET|ETIMEDOUT|ENOTFOUND|fetch failed|network|socket/i.test(msg);
}
