import { NextResponse } from 'next/server';
import { contentReadinessReport } from '@/lib/game/content';

export const dynamic = 'force-dynamic';

export async function GET() {
  const content = contentReadinessReport();
  return NextResponse.json({
    content,
    commercial_gates: {
      account_system: 'planned',
      payment_provider: 'not_configured',
      icp_and_game_publishing_review: 'requires_legal_review',
      production_database: 'planned_commercial_refactor',
      observability: 'schema_ready',
      content_review: content.approved_for_commercial_content_review ? 'machine_checks_passed' : 'blocked',
    },
    blocking_notes: [
      '当前仓库已具备内容流和商用数据结构骨架，但真实账号、支付、生产数据库和合规备案仍需商用重构阶段接入。',
      '此接口用于防止把原型误判为可收费上线版本。',
    ],
  });
}
