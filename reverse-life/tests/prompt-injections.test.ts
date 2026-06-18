import { describe, expect, it } from 'vitest';
import {
  EXTENSION_PROMPT_ROLES,
  EXTENSION_PROMPT_TYPES,
  createPromptInjectionRegistry,
  promptRoleName,
} from '../lib/game/prompt-injections';

describe('prompt-injections — SillyTavern-style runtime notes', () => {
  it('stores and retrieves named extension prompts', () => {
    const registry = createPromptInjectionRegistry();
    registry.setExtensionPrompt(
      'huicheng.note',
      '保持克制、温和、清醒。',
      EXTENSION_PROMPT_TYPES.IN_PROMPT,
      0,
      false,
      EXTENSION_PROMPT_ROLES.SYSTEM,
    );

    expect(registry.getExtensionPromptByName('huicheng.note')).toContain('克制');
    expect(registry.getExtensionPrompt(EXTENSION_PROMPT_TYPES.IN_PROMPT, 0)).toContain('温和');
  });

  it('sorts by order, depth and key for deterministic audits', () => {
    const registry = createPromptInjectionRegistry();
    registry.setExtensionPrompt('b', '第二', EXTENSION_PROMPT_TYPES.IN_CHAT, 2, false, EXTENSION_PROMPT_ROLES.SYSTEM, { order: 20 });
    registry.setExtensionPrompt('a', '第一', EXTENSION_PROMPT_TYPES.IN_CHAT, 1, false, EXTENSION_PROMPT_ROLES.USER, { order: 10 });

    expect(registry.list().map(prompt => prompt.key)).toEqual(['a', 'b']);
    expect(promptRoleName(registry.list()[0].role)).toBe('user');
  });

  it('filters prompts by generation trigger', () => {
    const registry = createPromptInjectionRegistry();
    registry.setExtensionPrompt('always', '总是出现', EXTENSION_PROMPT_TYPES.IN_PROMPT);
    registry.setExtensionPrompt('parallel', '平行人生专用', EXTENSION_PROMPT_TYPES.IN_PROMPT, 0, false, EXTENSION_PROMPT_ROLES.SYSTEM, {
      trigger: ['parallel_life'],
    });

    expect(registry.list('current_carriage').map(prompt => prompt.key)).toEqual(['always']);
    expect(registry.list('parallel_life').map(prompt => prompt.key)).toEqual(['always', 'parallel']);
  });
});
