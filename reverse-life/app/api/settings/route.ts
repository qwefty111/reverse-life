import { NextRequest, NextResponse } from 'next/server';
import { getDb, settingsSchema } from '@/lib/db';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET() {
  const db = await getDb();
  const settings = db.getSettings();
  if (!settings) return NextResponse.json(null);
  return NextResponse.json({
    base_url: settings.base_url,
    model: settings.model,
    provider: settings.provider,
    temperature: settings.temperature,
    api_key_set: settings.api_key.length > 0,
  });
}

export async function POST(req: NextRequest) {
  const body = await req.json();
  const parsed = settingsSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }
  const db = await getDb();
  db.setSettings(parsed.data);
  return NextResponse.json({ ok: true });
}
