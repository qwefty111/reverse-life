import { describe, expect, it } from 'vitest';
import { createDb } from '../lib/db';
import { loadAdminDashboardData } from '../lib/admin-dashboard';

describe('admin dashboard', () => {
  it('summarizes commercial operations state from real tables', async () => {
    const db = await createDb({ memory: true });
    db._raw.run(
      `INSERT INTO support_reports (session_id, user_key, report_type, content, status)
       VALUES ('sess_admin', 'u1', 'bug', '按钮没有反应', 'open')`,
    );
    db._raw.run(
      `INSERT INTO orders (id, user_key, product_code, amount_cents, status)
       VALUES ('order_admin_1', 'u1', 'single_run', 990, 'created')`,
    );
    db._raw.run(
      `INSERT INTO entitlements (user_key, entitlement_type, balance)
       VALUES ('u1', 'run_credit', 1)`,
    );

    const data = await loadAdminDashboardData(db);

    expect(data.counts.supportOpen).toBe(1);
    expect(data.counts.orders).toBe(1);
    expect(data.counts.entitlements).toBe(1);
    expect(data.orderStats).toEqual([{ status: 'created', count: 1 }]);
    expect(data.recentSupportReports[0].report_type).toBe('bug');
    expect(data.prompt.injections).toContain('huicheng.instruction_boundary');
    expect(data.prompt.protectedSlots).toContain('narrative.identity');
    expect(data.prompt.slotRows.some(slot => slot.identifier === 'narrative.output_schema' && slot.protected)).toBe(true);
    expect(data.prompt.sourceBreakdown.some(row => row.source === 'core')).toBe(true);
    expect(data.prompt.budgetUsed).toBeGreaterThan(0);
    expect(data.content.node_count).toBeGreaterThanOrEqual(30);

    db.close();
  });
});
