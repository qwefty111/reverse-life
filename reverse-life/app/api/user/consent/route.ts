import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  const userKey = req.nextUrl.searchParams.get('user_key') ?? 'anonymous';
  const db = await getDb();
  const res = db._raw.exec(
    `SELECT id, user_key, consent_type, version, granted, created_at
     FROM consent_records WHERE user_key = ? ORDER BY id DESC`,
    [userKey]
  );
  if (res.length === 0) return NextResponse.json({ records: [] });
  const cols = res[0].columns;
  return NextResponse.json({
    records: res[0].values.map(row => {
      const obj: any = {};
      cols.forEach((col, idx) => { obj[col] = row[idx]; });
      obj.granted = Number(obj.granted) === 1;
      return obj;
    }),
  });
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const userKey = String(body.user_key ?? 'anonymous');
  const consentType = String(body.consent_type ?? '');
  const version = String(body.version ?? '');
  const granted = body.granted === true ? 1 : 0;

  if (!consentType || !version) {
    return NextResponse.json({ error: 'consent_type 和 version 必填' }, { status: 400 });
  }

  const db = await getDb();
  db._raw.run(
    `INSERT INTO consent_records (user_key, consent_type, version, granted) VALUES (?, ?, ?, ?)`,
    [userKey, consentType, version, granted]
  );
  db._persist();

  return NextResponse.json({ ok: true });
}
