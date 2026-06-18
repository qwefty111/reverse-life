import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  const userKey = req.nextUrl.searchParams.get('user_key') ?? 'anonymous';
  const db = await getDb();
  const res = db._raw.exec(
    `SELECT id, user_key, entitlement_type, balance, expires_at, updated_at
     FROM entitlements WHERE user_key = ? ORDER BY id DESC`,
    [userKey]
  );
  const records = res.length === 0 ? [] : res[0].values.map(row => {
    const obj: any = {};
    res[0].columns.forEach((col, idx) => { obj[col] = row[idx]; });
    obj.balance = Number(obj.balance);
    return obj;
  });

  return NextResponse.json({
    user_key: userKey,
    entitlements: records,
    payment_status: process.env.PAYMENT_PROVIDER ? 'provider_configured' : 'not_configured',
    commercial_gate: '真实收费上线前必须接入合规支付、订单幂等、退款和权益账本。',
  });
}
