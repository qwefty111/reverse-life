import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** 列出所有碎片，调试用。 */
export async function GET() {
  const db = await getDb();
  return NextResponse.json({ fragments: db.listFragments() });
}

/** 清空所有碎片（保留 settings），重置用。 */
export async function DELETE() {
  const db = await getDb();
  db.clear();
  return NextResponse.json({ ok: true });
}
