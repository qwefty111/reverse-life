/**
 * SillyTavern-style extension prompt injections for 《回程》.
 *
 * Directly adapted from SillyTavern's AGPL-3.0 `public/script.js` concepts:
 * `extension_prompt_types`, `extension_prompt_roles`, `setExtensionPrompt`,
 * `getExtensionPrompt`, and named extension prompt lookup. This version is
 * deterministic and server-side, so content operations can audit exactly which
 * runtime notes entered a narrative prompt.
 */

export const EXTENSION_PROMPT_TYPES = {
  NONE: -1,
  IN_PROMPT: 0,
  IN_CHAT: 1,
  BEFORE_PROMPT: 2,
} as const;

export const EXTENSION_PROMPT_ROLES = {
  SYSTEM: 0,
  USER: 1,
  ASSISTANT: 2,
} as const;

export const MAX_INJECTION_DEPTH = 10000;

export type ExtensionPromptPosition =
  typeof EXTENSION_PROMPT_TYPES[keyof typeof EXTENSION_PROMPT_TYPES];

export type ExtensionPromptRole =
  typeof EXTENSION_PROMPT_ROLES[keyof typeof EXTENSION_PROMPT_ROLES];

export interface PromptInjection {
  key: string;
  value: string;
  position: ExtensionPromptPosition;
  depth: number;
  scan: boolean;
  role: ExtensionPromptRole;
  order?: number;
  trigger?: string[];
}

export class PromptInjectionRegistry {
  private prompts = new Map<string, PromptInjection>();

  setExtensionPrompt(
    key: string,
    value: string,
    position: ExtensionPromptPosition,
    depth = 0,
    scan = false,
    role: ExtensionPromptRole = EXTENSION_PROMPT_ROLES.SYSTEM,
    options: Pick<PromptInjection, 'order' | 'trigger'> = {},
  ): void {
    this.prompts.set(key, normalizePromptInjection({
      key,
      value: String(value),
      position: Number(position) as ExtensionPromptPosition,
      depth: Number(depth),
      scan: Boolean(scan),
      role: normalizePromptRole(role),
      ...options,
    }));
  }

  getExtensionPromptByName(key: string): string {
    const prompt = this.prompts.get(key);
    if (!prompt || prompt.position === EXTENSION_PROMPT_TYPES.NONE) return '';
    return prompt.value;
  }

  getExtensionPrompt(
    position: ExtensionPromptPosition = EXTENSION_PROMPT_TYPES.IN_PROMPT,
    depth?: number,
    separator = '\n',
    role?: ExtensionPromptRole,
    wrap = true,
  ): string {
    const values = Array.from(this.prompts.values())
      .sort(comparePromptInjections)
      .filter(prompt => prompt.position === position && prompt.value.trim().length > 0)
      .filter(prompt => depth === undefined || prompt.depth === undefined || prompt.depth === depth)
      .filter(prompt => role === undefined || prompt.role === undefined || prompt.role === role)
      .map(prompt => prompt.value.trim())
      .join(separator);

    if (!values) return '';
    if (!wrap) return values;

    let wrapped = values;
    if (!wrapped.startsWith(separator)) wrapped = separator + wrapped;
    if (!wrapped.endsWith(separator)) wrapped += separator;
    return wrapped;
  }

  list(trigger?: string): PromptInjection[] {
    return Array.from(this.prompts.values())
      .filter(prompt => prompt.position !== EXTENSION_PROMPT_TYPES.NONE)
      .filter(prompt => !trigger || !prompt.trigger?.length || prompt.trigger.includes(trigger))
      .sort(comparePromptInjections);
  }

  clear(key?: string): void {
    if (key) {
      this.prompts.delete(key);
      return;
    }
    this.prompts.clear();
  }
}

export function createPromptInjectionRegistry(prompts: PromptInjection[] = []): PromptInjectionRegistry {
  const registry = new PromptInjectionRegistry();
  for (const prompt of prompts) {
    registry.setExtensionPrompt(
      prompt.key,
      prompt.value,
      prompt.position,
      prompt.depth,
      prompt.scan,
      prompt.role,
      { order: prompt.order, trigger: prompt.trigger },
    );
  }
  return registry;
}

export function normalizePromptRole(role: string | number | undefined): ExtensionPromptRole {
  if (role === EXTENSION_PROMPT_ROLES.USER || role === 'user') return EXTENSION_PROMPT_ROLES.USER;
  if (role === EXTENSION_PROMPT_ROLES.ASSISTANT || role === 'assistant') return EXTENSION_PROMPT_ROLES.ASSISTANT;
  return EXTENSION_PROMPT_ROLES.SYSTEM;
}

export function promptRoleName(role: ExtensionPromptRole): 'system' | 'user' | 'assistant' {
  if (role === EXTENSION_PROMPT_ROLES.USER) return 'user';
  if (role === EXTENSION_PROMPT_ROLES.ASSISTANT) return 'assistant';
  return 'system';
}

export function normalizePromptInjection(prompt: PromptInjection): PromptInjection {
  return {
    ...prompt,
    value: String(prompt.value ?? ''),
    depth: Math.max(0, Math.min(MAX_INJECTION_DEPTH, Number(prompt.depth ?? 0))),
    role: normalizePromptRole(prompt.role),
    position: Number(prompt.position) as ExtensionPromptPosition,
    scan: Boolean(prompt.scan),
  };
}

export function comparePromptInjections(a: PromptInjection, b: PromptInjection): number {
  return (a.order ?? 0) - (b.order ?? 0)
    || a.depth - b.depth
    || a.key.localeCompare(b.key);
}
