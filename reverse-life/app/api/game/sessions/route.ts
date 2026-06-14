import { NextRequest, NextResponse } from 'next/server';
import { createSession, getSession } from '@/lib/game/db';
import { OPENING_SCENES } from '@/lib/game/scenes';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** POST /api/game/sessions — 匿名创建存档 */
export async function POST(req: NextRequest) {
  let nickname: string | undefined;
  try {
    const body = await req.json();
    nickname = typeof body?.nickname === 'string' ? body.nickname : undefined;
  } catch { /* 允许空 body */ }

  const session = await createSession(nickname);

  // 返回开场场景
  return NextResponse.json({
    session,
    opening: OPENING_SCENES.awakening,
  });
}

/** GET /api/game/sessions?id=xxx — 查询存档 */
export async function GET(req: NextRequest) {
  const id = req.nextUrl.searchParams.get('id');
  if (!id) {
    return NextResponse.json({ error: 'id 参数必填' }, { status: 400 });
  }
  const session = await getSession(id);
  if (!session) {
    return NextResponse.json({ error: '存档不存在' }, { status: 404 });
  }
  return NextResponse.json({ session });
}

/** DELETE /api/game/sessions?id=xxx — 删除全部个人数据 */
export async function DELETE(req: NextRequest) {
  const id = req.nextUrl.searchParams.get('id');
  if (!id) {
    return NextResponse.json({ error: 'id 参数必填' }, { status: 400 });
  }
  const { deleteSession } = await import('@/lib/game/db');
  await deleteSession(id);
  return NextResponse.json({ ok: true });
}
