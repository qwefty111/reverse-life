import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { buildTimelineNodes } from '@/lib/timeline';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET() {
  const db = await getDb();
  const nodes = buildTimelineNodes(db.listFragments());
  return NextResponse.json({ nodes });
}
