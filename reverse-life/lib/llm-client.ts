import type { Settings } from './types';

export interface CallLLMArgs {
  settings: Settings;
  system: string;
  user: string;
  fetchImpl?: typeof fetch;
  temperature?: number;
  timeoutMs?: number;
  maxRetries?: number;
}

/**
 * 调用 OpenAI 兼容的 /v1/chat/completions 端点。
 * 兼容 GLM / 通义 / Kimi / DeepSeek / OpenAI 等，只需改 base_url。
 * key 仅在服务端使用，浏览器永不接触。
 *
 * 内置：超时（默认 60s）、重试（默认 1 次）、错误信息截断。
 */
export async function callLLM(args: CallLLMArgs): Promise<string> {
  const {
    settings, system, user, temperature = 0.7, fetchImpl = fetch,
    timeoutMs = 60_000, maxRetries = 1,
  } = args;
  const url = settings.base_url.replace(/\/+$/, '') + '/chat/completions';

  let lastErr: Error | null = null;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    // 超时控制
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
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
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (!res.ok) {
        const txt = await res.text().catch(() => '');
        // 5xx 可重试，4xx 不重试
        if (res.status >= 500 && attempt < maxRetries) {
          lastErr = new Error(`LLM ${res.status} ${txt}`.slice(0, 300));
          await sleep(800 * (attempt + 1));
          continue;
        }
        throw new Error(`LLM request failed: ${res.status} ${txt}`.slice(0, 500));
      }

      const data: any = await res.json();
      const content = data?.choices?.[0]?.message?.content;
      if (typeof content !== 'string') {
        throw new Error('LLM response missing content (no choices[0].message.content)');
      }
      return content;
    } catch (e: any) {
      clearTimeout(timer);
      if (e.name === 'AbortError') {
        lastErr = new Error(`LLM 请求超时（${timeoutMs / 1000}s）`);
      } else {
        lastErr = e;
      }
      // 网络错误可重试
      if (attempt < maxRetries && (e.name === 'AbortError' || isNetworkError(e))) {
        await sleep(800 * (attempt + 1));
        continue;
      }
      throw lastErr;
    }
  }
  throw lastErr ?? new Error('LLM 调用失败');
}

function sleep(ms: number): Promise<void> {
  return new Promise(r => setTimeout(r, ms));
}

function isNetworkError(e: any): boolean {
  const msg = String(e?.message ?? '');
  return /ECONNRESET|ETIMEDOUT|ENOTFOUND|fetch failed|network|socket/i.test(msg);
}
