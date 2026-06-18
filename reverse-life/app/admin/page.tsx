import Link from 'next/link';
import type { ReactNode } from 'react';
import { loadAdminDashboardData } from '@/lib/admin-dashboard';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export default async function AdminPage() {
  const data = await loadAdminDashboardData();
  const blockingGates = data.gates.filter(gate => gate.severity === 'block');

  return (
    <main className="min-h-screen bg-neutral-950 text-neutral-100">
      <header className="border-b border-neutral-800 bg-neutral-950/95">
        <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs text-neutral-500">Huicheng Ops</p>
            <h1 className="mt-1 text-2xl font-semibold tracking-normal">《回程》运营后台</h1>
          </div>
          <nav className="flex flex-wrap gap-2 text-sm">
            <NavLink href="/game">游戏</NavLink>
            <NavLink href="/settings">LLM</NavLink>
            <NavLink href="/api/admin/prompt-slots">Prompt JSON</NavLink>
          </nav>
        </div>
      </header>

      <div className="mx-auto max-w-6xl px-4 py-6">
        <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Metric label="内容节点" value={data.counts.contentNodes} tone="emerald" />
          <Metric label="运行存档" value={data.counts.sessions} tone="sky" />
          <Metric label="开放工单" value={data.counts.supportOpen} tone={data.counts.supportOpen > 0 ? 'amber' : 'neutral'} />
          <Metric label="上线阻断" value={blockingGates.length} tone={blockingGates.length > 0 ? 'red' : 'emerald'} />
        </section>

        <section className="mt-6 grid gap-4 lg:grid-cols-[1.1fr_0.9fr]">
          <Panel title="商业化闸口">
            <div className="grid gap-2">
              {data.gates.map(gate => (
                <div key={gate.key} className="grid grid-cols-[1fr_auto] items-center gap-3 border-b border-neutral-800 py-2 last:border-b-0">
                  <div>
                    <div className="text-sm text-neutral-100">{gate.label}</div>
                    <div className="mt-0.5 break-words font-mono text-xs text-neutral-500">{gate.status}</div>
                  </div>
                  <Status severity={gate.severity} />
                </div>
              ))}
            </div>
          </Panel>

          <Panel title="内容状态">
            <div className="grid grid-cols-2 gap-3 text-sm">
              <Field label="flow" value={data.content.flow_version.id} />
              <Field label="critical" value={data.content.critical_node_count} />
              <Field label="transfer" value={data.content.transfer_investigation_steps} />
              <Field label="approved" value={data.content.approved_for_commercial_content_review ? 'yes' : 'no'} />
            </div>
            <div className="mt-4 border-t border-neutral-800 pt-3">
              {data.content.issues.length === 0 ? (
                <p className="text-sm text-emerald-300">内容机器检查通过。</p>
              ) : (
                <ul className="space-y-2 text-sm text-amber-200">
                  {data.content.issues.slice(0, 6).map(issue => (
                    <li className="break-words" key={issue}>{issue}</li>
                  ))}
                </ul>
              )}
            </div>
          </Panel>
        </section>

        <section className="mt-4 grid gap-4 lg:grid-cols-[0.95fr_1.05fr]">
          <Panel title="Prompt 运行栈">
            <div className="grid grid-cols-2 gap-3 text-sm">
              <Field label="version" value={data.prompt.version} />
              <Field label="tokens" value={`${data.prompt.budgetUsed}/${data.prompt.budgetLimit ?? 'off'}`} />
              <Field label="budget" value={data.prompt.budgetStatus ?? 'off'} />
              <Field label="protected" value={data.prompt.protectedSlots.length} />
              <Field label="active" value={data.prompt.activeSlots.length} />
              <Field label="disabled" value={data.prompt.disabledSlots.length} />
            </div>
            <TagList label="injections" values={data.prompt.injections} />
            <TagList label="source breakdown" values={data.prompt.sourceBreakdown.map(row => `${row.source}:${row.count}`)} />
            <TagList label="skipped by budget" values={data.prompt.skippedSegments} empty="none" />
          </Panel>

          <Panel title="LLM 网关">
            <div className="grid grid-cols-2 gap-3 text-sm">
              <Field label="provider" value={data.llm.currentProvider ?? 'not_configured'} />
              <Field label="model" value={data.llm.currentModel ?? 'not_configured'} />
              <Field label="api key" value={data.llm.apiKeySet ? 'set' : 'not_set'} />
              <Field label="providers" value={data.llm.providers.length} />
            </div>
            <TagList label="available" values={data.llm.providers.map(provider => provider.id)} />
          </Panel>
        </section>

        <section className="mt-4">
          <Panel title="Prompt Slot 审计">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-left text-sm">
                <thead className="text-xs text-neutral-500">
                  <tr>
                    <th className="py-2">slot</th>
                    <th className="py-2">source</th>
                    <th className="py-2">role</th>
                    <th className="py-2">state</th>
                    <th className="py-2 text-right">tokens</th>
                  </tr>
                </thead>
                <tbody>
                  {data.prompt.slotRows.map(slot => (
                    <tr className="border-t border-neutral-800" key={slot.identifier}>
                      <td className="py-2">
                        <div className="font-mono text-xs text-neutral-200">{slot.identifier}</div>
                        <div className="mt-0.5 text-xs text-neutral-500">{slot.name}</div>
                      </td>
                      <td className="py-2 font-mono text-xs text-neutral-300">{slot.source}</td>
                      <td className="py-2 font-mono text-xs text-neutral-300">{slot.role}</td>
                      <td className="py-2">
                        <div className="flex flex-wrap gap-1">
                          <Badge tone={slot.enabled ? 'emerald' : 'neutral'}>{slot.enabled ? 'active' : 'disabled'}</Badge>
                          {slot.protected && <Badge tone="sky">protected</Badge>}
                        </div>
                      </td>
                      <td className="py-2 text-right font-mono text-xs text-neutral-300">{slot.tokenEstimate}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {(data.prompt.missingOrderEntries.length > 0 || data.prompt.unlistedSlots.length > 0) && (
              <div className="mt-4 grid gap-3 border-t border-neutral-800 pt-3 sm:grid-cols-2">
                <TagList label="missing order" values={data.prompt.missingOrderEntries} empty="none" />
                <TagList label="unlisted slots" values={data.prompt.unlistedSlots} empty="none" />
              </div>
            )}
          </Panel>
        </section>

        <section className="mt-4 grid gap-4 lg:grid-cols-[0.95fr_1.05fr]">
          <Panel title="商业账本">
            <div className="grid grid-cols-2 gap-3 text-sm">
              <Field label="orders" value={data.counts.orders} />
              <Field label="entitlements" value={data.counts.entitlements} />
              <Field label="payment events" value={data.counts.paymentEventsUnprocessed} />
              <Field label="audit logs" value={data.counts.auditLogs} />
            </div>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[320px] text-left text-sm">
                <thead className="text-xs text-neutral-500">
                  <tr><th className="py-2">订单状态</th><th className="py-2 text-right">数量</th></tr>
                </thead>
                <tbody>
                  {(data.orderStats.length ? data.orderStats : [{ status: 'none', count: 0 }]).map(row => (
                    <tr className="border-t border-neutral-800" key={row.status}>
                      <td className="py-2 font-mono text-neutral-300">{row.status}</td>
                      <td className="py-2 text-right text-neutral-100">{row.count}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>

          <Panel title="最近工单">
            {data.recentSupportReports.length === 0 ? (
              <p className="text-sm text-neutral-500">暂无工单。</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[520px] text-left text-sm">
                  <thead className="text-xs text-neutral-500">
                    <tr>
                      <th className="py-2">ID</th>
                      <th className="py-2">类型</th>
                      <th className="py-2">状态</th>
                      <th className="py-2">创建时间</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.recentSupportReports.map(report => (
                      <tr className="border-t border-neutral-800" key={String(report.id)}>
                        <td className="py-2 font-mono text-neutral-400">{String(report.id)}</td>
                        <td className="py-2 text-neutral-200">{String(report.report_type)}</td>
                        <td className="py-2 text-neutral-200">{String(report.status)}</td>
                        <td className="py-2 font-mono text-xs text-neutral-500">{String(report.created_at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
        </section>

        <footer className="mt-6 border-t border-neutral-800 pt-4 text-xs text-neutral-600">
          generated at {data.generatedAt}
        </footer>
      </div>
    </main>
  );
}

function NavLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link className="rounded border border-neutral-700 px-3 py-2 text-neutral-200 hover:bg-neutral-900" href={href}>
      {children}
    </Link>
  );
}

function Metric({ label, value, tone }: { label: string; value: number; tone: 'emerald' | 'sky' | 'amber' | 'red' | 'neutral' }) {
  const toneClass = {
    emerald: 'border-emerald-800 bg-emerald-950/30 text-emerald-200',
    sky: 'border-sky-800 bg-sky-950/30 text-sky-200',
    amber: 'border-amber-800 bg-amber-950/30 text-amber-200',
    red: 'border-red-900 bg-red-950/30 text-red-200',
    neutral: 'border-neutral-800 bg-neutral-900 text-neutral-200',
  }[tone];

  return (
    <div className={`rounded border p-4 ${toneClass}`}>
      <div className="text-xs text-current/70">{label}</div>
      <div className="mt-2 text-3xl font-semibold">{value}</div>
    </div>
  );
}

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded border border-neutral-800 bg-neutral-900/60 p-4">
      <h2 className="mb-3 text-sm font-semibold text-neutral-200">{title}</h2>
      {children}
    </section>
  );
}

function Field({ label, value }: { label: string; value: string | number | boolean }) {
  return (
    <div className="min-w-0 border-b border-neutral-800 pb-2">
      <div className="text-xs text-neutral-500">{label}</div>
      <div className="mt-1 break-words font-mono text-sm text-neutral-200">{String(value)}</div>
    </div>
  );
}

function Status({ severity }: { severity: 'pass' | 'warn' | 'block' }) {
  const label = severity === 'pass' ? 'PASS' : severity === 'warn' ? 'WATCH' : 'BLOCK';
  const tone = severity === 'pass' ? 'emerald' : severity === 'warn' ? 'amber' : 'red';
  return <Badge tone={tone}>{label}</Badge>;
}

function Badge({ tone, children }: { tone: 'emerald' | 'sky' | 'amber' | 'red' | 'neutral'; children: ReactNode }) {
  const cls = {
    emerald: 'border-emerald-700 text-emerald-300',
    sky: 'border-sky-700 text-sky-300',
    amber: 'border-amber-700 text-amber-300',
    red: 'border-red-800 text-red-300',
    neutral: 'border-neutral-700 text-neutral-400',
  }[tone];
  return <span className={`rounded border px-2 py-1 text-xs ${cls}`}>{children}</span>;
}

function TagList({ label, values, empty = '暂无' }: { label: string; values: string[]; empty?: string }) {
  return (
    <div className="mt-4">
      <div className="mb-2 text-xs text-neutral-500">{label}</div>
      <div className="flex flex-wrap gap-2">
        {(values.length > 0 ? values : [empty]).map(value => (
          <span className="max-w-full break-words rounded border border-neutral-800 px-2 py-1 font-mono text-xs text-neutral-300" key={value}>
            {value}
          </span>
        ))}
      </div>
    </div>
  );
}
