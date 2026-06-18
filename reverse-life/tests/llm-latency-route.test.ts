import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSession, deleteSession, updateSession } from '../lib/game/db';

const mocks = vi.hoisted(() => ({
  callLLM: vi.fn(),
}));

vi.mock('@/lib/llm-client', () => ({
  callLLM: mocks.callLLM,
}));

describe('LLM route latency', () => {
  const originalEnv = {
    LLM_BASE_URL: process.env.LLM_BASE_URL,
    LLM_API_KEY: process.env.LLM_API_KEY,
    LLM_MODEL: process.env.LLM_MODEL,
  };

  beforeEach(() => {
    process.env.LLM_BASE_URL = 'https://example.test/v1';
    process.env.LLM_API_KEY = 'sk-test';
    process.env.LLM_MODEL = 'latency-test-model';
    mocks.callLLM.mockReset();
  });

  afterEach(() => {
    restoreEnv('LLM_BASE_URL', originalEnv.LLM_BASE_URL);
    restoreEnv('LLM_API_KEY', originalEnv.LLM_API_KEY);
    restoreEnv('LLM_MODEL', originalEnv.LLM_MODEL);
  });

  it('emits status feedback before a slow narrative model finishes', async () => {
    const session = await createSession('latency-status-user');
    await updateSession(session.id, {
      interaction_count: 9,
      game_state: 'past_route',
      current_chapter: 'come-from route',
    });

    let narrativeResolved = false;
    mocks.callLLM.mockImplementation(async (args: { user: string }) => {
      if (args.user.includes('抽取结构化信息') || args.user.includes('鎶藉彇')) {
        return JSON.stringify({
          evidence: [],
          persons: [],
          events: [],
          trait_signals: [],
        });
      }
      await sleep(200);
      narrativeResolved = true;
      return JSON.stringify({
        scene_text: '列车把下一段故事递到你手里。',
        next_action: 'ask',
        input_hint: '继续说一段真实经历。',
        feedback_type: 'scene_response',
      });
    });

    try {
      const { POST } = await import('../app/api/game/sessions/[id]/messages/route');
      const request = new NextRequest(`http://localhost/api/game/sessions/${session.id}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: '我后来才意识到那次转行很重要' }),
      });

      const response = await POST(request, { params: { id: session.id } });
      const status = await readUntilEvent(response, 'status');

      expect(status?.data?.message).toContain('列车员');
      expect(narrativeResolved).toBe(false);
      await sleep(250);
    } finally {
      await deleteSession(session.id);
    }
  });

  it('streams narrative text before slow extraction finishes', async () => {
    const session = await createSession('latency-user');
    await updateSession(session.id, {
      interaction_count: 9,
      game_state: 'past_route',
      current_chapter: 'come-from route',
    });

    let resolveExtraction: (value: string) => void = () => {};
    let extractionResolved = false;
    mocks.callLLM.mockImplementation(async (args: { user: string }) => {
      if (args.user.includes('抽取结构化信息')) {
        return new Promise<string>(resolve => {
          resolveExtraction = value => {
            extractionResolved = true;
            resolve(value);
          };
        });
      }
      return JSON.stringify({
        scene_text: '列车先把下一段故事递到你手里。',
        next_action: 'ask',
        input_hint: '继续说一段真实经历',
        feedback_type: 'scene_response',
      });
    });

    try {
      const { POST } = await import('../app/api/game/sessions/[id]/messages/route');
      const request = new NextRequest(`http://localhost/api/game/sessions/${session.id}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: '我后来才意识到那次转行很重要' }),
      });

      const response = await Promise.race([
        POST(request, { params: { id: session.id } }),
        sleep(50).then(() => null),
      ]);

      expect(response).not.toBeNull();
      expect(extractionResolved).toBe(false);

      const firstText = await readUntilEvent(response as Response, 'text_delta');
      expect(firstText?.data).toContain('列车');
      expect(extractionResolved).toBe(false);

      resolveExtraction(JSON.stringify({
        evidence: [],
        persons: [],
        events: [],
        trait_signals: [],
      }));
    } finally {
      await deleteSession(session.id);
    }
  });
});

function restoreEnv(key: string, value: string | undefined) {
  if (value == null) {
    delete process.env[key];
  } else {
    process.env[key] = value;
  }
}

async function readUntilEvent(response: Response, eventType: string): Promise<any> {
  const reader = response.body?.getReader();
  if (!reader) throw new Error('response body missing');

  const decoder = new TextDecoder();
  let buffer = '';
  const deadline = Date.now() + 1000;

  while (Date.now() < deadline) {
    const read = await Promise.race([
      reader.read(),
      sleep(50).then(() => null),
    ]);
    if (!read) continue;
    if (read.done) break;

    buffer += decoder.decode(read.value, { stream: true });
    let boundary;
    while ((boundary = buffer.indexOf('\n\n')) >= 0) {
      const block = buffer.slice(0, boundary);
      buffer = buffer.slice(boundary + 2);
      const line = block.split('\n').find(item => item.startsWith('data: '));
      if (!line) continue;
      const event = JSON.parse(line.slice(6));
      if (event.type === eventType) return event;
    }
  }

  throw new Error(`SSE event not received: ${eventType}`);
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}
