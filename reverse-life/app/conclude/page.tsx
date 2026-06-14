'use client';
import { useState, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';

function ConcludeContent() {
  const params = useSearchParams();
  const insight = params.get('insight') || '';

  const [data, setData] = useState<{
    insight_letter?: string;
    action_card?: string;
    letter_from_other_life?: string;
  }>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function gen() {
    setBusy(true);
    setMsg(null);
    try {
      const r = await fetch('/api/conclude', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ insight }),
      });
      const d = await r.json();
      if (!r.ok) {
        setMsg(d.error || '生成失败');
        setBusy(false);
        return;
      }
      setData(d);
    } catch (e: any) {
      setMsg(`网络错误：${e.message}`);
    }
    setBusy(false);
  }

  return (
    <main className="max-w-2xl mx-auto p-8">
      <Link href="/" className="text-sm text-gray-400 hover:text-gray-600">← 返回首页</Link>
      <h1 className="text-3xl font-bold mt-4 mb-6">写给你的信</h1>

      {insight && (
        <div className="mb-6 p-4 bg-yellow-50 rounded-lg text-sm text-gray-700">
          本次逆转的洞察：{insight}
        </div>
      )}

      {!data.insight_letter && (
        <button
          onClick={gen}
          disabled={busy || !insight}
          className="bg-black text-white px-6 py-3 rounded-lg hover:bg-gray-800 transition disabled:opacity-30"
        >
          {busy ? '写信中...（约 15-30 秒）' : '生成三封信'}
        </button>
      )}

      {msg && <div className="mt-4 p-3 bg-red-50 text-red-700 rounded text-sm">{msg}</div>}

      {data.insight_letter && (
        <div className="mt-8 space-y-8">
          <section className="bg-gray-50 p-6 rounded-2xl">
            <h2 className="font-bold mb-3 flex items-center gap-2">
              <span className="w-2 h-2 bg-gray-400 rounded-full" /> 洞察信
            </h2>
            <p className="whitespace-pre-wrap text-gray-800 leading-relaxed">{data.insight_letter}</p>
          </section>

          <section className="bg-green-50 p-6 rounded-2xl">
            <h2 className="font-bold mb-3 flex items-center gap-2">
              <span className="w-2 h-2 bg-green-500 rounded-full" /> 行动卡
            </h2>
            <p className="whitespace-pre-wrap text-gray-800 leading-relaxed">{data.action_card}</p>
          </section>

          <section className="bg-yellow-50 p-6 rounded-2xl border-l-4 border-yellow-400">
            <h2 className="font-bold mb-3 flex items-center gap-2">
              <span className="w-2 h-2 bg-yellow-500 rounded-full" /> 来自另一条人生的你
            </h2>
            <p className="whitespace-pre-wrap text-gray-800 leading-relaxed">
              {data.letter_from_other_life}
            </p>
          </section>

          <div className="flex gap-3 justify-center pt-4">
            <Link
              href="/timeline"
              className="border border-gray-300 px-6 py-2.5 rounded-lg hover:bg-gray-50 text-sm"
            >
              再逆转一条
            </Link>
            <Link
              href="/"
              className="text-gray-500 px-6 py-2.5 text-sm"
            >
              回到首页
            </Link>
          </div>
        </div>
      )}
    </main>
  );
}

export default function ConcludePage() {
  return (
    <Suspense fallback={<div className="p-8 text-gray-400">加载中...</div>}>
      <ConcludeContent />
    </Suspense>
  );
}
