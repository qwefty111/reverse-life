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
