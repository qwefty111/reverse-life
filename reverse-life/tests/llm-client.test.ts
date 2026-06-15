import { describe, it, expect, vi } from 'vitest';
import { buildLLMRequest, callLLM, callLLMWithTrace, resolveProvider } from '../lib/llm-client';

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

  it('returns trace metadata without changing response content', async () => {
    const fakeFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        choices: [{ message: { content: '叙事继续' } }],
        usage: { prompt_tokens: 10, completion_tokens: 5 },
      }),
    });

    const result = await callLLMWithTrace({
      settings: { base_url: 'https://api.deepseek.com/v1', api_key: 'sk-x', model: 'deepseek-chat' },
      system: 'system',
      user: 'user',
      fetchImpl: fakeFetch as any,
    });

    expect(result.content).toBe('叙事继续');
    expect(result.provider).toBe('deepseek');
    expect(result.endpoint).toBe('https://api.deepseek.com/v1/chat/completions');
    expect(result.attempts).toBe(1);
    expect(result.usage).toEqual({ prompt_tokens: 10, completion_tokens: 5 });
  });

  it('returns a traceId on success', async () => {
    const fakeFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        choices: [{ message: { content: 'ok' } }],
        usage: { total_tokens: 42 },
      }),
    });
    const result = await callLLMWithTrace({
      settings: { base_url: 'https://api.x.com/v1', api_key: 'k', model: 'm' },
      system: '', user: '',
      fetchImpl: fakeFetch as any,
      trace: { sessionId: 'sess_test', contentNodeId: 'narrative.parallel_life', purpose: 'narrative' },
    });
    expect(result.traceId).toBeTruthy();
    expect(typeof result.traceId).toBe('string');
    expect(result.traceId!.startsWith('trace_')).toBe(true);
  });

  it('survives trace persistence failure without blocking the call', async () => {
    // trace 写库是 best-effort：即使 getDb 失败（如无 DB 环境），主调用仍应成功返回
    const fakeFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ choices: [{ message: { content: 'ok' } }] }),
    });
    const result = await callLLMWithTrace({
      settings: { base_url: 'https://api.x.com/v1', api_key: 'k', model: 'm' },
      system: '', user: '',
      fetchImpl: fakeFetch as any,
      trace: { sessionId: 'sess_test' },
    });
    // 即使 persistTrace 内部 import getDb 可能失败，主调用结果不受影响
    expect(result.content).toBe('ok');
    expect(result.traceId).toBeTruthy();
  });

  it('strips trailing slash from base_url', async () => {
    const fakeFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ choices: [{ message: { content: 'x' } }] }),
    });
    await callLLM({
      settings: { base_url: 'https://api.x.com/v1/', api_key: 'k', model: 'm' },
      system: '', user: '', fetchImpl: fakeFetch as any,
    });
    expect(fakeFetch).toHaveBeenCalledWith(
      'https://api.x.com/v1/chat/completions',
      expect.any(Object)
    );
  });

  it('builds OpenRouter request headers and provider routing body', () => {
    const request = buildLLMRequest({
      settings: {
        provider: 'openrouter',
        base_url: 'https://openrouter.ai/api/v1/',
        api_key: 'sk-or',
        model: 'anthropic/claude-sonnet-4',
      },
      system: 'system',
      user: 'user',
      providerOptions: {
        providerOrder: ['Anthropic', 'Google'],
        allowFallbacks: false,
        quantizations: ['bf16'],
        routeFallback: true,
        includeReasoning: true,
      },
    });

    expect(request.provider.id).toBe('openrouter');
    expect(request.url).toBe('https://openrouter.ai/api/v1/chat/completions');
    expect(request.headers).toEqual(expect.objectContaining({
      Authorization: 'Bearer sk-or',
      'HTTP-Referer': expect.any(String),
      'X-Title': 'Huicheng',
    }));
    expect(request.body).toEqual(expect.objectContaining({
      provider: {
        allow_fallbacks: false,
        order: ['Anthropic', 'Google'],
        quantizations: ['bf16'],
      },
      route: 'fallback',
      reasoning: { exclude: false },
    }));
  });

  it('infers provider from base_url and supports provider aliases', () => {
    expect(resolveProvider({
      base_url: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
      api_key: 'k',
      model: 'qwen-plus',
    }).id).toBe('dashscope');

    expect(resolveProvider({
      provider: 'kimi',
      base_url: 'https://api.moonshot.cn/v1',
      api_key: 'k',
      model: 'moonshot-v1-8k',
    }).id).toBe('moonshot');
  });

  it('throws on non-ok response with status', async () => {
    const fakeFetch = vi.fn().mockResolvedValue({
      ok: false, status: 401, text: async () => 'unauthorized',
    });
    await expect(callLLM({
      settings: { base_url: 'https://api.x.com/v1', api_key: 'bad', model: 'm' },
      system: '', user: '', fetchImpl: fakeFetch as any,
    })).rejects.toThrow(/401/);
  });

  it('throws when response missing choices', async () => {
    const fakeFetch = vi.fn().mockResolvedValue({
      ok: true, json: async () => ({ error: 'bad model' }),
    });
    await expect(callLLM({
      settings: { base_url: 'https://api.x.com/v1', api_key: 'k', model: 'm' },
      system: '', user: '', fetchImpl: fakeFetch as any,
    })).rejects.toThrow(/content/);
  });
});
