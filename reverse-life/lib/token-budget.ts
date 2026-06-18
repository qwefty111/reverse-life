/**
 * Approximate token budgeting for prompt assembly.
 *
 * Adapted from SillyTavern's AGPL-3.0 tokenizer fallback
 * (`public/scripts/tokenizers.js` and `src/endpoints/tokenizers.js`):
 * both use a byte-length guesstimate with BYTES_PER_TOKEN = 3.35 when an
 * exact tokenizer is unavailable. 《回程》 keeps this deterministic fallback
 * server-side so content and prompt reviews can audit the same estimate.
 */

export const BYTES_PER_TOKEN = 3.35;

export interface TokenBudgetSettings {
  maxTokens: number;
  reservedOutputTokens?: number;
  warningTokenThreshold?: number;
  dangerTokenThreshold?: number;
  strategy?: 'report_only' | 'skip_optional';
}

export interface TokenBudgetSegment {
  id: string;
  text: string;
  protected?: boolean;
  optional?: boolean;
}

export interface TokenBudgetReport {
  limitTokens: number;
  reservedOutputTokens: number;
  inputLimitTokens: number;
  usedTokens: number;
  status: 'ok' | 'warning' | 'danger' | 'overflow';
  includedSegments: string[];
  skippedSegments: string[];
}

const encoder = new TextEncoder();

export function estimateTokens(text: string): number {
  if (!text) return 0;
  return Math.ceil(encoder.encode(text).length / BYTES_PER_TOKEN);
}

export function truncateToTokenBudget(text: string, maxTokens: number): string {
  if (maxTokens <= 0 || estimateTokens(text) <= maxTokens) return text;

  let low = 0;
  let high = text.length;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (estimateTokens(text.slice(0, mid)) <= maxTokens) {
      low = mid;
    } else {
      high = mid - 1;
    }
  }
  return text.slice(0, low).trimEnd();
}

export function fitSegmentsToBudget(
  segments: TokenBudgetSegment[],
  settings: TokenBudgetSettings,
): { text: string; report: TokenBudgetReport } {
  const reservedOutputTokens = Math.max(0, settings.reservedOutputTokens ?? 800);
  const limitTokens = Math.max(1, settings.maxTokens);
  const inputLimitTokens = Math.max(1, limitTokens - reservedOutputTokens);
  const strategy = settings.strategy ?? 'skip_optional';
  const warningTokenThreshold = settings.warningTokenThreshold ?? Math.floor(inputLimitTokens * 0.8);
  const dangerTokenThreshold = settings.dangerTokenThreshold ?? Math.floor(inputLimitTokens * 0.95);

  const included: TokenBudgetSegment[] = [];
  const skippedSegments: string[] = [];
  let usedTokens = 0;

  for (const segment of segments) {
    const cost = estimateTokens(segment.text);
    const mustKeep = Boolean(segment.protected);
    const canSkip = strategy === 'skip_optional' && (segment.optional || !mustKeep);

    if (!mustKeep && canSkip && usedTokens + cost > inputLimitTokens) {
      skippedSegments.push(segment.id);
      continue;
    }

    included.push(segment);
    usedTokens += cost;
  }

  const status = usedTokens > inputLimitTokens
    ? 'overflow'
    : usedTokens >= dangerTokenThreshold
      ? 'danger'
      : usedTokens >= warningTokenThreshold
        ? 'warning'
        : 'ok';

  return {
    text: included.map(segment => segment.text).filter(Boolean).join('\n\n'),
    report: {
      limitTokens,
      reservedOutputTokens,
      inputLimitTokens,
      usedTokens,
      status,
      includedSegments: included.map(segment => segment.id),
      skippedSegments,
    },
  };
}
