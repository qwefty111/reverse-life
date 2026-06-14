import { describe, it, expect, beforeEach } from 'vitest';
import { createDb, settingsSchema, fragmentSchema } from '../src/lib/db';

describe('db', () => {
  let db: Awaited<ReturnType<typeof createDb>>;

  beforeEach(async () => {
    db = await createDb({ memory: true });
  });

  it('validates settings via zod schema', () => {
    const ok = settingsSchema.safeParse({
      base_url: 'https://api.example.com/v1',
      api_key: 'sk-test',
      model: 'gpt-4o',
    });
    expect(ok.success).toBe(true);
  });

  it('rejects invalid base_url', () => {
    const bad = settingsSchema.safeParse({
      base_url: 'not-a-url',
      api_key: 'sk-test',
      model: 'gpt-4o',
    });
    expect(bad.success).toBe(false);
  });

  it('saves and reads settings', async () => {
    const valid = settingsSchema.parse({
      base_url: 'https://api.example.com/v1',
      api_key: 'sk-test',
      model: 'gpt-4o',
    });
    db.setSettings(valid);
    const got = db.getSettings();
    expect(got?.api_key).toBe('sk-test');
    expect(got?.model).toBe('gpt-4o');
  });

  it('returns null when no settings saved', () => {
    expect(db.getSettings()).toBeNull();
  });

  it('overwrites settings on re-save', async () => {
    db.setSettings({ base_url: 'https://a.com/v1', api_key: 'k1', model: 'm1' });
    db.setSettings({ base_url: 'https://b.com/v1', api_key: 'k2', model: 'm2' });
    const got = db.getSettings();
    expect(got?.base_url).toBe('https://b.com/v1');
    expect(got?.api_key).toBe('k2');
  });

  it('validates fragment via zod schema', () => {
    const frag = fragmentSchema.parse({
      raw_answer: '高三那年第一次失眠',
      anchor_year: 2008,
      event_type: 'relationship',
      dimensions: ['relationship', 'self'],
      polarity: 'negative',
      salience: 0.8,
    });
    expect(frag.event_type).toBe('relationship');
  });

  it('inserts and lists fragments', async () => {
    const frag = fragmentSchema.parse({
      raw_answer: '高三那年第一次失眠',
      anchor_year: 2008,
      event_type: 'relationship',
      dimensions: ['relationship', 'self'],
      polarity: 'negative',
      salience: 0.8,
    });
    const id = db.insertFragment(frag);
    expect(id).toBeGreaterThan(0);
    const list = db.listFragments();
    expect(list).toHaveLength(1);
    expect(list[0].anchor_year).toBe(2008);
    expect(list[0].dimensions).toEqual(['relationship', 'self']);
  });

  it('lists fragments ordered by anchor_year ascending', () => {
    db.insertFragment({ raw_answer: 'b', anchor_year: 2010, event_type: 'career', dimensions: ['career'], polarity: 'neutral', salience: 0.5 });
    db.insertFragment({ raw_answer: 'a', anchor_year: 2005, event_type: 'family', dimensions: ['family' as any], polarity: 'positive', salience: 0.3 });
    const list = db.listFragments();
    expect(list[0].anchor_year).toBe(2005);
    expect(list[1].anchor_year).toBe(2010);
  });

  it('handles null anchor_year', () => {
    db.insertFragment({ raw_answer: 'no year', anchor_year: null, event_type: 'self', dimensions: ['self'], polarity: 'neutral', salience: 0.1 });
    const list = db.listFragments();
    expect(list[0].anchor_year).toBeNull();
  });

  it('clears all fragments', () => {
    db.insertFragment({ raw_answer: 'x', anchor_year: 2000, event_type: 'self', dimensions: ['self'], polarity: 'neutral', salience: 0.1 });
    expect(db.listFragments()).toHaveLength(1);
    db.clear();
    expect(db.listFragments()).toHaveLength(0);
  });
});
