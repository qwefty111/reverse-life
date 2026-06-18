import { NextRequest, NextResponse } from 'next/server';
import { upsertLifeStage } from '@/lib/game/db';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function PATCH(
  req: NextRequest,
  { params }: { params: { id: string } },
) {
  const id = Number(params.id);
  if (!id) return NextResponse.json({ error: 'id 无效' }, { status: 400 });
  const body = await req.json().catch(() => ({}));
  await upsertLifeStage('', { ...body, id });
  return NextResponse.json({ ok: true });
}
