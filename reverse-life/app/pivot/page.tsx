'use client';
import { useState, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';

interface Comparison {
  dimension: string;
  delta: 'up' | 'down' | 'flat';
  explanation: string;
}

function PivotContent() {
  const params = useSearchParams();
  const fid = Number(params.get('fid') || '0');
  const initialStmt = params.get('stmt') || '';

  const [stmt, setStmt] = useState(initialStmt);
  const [comparisons, setComparisons] = useState<Comparison[]>([]);
  const [insight, setInsight] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ type: 'error' | 'safety'; text: string } | null>(null);

  async function run() {
    if (!stmt.trim()) return;
    setBusy(true);
    setMsg(null);
    setComparisons([]);
    setInsight('');
    try {
      const r = await fetch('/api/pivot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fragment_id: fid, change_statement: stmt }),
      });
      const d = await r.json();
      if (d.safety) {
        setMsg({ type: 'safety', text: d.message || '检测到高危内容' });
        setBusy(false);
        return;
      }
      if (!r.ok) {
        setMsg({ type: 'error', text: d.error || '推演失败' });
        setBusy(false);
        return;
      }
      setComparisons(d.comparisons || []);
      setInsight(d.insight || '');
    } catch (e: any) {
      setMsg({ type: 'error', text: `网络错误：${e.message}` });
    }
    setBusy(false);
  }

  const DELTA_ICON = { up: '▲', down: '▼', flat: '—' };
  const DELTA_COLOR = { up: 'text-green-600', down: 'text-red-600', flat: 'text-gray-400' };
  const DIM_LABEL: Record<string, string> = {
    career: '事业', wealth: '财富', relationship: '关系', health: '健康', self: '自我',
  };

  return (
    <main className="max-w-2xl mx-auto p-8">
      <Link href="/timeline" className="text-sm text-gray-400 hover:text-gray-600">← 返回脉络</Link>
      <h1 className="text-3xl font-bold mt-4 mb-6">如果当初...</h1>

      <div className="bg-gray-50 p-6 rounded-2xl">
        <input
          className="w-full border rounded-lg p-3 outline-none focus:ring-2 focus:ring-black"
          placeholder="例如：我没有离开北京"
          value={stmt}
          onChange={e => setStmt(e.target.value)}
          disabled={busy}
          onKeyDown={e => e.key === 'Enter' && run()}
        />
        <button
          onClick={run}
          disabled={busy || !stmt.trim()}
          className="mt-4 w-full bg-black text-white py-3 rounded-lg hover:bg-gray-800 transition disabled:opacity-30"
        >
          {busy ? '推演中...（约 10-20 秒）' : '逆转'}
        </button>
      </div>

      {msg && (
        <div
          className={`mt-6 p-4 rounded-xl text-sm whitespace-pre-wrap ${
            msg.type === 'safety'
              ? 'bg-orange-50 text-orange-800 border border-orange-200'
              : 'bg-red-50 text-red-700'
          }`}
        >
          {msg.text}
        </div>
      )}

      {comparisons.length > 0 && (
        <div className="mt-8 space-y-6">
          <section>
            <h2 className="text-lg font-bold mb-3">多维度对照</h2>
            <div className="border rounded-xl overflow-hidden">
              <table className="w-full">
                <tbody>
                  {comparisons.map((c, i) => (
                    <tr key={i} className="border-b last:border-b-0">
                      <td className="p-3 font-bold w-20 align-top">
                        {DIM_LABEL[c.dimension] || c.dimension}
                      </td>
                      <td className={`p-3 w-12 align-top text-xl ${DELTA_COLOR[c.delta]}`}>
                        {DELTA_ICON[c.delta]}
                      </td>
                      <td className="p-3 text-gray-700">{c.explanation}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {insight && (
            <section className="bg-yellow-50 border-l-4 border-yellow-400 p-6 rounded-r-xl">
              <div className="text-xs text-yellow-700 mb-2 tracking-wide">核心洞察</div>
              <p className="text-lg leading-relaxed text-gray-900">{insight}</p>
            </section>
          )}

          {insight && (
            <Link
              href={`/conclude?insight=${encodeURIComponent(insight)}`}
              className="block text-center bg-green-600 text-white py-3.5 rounded-lg hover:bg-green-700 transition"
            >
              写一封信给我 →
            </Link>
          )}
        </div>
      )}
    </main>
  );
}

export default function PivotPage() {
  // useSearchParams 需要 Suspense 包裹
  return (
    <Suspense fallback={<div className="p-8 text-gray-400">加载中...</div>}>
      <PivotContent />
    </Suspense>
  );
}
