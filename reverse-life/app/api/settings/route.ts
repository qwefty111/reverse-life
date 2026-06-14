import { NextRequest, NextResponse } from 'next/server';
import { getDb, settingsSchema } from '@/lib/db';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET() {
  const db = await getDb();
  return NextResponse.json(db.getSettings());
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
