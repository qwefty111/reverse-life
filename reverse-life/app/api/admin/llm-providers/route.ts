import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { LLM_PROVIDER_PROFILES, resolveProvider } from '@/lib/llm-client';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET() {
  const db = await getDb();
  const settings = db.getSettings();
  const activeProvider = settings ? resolveProvider(settings) : null;

  return NextResponse.json({
    gateway: {
      id: 'openai_compatible_llm_gateway',
      source: 'adapted_from_sillytavern_chat_completions_agpl_3_0',
      current_provider: activeProvider?.id ?? null,
      current_model: settings?.model ?? null,
      api_key_set: Boolean(settings?.api_key),
    },
    providers: Object.values(LLM_PROVIDER_PROFILES).map(provider => ({
      id: provider.id,
      label: provider.label,
      default_base_url: provider.defaultBaseUrl,
      openai_compatible: provider.openAiCompatible,
      notes: provider.notes,
    })),
    env: {
      llm_provider: process.env.LLM_PROVIDER ?? null,
      llm_base_url_set: Boolean(process.env.LLM_BASE_URL),
      llm_model_set: Boolean(process.env.LLM_MODEL),
    },
  });
}
