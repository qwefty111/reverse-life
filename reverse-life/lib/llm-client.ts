import type { Settings } from './types';

export interface CallLLMArgs {
  settings: Settings;
  system: string;
  user: string;
  fetchImpl?: typeof fetch;
  temperature?: number;
}

/**
 * 调用 OpenAI 兼容的 /v1/chat/completions 端点。
 * 兼容 GLM / 通义 / Kimi / DeepSeek / OpenAI 等，只需改 base_url。
 * key 仅在服务端使用，浏览器永不接触。
 */
export async function callLLM(args: CallLLMArgs): Promise<string> {
  const { settings, system, user, temperature = 0.7, fetchImpl = fetch } = args;
  const url = settings.base_url.replace(/\/+$/, '') + '/chat/completions';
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
    throw new Error(`LLM request failed: ${res.status} ${txt}`.slice(0, 500));
  }
  const data: any = await res.json();
  const content = data?.choices?.[0]?.message?.content;
  if (typeof content !== 'string') {
    throw new Error('LLM response missing content (no choices[0].message.content)');
  }
  return content;
}
