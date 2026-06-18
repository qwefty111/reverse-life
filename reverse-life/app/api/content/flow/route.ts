import { NextResponse } from 'next/server';
import {
  COMMERCIAL_FLOW_VERSION,
  CORE_CONTENT_NODES,
  TRANSFER_INVESTIGATION_STEPS,
  contentReadinessReport,
} from '@/lib/game/content';

export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json({
    flow_version: COMMERCIAL_FLOW_VERSION,
    nodes: CORE_CONTENT_NODES,
    transfer_investigation_steps: TRANSFER_INVESTIGATION_STEPS,
    readiness: contentReadinessReport(),
  });
}
