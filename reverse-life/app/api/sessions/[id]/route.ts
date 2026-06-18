import { NextRequest, NextResponse } from 'next/server';
import { deleteSession, getSession } from '@/lib/game/db';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(
  _req: NextRequest,
  { params }: { params: { id: string } },
) {
  const session = await getSession(params.id);
  if (!session) return NextResponse.json({ error: '存档不存在' }, { status: 404 });
  return NextResponse.json({ session });
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: { id: string } },
) {
  await deleteSession(params.id);
  return NextResponse.json({ ok: true });
}
