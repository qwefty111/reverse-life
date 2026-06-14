'use client';
import { useState, useEffect } from 'react';
import Link from 'next/link';

interface Node {
  fragment_id: number;
  anchor_year: number;
  event_type: string;
  summary: string;
  dimensions: string[];
  salience: number;
}

const EVENT_LABEL: Record<string, string> = {
  career: '职业', relationship: '情感', health: '健康', education: '教育',
  migration: '迁徙', family: '家庭', self: '自我',
};

export default function TimelinePage() {
  const [nodes, setNodes] = useState<Node[]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  const [changeStmt, setChangeStmt] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch('/api/timeline')
      .then(r => r.json())
      .then(d => {
        setNodes(d.nodes || []);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  return (
    <main className="max-w-3xl mx-auto p-8">
      <Link href="/" className="text-sm text-gray-400 hover:text-gray-600">← 返回首页</Link>
      <h1 className="text-3xl font-bold mt-4 mb-2">你的人生脉络</h1>
      <p className="text-gray-500 mb-8">
        第一次以旁观者看自己。选一个岔路口，想象「如果当初...」。
      </p>

      {loading && <p className="text-gray-400">加载中...</p>}

      {!loading && nodes.length === 0 && (
        <div className="text-center py-16">
          <p className="text-gray-400 mb-4">还没有足够的碎片。</p>
          <Link href="/collect" className="text-blue-600 underline">去采集 →</Link>
        </div>
      )}

      <div className="space-y-3">
        {nodes.map((n, i) => (
          <div key={n.fragment_id}>
            {i > 0 && <div className="ml-4 border-l-2 border-gray-100 h-4" />}
            <button
              onClick={() => setSelected(n.fragment_id)}
              className={`block w-full text-left p-5 rounded-xl border transition ${
                selected === n.fragment_id
                  ? 'border-black bg-gray-50 shadow-sm'
                  : 'border-gray-200 hover:border-gray-400'
              }`}
            >
              <div className="flex justify-between items-start gap-4">
                <div className="flex-1">
                  <div className="text-sm text-gray-400 mb-1">
                    {n.anchor_year || '未知年份'}
                  </div>
                  <div className="text-gray-900">{n.summary}</div>
                  <div className="flex gap-1 mt-2">
                    {n.dimensions.map(d => (
                      <span key={d} className="text-xs px-2 py-0.5 bg-gray-100 text-gray-600 rounded">
                        {d}
                      </span>
                    ))}
                  </div>
                </div>
                <span className="text-xs px-2 py-1 bg-gray-100 text-gray-600 rounded whitespace-nowrap">
                  {EVENT_LABEL[n.event_type] || n.event_type}
                </span>
              </div>
            </button>
          </div>
        ))}
      </div>

      {selected !== null && (
        <div className="mt-10 p-6 bg-gray-50 rounded-2xl">
          <h2 className="font-bold mb-3">如果当初...</h2>
          <input
            className="w-full border rounded-lg p-3 outline-none focus:ring-2 focus:ring-black"
            placeholder="例如：我没有离开北京 / 我答应了那次邀约 / 我没有放手"
            value={changeStmt}
            onChange={e => setChangeStmt(e.target.value)}
          />
          <Link
            href={`/pivot?fid=${selected}&stmt=${encodeURIComponent(changeStmt)}`}
            className={`inline-block mt-4 px-6 py-2.5 rounded-lg transition ${
              changeStmt.trim()
                ? 'bg-black text-white hover:bg-gray-800'
                : 'bg-gray-200 text-gray-400 pointer-events-none'
            }`}
          >
            逆转这条 →
          </Link>
        </div>
      )}
    </main>
  );
}
